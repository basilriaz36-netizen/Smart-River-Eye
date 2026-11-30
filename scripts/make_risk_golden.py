"""Write tests/risk_golden.json from backend/services/risk.py.

PROVISIONAL: the real golden file comes from Colab and replaces this one.
Cases use a fixed config (not the mock export) so the file is stable.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from services.risk import risk_level, risk_score, simulate_storm  # noqa: E402

CFG = {
    "version": "0.1",
    "weights": {"extent": 0.6, "trend": 0.25, "rain": 0.15},
    "trend_scale_pct": 6.0,
    "rain_scale_mm": 150.0,
    "levels": {"watch": 30.0, "warning": 55.0, "danger": 75.0},
    "storm": {"gain_pct_per_mm": 0.06, "cap_pct": 95.0, "base_rain_mm": 0.0},
}
SITE = {"baseline_pct": 3.25, "scale_pct": 18.5}

RISK_INPUTS = [
    (3.25, None, 0.0), (0.0, None, 0.0), (5.0, 4.0, 20.0), (12.7, 6.1, 88.3),
    (21.75, 21.75, 150.0), (30.0, 10.0, 400.0), (8.8, 12.3, 35.5), (14.1, 9.05, 61.2),
    (17.3333, 15.0, 140.0), (99.9, 0.1, 1.0), (6.0, None, 149.99), (10.0, 4.0, 75.0),
]
STORM_INPUTS = [
    (4.0, 10.0, 25.0, 24, 3), (12.5, 60.0, 50.0, 12, 2), (0.0, 0.0, 0.0, 6, 1),
    (40.0, 120.0, 200.0, 72, 6), (7.3, 33.0, 12.5, 10, 4),
]


def main() -> None:
    risk_cases = []
    for extent, prev, rain in RISK_INPUTS:
        s = risk_score(extent, prev, rain, SITE, CFG)
        risk_cases.append({"input": {"extent": extent, "previous_extent": prev, "rain_mm": rain},
                           "expected_score": s, "expected_level": risk_level(s, CFG["levels"])})
    storm_cases = []
    for se, sr, rate, hours, step in STORM_INPUTS:
        storm_cases.append({"input": {"start_extent": se, "start_rain_mm": sr, "rain_mm_per_hour": rate,
                                      "hours": hours, "step_hours": step},
                            "expected_steps": simulate_storm(se, sr, rate, hours, step, SITE, CFG)})
    golden = {"provisional": True, "source": "scripts/make_risk_golden.py (Python reference)",
              "tolerance": 1e-9, "config": CFG, "site": SITE,
              "risk_cases": risk_cases, "storm_cases": storm_cases}
    out = ROOT / "tests" / "risk_golden.json"
    out.parent.mkdir(exist_ok=True)
    out.write_text(json.dumps(golden, indent=2), encoding="utf-8")
    print(f"wrote {out} ({len(risk_cases)} risk cases, {len(storm_cases)} storm cases)")


if __name__ == "__main__":
    main()
