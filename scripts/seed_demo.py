"""Seed the local API with scenario + holdout moments for a supervisor demo."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parents[1]
API = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8000"


def main() -> None:
    client = httpx.Client(timeout=120.0)
    health = client.get(f"{API}/health")
    health.raise_for_status()
    print("health", health.json())

    for name in ("calm", "rising", "rapid_onset"):
        response = client.post(f"{API}/demo/scenario", json={"name": name})
        response.raise_for_status()
        print(f"scenario {name}: {len(response.json())} readings")

    forecast = client.post(f"{API}/forecast/run")
    forecast.raise_for_status()
    print("forecast", forecast.json())

    alerts = client.post(f"{API}/alerts/check")
    alerts.raise_for_status()
    print("alerts", len(alerts.json()))

    splits = json.loads((ROOT / "ml" / "data" / "splits.json").read_text(encoding="utf-8"))
    moments = splits.get("demo_moments") or []
    for moment in moments[:3]:
        vv = (ROOT / moment["vv"]).read_bytes()
        vh = (ROOT / moment["vh"]).read_bytes()
        response = client.post(
            f"{API}/ingest/scene",
            data={
                "timestamp": moment.get("timestamp") or "2017-03-14T11:56:09Z",
                "source_id": moment["acquisition"],
                "source_type": "replay",
                "event_id": moment.get("event") or "bangladesh",
            },
            files={"vv": ("vv.png", vv, "image/png"), "vh": ("vh.png", vh, "image/png")},
        )
        response.raise_for_status()
        body = response.json()
        print(f"replay {moment['acquisition']} extent={body['flood_extent_percentage']:.2f}%")

    chat = client.post(f"{API}/chat", json={"message": "What is the current flood extent?"})
    chat.raise_for_status()
    print("chat", chat.json().get("language"), chat.json().get("reply", "")[:120])

    rain = client.get(f"{API}/rainfall/current")
    rain.raise_for_status()
    print("rainfall available", rain.json().get("available"))
    print("SEED_OK")


if __name__ == "__main__":
    main()
