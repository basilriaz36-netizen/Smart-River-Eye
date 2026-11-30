"""Tests for Stage 3 WhatsApp alert pipeline (docs/03_WhatsApp_Alerts_Setup_and_Masterprompt.md)."""

from __future__ import annotations

import sys
from datetime import datetime, timezone
from unittest.mock import MagicMock, patch

import pytest
from fastapi.testclient import TestClient

from config import settings
from database import SessionLocal
from models.tables import AlertDelivery, DBRegion, Scene, SiteAlert, Subscriber
from services.alert_dispatch import (
    VALID_DELIVERY_STATUSES,
    build_message,
    build_test_message,
    format_meta_error,
    normalize_pk_phone,
)


@pytest.fixture
def seeded_alert_env(client: TestClient, monkeypatch: pytest.MonkeyPatch):
    """Ensure one site + scene exist and reset alert credentials/tables cleanly."""
    monkeypatch.setattr(settings, "alert_dry_run", False)
    monkeypatch.setattr(settings, "alert_cooldown_minutes", 30)
    monkeypatch.setattr(settings, "demo_allowed_phones", "")
    monkeypatch.setattr(settings, "whatsapp_token", "")
    monkeypatch.setattr(settings, "whatsapp_phone_number_id", "")
    monkeypatch.setattr(settings, "callmebot_api_key", "")

    db = SessionLocal()
    for tbl in (AlertDelivery, SiteAlert, Subscriber, Scene, DBRegion):
        db.query(tbl).delete()

    region = DBRegion(
        site_id="bangladesh",
        name="Bangladesh (Sylhet basin)",
        country="Bangladesh",
        west=90.54,
        south=23.54,
        east=93.74,
        north=27.01,
        centroid_lat=25.275,
        centroid_lon=92.14,
        n_scenes=1,
        baseline_pct=9.5,
        scale_pct=8.0,
        w_extent=0.6,
        w_trend=0.25,
        w_rain=0.15,
        trend_scale_pct=6.0,
        rain_scale_mm=150.0,
        watch=30.0,
        warning=55.0,
        danger=75.0,
    )
    scene = Scene(
        scene_id="bangladesh_20170326t115609",
        site_id="bangladesh",
        index=1,
        acquired_at=datetime(2017, 3, 26, 11, 56, 9, tzinfo=timezone.utc),
        split="train",
        width=384,
        height=384,
        water_pct=17.0,
        label_water_pct=16.8,
        valid_pct=100.0,
        rain_mm_7d=142.0,
        preview="scenes/bangladesh/bangladesh_20170326t115609/preview.webp",
        mask="scenes/bangladesh/bangladesh_20170326t115609/mask.png",
        label="scenes/bangladesh/bangladesh_20170326t115609/label.png",
        risk_score=78.4,
        risk_level="danger",
    )
    db.add(region)
    db.add(scene)
    db.commit()
    db.close()
    yield client


def test_credentials_absent_produces_failed_providers_and_log_preview_fallback(
    seeded_alert_env: TestClient,
):
    """CHECK: With credentials absent, dispatching to a subscriber produces
    'failed' for external providers and an accepted 'log_preview' fallback entry,
    never raising an exception and never reporting 'delivered'."""
    sub_res = seeded_alert_env.post(
        "/api/subscribers",
        json={
            "name": "Ayesha Khan",
            "phone": "0300-1234567",
            "language": "en",
            "preferred_channel": "whatsapp",
            "site_id": "bangladesh",
            "consent": True,
        },
    )
    assert sub_res.status_code == 201
    assert sub_res.json()["phone"] == "+923001234567"

    disp_res = seeded_alert_env.post(
        "/api/alerts/dispatch",
        json={"site_id": "bangladesh", "simulated": False},
    )
    assert disp_res.status_code == 200
    body = disp_res.json()

    deliveries = body["deliveries"]
    assert [(d["channel"], d["status"]) for d in deliveries] == [
        ("meta_whatsapp", "failed"),
        ("callmebot", "failed"),
        ("log_preview", "accepted"),
    ]
    for d in deliveries:
        assert d["status"] in VALID_DELIVERY_STATUSES
        assert d["status"] != "delivered"

    assert len(body["previews"]) == 1
    assert body["previews"][0]["channel"] == "log_preview"
    assert "[REPLAY]" in body["previews"][0]["message"]
    assert "17.0% of valid land area" in body["previews"][0]["message"]

    # Also verify POST /api/alerts/test without credentials
    test_res = seeded_alert_env.post(
        "/api/alerts/test",
        json={"phone": "0321 7654321", "name": "Panel Examiner", "language": "ur"},
    )
    assert test_res.status_code == 200
    tbody = test_res.json()
    assert tbody["normalized_phone"] == "+923217654321"
    assert [(d["channel"], d["status"]) for d in tbody["deliveries"]] == [
        ("meta_whatsapp", "failed"),
        ("callmebot", "failed"),
        ("log_preview", "accepted"),
    ]
    assert "[TEST ALERT | ٹیسٹ الرٹ]" in tbody["previews"][0]["message"]


@pytest.mark.parametrize(
    "raw,expected",
    [
        ("03001234567", "+923001234567"),
        ("0300-1234567", "+923001234567"),
        ("0300 123 4567", "+923001234567"),
        ("923001234567", "+923001234567"),
        ("00923001234567", "+923001234567"),
        ("3001234567", "+923001234567"),
        ("+9203001234567", "+923001234567"),
        ("+923001234567", "+923001234567"),
        ("+8801712345678", "+8801712345678"),
    ],
)
def test_pakistani_phone_normalisation(raw: str, expected: str):
    assert normalize_pk_phone(raw) == expected


@pytest.mark.parametrize("bad", ["", "0300123", "+924211122233", "12345", "not-a-phone"])
def test_invalid_phone_rejected(bad: str):
    with pytest.raises(ValueError):
        normalize_pk_phone(bad)


def test_bilingual_templates_are_honest():
    when = datetime(2018, 9, 18, 23, 10, tzinfo=timezone.utc)
    en = build_message("Sylhet", "danger", 81.2, 18.4, when, simulated=True, language="en", rain_mm=120.0)
    ur = build_message("Sylhet", "danger", 81.2, 18.4, when, simulated=False, language="ur", rain_mm=120.0)
    assert "[SIMULATED]" in en and "18.4% of valid land area" in en and "metres" not in en.lower()
    assert "[REPLAY | سیٹلائٹ ری پلے]" in ur and "شدید خطرہ" in ur and "18.4%" in ur
    assert "[TEST ALERT]" in build_test_message("Ali", "Sylhet", "en")
    assert "ٹیسٹ الرٹ" in build_test_message("علی", "Sylhet", "ur")


def test_meta_error_mapping_and_callmebot_fallback(
    seeded_alert_env: TestClient,
    monkeypatch: pytest.MonkeyPatch,
):
    monkeypatch.setattr(settings, "whatsapp_token", "fake-meta-token")
    monkeypatch.setattr(settings, "whatsapp_phone_number_id", "123456789")
    monkeypatch.setattr(settings, "callmebot_api_key", "fake-cmb-key")

    # Verify known Meta error codes map to friendly explanations
    msg_131030 = format_meta_error(400, {"error": {"code": 131030, "message": "(#131030) Recipient phone number not in allowed list"}})
    msg_190 = format_meta_error(401, {"error": {"code": 190, "message": "Invalid OAuth access token"}})
    msg_131047 = format_meta_error(400, {"error": {"code": 131047, "message": "Re-engagement message"}})
    assert "test-number allowed list" in msg_131030
    assert "WHATSAPP_TOKEN" in msg_190
    assert "24-hour" in msg_131047

    seeded_alert_env.post(
        "/api/subscribers",
        json={"name": "Bilal", "phone": "03331234567", "language": "en", "consent": True},
    )

    # Meta fails with 131030 -> falls through to CallMeBot -> CallMeBot returns 200 -> accepted!
    meta_resp = MagicMock(status_code=400, text='{"error":{"code":131030}}')
    meta_resp.json.return_value = {"error": {"code": 131030, "message": "not in allowed list"}}
    cmb_resp = MagicMock(status_code=200, text="Message queued by CallMeBot")

    with patch("services.alert_dispatch.httpx.post", return_value=meta_resp), patch(
        "services.alert_dispatch.httpx.get", return_value=cmb_resp
    ):
        res = seeded_alert_env.post(
            "/api/alerts/dispatch",
            json={"site_id": "bangladesh", "force": True},
        )
    assert res.status_code == 200
    deliveries = res.json()["deliveries"]
    assert [(d["channel"], d["status"]) for d in deliveries] == [
        ("meta_whatsapp", "failed"),
        ("callmebot", "accepted"),
    ]
    assert "131030" in deliveries[0]["error_text"]
    assert res.json()["previews"] == []


def test_meta_success_stops_chain_with_accepted_status(
    seeded_alert_env: TestClient,
    monkeypatch: pytest.MonkeyPatch,
):
    monkeypatch.setattr(settings, "whatsapp_token", "valid-token")
    monkeypatch.setattr(settings, "whatsapp_phone_number_id", "987654321")

    seeded_alert_env.post(
        "/api/subscribers",
        json={"name": "Zainab", "phone": "03121234567", "language": "ur", "consent": True},
    )

    meta_ok = MagicMock(status_code=200, text='{"messages":[{"id":"wamid.TEST123"}]}')
    meta_ok.json.return_value = {"messages": [{"id": "wamid.TEST123"}]}

    with patch("services.alert_dispatch.httpx.post", return_value=meta_ok) as mock_post, patch(
        "services.alert_dispatch.httpx.get"
    ) as mock_get:
        res = seeded_alert_env.post("/api/alerts/dispatch", json={"site_id": "bangladesh", "force": True})

    assert res.status_code == 200
    mock_post.assert_called_once()
    mock_get.assert_not_called()
    deliveries = res.json()["deliveries"]
    assert len(deliveries) == 1
    assert deliveries[0]["channel"] == "meta_whatsapp"
    assert deliveries[0]["status"] == "accepted"
    assert deliveries[0]["provider_message_id"] == "wamid.TEST123"


def test_demo_allowed_phones_blocks_unlisted_recipients(
    seeded_alert_env: TestClient,
    monkeypatch: pytest.MonkeyPatch,
):
    monkeypatch.setattr(settings, "whatsapp_token", "valid-token")
    monkeypatch.setattr(settings, "whatsapp_phone_number_id", "987654321")
    monkeypatch.setattr(settings, "demo_allowed_phones", "0300-1111111")

    with patch("services.alert_dispatch.httpx.post") as mock_post:
        res = seeded_alert_env.post(
            "/api/alerts/test",
            json={"phone": "0300-9999999", "name": "Unlisted Phone"},
        )
    assert res.status_code == 200
    mock_post.assert_not_called()
    deliveries = res.json()["deliveries"]
    assert [(d["channel"], d["status"]) for d in deliveries] == [
        ("meta_whatsapp", "failed"),
        ("callmebot", "failed"),
        ("log_preview", "accepted"),
    ]
    assert "DEMO_ALLOWED_PHONES" in deliveries[0]["error_text"]


def test_cooldown_suppresses_duplicates_until_presenter_forces(
    seeded_alert_env: TestClient,
):
    seeded_alert_env.post(
        "/api/subscribers",
        json={"name": "Presenter", "phone": "03451234567", "consent": True},
    )

    first = seeded_alert_env.post("/api/alerts/dispatch", json={"site_id": "bangladesh"})
    assert first.status_code == 200
    assert first.json()["cooldown_skipped"] is False

    second = seeded_alert_env.post("/api/alerts/dispatch", json={"site_id": "bangladesh"})
    assert second.status_code == 200
    assert second.json()["cooldown_skipped"] is True
    assert second.json()["cooldown_remaining_seconds"] > 0
    assert second.json()["deliveries"][0]["channel"] == "log_preview"

    forced = seeded_alert_env.post("/api/alerts/dispatch", json={"site_id": "bangladesh", "force": True})
    assert forced.status_code == 200
    assert forced.json()["cooldown_skipped"] is False
    assert [(d["channel"], d["status"]) for d in forced.json()["deliveries"]] == [
        ("meta_whatsapp", "failed"),
        ("callmebot", "failed"),
        ("log_preview", "accepted"),
    ]


def test_twilio_is_not_imported():
    assert "twilio" not in sys.modules
