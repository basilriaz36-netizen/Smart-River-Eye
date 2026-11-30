"""Inject a synthetic extent series.

Rows are stored with source_type=scenario so they cannot be read as satellite scenes.

    python simulator/scenario.py --name rising --api http://localhost:8000

Names: calm, rising, rapid_onset, connectivity_loss.
"""

from __future__ import annotations

import argparse

import httpx


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--name", required=True, choices=["calm", "rising", "rapid_onset", "connectivity_loss"])
    parser.add_argument("--api", default="http://localhost:8000")
    args = parser.parse_args()
    response = httpx.post(f"{args.api}/demo/scenario", json={"name": args.name}, timeout=30.0)
    response.raise_for_status()
    for row in response.json():
        print(f"{row['source_id']} {row['flood_extent_percentage']}% source={row['source_type']}")


if __name__ == "__main__":
    main()
