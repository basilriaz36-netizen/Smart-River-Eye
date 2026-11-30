"use client";

import { useMemo, useState } from "react";
import { type RiskConfig, riskLevel, riskScore } from "@/lib/risk";
import { riskDisplayLabel, riskHex } from "@/lib/sre-api";

export function ChapterRiskSandbox({ riskConfig }: { riskConfig: RiskConfig }) {
  const siteCfg = useMemo(
    () => riskConfig.sites?.redrivernorth || { baseline_pct: 3.2, scale_pct: 16.0 },
    [riskConfig],
  );

  // Three intuitive sliders driving risk.ts directly
  const [extraWaterPct, setExtraWaterPct] = useState(6.5);
  const [growthPct, setGrowthPct] = useState(2.4);
  const [rainMm, setRainMm] = useState(68);

  const computed = useMemo(() => {
    const extent = siteCfg.baseline_pct + extraWaterPct;
    const prevExtent = Math.max(0, extent - growthPct);
    const score = riskScore(extent, prevExtent, rainMm, siteCfg, riskConfig);
    const level = riskLevel(score, riskConfig.levels);
    return {
      extent,
      score,
      level,
      label: riskDisplayLabel(level),
      color: riskHex(level),
    };
  }, [extraWaterPct, growthPct, rainMm, siteCfg, riskConfig]);

  // Semi-circular arc geometry (180 deg instrument dial)
  const radius = 88;
  const circumference = Math.PI * radius;
  const dashOffset = circumference * (1 - Math.min(100, Math.max(0, computed.score)) / 100);

  return (
    <section
      id="chapter-risk"
      aria-labelledby="heading-risk"
      className="border-t border-hairline bg-void py-20 sm:py-28"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <div>
            <div className="font-mono text-xs tracking-[0.16em] text-water uppercase">
              03 · Composite Risk Formula (§5.5)
            </div>
            <h2
              id="heading-risk"
              className="mt-2 font-heading text-3xl font-bold tracking-tight text-ink-primary sm:text-5xl"
            >
              Risk, not just pixels.
            </h2>
          </div>
          <p className="max-w-md text-sm leading-relaxed text-ink-muted sm:text-base">
            A wide river in its normal channel is calm. Risk climbs when water exceeds the site baseline, expands rapidly between passes, and coincides with heavy rain.
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          {/* Interactive sliders */}
          <div className="mc-panel space-y-6 rounded-2xl p-6 lg:col-span-7">
            <div className="flex items-center justify-between border-b border-hairline pb-3 font-mono text-xs text-ink-muted">
              <span>INTERACTIVE FORMULA SANDBOX</span>
              <span className="rounded border border-risk-warning/40 bg-risk-warning/10 px-2 py-0.5 text-[10px] font-semibold text-risk-warning">
                SIMULATED INPUTS
              </span>
            </div>

            <div>
              <div className="flex justify-between text-sm">
                <label htmlFor="slider-extra-water" className="font-medium text-ink-primary">
                  Extra water above site baseline{" "}
                  <span className="font-mono text-xs text-ink-muted">
                    (weight {Math.round(riskConfig.weights.extent * 100)}%)
                  </span>
                </label>
                <span className="font-mono tabular-nums text-water">
                  +{extraWaterPct.toFixed(1)}%
                </span>
              </div>
              <input
                id="slider-extra-water"
                type="range"
                min={0}
                max={20}
                step={0.5}
                value={extraWaterPct}
                onChange={(e) => setExtraWaterPct(Number(e.target.value))}
                className="mc-slider mt-2.5 w-full"
              />
            </div>

            <div>
              <div className="flex justify-between text-sm">
                <label htmlFor="slider-growth" className="font-medium text-ink-primary">
                  How fast it grows per pass{" "}
                  <span className="font-mono text-xs text-ink-muted">
                    (weight {Math.round(riskConfig.weights.trend * 100)}%)
                  </span>
                </label>
                <span className="font-mono tabular-nums text-water">
                  +{growthPct.toFixed(1)}% / 12d
                </span>
              </div>
              <input
                id="slider-growth"
                type="range"
                min={0}
                max={8}
                step={0.2}
                value={growthPct}
                onChange={(e) => setGrowthPct(Number(e.target.value))}
                className="mc-slider mt-2.5 w-full"
              />
            </div>

            <div>
              <div className="flex justify-between text-sm">
                <label htmlFor="slider-rain" className="font-medium text-ink-primary">
                  7-day cumulative rainfall{" "}
                  <span className="font-mono text-xs text-ink-muted">
                    (weight {Math.round(riskConfig.weights.rain * 100)}%)
                  </span>
                </label>
                <span className="font-mono tabular-nums text-water">{rainMm} mm</span>
              </div>
              <input
                id="slider-rain"
                type="range"
                min={0}
                max={180}
                step={5}
                value={rainMm}
                onChange={(e) => setRainMm(Number(e.target.value))}
                className="mc-slider mt-2.5 w-full"
              />
            </div>
          </div>

          {/* Animated Risk Gauge */}
          <div className="mc-panel flex flex-col items-center justify-center rounded-2xl p-6 text-center lg:col-span-5">
            <svg
              viewBox="0 0 220 130"
              role="img"
              aria-label={`Computed risk score ${computed.score.toFixed(1)} out of 100, level ${computed.label}`}
              className="w-full max-w-[260px] overflow-visible"
            >
              {/* Track */}
              <path
                d="M 22 110 A 88 88 0 0 1 198 110"
                fill="none"
                stroke="rgba(255,255,255,0.09)"
                strokeWidth="12"
                strokeLinecap="round"
              />
              {/* Active value arc */}
              <path
                d="M 22 110 A 88 88 0 0 1 198 110"
                fill="none"
                stroke={computed.color}
                strokeWidth="12"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                style={{
                  transition: "stroke-dashoffset 220ms ease-out, stroke 220ms ease-out",
                  filter: `drop-shadow(0 0 10px ${computed.color}66)`,
                }}
              />
              <text
                x="110"
                y="88"
                textAnchor="middle"
                className="fill-ink-primary font-mono text-4xl font-bold tabular-nums"
              >
                {computed.score.toFixed(1)}
              </text>
              <text
                x="110"
                y="112"
                textAnchor="middle"
                className="fill-ink-muted font-mono text-[11px]"
              >
                SCORE / 100
              </text>
            </svg>

            <div
              className="mt-2 inline-flex items-center gap-2 rounded-full border px-3.5 py-1 font-mono text-xs font-semibold tracking-wider"
              style={{
                color: computed.color,
                borderColor: `${computed.color}55`,
                backgroundColor: `${computed.color}16`,
              }}
            >
              <span>LEVEL: {computed.label}</span>
            </div>

            <div className="mt-5 grid w-full grid-cols-4 gap-1.5 border-t border-hairline pt-4 font-mono text-[10px]">
              <div className="rounded bg-void/70 py-1.5 text-risk-low">
                LOW &lt;{riskConfig.levels.watch}
              </div>
              <div className="rounded bg-void/70 py-1.5 text-risk-watch">
                WATCH {riskConfig.levels.watch}+
              </div>
              <div className="rounded bg-void/70 py-1.5 text-risk-warning">
                WARN {riskConfig.levels.warning}+
              </div>
              <div className="rounded bg-void/70 py-1.5 text-risk-danger">
                DANGER {riskConfig.levels.danger}+
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
