from datetime import datetime, timezone
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from sqlalchemy.orm import Session

from config import settings
from database import get_db
from models.schemas import ReadingOut
from models.tables import Reading

router = APIRouter()


def to_reading(reading: Reading) -> ReadingOut:
    folder = Path(settings.preview_dir)
    preview = f"/media/{reading.id}.png" if (folder / f"{reading.id}.png").exists() else None
    vv_url = f"/media/{reading.id}_vv.png" if (folder / f"{reading.id}_vv.png").exists() else None
    return ReadingOut(
        id=reading.id,
        timestamp=reading.timestamp,
        flood_extent_percentage=reading.flood_extent_percentage,
        source_type=reading.source_type,
        source_id=reading.source_id,
        event_id=reading.event_id,
        created_at=reading.created_at,
        preview_url=preview,
        vv_url=vv_url,
    )


def store_reading(
    db: Session,
    *,
    timestamp: datetime,
    extent: float,
    source_type: str,
    source_id: str,
    event_id: str | None,
    preview_png: bytes | None,
    vv_png: bytes | None = None,
) -> Reading:
    reading = Reading(
        timestamp=timestamp,
        flood_extent_percentage=extent,
        source_type=source_type,
        source_id=source_id,
        event_id=event_id or None,
    )
    db.add(reading)
    db.commit()
    db.refresh(reading)
    if preview_png:
        folder = Path(settings.preview_dir)
        folder.mkdir(parents=True, exist_ok=True)
        path = folder / f"{reading.id}.png"
        path.write_bytes(preview_png)
        if vv_png:
            (folder / f"{reading.id}_vv.png").write_bytes(vv_png)
        reading.preview_path = str(path)
        db.commit()
        db.refresh(reading)
    return reading


@router.post("/ingest/scene", response_model=ReadingOut)
async def ingest_scene(
    request: Request,
    vv: UploadFile = File(...),
    vh: UploadFile = File(...),
    timestamp: str = Form(...),
    source_id: str = Form(...),
    source_type: str = Form(...),
    event_id: str = Form(""),
    db: Session = Depends(get_db),
):
    if source_type not in {"replay", "upload", "camera", "stream"}:
        raise HTTPException(
            status_code=400,
            detail="source_type must be replay, upload, camera, or stream",
        )
    model = request.app.state.flood_model
    if model is None:
        raise HTTPException(status_code=503, detail="segmentation model is not loaded")
    try:
        moment = datetime.fromisoformat(timestamp.replace("Z", "+00:00"))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="timestamp must be ISO-8601") from exc
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=timezone.utc)
    result = model.predict(await vv.read(), await vh.read())
    reading = store_reading(
        db,
        timestamp=moment,
        extent=result["extent"],
        source_type=source_type,
        source_id=source_id,
        event_id=event_id,
        preview_png=result["preview_png"],
        vv_png=result.get("vv_png"),
    )
    return to_reading(reading)
