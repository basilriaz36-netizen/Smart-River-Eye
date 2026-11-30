"""Open-Meteo wrappers used by the dashboard and by historical alignment.

Responses are cached briefly so the dashboard poll (30s) does not hammer the
free weather API on every tick.
"""

from __future__ import annotations

import time

import httpx

from config import settings

_CACHE: dict[str, tuple[float, dict]] = {}
_TTL_SECONDS = 90.0


def _cached(key: str, builder):
    now = time.time()
    hit = _CACHE.get(key)
    if hit and now - hit[0] < _TTL_SECONDS:
        return hit[1]
    value = builder()
    _CACHE[key] = (now, value)
    return value


def current_rainfall(lat: float | None = None, lon: float | None = None) -> dict:
    lat = settings.default_lat if lat is None else lat
    lon = settings.default_lon if lon is None else lon
    key = f"current:{lat:.4f}:{lon:.4f}"

    def fetch() -> dict:
        url = "https://api.open-meteo.com/v1/forecast"
        params = {
            "latitude": lat,
            "longitude": lon,
            "current": "precipitation,rain,weather_code",
            "hourly": "precipitation",
            "forecast_days": 1,
            "timezone": "auto",
        }
        try:
            response = httpx.get(url, params=params, timeout=12.0)
            response.raise_for_status()
            payload = response.json()
        except httpx.HTTPError as exc:
            return {"available": False, "detail": str(exc), "lat": lat, "lon": lon}
        current = payload.get("current", {})
        hourly = payload.get("hourly", {})
        return {
            "available": True,
            "lat": lat,
            "lon": lon,
            "time": current.get("time"),
            "precipitation_mm": current.get("precipitation"),
            "rain_mm": current.get("rain"),
            "weather_code": current.get("weather_code"),
            "hourly_time": hourly.get("time", [])[:12],
            "hourly_precipitation_mm": hourly.get("precipitation", [])[:12],
            "cached_ttl_seconds": _TTL_SECONDS,
        }

    return _cached(key, fetch)


def historical_rainfall(lat: float, lon: float, start: str, end: str) -> dict:
    key = f"hist:{lat:.4f}:{lon:.4f}:{start}:{end}"

    def fetch() -> dict:
        url = "https://archive-api.open-meteo.com/v1/archive"
        params = {
            "latitude": lat,
            "longitude": lon,
            "start_date": start,
            "end_date": end,
            "daily": "precipitation_sum",
            "timezone": "UTC",
        }
        try:
            response = httpx.get(url, params=params, timeout=20.0)
            response.raise_for_status()
            payload = response.json()
        except httpx.HTTPError as exc:
            return {"available": False, "detail": str(exc), "days": []}
        daily = payload.get("daily", {})
        days = [
            {"date": day, "precipitation_mm": value}
            for day, value in zip(daily.get("time", []), daily.get("precipitation_sum", []))
        ]
        return {"available": True, "lat": lat, "lon": lon, "days": days}

    return _cached(key, fetch)
