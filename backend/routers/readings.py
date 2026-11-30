from datetime import datetime

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from database import get_db
from models.schemas import ReadingOut
from models.tables import Reading
from routers.ingest import to_reading

router = APIRouter()


@router.get("/readings/latest", response_model=ReadingOut | None)
def latest(db: Session = Depends(get_db)):
    reading = db.scalar(select(Reading).order_by(Reading.timestamp.desc(), Reading.id.desc()))
    if reading is None:
        return None
    return to_reading(reading)


@router.get("/readings/history", response_model=list[ReadingOut])
def history(
    start: datetime | None = None,
    end: datetime | None = None,
    limit: int = Query(500, le=2000),
    db: Session = Depends(get_db),
):
    stmt = select(Reading).order_by(Reading.timestamp.asc())
    if start is not None:
        stmt = stmt.where(Reading.timestamp >= start)
    if end is not None:
        stmt = stmt.where(Reading.timestamp <= end)
    rows = list(db.scalars(stmt.limit(limit)).all())
    return [to_reading(row) for row in rows]
