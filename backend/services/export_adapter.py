"""ADAPTER LAYER — the only place that knows the on-disk sre_export format.

Everything else in the backend reads plain dicts returned from here. When the
real Colab export differs from docs/00_Plan_and_Integration_Contract.md,
fix the mapping in this file and nowhere else. Every field this adapter has to
invent or derive is listed in DERIVED_FIELDS so it can be reported.
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path

REQUIRED_FILES = ("read_log.json", "sites.json", "scenes.json", "forecasts.json", "risk_config.json", "metrics.json")
SITE_KEYS = ("site_id", "name", "country", "bounds", "centroid", "n_scenes")
SCENE_KEYS = ("scene_id", "site_id", "index", "acquired_at", "split", "width", "height",
              "water_pct", "label_water_pct", "valid_pct", "rain_mm_7d", "preview", "mask", "label")
FORECAST_KEYS = ("site_id", "after_scene_id", "horizon_days", "pred_pct", "lower_pct", "upper_pct", "method")
RISK_KEYS = ("weights", "trend_scale_pct", "rain_scale_mm", "levels", "sites", "storm")
SPLITS = ("train", "val", "test")

# Fields not present in the export that the adapter fills in. Empty = nothing invented.
DERIVED_FIELDS: list[str] = []


class ExportError(ValueError):
    """Raised with a human-readable reason when the export breaks the contract."""


@dataclass
class Export:
    root: Path
    read_log: dict
    sites: list[dict]
    scenes: list[dict]
    forecasts: list[dict]
    risk_config: dict
    metrics: dict
    warnings: list[str] = field(default_factory=list)

    @property
    def mock(self) -> bool:
        return bool(self.read_log.get("mock", False))


def _load(root: Path, name: str):
    path = root / name
    if not path.exists():
        raise ExportError(f"missing {name} in {root}")
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        raise ExportError(f"{name} is not valid JSON: {exc}") from exc


def _require(obj: dict, keys: tuple[str, ...], where: str) -> None:
    missing = [k for k in keys if k not in obj]
    if missing:
        raise ExportError(f"{where} is missing required keys: {', '.join(missing)}")


def load_export(root: str | Path) -> Export:
    root = Path(root).resolve()
    if not root.is_dir():
        raise ExportError(f"export folder not found: {root}")
    data = {name: _load(root, name) for name in REQUIRED_FILES}

    sites = data["sites.json"]
    scenes = data["scenes.json"]
    forecasts = data["forecasts.json"]
    risk = data["risk_config.json"]
    for s in sites:
        _require(s, SITE_KEYS, f"site {s.get('site_id', '?')}")
    site_ids = {s["site_id"] for s in sites}
    for sc in scenes:
        _require(sc, SCENE_KEYS, f"scene {sc.get('scene_id', '?')}")
        if sc["site_id"] not in site_ids:
            raise ExportError(f"scene {sc['scene_id']} references unknown site {sc['site_id']}")
        if sc["split"] not in SPLITS:
            raise ExportError(f"scene {sc['scene_id']} has split {sc['split']!r}; expected one of {SPLITS}")
    for f in forecasts:
        _require(f, FORECAST_KEYS, f"forecast after {f.get('after_scene_id', '?')}")
    _require(risk, RISK_KEYS, "risk_config.json")
    for sid in site_ids:
        if sid not in risk["sites"]:
            raise ExportError(f"risk_config.json has no baseline/scale for site {sid}")

    exp = Export(root, data["read_log.json"], sites, sorted(scenes, key=lambda r: (r["site_id"], r["acquired_at"])),
                 forecasts, risk, data["metrics.json"])
    for s in sites:
        n = sum(1 for sc in scenes if sc["site_id"] == s["site_id"])
        if n != s["n_scenes"]:
            exp.warnings.append(f"site {s['site_id']}: sites.json says {s['n_scenes']} scenes, scenes.json has {n}")
    w = risk["weights"]
    if abs(w["extent"] + w["trend"] + w["rain"] - 1.0) > 1e-6:
        exp.warnings.append("risk weights do not sum to 1")
    return exp


def missing_images(exp: Export) -> list[str]:
    out = []
    for sc in exp.scenes:
        for key in ("preview", "mask", "label"):
            if not (exp.root / sc[key]).is_file():
                out.append(f"{sc['scene_id']}:{key}")
    return out
