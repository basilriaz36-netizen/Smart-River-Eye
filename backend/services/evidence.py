"""Evidence bundle for the examination panel (GET /api/evidence).

Everything here is either passed through from the export (metrics.json,
read_log.json) or computed from seeded scenes/forecasts. Nothing is invented:
if the export lacks a field, it is returned as null and listed in
`missing_fields` so the UI can say so.

frontend/lib/evidence.ts mirrors this for static mode.
"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from models.tables import DBRegion, Scene, SiteForecast
from services.seeding import get_meta

PROTOCOL_ORDER = ("same_river_later_dates", "unseen_us_river", "south_asia_transfer")


def _mean(xs: list[float]) -> float | None:
    return sum(xs) / len(xs) if xs else None


def build_evidence(db: Session) -> dict:
    metrics = get_meta(db, "metrics") or {}
    read_log = get_meta(db, "read_log") or {}
    regions = {r.site_id: r for r in db.scalars(select(DBRegion)).all()}
    scenes = db.scalars(select(Scene).order_by(Scene.site_id, Scene.acquired_at)).all()
    fcs = {f.after_scene_id: f for f in db.scalars(select(SiteForecast)).all()}

    missing: list[str] = []

    # 1. Protocols (pass-through)
    raw_protocols = metrics.get("protocols")
    protocols = []
    if isinstance(raw_protocols, dict):
        keys = [k for k in PROTOCOL_ORDER if k in raw_protocols] + [k for k in raw_protocols if k not in PROTOCOL_ORDER]
        for k in keys:
            p = raw_protocols[k]
            protocols.append({"key": k, **p})
    else:
        missing.append("metrics.protocols")

    limitations = metrics.get("limitations")
    if not isinstance(limitations, list):
        missing.append("metrics.limitations")
        limitations = []

    # 2. Predicted vs expert-label extent per scene (computed)
    scatter = [
        {
            "scene_id": s.scene_id,
            "site_id": s.site_id,
            "split": s.split,
            "predicted_pct": s.water_pct,
            "label_pct": s.label_water_pct,
        }
        for s in scenes
        if s.label_water_pct is not None
    ]

    # 3. Forecast error vs persistence (computed: forecast after pass k vs actual pass k+1)
    by_site: dict[str, list[Scene]] = {}
    for s in scenes:
        by_site.setdefault(s.site_id, []).append(s)
    points, per_site_fc = [], []
    for sid, rows in by_site.items():
        model_err, persist_err, inside = [], [], 0
        for a, b in zip(rows, rows[1:]):
            fc = fcs.get(a.scene_id)
            if fc is None:
                continue
            me = abs(fc.pred_pct - b.water_pct)
            pe = abs(a.water_pct - b.water_pct)
            hit = fc.lower_pct <= b.water_pct <= fc.upper_pct
            inside += int(hit)
            model_err.append(me)
            persist_err.append(pe)
            points.append({"site_id": sid, "target_scene_id": b.scene_id, "actual_pct": b.water_pct,
                           "forecast_pct": fc.pred_pct, "persistence_pct": a.water_pct,
                           "lower_pct": fc.lower_pct, "upper_pct": fc.upper_pct, "inside_interval": hit})
        if model_err:
            per_site_fc.append({"site_id": sid, "name": regions[sid].name if sid in regions else sid,
                                "n": len(model_err), "mae_model": _mean(model_err),
                                "mae_persistence": _mean(persist_err),
                                "interval_coverage": inside / len(model_err)})
    all_m = [p["forecast_pct"] - p["actual_pct"] for p in points]
    all_p = [p["persistence_pct"] - p["actual_pct"] for p in points]
    forecast = {
        "method": next(iter(fcs.values())).method if fcs else None,
        "per_site": per_site_fc,
        "overall": {
            "n": len(points),
            "mae_model": _mean([abs(x) for x in all_m]),
            "mae_persistence": _mean([abs(x) for x in all_p]),
            "interval_coverage": (sum(p["inside_interval"] for p in points) / len(points)) if points else None,
        },
        "points": points,
    }

    # 4. Read-success rate per site (pass-through)
    per_site_read = read_log.get("per_site")
    read_success = []
    if isinstance(per_site_read, dict):
        for sid, r in per_site_read.items():
            exp = r.get("expected") or 0
            read_success.append({"site_id": sid, "name": regions[sid].name if sid in regions else sid,
                                 "expected": exp, "read": r.get("read", 0),
                                 "rate": (r.get("read", 0) / exp) if exp else None,
                                 "notes": r.get("notes", [])})
    else:
        missing.append("read_log.per_site")

    return {
        "mock": bool(read_log.get("mock", False)),
        "model": metrics.get("model"),
        "threshold": metrics.get("threshold"),
        "overall": metrics.get("overall"),
        "protocols": protocols,
        "limitations": limitations,
        "scatter": scatter,
        "forecast": forecast,
        "read_success": read_success,
        "data_card": {
            "source": read_log.get("source"),
            "generated_at": read_log.get("generated_at"),
            "contract_version": read_log.get("contract_version"),
            "notes": read_log.get("notes", []),
        },
        "missing_fields": missing,
    }
