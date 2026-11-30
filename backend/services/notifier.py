"""Local Pakistani bulk SMS, Resend email, and Web Push.

SMS goes only to the configured local gateway. This module does not call an
international SMS provider.
"""

from __future__ import annotations

import json
from urllib.parse import urlencode

import httpx

from config import settings


def send_sms(phone: str, message: str) -> dict:
    if not settings.sms_gateway_url:
        return {"status": "dry_run", "detail": "SMS_GATEWAY_URL is empty; message logged only"}
    params = {
        "api_key": settings.sms_gateway_api_key,
        "sender": settings.sms_sender_id,
        "mobile": phone,
        "message": message,
    }
    try:
        response = httpx.post(settings.sms_gateway_url, data=params, timeout=20.0)
        ok = response.status_code < 300
        return {"status": "sent" if ok else "failed", "detail": response.text[:300]}
    except httpx.HTTPError as exc:
        return {"status": "failed", "detail": str(exc)}


def send_email(email: str, message: str) -> dict:
    if not settings.resend_api_key or not settings.alert_from_email or not email:
        return {"status": "dry_run", "detail": "email channel not configured"}
    try:
        response = httpx.post(
            "https://api.resend.com/emails",
            headers={"Authorization": f"Bearer {settings.resend_api_key}"},
            json={
                "from": settings.alert_from_email,
                "to": [email],
                "subject": "Smart River Eye flood extent alert",
                "text": message,
            },
            timeout=20.0,
        )
        ok = response.status_code < 300
        return {"status": "sent" if ok else "failed", "detail": response.text[:300]}
    except httpx.HTTPError as exc:
        return {"status": "failed", "detail": str(exc)}


def send_web_push(subscription: dict, message: str) -> dict:
    if not settings.vapid_private_key:
        return {"status": "dry_run", "detail": "VAPID keys not configured"}
    try:
        from pywebpush import webpush
    except ImportError:
        return {"status": "failed", "detail": "pywebpush is not installed"}
    try:
        webpush(
            subscription_info={
                "endpoint": subscription["endpoint"],
                "keys": {"p256dh": subscription.get("p256dh", ""), "auth": subscription.get("auth", "")},
            },
            data=json.dumps({"title": "Smart River Eye", "body": message}),
            vapid_private_key=settings.vapid_private_key,
            vapid_claims={"sub": settings.vapid_subject},
        )
        return {"status": "sent", "detail": "ok"}
    except Exception as exc:  # delivery errors are logged, not raised
        return {"status": "failed", "detail": str(exc)[:300]}


def gateway_query_preview(phone: str, message: str) -> str:
    """Document the local gateway request shape without sending it."""
    return settings.sms_gateway_url + "?" + urlencode({"sender": settings.sms_sender_id, "mobile": phone, "message": message})
