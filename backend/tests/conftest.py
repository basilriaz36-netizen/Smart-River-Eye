"""Environment must be set before the app imports its settings."""

import os
import tempfile
from pathlib import Path

_dir = Path(tempfile.mkdtemp(prefix="sre-test-"))
os.environ["DATABASE_URL"] = "sqlite:///" + (_dir / "test.db").as_posix()
os.environ["ENABLE_SCHEDULER"] = "false"
os.environ["ADMIN_KEY"] = "test-admin"
os.environ["PREVIEW_DIR"] = str(_dir / "previews")
os.environ["MODEL_PATH"] = str(_dir / "missing.onnx")
os.environ["LSTM_PATH"] = str(_dir / "missing-lstm.onnx")
os.environ["SPLITS_PATH"] = str(_dir / "missing-splits.json")

import pytest
from fastapi.testclient import TestClient

from database import SessionLocal
from main import app
from models.tables import Alert, Forecast, PushSubscription, Reading, User

PNG = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
    b"\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\xcf\xc0"
    b"P\x0f\x00\x01\x11\x01\x80\x84\xa9\x8c!\x00\x00\x00\x00IEND\xaeB`\x82"
)


class FakeModel:
    def predict(self, vv: bytes, vh: bytes) -> dict:
        return {"extent": 12.5, "preview_png": PNG, "vv_png": PNG}


@pytest.fixture
def client():
    with TestClient(app) as test_client:
        app.state.flood_model = FakeModel()
        db = SessionLocal()
        for model in (Alert, Forecast, PushSubscription, Reading, User):
            db.query(model).delete()
        db.commit()
        db.close()
        yield test_client
