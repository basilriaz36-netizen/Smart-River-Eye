"""risk.py must reproduce tests/risk_golden.json (contract 5.5)."""

import json
from pathlib import Path

import pytest

from services.risk import risk_level, risk_score, simulate_storm

GOLDEN = json.loads((Path(__file__).resolve().parents[2] / "tests" / "risk_golden.json").read_text(encoding="utf-8"))
CFG, SITE, TOL = GOLDEN["config"], GOLDEN["site"], GOLDEN["tolerance"]


@pytest.mark.parametrize("case", GOLDEN["risk_cases"])
def test_risk_case(case):
    i = case["input"]
    s = risk_score(i["extent"], i["previous_extent"], i["rain_mm"], SITE, CFG)
    assert abs(s - case["expected_score"]) <= TOL
    assert risk_level(s, CFG["levels"]) == case["expected_level"]


@pytest.mark.parametrize("case", GOLDEN["storm_cases"])
def test_storm_case(case):
    i = case["input"]
    got = simulate_storm(i["start_extent"], i["start_rain_mm"], i["rain_mm_per_hour"], i["hours"], i["step_hours"], SITE, CFG)
    exp = case["expected_steps"]
    assert len(got) == len(exp)
    prev = -1.0
    for g, e in zip(got, exp):
        assert g["simulated"] is True
        assert g["risk_level"] == e["risk_level"]
        for k in ("hour", "rain_cum_mm", "extent_pct", "risk_score"):
            assert abs(g[k] - e[k]) <= TOL, k
        assert g["risk_score"] >= prev - TOL  # non-decreasing
        prev = g["risk_score"]


@pytest.mark.parametrize("bad", [(-1, 6, 1), (201, 6, 1), (10, 0, 1), (10, 73, 1), (10, 6, 7), (10, 2, 3)])
def test_storm_validation(bad):
    with pytest.raises(ValueError):
        simulate_storm(5, 0, *bad, SITE, CFG)
