"""Grounded flood chat. Optional LLM, template fallback, Urdu or English."""

from __future__ import annotations

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from config import settings
from models.tables import Alert, Forecast, Reading
from utils.language import detect_language


def _context(db: Session) -> dict:
    reading = db.scalar(select(Reading).order_by(Reading.timestamp.desc()))
    forecast = db.scalar(select(Forecast).order_by(Forecast.created_at.desc()))
    alerts = list(db.scalars(select(Alert).where(Alert.status == "open").order_by(Alert.created_at.desc())).all())
    return {
        "extent": None if reading is None else round(reading.flood_extent_percentage, 2),
        "source": None if reading is None else reading.source_type,
        "forecast": None if forecast is None else round(forecast.flood_extent_percentage, 2),
        "upper": None if forecast is None else round(forecast.upper_bound, 2),
        "lower": None if forecast is None else round(forecast.lower_bound, 2),
        "alerts": [f"{item.severity}: {item.message}" for item in alerts[:3]],
    }


def _template(language: str, ctx: dict) -> str:
    extent = "no scene ingested yet" if ctx["extent"] is None else f"{ctx['extent']}%"
    forecast = "not run" if ctx["forecast"] is None else f"{ctx['forecast']}% (upper {ctx['upper']}%)"
    alerts = "; ".join(ctx["alerts"]) if ctx["alerts"] else "none open"
    if language == "ur":
        extent_ur = "ابھی کوئی منظر محفوظ نہیں" if ctx["extent"] is None else f"{ctx['extent']} فیصد"
        forecast_ur = "ابھی پیشگوئی نہیں چلی" if ctx["forecast"] is None else f"{ctx['forecast']} فیصد (بالائی حد {ctx['upper']} فیصد)"
        alerts_ur = "کوئی کھلا انتباہ نہیں" if not ctx["alerts"] else "کھلا انتباہ موجود ہے"
        return (
            f"سیلاب کا موجودہ رقبہ درست پکسلز کا {extent_ur} ہے۔ "
            f"اگلی پیشگوئی {forecast_ur} ہے۔ {alerts_ur}۔ "
            "یہ نظام این ڈی ایم اے اور فلڈ فورکاسٹنگ ڈویژن کی وارننگ کی جگہ نہیں لیتا۔ "
            "پانی میں نہ چلیں اور اونچی جگہ پر جائیں۔"
        )
    return (
        f"The current flood extent is {extent} of valid pixels"
        f"{'' if ctx['source'] is None else f' (source: {ctx['source']})'}. "
        f"The latest forecast is {forecast}. Open alerts: {alerts}. "
        "This complements NDMA and Flood Forecasting Division warnings; it does not replace them. "
        "Do not walk or drive through floodwater. Move to higher ground if you are in a low-lying area."
    )


def reply(db: Session, message: str) -> dict:
    language = detect_language(message)
    ctx = _context(db)
    text = _template(language, ctx)
    if settings.llm_api_key:
        try:
            text = _llm(language, ctx, message) or text
        except httpx.HTTPError:
            pass
    return {"reply": text, "language": language, "grounded": True}


def _llm(language: str, ctx: dict, message: str) -> str:
    lang_name = "Urdu" if language == "ur" else "English"
    response = httpx.post(
        settings.llm_api_url,
        headers={"Authorization": f"Bearer {settings.llm_api_key}"},
        json={
            "model": settings.llm_model,
            "temperature": 0.2,
            "messages": [
                {
                    "role": "system",
                    "content": (
                        f"You are Smart River Eye. Answer in {lang_name}. "
                        "Use only this JSON context. flood_extent_percentage is a pixel share, not meters. "
                        "Say the system complements NDMA and the Flood Forecasting Division. "
                        f"Context: {ctx}"
                    ),
                },
                {"role": "user", "content": message},
            ],
        },
        timeout=30.0,
    )
    response.raise_for_status()
    return response.json()["choices"][0]["message"]["content"].strip()
