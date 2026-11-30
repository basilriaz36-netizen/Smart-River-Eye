from unittest.mock import patch

from fastapi.testclient import TestClient


def test_health(client: TestClient):
    response = client.get("/health")
    assert response.status_code == 200
    body = response.json()
    assert body["database"] == "ok"
    assert "model_loaded" in body


def test_ingest_and_readings_use_extent_percentage(client: TestClient):
    response = client.post(
        "/ingest/scene",
        data={
            "timestamp": "2017-07-12T11:56:15Z",
            "source_id": "chip-1",
            "source_type": "upload",
            "event_id": "bangladesh",
        },
        files={
            "vv": ("vv.png", b"vv", "image/png"),
            "vh": ("vh.png", b"vh", "image/png"),
        },
    )
    assert response.status_code == 200
    body = response.json()
    assert body["flood_extent_percentage"] == 12.5
    assert "water_level" not in body
    latest = client.get("/readings/latest")
    assert latest.status_code == 200
    assert latest.json()["flood_extent_percentage"] == 12.5
    history = client.get("/readings/history")
    assert history.json()[0]["source_type"] == "upload"


def test_ingest_accepts_stream_source_type(client: TestClient):
    response = client.post(
        "/ingest/scene",
        data={
            "timestamp": "2017-07-12T12:00:00Z",
            "source_id": "phone-1",
            "source_type": "stream",
            "event_id": "live-stream",
        },
        files={
            "vv": ("vv.jpg", b"vv", "image/jpeg"),
            "vh": ("vh.jpg", b"vh", "image/jpeg"),
        },
    )
    assert response.status_code == 200
    assert response.json()["source_type"] == "stream"


def test_forecast_and_alerts(client: TestClient):
    created = client.post("/demo/scenario", json={"name": "rapid_onset"})
    assert created.status_code == 200
    assert all(row["source_type"] == "scenario" for row in created.json())
    forecast = client.post("/forecast/run")
    assert forecast.status_code == 200
    assert "flood_extent_percentage" in forecast.json()
    assert "upper_bound" in forecast.json()
    latest = client.get("/forecast/latest")
    assert latest.status_code == 200
    alerts = client.post("/alerts/check")
    assert alerts.status_code == 200
    assert alerts.json()[0]["severity"] == "severe"
    history = client.get("/alerts/history")
    assert history.json()[0]["delivery_status"] in {"dry_run", "sent", "failed"}
    alert_id = history.json()[0]["id"]
    denied = client.post(f"/alerts/{alert_id}/resolve")
    assert denied.status_code == 401
    allowed = client.post(f"/alerts/{alert_id}/resolve", headers={"X-Admin-Key": "test-admin"})
    assert allowed.status_code == 200
    assert allowed.json()["status"] == "resolved"


def test_chat_languages(client: TestClient):
    english = client.post("/chat", json={"message": "What is the flood extent?"})
    assert english.status_code == 200
    assert english.json()["language"] == "en"
    assert "NDMA" in english.json()["reply"] or "Flood Forecasting" in english.json()["reply"]
    urdu = client.post("/chat", json={"message": "سیلاب کی صورتحال کیا ہے؟"})
    assert urdu.status_code == 200
    assert urdu.json()["language"] == "ur"
    assert "فیصد" in urdu.json()["reply"] or "سیلاب" in urdu.json()["reply"]


def test_rainfall_is_mocked(client: TestClient):
    sample = {"available": True, "lat": 1, "lon": 2, "precipitation_mm": 3, "hourly_time": [], "hourly_precipitation_mm": []}
    with patch("routers.rainfall.current_rainfall", return_value=sample):
        response = client.get("/rainfall/current")
    assert response.status_code == 200
    assert response.json()["precipitation_mm"] == 3
    with patch("routers.rainfall.historical_rainfall", return_value={"available": True, "days": []}):
        historical = client.get("/rainfall/historical?start=2017-07-01&end=2017-07-12")
    assert historical.status_code == 200


def test_test_alert(client: TestClient):
    response = client.post("/alerts/test", json={"phone": "03001234567"})
    assert response.status_code == 200
    assert response.json()["delivery_status"] == "dry_run"
