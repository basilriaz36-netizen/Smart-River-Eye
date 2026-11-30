from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

from database import engine

router = APIRouter()


@router.get("/health")
def health(request: Request):
    try:
        with engine.connect() as connection:
            connection.exec_driver_sql("SELECT 1")
        database = "ok"
    except Exception as exc:
        return JSONResponse(
            status_code=503,
            content={"status": "down", "database": str(exc), "model_loaded": False, "lstm_loaded": False},
        )
    model_loaded = request.app.state.flood_model is not None
    lstm_loaded = request.app.state.lstm_loaded
    return {
        "status": "ok" if model_loaded else "degraded",
        "model_loaded": model_loaded,
        "lstm_loaded": lstm_loaded,
        "database": database,
    }
