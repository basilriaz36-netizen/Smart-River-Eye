"""Extent forecast from the ONNX LSTM, with a persistence fallback.

Monte Carlo dropout is not available once the net is exported, because ONNX
runs the eval graph. The exported point forecast is wrapped in a band taken
from the residual spread stored at training time when that file exists, and
otherwise a fixed ±30% relative band so the dashboard still has an upper bound
for the alert rule.
"""

from __future__ import annotations

import json
import math
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from sqlalchemy import select
from sqlalchemy.orm import Session

from config import settings
from models.tables import Forecast, Reading


def _day_sin(moment: datetime) -> float:
    doy = moment.timetuple().tm_yday
    return math.sin(2 * math.pi * doy / 365.0)


def run_forecast(db: Session) -> Forecast:
    readings = list(db.scalars(select(Reading).order_by(Reading.timestamp.asc())).all())
    if not readings:
        raise ValueError("no readings to forecast from")
    window = readings[-4:]
    while len(window) < 4:
        window = [window[0]] + window
    rows = []
    for reading in window:
        stamp = reading.timestamp
        if stamp.tzinfo is None:
            stamp = stamp.replace(tzinfo=timezone.utc)
        rows.append([reading.flood_extent_percentage / 100.0, 0.0, 0.0, _day_sin(stamp)])
    method = "persistence_fallback"
    point = window[-1].flood_extent_percentage
    lstm_path = Path(settings.lstm_path)
    if lstm_path.exists():
        import onnxruntime as ort

        session = ort.InferenceSession(str(lstm_path), providers=["CPUExecutionProvider"])
        name = session.get_inputs()[0].name
        tensor = np.asarray(rows, dtype=np.float32)[None]
        point = float(session.run(None, {name: tensor})[0].reshape(-1)[0]) * 100.0
        method = "lstm_onnx"
    spread = max(3.0, abs(point) * 0.3)
    metrics = Path(settings.lstm_path).with_name("lstm_metrics.json")
    if metrics.exists():
        rmse = json.loads(metrics.read_text(encoding="utf-8")).get("rmse_horizon_1") or spread
        spread = float(rmse)
    forecast = Forecast(
        horizon_step=1,
        flood_extent_percentage=float(point),
        lower_bound=max(0.0, float(point - spread)),
        upper_bound=float(point + spread),
        method=method,
    )
    db.add(forecast)
    db.commit()
    db.refresh(forecast)
    return forecast
