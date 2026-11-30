from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from database import get_db
from models.schemas import ForecastOut
from models.tables import Forecast
from services.forecast_service import run_forecast

router = APIRouter()


@router.post("/forecast/run", response_model=ForecastOut)
def run(db: Session = Depends(get_db)):
    try:
        return run_forecast(db)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/forecast/latest", response_model=ForecastOut | None)
def latest(db: Session = Depends(get_db)):
    return db.scalar(select(Forecast).order_by(Forecast.created_at.desc()))
