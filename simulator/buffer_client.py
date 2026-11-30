"""Shared HTTP client with retry and offline JSONL buffering.

A field camera would use the same pattern when the uplink drops: keep writing
buffered scenes locally, then flush when the API answers again.
"""

from __future__ import annotations

import json
import time
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parents[1]
BUFFER = ROOT / "simulator" / "offline_buffer.jsonl"


def post_with_buffer(
    api: str,
    path: str,
    *,
    data: dict,
    files: dict | None = None,
    timeout: float = 60.0,
    retries: int = 3,
) -> dict:
    url = f"{api.rstrip('/')}{path}"
    last_error: Exception | None = None
    for attempt in range(1, retries + 1):
        try:
            response = httpx.post(url, data=data, files=files, timeout=timeout)
            response.raise_for_status()
            flush_buffer(api)
            return response.json()
        except Exception as exc:  # noqa: BLE001 — buffer any transport/API failure
            last_error = exc
            time.sleep(min(2 ** attempt, 8))
    entry = {
        "path": path,
        "data": data,
        "saved_at": time.time(),
        "error": str(last_error),
    }
    if files:
        # Persist only metadata; large rasters stay on disk referenced by source_id.
        entry["files"] = {key: "omitted_binary" for key in files}
    BUFFER.parent.mkdir(parents=True, exist_ok=True)
    with BUFFER.open("a", encoding="utf-8") as handle:
        handle.write(json.dumps(entry) + "\n")
    raise RuntimeError(f"buffered offline after failures: {last_error}")


def flush_buffer(api: str) -> int:
    if not BUFFER.exists():
        return 0
    lines = [line for line in BUFFER.read_text(encoding="utf-8").splitlines() if line.strip()]
    if not lines:
        return 0
    kept: list[str] = []
    flushed = 0
    for line in lines:
        payload = json.loads(line)
        if payload.get("files"):
            kept.append(line)
            continue
        try:
            response = httpx.post(
                f"{api.rstrip('/')}{payload['path']}",
                json=payload.get("json"),
                data=payload.get("data"),
                timeout=30.0,
            )
            response.raise_for_status()
            flushed += 1
        except Exception:  # noqa: BLE001
            kept.append(line)
    BUFFER.write_text("\n".join(kept) + ("\n" if kept else ""), encoding="utf-8")
    return flushed
