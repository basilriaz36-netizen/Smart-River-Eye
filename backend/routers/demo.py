"""Demonstration controls. Synthetic rows are always source_type=scenario."""

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from database import get_db
from models.schemas import JumpIn, ReadingOut, ReplayStartIn, ScenarioIn, TestAlertIn
from routers.ingest import store_reading, to_reading
from services import replay_runner
from services.alerts import send_test

router = APIRouter(prefix="/demo")

SCENARIOS = {
    "calm": [0.4, 0.5, 0.3, 0.6],
    "rising": [2.0, 6.0, 12.0, 18.0],
    "rapid_onset": [1.0, 8.0, 25.0, 42.0],
    "connectivity_loss": [4.0],
}


@router.get("/status")
def status():
    payload = replay_runner.status()
    payload["moments"] = [
        {"source_id": item["acquisition"], "timestamp": item.get("timestamp"), "chip_id": item.get("chip_id")}
        for item in replay_runner.moments()
    ]
    return payload


@router.post("/replay/start")
def start(body: ReplayStartIn, request: Request):
    base = str(request.base_url).rstrip("/")
    return replay_runner.start(body.speed, body.start_offset, base)


@router.post("/replay/pause")
def pause():
    return replay_runner.pause()


@router.post("/replay/reset")
def reset():
    return replay_runner.reset()


@router.post("/replay/jump")
def jump(body: JumpIn, request: Request):
    base = str(request.base_url).rstrip("/")
    try:
        return replay_runner.jump(body.source_id, base)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/scenario", response_model=list[ReadingOut])
def scenario(body: ScenarioIn, db: Session = Depends(get_db)):
    if body.name not in SCENARIOS:
        raise HTTPException(status_code=400, detail="unknown scenario")
    if body.name == "connectivity_loss":
        replay_runner.set_link("down", "scenario")
    else:
        replay_runner.set_link("up", "scenario")
    now = datetime.now(timezone.utc)
    stored = []
    for offset, extent in enumerate(SCENARIOS[body.name]):
        reading = store_reading(
            db,
            timestamp=now + timedelta(minutes=offset),
            extent=extent,
            source_type="scenario",
            source_id=f"scenario-{body.name}-{offset}",
            event_id=body.name,
            preview_png=None,
        )
        stored.append(to_reading(reading))
    return stored


@router.post("/test-alert")
def test_alert(body: TestAlertIn, db: Session = Depends(get_db)):
    alert = send_test(db, body.phone)
    return {"id": alert.id, "delivery_status": alert.delivery_status, "recipient": alert.recipient}
