"""Post one VV/VH pair for an ad hoc test.

    python simulator/upload_adapter.py --vv path/vv.png --vh path/vh.png --api http://localhost:8000

A ground-camera adapter is the same POST /ingest/scene contract with
source_type=camera. It is not implemented: there is no labeled camera dataset
in this version. That is future work, not a hole in the ingestion design.
"""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
from pathlib import Path

import httpx


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--vv", required=True)
    parser.add_argument("--vh", required=True)
    parser.add_argument("--api", default="http://localhost:8000")
    parser.add_argument("--source-id", default="manual-upload")
    parser.add_argument("--event-id", default="upload")
    args = parser.parse_args()
    stamp = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    response = httpx.post(
        f"{args.api}/ingest/scene",
        data={
            "timestamp": stamp,
            "source_id": args.source_id,
            "source_type": "upload",
            "event_id": args.event_id,
        },
        files={
            "vv": (Path(args.vv).name, Path(args.vv).read_bytes(), "image/png"),
            "vh": (Path(args.vh).name, Path(args.vh).read_bytes(), "image/png"),
        },
        timeout=120.0,
    )
    response.raise_for_status()
    print(response.json())


if __name__ == "__main__":
    main()
