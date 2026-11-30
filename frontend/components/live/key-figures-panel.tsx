"use client";

import { type SceneItem } from "@/lib/sre-api";

function fmtFinite(val: number | null | undefined, digits = 1, fallback = "0.0"): string {
  if (typeof val !== "number" || !Number.isFinite(val)) return fallback;
  return val.toFixed(digits);
}

export function KeyFiguresPanel({
  scene,
  prevScene,
  displayWaterPct,
  displayRainMm,
  simulated,
  stormCumRainMm,
}: {
  scene: SceneItem | null;
  prevScene: SceneItem | null;
  displayWaterPct: number;
  displayRainMm: number;
  simulated: boolean;
  stormCumRainMm: number;
}) {
  if (!scene) {
    return (
      <div className="mc-panel rounded-2xl p-4 font-mono text-xs text-ink-muted">
        No pass selected.
      </div>
    );
  }

  const deltaPct =
    prevScene && Number.isFinite(displayWaterPct) && Number.isFinite(prevScene.water_pct)
      ? displayWaterPct - prevScene.water_pct
      : null;

  const isHeldOutTest = scene.split === "test";
  const fc = scene.forecast;

  return (
    <div className="mc-panel space-y-3.5 rounded-2xl p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-2.5">
        <span className="font-mono text-[11px] tracking-[0.14em] text-ink-muted uppercase">
          Pass Telemetry
        </span>

        {/* Split honesty badge */}
        <span
          className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold ${
            isHeldOutTest
              ? "border-risk-low/45 bg-risk-low/12 text-risk-low"
              : "border-hairline bg-void/70 text-ink-muted"
          }`}
        >
          {isHeldOutTest ? "Not seen in training" : "Used in training"}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {/* Water extent % */}
        <div className="rounded-xl border border-hairline bg-void/65 p-3">
          <div className="flex items-center justify-between font-mono text-[10px] text-ink-muted">
            <span>WATER AREA</span>
            {simulated && (
              <span className="text-[9px] font-semibold text-risk-warning">SIM</span>
            )}
          </div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-water glow-water">
            {fmtFinite(displayWaterPct, 2)}%
          </div>
          <div className="mt-1 font-mono text-[11px] tabular-nums text-ink-muted">
            {deltaPct === null ? (
              <span>Baseline pass</span>
            ) : (
              <span className={deltaPct > 0.05 ? "text-risk-warning" : "text-risk-low"}>
                {deltaPct >= 0 ? "+" : ""}
                {fmtFinite(deltaPct, 2)}% vs prev
              </span>
            )}
          </div>
        </div>

        {/* 7-day rainfall */}
        <div className="rounded-xl border border-hairline bg-void/65 p-3">
          <div className="flex items-center justify-between font-mono text-[10px] text-ink-muted">
            <span>7-DAY RAIN</span>
            {simulated && stormCumRainMm > 0 && (
              <span className="text-[9px] font-semibold text-risk-warning">
                +{fmtFinite(stormCumRainMm, 0)}mm
              </span>
            )}
          </div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-ink-primary">
            {fmtFinite(displayRainMm, 1)}
            <span className="ml-1 text-xs font-normal text-ink-muted">mm</span>
          </div>
          <div className="mt-1 font-mono text-[11px] text-ink-muted">
            Valid swath {fmtFinite(scene.valid_pct, 0)}%
          </div>
        </div>
      </div>

      {/* Forecast for next pass */}
      <div className="rounded-xl border border-hairline bg-void/65 p-3">
        <div className="flex items-center justify-between font-mono text-[10px] text-ink-muted">
          <span>NEXT-PASS FORECAST ({fc ? `+${fc.horizon_days}D` : "+12D"})</span>
          <span className="text-water">{fc ? fc.method : "n/a"}</span>
        </div>
        {fc ? (
          <div className="mt-1.5 flex flex-wrap items-baseline justify-between gap-2 font-mono">
            <span className="text-lg font-semibold tabular-nums text-ink-primary">
              {fmtFinite(fc.pred_pct, 2)}%
            </span>
            <span className="text-xs tabular-nums text-ink-muted">
              Interval [{fmtFinite(fc.lower_pct, 1)}% – {fmtFinite(fc.upper_pct, 1)}%]
            </span>
          </div>
        ) : (
          <div className="mt-1 font-mono text-xs text-ink-muted">
            No forecast interval recorded for this pass.
          </div>
        )}
      </div>
    </div>
  );
}
