from fastapi import APIRouter, Query

from config import settings
from services.rainfall import current_rainfall, historical_rainfall

router = APIRouter()


@router.get("/rainfall/current")
def current(
    lat: float | None = None,
    lon: float | None = None,
):
    return current_rainfall(lat if lat is not None else settings.default_lat, lon if lon is not None else settings.default_lon)


@router.get("/rainfall/historical")
def historical(
    start: str = Query(..., description="YYYY-MM-DD"),
    end: str = Query(..., description="YYYY-MM-DD"),
    lat: float | None = None,
    lon: float | None = None,
):
    return historical_rainfall(
        settings.default_lat if lat is None else lat,
        settings.default_lon if lon is None else lon,
        start,
        end,
    )
