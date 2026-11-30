"""Alert dispatch: WhatsApp via CallMeBot, or on-screen preview.

Replaces the Twilio path (Twilio does not work in this region).
- Every dispatch writes one site_alerts row and one alert_deliveries row per
  matching active subscriber.
- dry_run (default, ALERT_DRY_RUN=true) never contacts a provider: deliveries stay
  "queued" with error_text "dry_run: not sent", and the API returns the message
  text so the UI can show an on-screen preview instead.
- Real sends happen in a FastAPI background task and update the delivery row to
  "accepted" or "failed". A network failure never raises into the request.
"""

from __future__ import annotations

from datetime import datetime, timezone

import httpx
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from config import settings
from database import SessionLocal
from models.tables import AlertDelivery, DBRegion, Scene, SiteAlert, Subscriber

LEVEL_ORDER = {"normal": 0, "watch": 1, "warning": 2, "danger": 3}
LEVEL_UR = {"normal": "معمول", "watch": "نگرانی", "warning": "انتباہ", "danger": "خطرہ"}


def build_message(region: DBRegion, level: str, score: float, extent: float | None,
                  when: datetime | None, simulated: bool, language: str = "en") -> str:
    tag = "SIMULATED" if simulated else "REPLAY"
    date = when.strftime("%Y-%m-%d") if when else "n/a"
    ext = f"{extent:.1f}%" if extent is not None else "n/a"
    if language == "ur":
        return (f"[{tag}] اسمارٹ ریور آئی: {region.name} — سطح: {LEVEL_UR.get(level, level)} "
                f"(خطرہ اسکور {score:.0f}/100). پانی کا پھیلاؤ {ext} (سیٹلائٹ پاس {date})۔ "
                f"یہ حقیقی وقت کی پیمائش نہیں ہے۔ مقامی حکام کی ہدایات پر عمل کریں۔")
    return (f"[{tag}] Smart River Eye: {region.name} — level {level.upper()} "
            f"(risk {score:.0f}/100). Water extent {ext} of valid area (satellite pass {date}). "
            f"Not a real-time measurement. Follow local authority guidance.")


def _send_callmebot(phone: str, apikey: str, text: str) -> tuple[str, str | None, str | None]:
    try:
        r = httpx.get(settings.callmebot_url, params={"phone": phone, "text": text, "apikey": apikey},
                      timeout=settings.alert_http_timeout_s)
        body = r.text[:300]
        if r.status_code < 300 and "error" not in body.lower():
            return "accepted", None, None
        return "failed", None, f"HTTP {r.status_code}: {body}"
    except httpx.HTTPError as exc:
        return "failed", None, f"network: {exc}"[:300]


def send_pending(delivery_ids: list[int]) -> None:
    """Background task. Opens its own session; never raises."""
    db = SessionLocal()
    try:
        for did in delivery_ids:
            d = db.get(AlertDelivery, did)
            if d is None or d.status != "queued":
                continue
            sub = db.get(Subscriber, d.subscriber_id)
            alert = db.get(SiteAlert, d.alert_id)
            region = db.scalar(select(DBRegion).where(DBRegion.site_id == alert.site_id))
            scene = db.scalar(select(Scene).where(Scene.scene_id == alert.scene_id)) if alert.scene_id else None
            text = build_message(region, alert.level, alert.risk_score, scene.water_pct if scene else None,
                                 scene.acquired_at if scene else None, alert.simulated, sub.language)
            d.status, d.provider_message_id, d.error_text = _send_callmebot(sub.phone, sub.callmebot_apikey or "", text)
            d.updated_at = datetime.now(timezone.utc)
            db.commit()
    except Exception as exc:  # demo must never crash on delivery problems
        db.rollback()
        print(f"[alerts] background send error: {exc}")
    finally:
        db.close()


def dispatch(db: Session, region: DBRegion, scene: Scene | None, level: str, score: float,
             simulated: bool, dry_run: bool, extent: float | None = None) -> tuple[SiteAlert, list[AlertDelivery], list[int]]:
    """Create alert + delivery rows. Returns (alert, deliveries, ids_to_send_in_background)."""
    effective_dry = dry_run or settings.alert_dry_run
    when = scene.acquired_at if scene else None
    ext = extent if extent is not None else (scene.water_pct if scene else None)
    alert = SiteAlert(site_id=region.site_id, scene_id=scene.scene_id if scene else None, level=level,
                      risk_score=score, simulated=simulated, dry_run=effective_dry,
                      message=build_message(region, level, score, ext, when, simulated, "en"))
    db.add(alert)
    db.flush()

    subs = db.scalars(select(Subscriber).where(Subscriber.active.is_(True),
                                               or_(Subscriber.site_id.is_(None), Subscriber.site_id == region.site_id))).all()
    deliveries, to_send = [], []
    for sub in subs:
        can_send = sub.preferred_channel == "whatsapp_callmebot" and bool(sub.callmebot_apikey)
        d = AlertDelivery(alert_id=alert.id, subscriber_id=sub.id,
                          channel=sub.preferred_channel if can_send else "preview", status="queued")
        if effective_dry:
            d.error_text = "dry_run: not sent"
        elif not can_send:
            d.error_text = "preview only: subscriber has no CallMeBot API key"
        db.add(d)
        deliveries.append(d)
    db.commit()
    for d in deliveries:
        db.refresh(d)
        if not effective_dry and d.channel == "whatsapp_callmebot":
            to_send.append(d.id)
    db.refresh(alert)
    return alert, deliveries, to_send
