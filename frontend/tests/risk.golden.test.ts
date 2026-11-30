/**
 * risk.ts must reproduce tests/risk_golden.json (contract 5.5).
 * Run: node --experimental-strip-types tests/risk.golden.test.ts   (from frontend/)
 * Uses only node:test + node:assert, so no extra test framework is needed.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { riskLevel, riskScore, simulateStorm } from "../lib/risk.ts";

const here = dirname(fileURLToPath(import.meta.url));
const golden = JSON.parse(readFileSync(resolve(here, "../../tests/risk_golden.json"), "utf-8"));
const { config: cfg, site, tolerance: tol } = golden;

test("risk cases", () => {
  for (const c of golden.risk_cases) {
    const i = c.input;
    const s = riskScore(i.extent, i.previous_extent, i.rain_mm, site, cfg);
    assert.ok(Math.abs(s - c.expected_score) <= tol, `score ${s} vs ${c.expected_score}`);
    assert.equal(riskLevel(s, cfg.levels), c.expected_level);
  }
});

test("storm cases", () => {
  for (const c of golden.storm_cases) {
    const i = c.input;
    const got = simulateStorm(i.start_extent, i.start_rain_mm, i.rain_mm_per_hour, i.hours, i.step_hours, site, cfg);
    assert.equal(got.length, c.expected_steps.length);
    let prev = -1;
    got.forEach((g, k) => {
      const e = c.expected_steps[k];
      assert.equal(g.simulated, true);
      assert.equal(g.risk_level, e.risk_level);
      for (const key of ["hour", "rain_cum_mm", "extent_pct", "risk_score"] as const) {
        assert.ok(Math.abs(g[key] - e[key]) <= tol, `${key}: ${g[key]} vs ${e[key]}`);
      }
      assert.ok(g.risk_score >= prev - tol, "non-decreasing");
      prev = g.risk_score;
    });
  }
});

test("storm validation", () => {
  for (const [r, h, s] of [[-1, 6, 1], [201, 6, 1], [10, 0, 1], [10, 73, 1], [10, 6, 7], [10, 2, 3]]) {
    assert.throws(() => simulateStorm(5, 0, r, h, s, site, cfg));
  }
});
