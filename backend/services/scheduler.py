"""Every 15 minutes: forecast, then alert check."""

from apscheduler.schedulers.background import BackgroundScheduler

from config import settings
from database import SessionLocal
from services.alerts import check_alerts
from services.forecast_service import run_forecast

scheduler = BackgroundScheduler()


def _tick() -> None:
    db = SessionLocal()
    try:
        try:
            run_forecast(db)
        except ValueError:
            return
        check_alerts(db)
    finally:
        db.close()


def start_scheduler() -> None:
    if not settings.enable_scheduler:
        return
    if scheduler.running:
        return
    scheduler.add_job(_tick, "interval", minutes=15, id="forecast-alerts", replace_existing=True)
    scheduler.start()


def stop_scheduler() -> None:
    if scheduler.running:
        scheduler.shutdown(wait=False)
