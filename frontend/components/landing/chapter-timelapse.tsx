"use client";

import { useEffect, useMemo, useState } from "react";
import { useReducedMotion } from "framer-motion";
import {
  type SceneItem,
  preloadSceneImages,
  riskDisplayLabel,
  riskHex,
} from "@/lib/sre-api";

export function ChapterTimelapse({ scenes }: { scenes: SceneItem[] }) {
  const prefersReducedMotion = useReducedMotion();
  const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    setPlaying(!prefersReducedMotion);
  }, [prefersReducedMotion]);

  useEffect(() => {
    if (!playing || scenes.length <= 1) return;
    const timer = window.setInterval(() => {
      setIdx((prev) => (prev + 1) % scenes.length);
    }, 1150);
    return () => window.clearInterval(timer);
  }, [playing, scenes.length]);

  useEffect(() => {
    if (!scenes.length) return;
    preloadSceneImages(scenes[(idx + 1) % scenes.length]);
  }, [idx, scenes]);

  const active = scenes[idx] || scenes[0];
  const maxWater = useMemo(
    () => Math.max(20, ...scenes.map((s) => s.water_pct)),
    [scenes],
  );

  // Build progressive SVG coordinates so the extent curve draws itself as passes advance
  const chartGeom = useMemo(() => {
    const w = 520;
    const h = 140;
    const padX = 14;
    const padY = 16;
    const pts = scenes.map((s, i) => {
      const x =
        scenes.length === 1
          ? w / 2
          : padX + (i / (scenes.length - 1)) * (w - padX * 2);
      const y = h - padY - (s.water_pct / maxWater) * (h - padY * 2);
      return { x, y, scene: s };
    });
    const fullPath = pts
      .map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
      .join(" ");
    const drawnPts = pts.slice(0, idx + 1);
    const drawnLine = drawnPts
      .map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
      .join(" ");
    const drawnArea =
      drawnPts.length > 0
        ? `${drawnLine} L${drawnPts[drawnPts.length - 1].x.toFixed(1)},${h - padY} L${drawnPts[0].x.toFixed(1)},${h - padY} Z`
        : "";
    return { w, h, padY, pts, fullPath, drawnLine, drawnArea, activePt: pts[idx] || pts[0] };
  }, [scenes, idx, maxWater]);

  if (!active) return null;

  const dateLabel = active.acquired_at.slice(0, 10);
  const levelLabel = riskDisplayLabel(active.risk_level);
  const levelColor = riskHex(active.risk_level);

  return (
    <section
      id="chapter-timelapse"
      aria-labelledby="heading-timelapse"
      className="border-t border-hairline bg-surface/35 py-20 sm:py-28"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <div>
            <div className="font-mono text-xs tracking-[0.16em] text-water uppercase">
              02 · Multi-Temporal Sequence
            </div>
            <h2
              id="heading-timelapse"
              className="mt-2 font-heading text-3xl font-bold tracking-tight text-ink-primary sm:text-5xl"
            >
              {scenes.length} passes. One flood.
            </h2>
          </div>
          <p className="max-w-md text-sm leading-relaxed text-ink-muted sm:text-base">
            Sentinel-1 revisits roughly every 12 days, capturing rising inundation and recession across the same basin footprint.
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left: Time-lapse radar + cyan mask */}
          <div className="mc-panel overflow-hidden rounded-2xl p-2.5 lg:col-span-7">
            <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl bg-void sm:aspect-[16/10]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={active.preview_url}
                alt={`Radar pass ${idx + 1} of ${scenes.length} acquired on ${dateLabel}`}
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover brightness-[0.78] contrast-[1.18]"
              />
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 isolate mix-blend-screen">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={active.mask_url}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-water mix-blend-multiply" />
              </div>

              <div className="absolute left-3 top-3 flex items-center gap-2 rounded border border-hairline bg-void/85 px-2.5 py-1 font-mono text-[11px] backdrop-blur-sm">
                <span className="rounded bg-water/15 px-1.5 py-0.5 text-[10px] font-semibold text-water">
                  REPLAY
                </span>
                <span className="tabular-nums text-ink-primary">{dateLabel}</span>
              </div>

              <div className="absolute right-3 top-3 rounded border border-hairline bg-void/85 px-2.5 py-1 font-mono text-[11px] tabular-nums text-ink-muted backdrop-blur-sm">
                PASS {String(idx + 1).padStart(2, "0")}/{String(scenes.length).padStart(2, "0")}
              </div>
            </div>

            {/* Transport controls */}
            <div className="mt-3 flex items-center gap-3 px-1">
              <button
                type="button"
                onClick={() => setPlaying((p) => !p)}
                aria-label={playing ? "Pause pass replay" : "Play pass replay"}
                className="inline-flex h-8 items-center justify-center rounded-lg border border-hairline bg-void/80 px-3 font-mono text-xs text-ink-primary hover:border-water/50 hover:text-water focus-visible:outline focus-visible:outline-2 focus-visible:outline-water"
              >
                {playing ? "PAUSE" : "PLAY"}
              </button>
              <input
                type="range"
                min={0}
                max={Math.max(0, scenes.length - 1)}
                value={idx}
                onChange={(e) => {
                  setPlaying(false);
                  setIdx(Number(e.target.value));
                }}
                aria-label="Select radar pass index"
                className="mc-slider flex-1"
              />
            </div>
          </div>

          {/* Right: Counting water extent readout + self-drawing extent chart */}
          <div className="mc-panel flex flex-col justify-between rounded-2xl p-6 lg:col-span-5">
            <div>
              <div className="flex items-center justify-between font-mono text-xs text-ink-muted">
                <span>WATER EXTENT (% OF VALID AREA)</span>
                <span
                  className="rounded border px-2 py-0.5 text-[10px] font-semibold"
                  style={{
                    color: levelColor,
                    borderColor: `${levelColor}55`,
                    backgroundColor: `${levelColor}14`,
                  }}
                >
                  {levelLabel}
                </span>
              </div>

              <div className="mt-3 flex items-baseline gap-3">
                <span className="font-mono text-5xl font-bold tabular-nums text-water glow-water sm:text-6xl">
                  {active.water_pct.toFixed(1)}%
                </span>
                <span className="font-mono text-xs tabular-nums text-ink-muted">
                  7d rain {active.rain_mm_7d.toFixed(0)} mm
                </span>
              </div>
              <p className="mt-1.5 text-xs text-ink-muted">
                Measured as flooded share of valid radar pixels — never river depth in metres.
              </p>
            </div>

            {/* Self-drawing extent sparkline */}
            <div className="mt-6 rounded-xl border border-hairline bg-void/70 p-3">
              <div className="mb-1 flex items-center justify-between font-mono text-[10px] text-ink-muted">
                <span>PASS 01</span>
                <span>EXTENT TRAJECTORY</span>
                <span>PASS {String(scenes.length).padStart(2, "0")}</span>
              </div>
              <svg
                viewBox={`0 0 ${chartGeom.w} ${chartGeom.h}`}
                role="img"
                aria-label="Water extent percentage across radar passes"
                className="h-32 w-full overflow-visible"
              >
                <defs>
                  <linearGradient id="waterAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#2EE6D6" stopOpacity="0.36" />
                    <stop offset="100%" stopColor="#2EE6D6" stopOpacity="0.0" />
                  </linearGradient>
                </defs>
                {/* Faint ghost of full season curve */}
                <path
                  d={chartGeom.fullPath}
                  fill="none"
                  stroke="rgba(255,255,255,0.12)"
                  strokeWidth="1.5"
                  strokeDasharray="3 3"
                />
                {/* Drawn area & line up to current pass */}
                {chartGeom.drawnArea && (
                  <path d={chartGeom.drawnArea} fill="url(#waterAreaGrad)" />
                )}
                {chartGeom.drawnLine && (
                  <path
                    d={chartGeom.drawnLine}
                    fill="none"
                    stroke="#2EE6D6"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
                {/* Pass tick dots */}
                {chartGeom.pts.map((p, i) => (
                  <circle
                    key={p.scene.scene_id}
                    cx={p.x}
                    cy={p.y}
                    r={i === idx ? 5 : 2.2}
                    fill={i <= idx ? "#2EE6D6" : "rgba(255,255,255,0.2)"}
                  />
                ))}
              </svg>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
