"""End-to-end integration verifier for Smart River Eye.

Checks:
  1. Export exists and parses against the contract
  2. Every scene's 3 image files exist and share identical dimensions
  3. Database counts match the export
  4. Every contract API endpoint returns 200 with the expected shape
  5. Storm simulation risk_score is non-decreasing and every step is simulated=True
  6. Export images are served under /static
  7. Dry-run alert dispatch writes site_alerts + alert_deliveries without sending

Usage:
    backend/.venv/Scripts/python scripts/verify_integration.py
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
BACKEND = ROOT / "backend"


def main() -> int:
    os.chdir(BACKEND)
    sys.path.insert(0, str(BACKEND))

    from fastapi.testclient import TestClient

    from config import settings
    from database import SessionLocal, init_db
    from main import app
    from models.tables import AlertDelivery, DBRegion, Scene, SiteAlert, SiteForecast, Subscriber
    from services.export_adapter import load_export, missing_images

    results: list[tuple[str, bool, str]] = []

    def record(name: str, ok: bool, detail: str) -> None:
        tag = "OK  " if ok else "FAIL"
        print(f"[{tag}] {name}: {detail}")
        results.append((name, ok, detail))

    # 1. Export exists and parses
    exp = None
    try:
        exp = load_export(settings.export_dir)
        record("export_parse", True, f"{len(exp.sites)} sites, {len(exp.scenes)} scenes (mock={exp.mock})")
    except Exception as exc:
        record("export_parse", False, str(exc))
        return 1

    # 2. Scene image files exist and match dimensions
    missing = missing_images(exp)
    dim_errors: list[str] = []
    if not missing:
        for sc in exp.scenes:
            sizes = set()
            for key in ("preview", "mask", "label"):
                with Image.open(exp.root / sc[key]) as im:
                    sizes.add(im.size)
            if len(sizes) != 1 or next(iter(sizes)) != (sc["width"], sc["height"]):
                dim_errors.append(f"{sc['scene_id']} sizes={sizes}")
    if not missing and not dim_errors:
        record("scene_images", True, f"all {len(exp.scenes) * 3} image files present with matching sizes")
    else:
        record("scene_images", False, f"missing={missing[:3]} dim_errors={dim_errors[:3]}")

    # 3. Database counts match export
    init_db()
    with SessionLocal() as db:
        db_sites = db.query(DBRegion).count()
        db_scenes = db.query(Scene).count()
        db_fcs = db.query(SiteForecast).count()
    counts_ok = (db_sites == len(exp.sites) and db_scenes == len(exp.scenes) and db_fcs == len(exp.forecasts))
    record(
        "db_counts",
        counts_ok,
        f"db(sites={db_sites}, scenes={db_scenes}, forecasts={db_fcs}) vs "
        f"export(sites={len(exp.sites)}, scenes={len(exp.scenes)}, forecasts={len(exp.forecasts)})",
    )

    # 4-7. API checks via TestClient
    sample_site = exp.sites[0]["site_id"]
    sample_scene = exp.scenes[0]["scene_id"]
    with TestClient(app) as client:
        # 4a. GET /api/health
        r = client.get("/api/health")
        ok = r.status_code == 200 and r.json().get("sites") == len(exp.sites) and r.json().get("scenes") == len(exp.scenes)
        record("api_health", ok, f"status={r.status_code} body={r.json()}")

        # 4b. GET /api/sites
        r = client.get("/api/sites")
        ok = r.status_code == 200 and r.json().get("count") == len(exp.sites)
        record("api_sites", ok, f"status={r.status_code} count={r.json().get('count')}")

        # 4c. GET /api/sites/{site_id}
        r = client.get(f"/api/sites/{sample_site}")
        ok = r.status_code == 200 and r.json().get("site_id") == sample_site and "thresholds" in r.json()
        record("api_site_detail", ok, f"status={r.status_code} site={sample_site}")

        # 4d. GET /api/sites/{site_id}/timeline
        r = client.get(f"/api/sites/{sample_site}/timeline")
        tl = r.json()
        scenes = tl.get("scenes", [])
        ok = (
            r.status_code == 200
            and tl.get("badge") == "REPLAY"
            and len(scenes) == exp.sites[0]["n_scenes"]
            and all(
                s.get("badge") == "REPLAY"
                and s.get("split_badge") in ("TRAIN", "VAL", "TEST")
                and "/static/" in s.get("preview_url", "")
                and "/static/" in s.get("mask_url", "")
                and "/static/" in s.get("label_url", "")
                for s in scenes
            )
        )
        record("api_timeline", ok, f"status={r.status_code} scenes={len(scenes)} badge={tl.get('badge')}")

        # 4e. GET /api/scenes/{scene_id}
        r = client.get(f"/api/scenes/{sample_scene}")
        ok = r.status_code == 200 and r.json().get("scene_id") == sample_scene
        record("api_scene_detail", ok, f"status={r.status_code} scene={sample_scene}")

        # 4f. GET /api/risk/config, /api/metrics, /api/evidence, /api/alerts/preview
        r1 = client.get("/api/risk/config")
        r2 = client.get("/api/metrics")
        r3 = client.get("/api/evidence")
        r4 = client.get("/api/alerts/preview")
        ev = r3.json() if r3.status_code == 200 else {}
        ok = (
            r1.status_code == 200
            and "weights" in r1.json()
            and r2.status_code == 200
            and "overall" in r2.json()
            and r3.status_code == 200
            and len(ev.get("protocols", [])) == 3
            and len(ev.get("scatter", [])) == len(exp.scenes)
            and r4.status_code == 200
            and len(r4.json().get("items", [])) == 4
        )
        record("api_config_metrics_evidence", ok, f"config={r1.status_code} metrics={r2.status_code} evidence={r3.status_code} preview={r4.status_code}")

        # 5. POST /api/simulate/storm (non-decreasing + simulated:true)
        r = client.post(
            "/api/simulate/storm",
            json={"site_id": sample_site, "rain_mm_per_hour": 25.0, "hours": 24, "step_hours": 3},
        )
        sim = r.json()
        steps = sim.get("steps", [])
        scores = [s["risk_score"] for s in steps]
        non_dec = all(scores[i] <= scores[i + 1] + 1e-9 for i in range(len(scores) - 1))
        all_sim = sim.get("simulated") is True and sim.get("badge") == "SIMULATED" and all(s.get("simulated") is True for s in steps)
        ok = r.status_code == 200 and len(steps) == 8 and non_dec and all_sim
        record("api_simulate_storm", ok, f"status={r.status_code} steps={len(steps)} scores={round(scores[0],1)}->{round(scores[-1],1)} non_decreasing={non_dec}")

        # 6. Files served under /static
        first_scene = scenes[0]
        static_paths = [f"/static/{first_scene[k]}" for k in ("preview", "mask", "label")]
        statuses = [client.get(p).status_code for p in static_paths]
        ok = all(code == 200 for code in statuses)
        record("static_files", ok, f"statuses={dict(zip(('preview', 'mask', 'label'), statuses))}")

        # 7. Dry-run alert dispatch writes rows without sending (clean up test rows after)
        sub_r = client.post(
            "/api/subscribers",
            json={
                "name": "Verify Test User",
                "phone": "0300-1234567",
                "language": "en",
                "preferred_channel": "whatsapp",
                "site_id": sample_site,
                "consent": True,
            },
        )
        sub_id = sub_r.json().get("id")
        disp_r = client.post(
            "/api/alerts/dispatch",
            json={"site_id": sample_site, "scene_id": sample_scene, "simulated": True, "dry_run": True},
        )
        disp = disp_r.json()
        alert_id = disp.get("id")
        deliveries = disp.get("deliveries", [])
        alerts_list = client.get("/api/alerts").json()
        ok = (
            sub_r.status_code == 201
            and sub_r.json().get("phone") == "+923001234567"
            and disp_r.status_code == 200
            and disp.get("dry_run") is True
            and disp.get("simulated") is True
            and len(deliveries) >= 1
            and all(
                d["channel"] == "log_preview"
                and d["status"] == "accepted"
                and "dry_run" in (d.get("error_text") or "")
                for d in deliveries
            )
            and alerts_list.get("count", 0) >= 1
        )
        record("alert_dry_run", ok, f"alert_id={alert_id} deliveries={len(deliveries)} dry_run={disp.get('dry_run')}")

        # Clean up synthetic verification subscriber/alert rows so DB stays tidy
        with SessionLocal() as db:
            if alert_id is not None:
                db.query(AlertDelivery).filter(AlertDelivery.alert_id == alert_id).delete()
                db.query(SiteAlert).filter(SiteAlert.id == alert_id).delete()
            if sub_id is not None:
                db.query(Subscriber).filter(Subscriber.id == sub_id).delete()
            db.commit()

    failed = [r for r in results if not r[1]]
    print(f"\nSummary: {len(results) - len(failed)}/{len(results)} checks OK")
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
