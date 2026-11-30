"""Threshold plus upper-bound alerts, then local dispatch."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from models.tables import Alert, Forecast, PushSubscription, Reading, User
from services.notifier import send_email, send_sms, send_web_push

THRESHOLDS = (("severe", 30.0), ("warning", 15.0), ("watch", 5.0))


def severity_for(extent: float, upper: float) -> str | None:
    level = max(extent, upper)
    for name, cutoff in THRESHOLDS:
        if level >= cutoff:
            return name
    return None


def check_alerts(db: Session) -> list[Alert]:
    reading = db.scalar(select(Reading).order_by(Reading.timestamp.desc()))
    if reading is None:
        return []
    forecast = db.scalar(select(Forecast).order_by(Forecast.created_at.desc()))
    upper = forecast.upper_bound if forecast else reading.flood_extent_percentage
    mean = forecast.flood_extent_percentage if forecast else reading.flood_extent_percentage
    severity = severity_for(reading.flood_extent_percentage, upper)
    if severity is None:
        return []
    message = (
        f"Smart River Eye {severity}: flood extent is {reading.flood_extent_percentage:.1f}% of valid pixels. "
        f"Forecast mean {mean:.1f}%, upper bound {upper:.1f}%. "
        "Move away from low ground and follow NDMA and local authority guidance. "
        "This is a complement to official Flood Forecasting Division warnings, not a replacement."
    )
    created: list[Alert] = []
    users = list(db.scalars(select(User).where(User.subscribed.is_(True))).all())
    if not users:
        result = send_sms("", message)
        created.append(_log(db, severity, message, "sms", result["status"], "no-subscriber"))
    for user in users:
        if user.phone:
            result = send_sms(user.phone, message)
            created.append(_log(db, severity, message, "sms", result["status"], user.phone))
        if user.email:
            result = send_email(user.email, message)
            created.append(_log(db, severity, message, "email", result["status"], user.email))
    for sub in db.scalars(select(PushSubscription)).all():
        result = send_web_push(
            {"endpoint": sub.endpoint, "p256dh": sub.p256dh, "auth": sub.auth},
            message,
        )
        created.append(_log(db, severity, message, "web_push", result["status"], sub.endpoint[:80]))
    db.commit()
    return created


def send_test(db: Session, phone: str) -> Alert:
    message = "Smart River Eye test alert. No action needed. This channel is the local messaging gateway."
    result = send_sms(phone, message)
    alert = _log(db, "watch", message, "sms", result["status"], phone)
    db.commit()
    db.refresh(alert)
    return alert


def _log(db: Session, severity: str, message: str, channel: str, delivery: str, recipient: str) -> Alert:
    alert = Alert(
        severity=severity,
        message=message,
        status="open",
        channel=channel,
        delivery_status=delivery,
        recipient=recipient,
    )
    db.add(alert)
    return alert
