"""Live stream adapter — phone or IP camera as a network source.

Pulls JPEG/PNG frames from an HTTP snapshot URL (many phone IP-camera apps
expose one) and posts them through /ingest/scene as source_type=stream.

SAR VV/VH is preferred for the trained flood model. When only one optical
frame is available, it is duplicated into both channels so the ingestion
contract stays identical. Label the dashboard source as stream — never claim
optical frames are Sentinel-1.

    python simulator/stream.py --url http://PHONE_IP:8080/shot.jpg --api http://localhost:8000
"""

from __future__ import annotations

import argparse
import time
from datetime import datetime, timezone

import httpx

from buffer_client import post_with_buffer


def grab_frame(url: str) -> bytes:
    response = httpx.get(url, timeout=20.0)
    response.raise_for_status()
    return response.content


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", required=True, help="HTTP snapshot URL from a phone/IP camera app")
    parser.add_argument("--api", default="http://localhost:8000")
    parser.add_argument("--interval", type=float, default=5.0)
    parser.add_argument("--source-id", default="phone-stream")
    parser.add_argument("--event-id", default="live-stream")
    args = parser.parse_args()

    print("Live stream adapter. Optical frames are duplicated into VV/VH slots.")
    print("Dashboard will show source_type=stream. Press Ctrl+C to stop.")
    index = 0
    while True:
        try:
            frame = grab_frame(args.url)
            stamp = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
            body = post_with_buffer(
                args.api,
                "/ingest/scene",
                data={
                    "timestamp": stamp,
                    "source_id": f"{args.source_id}-{index}",
                    "source_type": "stream",
                    "event_id": args.event_id,
                },
                files={
                    "vv": ("vv.jpg", frame, "image/jpeg"),
                    "vh": ("vh.jpg", frame, "image/jpeg"),
                },
                timeout=120.0,
            )
            print(f"{stamp} extent={body.get('flood_extent_percentage')}%")
            index += 1
        except Exception as exc:  # noqa: BLE001
            print(f"stream tick failed: {exc}")
        time.sleep(max(args.interval, 1.0))


if __name__ == "__main__":
    main()
