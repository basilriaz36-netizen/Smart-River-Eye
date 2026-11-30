"""Risk formula — contract section 5.5 (DRAFT v0.1).

This file and frontend/lib/risk.ts must stay line-for-line equivalent.
Both are checked against tests/risk_golden.json. Do not round inside the formula.
"""

from __future__ import annotations

import math
from typing import Any, Mapping

LEVELS = ("normal", "watch", "warning", "danger")


def clamp01(x: float) -> float:
    return min(1.0, max(0.0, x))


def risk_score(
    extent: float,
    previous_extent: float | None,
    rain_mm: float,
    site_cfg: Mapping[str, Any],
    cfg: Mapping[str, Any],
) -> float:
    w = cfg["weights"]
    e = clamp01((extent - site_cfg["baseline_pct"]) / site_cfg["scale_pct"])
    t = 0.0 if previous_extent is None else clamp01((extent - previous_extent) / cfg["trend_scale_pct"])
    r = clamp01(rain_mm / cfg["rain_scale_mm"])
    return 100.0 * (w["extent"] * e + w["trend"] * t + w["rain"] * r)


def risk_level(score: float, levels: Mapping[str, float]) -> str:
    if score >= levels["danger"]:
        return "danger"
    if score >= levels["warning"]:
        return "warning"
    if score >= levels["watch"]:
        return "watch"
    return "normal"


def validate_storm(rain_mm_per_hour: float, hours: float, step_hours: float) -> None:
    if not (0 <= rain_mm_per_hour <= 200):
        raise ValueError("rain_mm_per_hour must be between 0 and 200")
    if not (1 <= hours <= 72):
        raise ValueError("hours must be between 1 and 72")
    if not (1 <= step_hours <= 6):
        raise ValueError("step_hours must be between 1 and 6")
    if step_hours > hours:
        raise ValueError("step_hours must not exceed hours")


def simulate_storm(
    start_extent: float,
    start_rain_mm: float,
    rain_mm_per_hour: float,
    hours: float,
    step_hours: float,
    site_cfg: Mapping[str, Any],
    cfg: Mapping[str, Any],
    levels: Mapping[str, float] | None = None,
) -> list[dict]:
    validate_storm(rain_mm_per_hour, hours, step_hours)
    storm = cfg["storm"]
    lv = levels or cfg["levels"]
    steps: list[dict] = []
    extent = start_extent
    rain_cum = 0.0
    n = math.floor(hours / step_hours)
    for k in range(1, n + 1):
        rain_step = rain_mm_per_hour * step_hours
        rain_cum += rain_step
        extent = min(storm["cap_pct"], extent + storm["gain_pct_per_mm"] * rain_step * (1 - extent / 100.0))
        score = risk_score(extent, start_extent, start_rain_mm + rain_cum, site_cfg, cfg)
        steps.append(
            {
                "step": k,
                "hour": k * step_hours,
                "rain_cum_mm": rain_cum,
                "extent_pct": extent,
                "risk_score": score,
                "risk_level": risk_level(score, lv),
                "simulated": True,
            }
        )
    return steps
