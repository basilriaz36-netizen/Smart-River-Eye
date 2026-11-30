from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from config import cors_origin_list, settings
from database import init_db
from routers import alerts, api_v1, chat, demo, forecast, health, ingest, rainfall, readings
from services.inference import load_flood_model
from services.scheduler import start_scheduler, stop_scheduler

Path(settings.preview_dir).mkdir(parents=True, exist_ok=True)
Path(settings.export_dir).mkdir(parents=True, exist_ok=True)


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    Path(settings.preview_dir).mkdir(parents=True, exist_ok=True)
    Path(settings.export_dir).mkdir(parents=True, exist_ok=True)
    app.state.flood_model = load_flood_model()
    app.state.lstm_loaded = Path(settings.lstm_path).exists()
    start_scheduler()
    yield
    stop_scheduler()


app = FastAPI(title="Smart River Eye", version="1.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origin_list(),
    allow_methods=["*"],
    allow_headers=["*"],
)
app.mount("/media", StaticFiles(directory=settings.preview_dir), name="media")
app.mount("/static", StaticFiles(directory=settings.export_dir), name="static")

app.include_router(api_v1.router)
app.include_router(health.router)
app.include_router(ingest.router)
app.include_router(readings.router)
app.include_router(forecast.router)
app.include_router(alerts.router)
app.include_router(chat.router)
app.include_router(rainfall.router)
app.include_router(demo.router)
