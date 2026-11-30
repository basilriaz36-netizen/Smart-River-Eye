"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useReducedMotion } from "framer-motion";
import {
  type SceneItem,
  preloadSceneImages,
  riskDisplayLabel,
  riskHex,
} from "@/lib/sre-api";

interface RadarHeroProps {
  scenes: SceneItem[];
  mock: boolean;
}

export function RadarHero({ scenes, mock }: RadarHeroProps) {
  const prefersReducedMotion = useReducedMotion();

  // Select the redrivernorth scene with the largest water_pct for the hero backdrop
  const peakScene = useMemo(() => {
    if (!scenes.length) return null;
    return scenes.reduce((best, s) => (s.water_pct > best.water_pct ? s : best), scenes[0]);
  }, [scenes]);

  // Bottom-right telemetry chip cycles through all real passes every 2.5s
  const [chipIdx, setChipIdx] = useState(() => {
    if (!scenes.length || !peakScene) return 0;
    const found = scenes.findIndex((s) => s.scene_id === peakScene.scene_id);
    return found >= 0 ? found : 0;
  });

  useEffect(() => {
    if (scenes.length <= 1 || prefersReducedMotion) return;
    const id = window.setInterval(() => {
      setChipIdx((prev) => (prev + 1) % scenes.length);
    }, 2500);
    return () => window.clearInterval(id);
  }, [scenes.length, prefersReducedMotion]);

  // Preload next pass image for instant transitions across the site
  useEffect(() => {
    if (!scenes.length) return;
    preloadSceneImages(scenes[(chipIdx + 1) % scenes.length]);
  }, [chipIdx, scenes]);

  const chipScene = scenes[chipIdx] || peakScene;
  const passNum = String((chipScene?.index ?? 0) + 1).padStart(2, "0");
  const totalPasses = String(scenes.length || 13).padStart(2, "0");
  const chipLevel = chipScene ? riskDisplayLabel(chipScene.risk_level) : "WATCH";
  const chipColor = chipScene ? riskHex(chipScene.risk_level) : "#FACC15";

  return (
    <section
      aria-label="Radar flood detection hero"
      className="relative flex min-h-[100svh] w-full flex-col justify-between overflow-hidden bg-void pt-14"
    >
      {/* Full-bleed Sentinel-1 radar scene + rotating sweep that ignites AI water mask in cyan */}
      {peakScene && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          {/* 1. Darkened raw SAR radar quick-look */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={peakScene.preview_url}
            alt=""
            fetchPriority="high"
            decoding="sync"
            className="h-full w-full scale-[1.02] object-cover brightness-[0.52] contrast-[1.22] saturate-[0.75]"
          />

          {/* 2. AI water mask ignited by the rotating conic radar beam (pure GPU transform) */}
          <div className="absolute inset-0 isolate mix-blend-screen">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={peakScene.mask_url}
              alt=""
              fetchPriority="high"
              decoding="async"
              className="h-full w-full scale-[1.02] object-cover"
            />
            <div
              className="radar-sweep-disc mix-blend-multiply"
              style={{
                background: prefersReducedMotion
                  ? "rgba(34, 211, 238, 0.72)"
                  : "conic-gradient(from 0deg at 50% 50%, rgba(34,211,238,0.22) 0deg, rgba(34,211,238,0.16) 250deg, rgba(34,211,238,0.45) 325deg, rgba(34,211,238,0.98) 358.5deg, rgba(34,211,238,0.22) 360deg)",
              }}
            />
          </div>

          {/* 3. Subtle visible radar sweep beam + polar range rings */}
          <div className="absolute inset-0 overflow-hidden opacity-75">
            <div className="radar-sweep-disc" />
            <div className="absolute left-1/2 top-1/2 h-[62vmin] w-[62vmin] -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/[0.05]" />
            <div className="absolute left-1/2 top-1/2 h-[96vmin] w-[96vmin] -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/[0.04]" />
          </div>

          {/* 4. Readability vignette */}
          <div
            className="absolute inset-0"
            style={{
              background:
                "radial-gradient(circle at 62% 45%, rgba(5,8,13,0.18) 0%, rgba(5,8,13,0.74) 70%, rgba(5,8,13,0.94) 100%), linear-gradient(180deg, rgba(5,8,13,0.55) 0%, rgba(5,8,13,0.15) 38%, rgba(5,8,13,0.88) 100%)",
            }}
          />
        </div>
      )}

      {/* Top instrument coordinate strip */}
      <div className="relative z-10 mx-auto flex w-full max-w-7xl items-center justify-between px-4 pt-6 sm:px-6 lg:px-8">
        <div className="inline-flex items-center gap-2 rounded-full border border-hairline bg-void/70 px-3 py-1 font-mono text-[11px] text-ink-muted backdrop-blur-md">
          <span className="h-1.5 w-1.5 rounded-full bg-water shadow-[0_0_8px_#22D3EE]" />
          <span>SENTINEL-1 C-BAND SAR · RED RIVER OF THE NORTH</span>
          {mock && (
            <span className="rounded bg-risk-watch/15 px-1.5 py-0.5 text-[10px] text-risk-watch">
              MOCK
            </span>
          )}
        </div>
        <span className="hidden font-mono text-[11px] text-ink-muted sm:inline">
          47.75°N · 97.00°W · VV/VH DUAL-POL
        </span>
      </div>

      {/* Main hero headline + actions */}
      <div className="relative z-10 mx-auto w-full max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <h1 className="max-w-4xl font-heading text-4xl font-bold leading-[1.04] tracking-[-0.03em] text-ink-primary drop-shadow-[0_4px_24px_rgba(5,8,13,0.95)] sm:text-6xl lg:text-7xl">
          <span className="block">Every flood starts as</span>
          <span
            className="block text-water"
            style={{ textShadow: "0 2px 14px rgba(5,8,13,0.95), 0 0 22px rgba(34,211,238,0.45)" }}
          >
            a few dark pixels.
          </span>
        </h1>

        <p className="mt-5 max-w-xl text-base leading-relaxed text-ink-primary/90 sm:text-lg">
          Radar sees through cloud, rain and night. We read it, find the water, and warn you.
        </p>

        <div className="mt-8 flex flex-wrap items-center gap-3.5">
          <Link
            href="/live"
            className="inline-flex items-center gap-2 rounded-lg bg-water px-5 py-3 font-heading text-sm font-semibold text-void shadow-water-glow transition-transform hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-water active:scale-[0.99]"
          >
            <span>Watch the river rise</span>
            <span aria-hidden="true" className="font-mono text-base">
              →
            </span>
          </Link>

          <Link
            href="/evidence"
            className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-surface/80 px-5 py-3 font-heading text-sm font-medium text-ink-primary backdrop-blur-md transition-colors hover:border-water/50 hover:bg-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-water"
          >
            <span>See the proof</span>
          </Link>
        </div>
      </div>

      {/* Bottom bar: scroll cue + cycling REPLAY telemetry chip */}
      <div className="relative z-10 mx-auto flex w-full max-w-7xl flex-col-reverse items-start justify-between gap-4 px-4 pb-6 sm:flex-row sm:items-end sm:px-6 lg:px-8">
        <a
          href="#chapter-darkness"
          className="group inline-flex items-center gap-2.5 font-mono text-[11px] tracking-[0.16em] text-ink-muted uppercase transition-colors hover:text-ink-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-water"
        >
          <span className="flex h-6 w-4 items-start justify-center rounded-full border border-white/20 p-1">
            <span className="h-1.5 w-1 rounded-full bg-water transition-transform group-hover:translate-y-1.5" />
          </span>
          <span>Scroll to inspect</span>
        </a>

        {chipScene && (
          <div
            aria-live="off"
            className="mc-panel flex flex-wrap items-center gap-2.5 rounded-xl px-3.5 py-2.5 font-mono text-xs shadow-lg"
          >
            <span className="rounded border border-water/40 bg-water/12 px-1.5 py-0.5 text-[10px] font-semibold tracking-wider text-water">
              REPLAY
            </span>
            <span className="tabular-nums text-ink-primary">
              PASS {passNum}/{totalPasses}
            </span>
            <span className="text-white/20">·</span>
            <span className="tabular-nums text-ink-primary">
              WATER <span className="font-semibold text-water">{chipScene.water_pct.toFixed(1)}%</span>
            </span>
            <span className="text-white/20">·</span>
            <span className="tabular-nums font-semibold" style={{ color: chipColor }}>
              RISK {Math.round(chipScene.risk_score)} {chipLevel}
            </span>
          </div>
        )}
      </div>
    </section>
  );
}
