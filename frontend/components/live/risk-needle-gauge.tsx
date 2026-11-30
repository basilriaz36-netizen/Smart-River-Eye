"use client";

import { type RiskLevel } from "@/lib/risk";
import { riskDisplayLabel, riskHex } from "@/lib/sre-api";

function safeScore(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.min(100, Math.max(0, n));
}

export function RiskNeedleGauge({
  score,
  level,
  simulated,
  interpolated,
  reducedMotion,
}: {
  score: number;
  level: RiskLevel;
  simulated: boolean;
  interpolated: boolean;
  reducedMotion: boolean;
}) {
  const clamped = safeScore(score);
  const label = riskDisplayLabel(level);
  const color = riskHex(level);
  const shouldPulse = !reducedMotion && (level === "warning" || level === "danger");

  // Semi-circle dial: 0 -> -90deg (left), 50 -> 0deg (up), 100 -> +90deg (right)
  const angleDeg = -90 + (clamped / 100) * 180;
  const radius = 84;
  const circumference = Math.PI * radius;
  const dashOffset = circumference * (1 - clamped / 100);

  return (
    <div className="mc-panel rounded-2xl p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[11px] tracking-[0.14em] text-ink-muted uppercase">
          Composite Flood Risk
        </span>

        {simulated ? (
          <span className="rounded border border-risk-warning/50 bg-risk-warning/15 px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-risk-warning">
            SIMULATED
          </span>
        ) : interpolated ? (
          <span
            title="Interpolated between passes: water extent is eased between consecutive 12-day radar passes and recomputed every frame with risk.ts"
            className="cursor-help rounded border border-water/35 bg-water/10 px-2 py-0.5 font-mono text-[10px] text-water"
          >
            INTERPOLATED ⓘ
          </span>
        ) : (
          <span className="rounded border border-hairline bg-void/70 px-2 py-0.5 font-mono text-[10px] text-ink-muted">
            REPLAY PASS
          </span>
        )}
      </div>

      <div className="mt-2 flex flex-col items-center">
        <svg
          viewBox="0 0 220 128"
          role="img"
          aria-label={`Risk score ${Math.round(clamped)} out of 100, level ${label}`}
          className="w-full max-w-[240px] overflow-visible"
        >
          {/* Background dial arc */}
          <path
            d="M 26 108 A 84 84 0 0 1 194 108"
            fill="none"
            stroke="rgba(255,255,255,0.09)"
            strokeWidth="11"
            strokeLinecap="round"
          />

          {/* Filled value arc */}
          <path
            d="M 26 108 A 84 84 0 0 1 194 108"
            fill="none"
            stroke={color}
            strokeWidth="11"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            style={{
              filter: `drop-shadow(0 0 8px ${color}66)`,
              transition: interpolated || reducedMotion ? "none" : "stroke-dashoffset 180ms ease-out",
            }}
          />

          {/* Scale tick marks at 0, 30, 55, 75, 100 */}
          {[0, 30, 55, 75, 100].map((tick) => {
            const rad = ((-180 + (tick / 100) * 180) * Math.PI) / 180;
            const x1 = 110 + Math.cos(rad) * 70;
            const y1 = 108 + Math.sin(rad) * 70;
            const x2 = 110 + Math.cos(rad) * 77;
            const y2 = 108 + Math.sin(rad) * 77;
            return (
              <line
                key={tick}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke="rgba(255,255,255,0.28)"
                strokeWidth="1.5"
              />
            );
          })}

          {/* Physical pivoting needle */}
          <g
            transform={`translate(110, 108) rotate(${angleDeg.toFixed(2)})`}
            style={{
              transition: interpolated || reducedMotion ? "none" : "transform 180ms ease-out",
            }}
          >
            <polygon points="-2.5,0 0,-68 2.5,0" fill={color} />
            <circle cx="0" cy="0" r="5.5" fill="#0B121B" stroke={color} strokeWidth="2.5" />
          </g>
        </svg>

        {/* Large numeric score + pulsing level badge */}
        <div className="-mt-2 flex items-baseline gap-3">
          <span
            className="font-mono text-5xl font-bold tabular-nums tracking-tight"
            style={{
              color,
              textShadow: `0 0 20px ${color}44`,
            }}
          >
            {Math.round(clamped)}
          </span>
          <span className="font-mono text-sm text-ink-muted">/ 100</span>
        </div>

        <div
          className={`mt-2 inline-flex items-center gap-2 rounded-full border px-3.5 py-1 font-mono text-xs font-bold tracking-[0.14em] ${
            shouldPulse ? "animate-pulse" : ""
          }`}
          style={{
            color,
            borderColor: `${color}66`,
            backgroundColor: `${color}1A`,
          }}
        >
          <span
            className="h-2 w-2 rounded-full"
            style={{ backgroundColor: color, boxShadow: `0 0 8px ${color}` }}
          />
          <span>{label}</span>
        </div>
      </div>
    </div>
  );
}
