"""Regional WhatsApp alert module (docs/03_WhatsApp_Alerts_Setup_and_Masterprompt.md).

Twilio is intentionally NOT used or imported anywhere in this project because
Twilio WhatsApp/SMS delivery fails in Pakistan. Instead, every recipient goes
through a deterministic 3-step fallback chain that NEVER raises into the caller:

  1. meta_whatsapp  — Meta WhatsApp Cloud API test number
  2. callmebot      — CallMeBot WhatsApp API
  3. log_preview    — On-screen log preview fallback (always accepted)

Honest delivery statuses ONLY: "queued", "accepted", "failed" (never "delivered").
"""

from __future__ import annotations

import re
from datetime import datetime, timedelta, timezone
from typing import Any

import httpx
from sqlalchemy import desc, or_, select
from sqlalchemy.orm import Session

from config import settings
from models.tables import AlertDelivery, DBRegion, Scene, SiteAlert, Subscriber

VALID_DELIVERY_STATUSES = ("queued", "accepted", "failed")
LEVEL_ORDER = {"normal": 0, "watch": 1, "warning": 2, "danger": 3}
LEVEL_UR = {
    "normal": "معمول",
    "watch": "نگرانی",
    "warning": "انتباہ",
    "danger": "شدید خطرہ",
}

# Known Meta WhatsApp Cloud API error codes -> actionable presenter message
META_ERROR_MAP: dict[int, str] = {
    190: "Access token expired or invalid. Generate a fresh WHATSAPP_TOKEN in Meta Developer Console.",
    131030: "Recipient phone is not in Meta's test-number allowed list. Add and verify it via OTP under WhatsApp -> API Setup -> 'To'.",
    131047: "Outside 24-hour customer care window. Send 'hi' from the recipient's WhatsApp to the Meta test number, or set WHATSAPP_USE_TEMPLATE=true.",
    131026: "Message undeliverable (recipient may not have WhatsApp, blocked the number, or is outside the 24h window).",
    131056: "Pair rate limit reached for this recipient phone. Wait ~60 seconds before sending again.",
    130429: "Meta Cloud API rate limit exceeded. Wait briefly and retry.",
    80007: "Meta Cloud API rate limit exceeded. Wait briefly and retry.",
    4: "Meta application rate limit reached. Wait briefly and retry.",
    100: "Invalid Graph API parameter. Check WHATSAPP_PHONE_NUMBER_ID and recipient E.164 phone format.",
    131009: "Invalid message parameter value rejected by Meta Cloud API.",
    132000: "Template parameter count mismatch. Check WHATSAPP_TEMPLATE_NAME.",
    132001: "Template name or language does not exist. Check WHATSAPP_TEMPLATE_NAME and WHATSAPP_TEMPLATE_LANG.",
    368: "Meta account temporarily restricted by policy check.",
    131031: "Meta business account locked or restricted.",
}

_STRIP_CHARS_RE = re.compile(r"[\s\-\.\(\)]+")
_E164_GENERIC_RE = re.compile(r"^\+[1-9]\d{7,14}$")
_PK_MOBILE_E164_RE = re.compile(r"^\+923\d{9}$")


# ---------------------------------------------------------------------------
# Pakistani phone normalisation & allowlist
# ---------------------------------------------------------------------------


def normalize_pk_phone(raw: str) -> str:
    """Normalise Pakistani mobile numbers to +923XXXXXXXXX (and validate E.164).

    Accepted Pakistani inputs:
      - 03001234567 / 0300-1234567 / 0300 1234567 -> +923001234567
      - 923001234567                              -> +923001234567
      - 00923001234567                            -> +923001234567
      - 3001234567                                -> +923001234567
      - +9203001234567                            -> +923001234567
      - +923001234567                             -> +923001234567

    Non-Pakistani numbers already prefixed with '+' (or '00') are preserved if
    they satisfy strict ITU-T E.164 (+[1-9]\\d{7,14}).
    """
    if not raw or not raw.strip():
        raise ValueError("Phone number cannot be empty")

    cleaned = _STRIP_CHARS_RE.sub("", raw.strip())
    if cleaned.startswith("00"):
        cleaned = "+" + cleaned[2:]

    if cleaned.startswith("+920") and len(cleaned) == 14:
        cleaned = "+92" + cleaned[4:]
    elif cleaned.startswith("03") and len(cleaned) == 11 and cleaned.isdigit():
        cleaned = "+92" + cleaned[1:]
    elif cleaned.startswith("923") and len(cleaned) == 12 and cleaned.isdigit():
        cleaned = "+" + cleaned
    elif cleaned.startswith("3") and len(cleaned) == 10 and cleaned.isdigit():
        cleaned = "+92" + cleaned

    if cleaned.startswith("+92"):
        if not _PK_MOBILE_E164_RE.match(cleaned):
            raise ValueError(
                f"Invalid Pakistani mobile number '{raw}'; expected +923XXXXXXXXX (e.g. 03001234567 or +923001234567)"
            )
        return cleaned

    if not _E164_GENERIC_RE.match(cleaned):
        raise ValueError(
            f"Invalid phone number '{raw}'; provide a Pakistani mobile (03XX-XXXXXXX) or E.164 (+country...)"
        )
    return cleaned


def parse_allowed_phones(raw_csv: str | None = None) -> set[str]:
    source = settings.demo_allowed_phones if raw_csv is None else raw_csv
    allowed: set[str] = set()
    for token in (source or "").split(","):
        token = token.strip()
        if not token:
            continue
        try:
            allowed.add(normalize_pk_phone(token))
        except ValueError:
            continue
    return allowed


def is_phone_allowed(phone_e164: str, raw_csv: str | None = None) -> bool:
    """If DEMO_ALLOWED_PHONES is configured, only listed numbers may hit external APIs."""
    allowed = parse_allowed_phones(raw_csv)
    if not allowed:
        return True
    return normalize_pk_phone(phone_e164) in allowed


# ---------------------------------------------------------------------------
# Bilingual message templates (English & Urdu)
# ---------------------------------------------------------------------------


def build_message(
    region: DBRegion | str,
    level: str,
    score: float,
    extent: float | None,
    when: datetime | None,
    simulated: bool,
    language: str = "en",
    rain_mm: float | None = None,
) -> str:
    region_name = region.name if isinstance(region, DBRegion) else str(region)
    date_str = when.strftime("%Y-%m-%d") if when else "n/a"
    ext_str = f"{extent:.1f}%" if extent is not None else "n/a"

    if language == "ur":
        tag = "SIMULATED | فرضی تخمینہ" if simulated else "REPLAY | سیٹلائٹ ری پلے"
        rain_part = f"، 7 روزہ بارش {rain_mm:.1f} ملی میٹر" if rain_mm is not None else ""
        return (
            f"[{tag}] اسمارٹ ریور آئی — {region_name}\n"
            f"خطرے کی سطح: {LEVEL_UR.get(level, level)} (اسکور {score:.1f}/100)\n"
            f"پانی کا پھیلاؤ: قابلِ پیمائش رقبے کا {ext_str}{rain_part} (پاس تاریخ {date_str})\n"
            f"نوٹ: یہ سیٹلائٹ ری پلے/فرضی ماڈل آؤٹ پٹ ہے، دریا کی براہِ راست پیمائش نہیں۔ "
            f"این ڈی ایم اے / مقامی انتظامیہ کی ہدایات پر عمل کریں۔"
        )

    tag = "SIMULATED" if simulated else "REPLAY"
    rain_part = f", 7d rain {rain_mm:.1f} mm" if rain_mm is not None else ""
    return (
        f"[{tag}] Smart River Eye — {region_name}\n"
        f"Risk level: {level.upper()} (score {score:.1f}/100)\n"
        f"Water extent: {ext_str} of valid land area{rain_part} (satellite pass {date_str})\n"
        f"Note: Historical radar replay / what-if output, NOT a real-time river gauge. "
        f"Follow NDMA / PDMA / local authority guidance."
    )


def build_test_message(
    recipient_name: str = "Presenter",
    site_name: str | None = None,
    language: str = "en",
) -> str:
    if language == "ur":
        site_part = f" ({site_name})" if site_name else ""
        return (
            f"[TEST ALERT | ٹیسٹ الرٹ] اسمارٹ ریور آئی واٹس ایپ تصدیقی پیغام برائے "
            f"{recipient_name}{site_part}۔ کوئی سیلابی ایمرجنسی نہیں — یہ صرف ڈیمو چینل چیک ہے۔"
        )
    site_part = f" ({site_name})" if site_name else ""
    return (
        f"[TEST ALERT] Smart River Eye WhatsApp channel check for {recipient_name}{site_part}. "
        f"No flood emergency — presenter verification message only."
    )


# ---------------------------------------------------------------------------
# Meta Cloud API & CallMeBot low-level senders (never raise)
# ---------------------------------------------------------------------------


def format_meta_error(status_code: int, payload: Any, raw_text: str = "") -> str:
    if isinstance(payload, dict) and isinstance(payload.get("error"), dict):
        err = payload["error"]
        code = err.get("code")
        subcode = err.get("error_subcode")
        raw_msg = err.get("message") or ""
        details = ""
        if isinstance(err.get("error_data"), dict):
            details = err["error_data"].get("details") or ""
        friendly = None
        if isinstance(code, int) and code in META_ERROR_MAP:
            friendly = META_ERROR_MAP[code]
        elif isinstance(subcode, int) and subcode in META_ERROR_MAP:
            friendly = META_ERROR_MAP[subcode]
        extra = details or raw_msg
        if friendly:
            suffix = f" ({extra})" if extra else ""
            return f"Meta error {code}: {friendly}{suffix}"[:450]
        if code is not None:
            return f"Meta error {code}: {extra or 'request rejected by Graph API'}"[:450]
    snippet = (raw_text or "").strip()[:260]
    return f"Meta HTTP {status_code}: {snippet or 'unexpected error'}"


def send_meta_whatsapp(phone_e164: str, text: str) -> tuple[str, str | None, str | None]:
    """Attempt Meta WhatsApp Cloud API. Returns (status, provider_message_id, error_text)."""
    token = (settings.whatsapp_token or "").strip()
    phone_id = (settings.whatsapp_phone_number_id or "").strip()
    if not token or not phone_id:
        return (
            "failed",
            None,
            "Meta WhatsApp credentials absent (WHATSAPP_TOKEN / WHATSAPP_PHONE_NUMBER_ID not configured)",
        )

    base = settings.whatsapp_base_url.rstrip("/")
    ver = settings.whatsapp_api_version.strip("/")
    url = f"{base}/{ver}/{phone_id}/messages"
    to_digits = phone_e164.lstrip("+")

    if settings.whatsapp_use_template:
        body: dict[str, Any] = {
            "messaging_product": "whatsapp",
            "to": to_digits,
            "type": "template",
            "template": {
                "name": settings.whatsapp_template_name,
                "language": {"code": settings.whatsapp_template_lang},
            },
        }
    else:
        body = {
            "messaging_product": "whatsapp",
            "recipient_type": "individual",
            "to": to_digits,
            "type": "text",
            "text": {"preview_url": False, "body": text},
        }

    try:
        resp = httpx.post(
            url,
            headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
            json=body,
            timeout=settings.alert_http_timeout_s,
        )
    except Exception as exc:
        return ("failed", None, f"Meta network error: {exc}"[:400])

    try:
        data = resp.json()
    except ValueError:
        data = None

    if 200 <= resp.status_code < 300 and isinstance(data, dict):
        msgs = data.get("messages")
        msg_id = msgs[0].get("id") if isinstance(msgs, list) and msgs and isinstance(msgs[0], dict) else "meta-accepted"
        # Honest status: "accepted" by Graph API, NEVER "delivered"
        return ("accepted", str(msg_id), None)

    return ("failed", None, format_meta_error(resp.status_code, data, resp.text))


def send_callmebot(phone_e164: str, apikey: str | None, text: str) -> tuple[str, str | None, str | None]:
    """Attempt CallMeBot WhatsApp gateway. Returns (status, provider_message_id, error_text)."""
    effective_key = (apikey or settings.callmebot_api_key or "").strip()
    if not effective_key:
        return (
            "failed",
            None,
            "CallMeBot API key absent (CALLMEBOT_API_KEY and subscriber callmebot_apikey not configured)",
        )

    try:
        resp = httpx.get(
            settings.callmebot_url,
            params={"phone": phone_e164, "text": text, "apikey": effective_key},
            timeout=settings.alert_http_timeout_s,
        )
    except Exception as exc:
        return ("failed", None, f"CallMeBot network error: {exc}"[:400])

    snippet = (resp.text or "").strip()[:280]
    lowered = snippet.lower()
    if 200 <= resp.status_code < 300 and "error" not in lowered and "apikey is invalid" not in lowered:
        return ("accepted", "callmebot-accepted", None)
    return ("failed", None, f"CallMeBot HTTP {resp.status_code}: {snippet or 'rejected'}")


# ---------------------------------------------------------------------------
# Delivery-row helpers & provider chain orchestration
# ---------------------------------------------------------------------------


def _make_delivery(
    db: Session,
    alert_id: int,
    subscriber_id: int,
    channel: str,
) -> AlertDelivery:
    d = AlertDelivery(
        alert_id=alert_id,
        subscriber_id=subscriber_id,
        channel=channel,
        status="queued",
    )
    db.add(d)
    db.flush()
    return d


def _finalize_delivery(
    d: AlertDelivery,
    status: str,
    provider_message_id: str | None = None,
    error_text: str | None = None,
) -> None:
    if status not in VALID_DELIVERY_STATUSES:
        raise ValueError(f"Invalid delivery status {status!r}; allowed={VALID_DELIVERY_STATUSES}")
    d.status = status
    d.provider_message_id = provider_message_id
    d.error_text = error_text
    d.updated_at = datetime.now(timezone.utc)


def _deliver_for_recipient(
    db: Session,
    alert_id: int,
    subscriber_id: int,
    recipient_name: str,
    phone_e164: str,
    language: str,
    preferred_channel: str,
    callmebot_apikey: str | None,
    text: str,
    effective_dry: bool,
) -> tuple[list[AlertDelivery], dict[str, Any] | None]:
    """Run Meta -> CallMeBot -> log_preview chain for one recipient. Never raises."""
    rows: list[AlertDelivery] = []

    # Explicit dry-run or preview-only preference skips external providers cleanly
    if effective_dry or preferred_channel == "preview":
        d = _make_delivery(db, alert_id, subscriber_id, "log_preview")
        note = "dry_run: external providers skipped" if effective_dry else "subscriber preferred_channel=preview"
        _finalize_delivery(d, "accepted", "local-log-preview", note)
        rows.append(d)
        return rows, {
            "subscriber_id": subscriber_id,
            "recipient_name": recipient_name,
            "phone": phone_e164,
            "language": language,
            "channel": "log_preview",
            "reason": "dry_run" if effective_dry else "preview_preferred",
            "message": text,
        }

    # Safety allowlist guard (DEMO_ALLOWED_PHONES)
    if not is_phone_allowed(phone_e164):
        reason = f"Phone {phone_e164} blocked by DEMO_ALLOWED_PHONES safety allowlist"
        for ch in ("meta_whatsapp", "callmebot"):
            d = _make_delivery(db, alert_id, subscriber_id, ch)
            _finalize_delivery(d, "failed", None, reason)
            rows.append(d)
        fb = _make_delivery(db, alert_id, subscriber_id, "log_preview")
        _finalize_delivery(fb, "accepted", "allowlist-log-preview", "Fallback preview: phone outside DEMO_ALLOWED_PHONES")
        rows.append(fb)
        return rows, {
            "subscriber_id": subscriber_id,
            "recipient_name": recipient_name,
            "phone": phone_e164,
            "language": language,
            "channel": "log_preview",
            "reason": "allowlist_blocked",
            "message": text,
        }

    # Step 1: Meta WhatsApp Cloud API (skipped only if subscriber specifically requested callmebot-only)
    if preferred_channel != "callmebot":
        d_meta = _make_delivery(db, alert_id, subscriber_id, "meta_whatsapp")
        st, mid, err = send_meta_whatsapp(phone_e164, text)
        _finalize_delivery(d_meta, st, mid, err)
        rows.append(d_meta)
        if st == "accepted":
            return rows, None

    # Step 2: CallMeBot WhatsApp fallback
    if preferred_channel != "meta_whatsapp":
        d_cmb = _make_delivery(db, alert_id, subscriber_id, "callmebot")
        st, mid, err = send_callmebot(phone_e164, callmebot_apikey, text)
        _finalize_delivery(d_cmb, st, mid, err)
        rows.append(d_cmb)
        if st == "accepted":
            return rows, None

    # Step 3: On-screen log preview fallback (always accepted so the demo never breaks)
    fb = _make_delivery(db, alert_id, subscriber_id, "log_preview")
    _finalize_delivery(
        fb,
        "accepted",
        "fallback-log-preview",
        "On-screen log preview generated after external providers failed",
    )
    rows.append(fb)
    return rows, {
        "subscriber_id": subscriber_id,
        "recipient_name": recipient_name,
        "phone": phone_e164,
        "language": language,
        "channel": "log_preview",
        "reason": "provider_fallback",
        "message": text,
    }


def check_cooldown(db: Session, site_id: str, level: str) -> int:
    """Return remaining cooldown seconds (>0) if a recent non-dry-run alert exists, else 0."""
    minutes = max(0, int(settings.alert_cooldown_minutes))
    if minutes == 0:
        return 0
    now = datetime.now(timezone.utc)
    cutoff = now - timedelta(minutes=minutes)
    recent = db.scalar(
        select(SiteAlert)
        .where(
            SiteAlert.site_id == site_id,
            SiteAlert.level == level,
            SiteAlert.dry_run.is_(False),
            SiteAlert.created_at >= cutoff,
        )
        .order_by(desc(SiteAlert.created_at))
        .limit(1)
    )
    if recent is None:
        return 0
    created = recent.created_at
    if created.tzinfo is None:
        created = created.replace(tzinfo=timezone.utc)
    expires_at = created + timedelta(minutes=minutes)
    return max(0, int((expires_at - now).total_seconds()))


def dispatch(
    db: Session,
    region: DBRegion,
    scene: Scene | None,
    level: str,
    score: float,
    simulated: bool,
    dry_run: bool = False,
    force: bool = False,
    extent: float | None = None,
    subscriber_ids: list[int] | None = None,
) -> dict[str, Any]:
    """Dispatch an alert across matching active subscribers using the 3-step chain.

    Returns a dict with:
      alert: SiteAlert
      deliveries: list[AlertDelivery]
      previews: list[dict]
      cooldown_skipped: bool
      cooldown_remaining_seconds: int
    """
    effective_dry = bool(dry_run or settings.alert_dry_run)
    when = scene.acquired_at if scene else None
    ext = extent if extent is not None else (scene.water_pct if scene else None)
    rain = scene.rain_mm_7d if scene else None
    en_msg = build_message(region, level, score, ext, when, simulated, "en", rain_mm=rain)

    # Cooldown check (presenter can bypass with force=True)
    if not force and not effective_dry:
        rem = check_cooldown(db, region.site_id, level)
        if rem > 0:
            suppressed_alert = SiteAlert(
                site_id=region.site_id,
                scene_id=scene.scene_id if scene else None,
                level=level,
                risk_score=score,
                simulated=simulated,
                dry_run=True,
                message=en_msg,
            )
            db.add(suppressed_alert)
            db.flush()
            fb = _make_delivery(db, suppressed_alert.id, 0, "log_preview")
            _finalize_delivery(
                fb,
                "accepted",
                "cooldown-log-preview",
                f"Cooldown active ({rem}s remaining); pass force=true to override",
            )
            db.commit()
            db.refresh(suppressed_alert)
            db.refresh(fb)
            return {
                "alert": suppressed_alert,
                "deliveries": [fb],
                "previews": [
                    {
                        "subscriber_id": 0,
                        "recipient_name": "On-screen preview (cooldown)",
                        "phone": "",
                        "language": "en",
                        "channel": "log_preview",
                        "reason": "cooldown_suppressed",
                        "message": en_msg,
                    }
                ],
                "cooldown_skipped": True,
                "cooldown_remaining_seconds": rem,
            }

    alert = SiteAlert(
        site_id=region.site_id,
        scene_id=scene.scene_id if scene else None,
        level=level,
        risk_score=score,
        simulated=simulated,
        dry_run=effective_dry,
        message=en_msg,
    )
    db.add(alert)
    db.flush()

    q = select(Subscriber).where(
        Subscriber.active.is_(True),
        or_(Subscriber.site_id.is_(None), Subscriber.site_id == region.site_id),
    )
    if subscriber_ids:
        q = q.where(Subscriber.id.in_(subscriber_ids))
    subs = list(db.scalars(q.order_by(Subscriber.id)).all())

    deliveries: list[AlertDelivery] = []
    previews: list[dict[str, Any]] = []

    if not subs:
        fb = _make_delivery(db, alert.id, 0, "log_preview")
        _finalize_delivery(
            fb,
            "accepted",
            "no-subscribers-log-preview",
            "No active subscribers matched; on-screen preview recorded",
        )
        deliveries.append(fb)
        previews.append(
            {
                "subscriber_id": 0,
                "recipient_name": "On-screen preview",
                "phone": "",
                "language": "en",
                "channel": "log_preview",
                "reason": "no_subscribers",
                "message": en_msg,
            }
        )
    else:
        for sub in subs:
            sub_msg = build_message(region, level, score, ext, when, simulated, sub.language, rain_mm=rain)
            sub_rows, preview = _deliver_for_recipient(
                db=db,
                alert_id=alert.id,
                subscriber_id=sub.id,
                recipient_name=sub.name,
                phone_e164=sub.phone,
                language=sub.language,
                preferred_channel=sub.preferred_channel,
                callmebot_apikey=sub.callmebot_apikey,
                text=sub_msg,
                effective_dry=effective_dry,
            )
            deliveries.extend(sub_rows)
            if preview is not None:
                previews.append(preview)

    db.commit()
    db.refresh(alert)
    for d in deliveries:
        db.refresh(d)

    return {
        "alert": alert,
        "deliveries": deliveries,
        "previews": previews,
        "cooldown_skipped": False,
        "cooldown_remaining_seconds": 0,
    }


def dispatch_test(
    db: Session,
    subscriber_id: int | None = None,
    phone: str | None = None,
    name: str = "Presenter",
    language: str = "en",
    preferred_channel: str = "whatsapp",
    callmebot_apikey: str | None = None,
    site_id: str | None = None,
    dry_run: bool = False,
) -> dict[str, Any]:
    """Send a clearly labelled [TEST ALERT] through the 3-step provider chain."""
    effective_dry = bool(dry_run or settings.alert_dry_run)

    sub: Subscriber | None = None
    if subscriber_id is not None:
        sub = db.get(Subscriber, subscriber_id)
        if sub is None:
            raise LookupError(f"Subscriber {subscriber_id} not found")
        norm_phone = normalize_pk_phone(sub.phone)
        recipient_name = sub.name
        lang = sub.language
        pref = sub.preferred_channel
        cmb_key = sub.callmebot_apikey
        sub_id_val = sub.id
        target_site_id = site_id or sub.site_id or "test"
    else:
        if not phone:
            raise ValueError("Provide either subscriber_id or phone")
        norm_phone = normalize_pk_phone(phone)
        recipient_name = name.strip() or "Presenter"
        lang = language if language in ("en", "ur") else "en"
        pref = preferred_channel
        cmb_key = callmebot_apikey
        sub_id_val = 0
        target_site_id = site_id or "test"

    region = db.scalar(select(DBRegion).where(DBRegion.site_id == target_site_id))
    site_label = region.name if region else (site_id or None)
    text = build_test_message(recipient_name=recipient_name, site_name=site_label, language=lang)

    alert = SiteAlert(
        site_id=region.site_id if region else target_site_id,
        scene_id=None,
        level="watch",
        risk_score=0.0,
        simulated=True,
        dry_run=effective_dry,
        message=text,
    )
    db.add(alert)
    db.flush()

    deliveries, preview = _deliver_for_recipient(
        db=db,
        alert_id=alert.id,
        subscriber_id=sub_id_val,
        recipient_name=recipient_name,
        phone_e164=norm_phone,
        language=lang,
        preferred_channel=pref,
        callmebot_apikey=cmb_key,
        text=text,
        effective_dry=effective_dry,
    )
    db.commit()
    db.refresh(alert)
    for d in deliveries:
        db.refresh(d)

    return {
        "alert": alert,
        "deliveries": deliveries,
        "previews": [preview] if preview is not None else [],
        "normalized_phone": norm_phone,
        "cooldown_skipped": False,
        "cooldown_remaining_seconds": 0,
    }
