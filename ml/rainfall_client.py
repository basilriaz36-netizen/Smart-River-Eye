"""Open-Meteo rainfall lookups. No API key.

Historical daily precipitation is matched to a dataset event's centroid and date.
The live dashboard uses the same client through the backend.
"""

from __future__ import annotations

import json
from urllib.error import URLError
from urllib.parse import urlencode
from urllib.request import urlopen


def _get(url: str) -> dict:
    with urlopen(url, timeout=60) as response:
        return json.loads(response.read().decode("utf-8"))


def historical_daily(lat: float, lon: float, start: str, end: str) -> list[dict]:
    query = urlencode(
        {
            "latitude": lat,
            "longitude": lon,
            "start_date": start[:10],
            "end_date": end[:10],
            "daily": "precipitation_sum",
            "timezone": "UTC",
        }
    )
    payload = _get(f"https://archive-api.open-meteo.com/v1/archive?{query}")
    daily = payload.get("daily", {})
    dates = daily.get("time", [])
    rain = daily.get("precipitation_sum", [])
    return [
        {"date": day, "precipitation_mm": None if value is None else float(value)}
        for day, value in zip(dates, rain)
    ]


def current(lat: float, lon: float) -> dict:
    query = urlencode(
        {
            "latitude": lat,
            "longitude": lon,
            "current": "precipitation,rain,weather_code",
            "hourly": "precipitation",
            "forecast_days": 1,
            "timezone": "auto",
        }
    )
    try:
        payload = _get(f"https://api.open-meteo.com/v1/forecast?{query}")
    except URLError as exc:
        return {"available": False, "detail": str(exc), "lat": lat, "lon": lon}
    current_block = payload.get("current", {})
    return {
        "available": True,
        "lat": lat,
        "lon": lon,
        "time": current_block.get("time"),
        "precipitation_mm": current_block.get("precipitation"),
        "rain_mm": current_block.get("rain"),
        "weather_code": current_block.get("weather_code"),
        "hourly": payload.get("hourly", {}),
    }
