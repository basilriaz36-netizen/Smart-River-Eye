"""Background replay of DEMO_HOLDOUT scenes into /ingest/scene.

The public dashboard interpolates between these sparse satellite revisits.
This runner does not invent intermediate satellite captures.
"""

from __future__ import annotations

import json
import os
import threading
import time
from pathlib import Path

import httpx

from config import ROOT, settings

_lock = threading.Lock()
_state = {
    "running": False,
    "paused": False,
    "index": 0,
    "speed": 1.0,
    "link": "up",
    "mode": "idle",
    "last_source_id": None,
    "error": None,
}
_thread: threading.Thread | None = None


def status() -> dict:
    with _lock:
        return dict(_state)


def moments() -> list[dict]:
    path = Path(settings.splits_path)
    if not path.exists():
        return []
    payload = json.loads(path.read_text(encoding="utf-8"))
    return payload.get("demo_moments") or []


def pause() -> dict:
    with _lock:
        _state["paused"] = True
        _state["mode"] = "paused"
    return status()


def reset() -> dict:
    with _lock:
        _state["paused"] = True
        _state["running"] = False
        _state["index"] = 0
        _state["mode"] = "idle"
        _state["link"] = "up"
        _state["last_source_id"] = None
    return status()


def start(speed: float, start_offset: int, base_url: str) -> dict:
    global _thread
    with _lock:
        _state["speed"] = max(speed, 0.1)
        _state["index"] = max(start_offset, 0)
        _state["paused"] = False
        _state["running"] = True
        _state["mode"] = "replay"
        _state["link"] = "up"
        _state["error"] = None
    if _thread is None or not _thread.is_alive():
        _thread = threading.Thread(target=_loop, args=(base_url,), daemon=True)
        _thread.start()
    return status()


def jump(source_id: str, base_url: str) -> dict:
    scene_list = moments()
    for index, moment in enumerate(scene_list):
        if moment["acquisition"] == source_id or moment["chip_id"] == source_id:
            _post_moment(base_url, moment)
            with _lock:
                _state["index"] = index
                _state["last_source_id"] = moment["acquisition"]
                _state["mode"] = "replay"
                _state["link"] = "up"
            return status()
    raise ValueError(f"unknown scene {source_id}")


def set_link(link: str, mode: str) -> None:
    with _lock:
        _state["link"] = link
        _state["mode"] = mode


def _post_moment(base_url: str, moment: dict) -> None:
    root = Path(os.getenv("REPO_ROOT", str(ROOT)))
    vv = (root / moment["vv"]).read_bytes()
    vh = (root / moment["vh"]).read_bytes()
    data = {
        "timestamp": moment.get("timestamp") or "2020-01-01T00:00:00Z",
        "source_id": moment["acquisition"],
        "source_type": "replay",
        "event_id": moment.get("event") or "",
    }
    files = {
        "vv": ("vv.png", vv, "image/png"),
        "vh": ("vh.png", vh, "image/png"),
    }
    response = httpx.post(f"{base_url}/ingest/scene", data=data, files=files, timeout=120.0)
    response.raise_for_status()
    with _lock:
        _state["last_source_id"] = moment["acquisition"]


def _loop(base_url: str) -> None:
    scene_list = moments()
    while True:
        with _lock:
            if not _state["running"]:
                return
            if _state["paused"]:
                paused = True
                speed = _state["speed"]
                index = _state["index"]
            else:
                paused = False
                speed = _state["speed"]
                index = _state["index"]
        if paused:
            time.sleep(0.4)
            continue
        if index >= len(scene_list):
            with _lock:
                _state["running"] = False
                _state["mode"] = "idle"
            return
        try:
            _post_moment(base_url, scene_list[index])
        except Exception as exc:  # keep the demo thread alive and visible
            with _lock:
                _state["error"] = str(exc)
                _state["running"] = False
            return
        with _lock:
            _state["index"] = index + 1
        time.sleep(max(0.3, 2.5 / speed))
