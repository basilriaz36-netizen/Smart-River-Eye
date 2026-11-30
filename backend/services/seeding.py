"""Load an sre_export into the database. Idempotent: re-running updates rows in place.

Risk for every scene is computed with services.risk using the previous scene of
the same site as previous_extent (null for the first pass).
Thresholds edited by an admin (DBRegion.thresholds_edited) are never overwritten.
"""

from __future__ import annotations

import json
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from models.tables import DBRegion, ExportMeta, Scene, SiteForecast
from services.export_adapter import Export
from services.risk import risk_level, risk_score


def region_risk_cfg(region: DBRegion) -> tuple[dict, dict, dict]:
    """Return (site_cfg, cfg, levels) in the shape risk.py expects."""
    site_cfg = {"baseline_pct": region.baseline_pct, "scale_pct": region.scale_pct}
    cfg = {"weights": {"extent": region.w_extent, "trend": region.w_trend, "rain": region.w_rain},
           "trend_scale_pct": region.trend_scale_pct, "rain_scale_mm": region.rain_scale_mm}
    levels = {"watch": region.watch, "warning": region.warning, "danger": region.danger}
    return site_cfg, cfg, levels


def _parse_ts(s: str) -> datetime:
    return datetime.fromisoformat(s.replace("Z", "+00:00"))


def recompute_site_risk(db: Session, region: DBRegion) -> None:
    site_cfg, cfg, levels = region_risk_cfg(region)
    rows = db.scalars(select(Scene).where(Scene.site_id == region.site_id).order_by(Scene.acquired_at)).all()
    prev = None
    for row in rows:
        row.risk_score = risk_score(row.water_pct, prev, row.rain_mm_7d, site_cfg, cfg)
        row.risk_level = risk_level(row.risk_score, levels)
        prev = row.water_pct


def seed(db: Session, exp: Export) -> dict:
    rc = exp.risk_config
    for key, value in (("risk_config", rc), ("metrics", exp.metrics), ("read_log", exp.read_log)):
        meta = db.get(ExportMeta, key) or ExportMeta(key=key)
        meta.value = json.dumps(value)
        db.add(meta)

    for s in exp.sites:
        region = db.scalar(select(DBRegion).where(DBRegion.site_id == s["site_id"])) or DBRegion(site_id=s["site_id"])
        w, so, e, n = s["bounds"]
        region.name, region.country = s["name"], s["country"]
        region.west, region.south, region.east, region.north = w, so, e, n
        region.centroid_lat, region.centroid_lon = s["centroid"]
        region.n_scenes = s["n_scenes"]
        region.baseline_pct = rc["sites"][s["site_id"]]["baseline_pct"]
        region.scale_pct = rc["sites"][s["site_id"]]["scale_pct"]
        region.w_extent, region.w_trend, region.w_rain = rc["weights"]["extent"], rc["weights"]["trend"], rc["weights"]["rain"]
        region.trend_scale_pct, region.rain_scale_mm = rc["trend_scale_pct"], rc["rain_scale_mm"]
        if not region.thresholds_edited:
            region.watch, region.warning, region.danger = rc["levels"]["watch"], rc["levels"]["warning"], rc["levels"]["danger"]
        db.add(region)
    db.flush()

    existing = {r.scene_id: r for r in db.scalars(select(Scene)).all()}
    for sc in exp.scenes:
        row = existing.get(sc["scene_id"]) or Scene(scene_id=sc["scene_id"], risk_score=0.0, risk_level="normal")
        row.site_id, row.index, row.split = sc["site_id"], sc["index"], sc["split"]
        row.acquired_at = _parse_ts(sc["acquired_at"])
        row.width, row.height = sc["width"], sc["height"]
        row.water_pct, row.label_water_pct, row.valid_pct = sc["water_pct"], sc["label_water_pct"], sc["valid_pct"]
        row.rain_mm_7d = sc["rain_mm_7d"]
        row.preview, row.mask, row.label = sc["preview"], sc["mask"], sc["label"]
        db.add(row)

    existing_fc = {f.after_scene_id: f for f in db.scalars(select(SiteForecast)).all()}
    for f in exp.forecasts:
        row = existing_fc.get(f["after_scene_id"]) or SiteForecast(after_scene_id=f["after_scene_id"])
        for k in ("site_id", "horizon_days", "pred_pct", "lower_pct", "upper_pct", "method"):
            setattr(row, k, f[k])
        db.add(row)
    db.flush()

    for region in db.scalars(select(DBRegion)).all():
        recompute_site_risk(db, region)
    db.commit()
    return {
        "regions": db.query(DBRegion).count(),
        "scenes": db.query(Scene).count(),
        "forecasts": db.query(SiteForecast).count(),
        "meta": db.query(ExportMeta).count(),
    }


def get_meta(db: Session, key: str) -> dict | None:
    row = db.get(ExportMeta, key)
    return json.loads(row.value) if row else None
