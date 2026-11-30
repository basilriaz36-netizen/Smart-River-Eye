"""Replay DEMO_HOLDOUT scenes into the API.

Satellite revisits in this dataset are days apart. This script posts the real
scenes in chronological order. The dashboard interpolates the gauge between
them; it does not pretend a new satellite image arrived in between.

    python simulator/replay.py --speed 2 --start-offset 0 --api http://localhost:8000
"""

from __future__ import annotations

import argparse
import json
import time
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parents[1]


def moments() -> list[dict]:
    payload = json.loads((ROOT / "ml" / "data" / "splits.json").read_text(encoding="utf-8"))
    return payload["demo_moments"]


def post_scene(api: str, moment: dict) -> None:
    vv = (ROOT / moment["vv"]).read_bytes()
    vh = (ROOT / moment["vh"]).read_bytes()
    response = httpx.post(
        f"{api}/ingest/scene",
        data={
            "timestamp": moment.get("timestamp") or "2020-01-01T00:00:00Z",
            "source_id": moment["acquisition"],
            "source_type": "replay",
            "event_id": moment.get("event") or "",
        },
        files={"vv": ("vv.png", vv, "image/png"), "vh": ("vh.png", vh, "image/png")},
        timeout=120.0,
    )
    response.raise_for_status()
    body = response.json()
    print(f"{moment['acquisition']} extent={body['flood_extent_percentage']:.2f}%")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--api", default="http://localhost:8000")
    parser.add_argument("--speed", type=float, default=1.0, help="1 posts about every 2.5 seconds")
    parser.add_argument("--start-offset", type=int, default=0)
    args = parser.parse_args()
    scene_list = moments()[args.start_offset :]
    delay = max(0.2, 2.5 / max(args.speed, 0.1))
    for moment in scene_list:
        post_scene(args.api, moment)
        time.sleep(delay)


if __name__ == "__main__":
    main()
