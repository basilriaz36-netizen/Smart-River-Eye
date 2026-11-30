"""Contract section 5.7 HTTP API (prefix /api).

All endpoints read from the SQLAlchemy database populated by scripts/seed_db.py.
Images are served from EXPORT_DIR at /static and returned as absolute URLs.
Every replayed scene carries badge="REPLAY"; every simulated storm step carries
simulated=True and badge="SIMULATED".
"""

from __future__ import annotations

import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, BackgroundTasks, Depends, Header, HTTPException, Request
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from config import settings
from database import get_db
from models.tables import AlertDelivery, DBRegion, Scene, SiteAlert, SiteForecast, Subscriber
from services import alert_dispatch
from services.risk import risk_level, simulate_storm, validate_storm
from services.seeding import get_meta, recompute_site_risk, region_risk_cfg

router = APIRouter(prefix="/api", tags=["contract-api"])

E164_RE = re.compile(r"^\+[1-9]\d{7,14}$")


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _base_url(request: Request) -> str:
    if settings.public_base_url.strip():
        return settings.public_base_url.strip().rstrip("/")
    return str(request.base_url).rstrip("/")


def _static_url(request: Request, rel_path: str) -> str:
    clean = rel_path.lstrip("/").replace("\\", "/")
    return f"{_base_url(request)}/static/{clean}"


def _iso(dt: datetime | None) -> str | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _serialize_scene(request: Request, sc: Scene, fc: SiteForecast | None = None) -> dict:
    out = {
        "scene_id": sc.scene_id,
        "site_id": sc.site_id,
        "index": sc.index,
        "acquired_at": _iso(sc.acquired_at),
        "split": sc.split,
        "split_badge": sc.split.upper(),
        "badge": "REPLAY",
        "simulated": False,
        "width": sc.width,
        "height": sc.height,
        "water_pct": sc.water_pct,
        "label_water_pct": sc.label_water_pct,
        "valid_pct": sc.valid_pct,
        "rain_mm_7d": sc.rain_mm_7d,
        "risk_score": sc.risk_score,
        "risk_level": sc.risk_level,
        "preview_url": _static_url(request, sc.preview),
        "mask_url": _static_url(request, sc.mask),
        "label_url": _static_url(request, sc.label),
        "preview": sc.preview,
        "mask": sc.mask,
        "label": sc.label,
        "forecast": None,
    }
    if fc is not None:
        out["forecast"] = {
            "after_scene_id": fc.after_scene_id,
            "horizon_days": fc.horizon_days,
            "pred_pct": fc.pred_pct,
            "lower_pct": fc.lower_pct,
            "upper_pct": fc.upper_pct,
            "method": fc.method,
        }
    return out


def _serialize_site(request: Request, region: DBRegion, latest: Scene | None = None) -> dict:
    return {
        "site_id": region.site_id,
        "name": region.name,
        "country": region.country,
        "bounds": [region.west, region.south, region.east, region.north],
        "centroid": [region.centroid_lat, region.centroid_lon],
        "n_scenes": region.n_scenes,
        "risk_params": {
            "baseline_pct": region.baseline_pct,
            "scale_pct": region.scale_pct,
            "weights": {
                "extent": region.w_extent,
                "trend": region.w_trend,
                "rain": region.w_rain,
            },
            "trend_scale_pct": region.trend_scale_pct,
            "rain_scale_mm": region.rain_scale_mm,
        },
        "thresholds": {
            "watch": region.watch,
            "warning": region.warning,
            "danger": region.danger,
            "edited": region.thresholds_edited,
        },
        "latest_scene": _serialize_scene(request, latest) if latest else None,
    }


def _serialize_subscriber(sub: Subscriber) -> dict:
    return {
        "id": sub.id,
        "name": sub.name,
        "phone": sub.phone,
        "language": sub.language,
        "preferred_channel": sub.preferred_channel,
        "has_callmebot_apikey": bool(sub.callmebot_apikey),
        "site_id": sub.site_id,
        "consent_at": _iso(sub.consent_at),
        "active": sub.active,
        "created_at": _iso(sub.created_at),
    }


def _serialize_delivery(d: AlertDelivery) -> dict:
    return {
        "id": d.id,
        "alert_id": d.alert_id,
        "subscriber_id": d.subscriber_id,
        "channel": d.channel,
        "status": d.status,
        "provider_message_id": d.provider_message_id,
        "error_text": d.error_text,
        "created_at": _iso(d.created_at),
        "updated_at": _iso(d.updated_at),
    }


def _serialize_alert(a: SiteAlert, deliveries: list[AlertDelivery]) -> dict:
    return {
        "id": a.id,
        "site_id": a.site_id,
        "scene_id": a.scene_id,
        "level": a.level,
        "risk_score": a.risk_score,
        "simulated": a.simulated,
        "badge": "SIMULATED" if a.simulated else "REPLAY",
        "dry_run": a.dry_run,
        "message": a.message,
        "created_at": _iso(a.created_at),
        "deliveries": [_serialize_delivery(d) for d in deliveries],
    }


# ---------------------------------------------------------------------------
# Request schemas
# ---------------------------------------------------------------------------


class ThresholdsPatch(BaseModel):
    watch: float = Field(..., ge=0.0, le=100.0)
    warning: float = Field(..., ge=0.0, le=100.0)
    danger: float = Field(..., ge=0.0, le=100.0)


class StormSimRequest(BaseModel):
    site_id: str = Field(..., min_length=1, max_length=64)
    rain_mm_per_hour: float = Field(..., ge=0.0, le=200.0)
    hours: int = Field(..., ge=1, le=72)
    step_hours: int = Field(default=3, ge=1, le=6)
    from_scene_id: str | None = None


class SubscriberCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    phone: str = Field(..., min_length=8, max_length=20)
    language: Literal["en", "ur"] = "en"
    preferred_channel: Literal["preview", "whatsapp_callmebot"] = "preview"
    callmebot_apikey: str | None = Field(default=None, max_length=64)
    site_id: str | None = Field(default=None, max_length=64)
    consent: bool = Field(..., description="Explicit opt-in consent is required")

    @field_validator("phone")
    @classmethod
    def check_e164(cls, v: str) -> str:
        cleaned = v.strip()
        if not E164_RE.match(cleaned):
            raise ValueError("phone must be in E.164 format, e.g. +923001234567")
        return cleaned


class AlertDispatchRequest(BaseModel):
    site_id: str = Field(..., min_length=1, max_length=64)
    scene_id: str | None = None
    simulated: bool = False
    dry_run: bool = True
    override_risk_score: float | None = Field(default=None, ge=0.0, le=100.0)
    override_extent_pct: float | None = Field(default=None, ge=0.0, le=100.0)


# ---------------------------------------------------------------------------
# Endpoints (contract section 5.7)
# ---------------------------------------------------------------------------


@router.get("/health")
def api_health(db: Session = Depends(get_db)) -> dict:
    read_log = get_meta(db, "read_log") or {}
    return {
        "status": "ok",
        "mock": bool(read_log.get("mock", False)),
        "sites": db.query(DBRegion).count(),
        "scenes": db.query(Scene).count(),
        "export_dir": str(Path(settings.export_dir).resolve()),
    }


@router.get("/sites")
def list_sites(request: Request, db: Session = Depends(get_db)) -> dict:
    regions = db.scalars(select(DBRegion).order_by(DBRegion.site_id)).all()
    items = []
    for region in regions:
        latest = db.scalar(
            select(Scene)
            .where(Scene.site_id == region.site_id)
            .order_by(desc(Scene.acquired_at))
            .limit(1)
        )
        items.append(_serialize_site(request, region, latest))
    read_log = get_meta(db, "read_log") or {}
    return {
        "mock": bool(read_log.get("mock", False)),
        "count": len(items),
        "sites": items,
    }


@router.get("/sites/{site_id}")
def get_site(site_id: str, request: Request, db: Session = Depends(get_db)) -> dict:
    region = db.scalar(select(DBRegion).where(DBRegion.site_id == site_id))
    if region is None:
        raise HTTPException(status_code=404, detail=f"Site '{site_id}' not found")
    latest = db.scalar(
        select(Scene)
        .where(Scene.site_id == region.site_id)
        .order_by(desc(Scene.acquired_at))
        .limit(1)
    )
    return _serialize_site(request, region, latest)


@router.patch("/sites/{site_id}/thresholds")
def patch_thresholds(
    site_id: str,
    body: ThresholdsPatch,
    request: Request,
    x_admin_key: str | None = Header(default=None),
    db: Session = Depends(get_db),
) -> dict:
    if x_admin_key != settings.admin_key:
        raise HTTPException(status_code=401, detail="Invalid or missing X-Admin-Key header")
    if not (body.watch < body.warning < body.danger):
        raise HTTPException(
            status_code=422,
            detail="Thresholds must strictly increase: watch < warning < danger",
        )
    region = db.scalar(select(DBRegion).where(DBRegion.site_id == site_id))
    if region is None:
        raise HTTPException(status_code=404, detail=f"Site '{site_id}' not found")
    region.watch = body.watch
    region.warning = body.warning
    region.danger = body.danger
    region.thresholds_edited = True
    recompute_site_risk(db, region)
    db.commit()
    db.refresh(region)
    latest = db.scalar(
        select(Scene)
        .where(Scene.site_id == region.site_id)
        .order_by(desc(Scene.acquired_at))
        .limit(1)
    )
    return _serialize_site(request, region, latest)


@router.get("/sites/{site_id}/timeline")
def get_site_timeline(site_id: str, request: Request, db: Session = Depends(get_db)) -> dict:
    region = db.scalar(select(DBRegion).where(DBRegion.site_id == site_id))
    if region is None:
        raise HTTPException(status_code=404, detail=f"Site '{site_id}' not found")
    scenes = db.scalars(
        select(Scene).where(Scene.site_id == site_id).order_by(Scene.acquired_at)
    ).all()
    fcs = {
        f.after_scene_id: f
        for f in db.scalars(select(SiteForecast).where(SiteForecast.site_id == site_id)).all()
    }
    read_log = get_meta(db, "read_log") or {}
    return {
        "site": _serialize_site(request, region, scenes[-1] if scenes else None),
        "badge": "REPLAY",
        "mock": bool(read_log.get("mock", False)),
        "count": len(scenes),
        "scenes": [_serialize_scene(request, sc, fcs.get(sc.scene_id)) for sc in scenes],
    }


@router.get("/scenes/{scene_id}")
def get_scene(scene_id: str, request: Request, db: Session = Depends(get_db)) -> dict:
    sc = db.scalar(select(Scene).where(Scene.scene_id == scene_id))
    if sc is None:
        raise HTTPException(status_code=404, detail=f"Scene '{scene_id}' not found")
    fc = db.scalar(select(SiteForecast).where(SiteForecast.after_scene_id == scene_id))
    return _serialize_scene(request, sc, fc)


@router.get("/risk/config")
def get_risk_config(db: Session = Depends(get_db)) -> dict:
    cfg = get_meta(db, "risk_config")
    if cfg is None:
        raise HTTPException(status_code=404, detail="risk_config not seeded yet; run scripts/seed_db.py")
    return cfg


@router.get("/metrics")
def get_metrics(db: Session = Depends(get_db)) -> dict:
    m = get_meta(db, "metrics")
    if m is None:
        raise HTTPException(status_code=404, detail="metrics not seeded yet; run scripts/seed_db.py")
    return m


@router.post("/simulate/storm")
def post_simulate_storm(body: StormSimRequest, db: Session = Depends(get_db)) -> dict:
    try:
        validate_storm(body.rain_mm_per_hour, body.hours, body.step_hours)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    region = db.scalar(select(DBRegion).where(DBRegion.site_id == body.site_id))
    if region is None:
        raise HTTPException(status_code=404, detail=f"Site '{body.site_id}' not found")

    if body.from_scene_id:
        scene = db.scalar(
            select(Scene).where(
                Scene.scene_id == body.from_scene_id,
                Scene.site_id == body.site_id,
            )
        )
        if scene is None:
            raise HTTPException(
                status_code=404,
                detail=f"Scene '{body.from_scene_id}' not found for site '{body.site_id}'",
            )
    else:
        scene = db.scalar(
            select(Scene)
            .where(Scene.site_id == body.site_id)
            .order_by(desc(Scene.acquired_at))
            .limit(1)
        )
        if scene is None:
            raise HTTPException(status_code=404, detail=f"No scenes seeded for site '{body.site_id}'")

    risk_cfg = get_meta(db, "risk_config")
    if risk_cfg is None:
        raise HTTPException(status_code=500, detail="risk_config missing from database")

    site_cfg, base_cfg, levels = region_risk_cfg(region)
    full_cfg = {**base_cfg, "levels": levels, "storm": risk_cfg["storm"]}
    steps = simulate_storm(
        start_extent=scene.water_pct,
        start_rain_mm=scene.rain_mm_7d,
        rain_mm_per_hour=body.rain_mm_per_hour,
        hours=body.hours,
        step_hours=body.step_hours,
        site_cfg=site_cfg,
        cfg=full_cfg,
        levels=levels,
    )
    return {
        "site_id": region.site_id,
        "from_scene_id": scene.scene_id,
        "start_extent_pct": scene.water_pct,
        "start_rain_mm": scene.rain_mm_7d,
        "rain_mm_per_hour": body.rain_mm_per_hour,
        "hours": body.hours,
        "step_hours": body.step_hours,
        "simulated": True,
        "badge": "SIMULATED",
        "steps": steps,
    }


@router.get("/subscribers")
def list_subscribers(active_only: bool = True, db: Session = Depends(get_db)) -> dict:
    q = select(Subscriber).order_by(desc(Subscriber.created_at))
    if active_only:
        q = q.where(Subscriber.active.is_(True))
    rows = db.scalars(q).all()
    return {"count": len(rows), "subscribers": [_serialize_subscriber(s) for s in rows]}


@router.post("/subscribers", status_code=201)
def create_subscriber(body: SubscriberCreate, db: Session = Depends(get_db)) -> dict:
    if not body.consent:
        raise HTTPException(status_code=422, detail="Explicit opt-in consent (consent=true) is required")
    if body.site_id is not None:
        exists = db.scalar(select(DBRegion).where(DBRegion.site_id == body.site_id))
        if exists is None:
            raise HTTPException(status_code=404, detail=f"Site '{body.site_id}' not found")
    sub = Subscriber(
        name=body.name.strip(),
        phone=body.phone,
        language=body.language,
        preferred_channel=body.preferred_channel,
        callmebot_apikey=body.callmebot_apikey.strip() if body.callmebot_apikey else None,
        site_id=body.site_id,
        consent_at=datetime.now(timezone.utc),
        active=True,
    )
    db.add(sub)
    db.commit()
    db.refresh(sub)
    return _serialize_subscriber(sub)


@router.delete("/subscribers/{subscriber_id}")
def delete_subscriber(subscriber_id: int, db: Session = Depends(get_db)) -> dict:
    sub = db.get(Subscriber, subscriber_id)
    if sub is None:
        raise HTTPException(status_code=404, detail=f"Subscriber {subscriber_id} not found")
    sub.active = False
    db.commit()
    db.refresh(sub)
    return _serialize_subscriber(sub)


@router.post("/alerts/dispatch")
def post_dispatch_alert(
    body: AlertDispatchRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
) -> dict:
    region = db.scalar(select(DBRegion).where(DBRegion.site_id == body.site_id))
    if region is None:
        raise HTTPException(status_code=404, detail=f"Site '{body.site_id}' not found")

    scene = None
    if body.scene_id:
        scene = db.scalar(
            select(Scene).where(Scene.scene_id == body.scene_id, Scene.site_id == body.site_id)
        )
        if scene is None:
            raise HTTPException(
                status_code=404,
                detail=f"Scene '{body.scene_id}' not found for site '{body.site_id}'",
            )
    else:
        scene = db.scalar(
            select(Scene)
            .where(Scene.site_id == body.site_id)
            .order_by(desc(Scene.acquired_at))
            .limit(1)
        )

    score = body.override_risk_score if body.override_risk_score is not None else (scene.risk_score if scene else 0.0)
    _, _, levels = region_risk_cfg(region)
    level = risk_level(score, levels)

    alert, deliveries, to_send = alert_dispatch.dispatch(
        db=db,
        region=region,
        scene=scene,
        level=level,
        score=score,
        simulated=body.simulated,
        dry_run=body.dry_run,
        extent=body.override_extent_pct,
    )
    if to_send:
        background_tasks.add_task(alert_dispatch.send_pending, to_send)
    return _serialize_alert(alert, deliveries)


@router.get("/alerts")
def list_alerts(site_id: str | None = None, limit: int = 50, db: Session = Depends(get_db)) -> dict:
    q = select(SiteAlert).order_by(desc(SiteAlert.created_at)).limit(min(max(limit, 1), 200))
    if site_id:
        q = q.where(SiteAlert.site_id == site_id)
    alerts = db.scalars(q).all()
    if not alerts:
        return {"count": 0, "alerts": []}
    ids = [a.id for a in alerts]
    all_deliv = db.scalars(
        select(AlertDelivery).where(AlertDelivery.alert_id.in_(ids)).order_by(AlertDelivery.id)
    ).all()
    by_alert: dict[int, list[AlertDelivery]] = {i: [] for i in ids}
    for d in all_deliv:
        by_alert[d.alert_id].append(d)
    return {
        "count": len(alerts),
        "alerts": [_serialize_alert(a, by_alert[a.id]) for a in alerts],
    }
