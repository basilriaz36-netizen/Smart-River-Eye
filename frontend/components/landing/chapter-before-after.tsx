"use client";

import { useCallback, useRef, useState } from "react";
import { type SceneItem } from "@/lib/sre-api";

export function ChapterBeforeAfter({ scene }: { scene: SceneItem }) {
  const [splitPct, setSplitPct] = useState(52);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  const updateFromClientX = useCallback((clientX: number) => {
    const el = frameRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setSplitPct(Math.min(96, Math.max(4, pct)));
  }, []);

  return (
    <section
      id="chapter-darkness"
      aria-labelledby="heading-darkness"
      className="border-t border-hairline bg-void py-20 sm:py-28"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <div>
            <div className="font-mono text-xs tracking-[0.16em] text-water uppercase">
              01 · Radar Physics
            </div>
            <h2
              id="heading-darkness"
              className="mt-2 font-heading text-3xl font-bold tracking-tight text-ink-primary sm:text-5xl"
            >
              Darkness is water.
            </h2>
          </div>
          <p className="max-w-md text-sm leading-relaxed text-ink-muted sm:text-base">
            Calm water reflects the radar pulse away from the satellite like a dark mirror, so flooded ground drops to near-zero backscatter.
          </p>
        </div>

        {/* Interactive before/after comparison frame */}
        <div className="mc-panel overflow-hidden rounded-2xl p-2 sm:p-3">
          <div
            ref={frameRef}
            onPointerDown={(e) => {
              draggingRef.current = true;
              (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
              updateFromClientX(e.clientX);
            }}
            onPointerMove={(e) => {
              if (draggingRef.current) updateFromClientX(e.clientX);
            }}
            onPointerUp={() => {
              draggingRef.current = false;
            }}
            onPointerCancel={() => {
              draggingRef.current = false;
            }}
            className="relative aspect-[16/10] w-full cursor-ew-resize select-none overflow-hidden rounded-xl bg-void sm:aspect-[16/9]"
          >
            {/* Full layer (Right side): Raw radar + cyan AI-detected flood mask */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={scene.preview_url}
              alt="Sentinel-1 radar pass with AI-detected flood water highlighted in cyan"
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover brightness-[0.8] contrast-[1.15]"
            />
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 isolate mix-blend-screen">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={scene.mask_url}
                alt=""
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-water mix-blend-multiply" />
            </div>

            {/* Clipped layer (Left side): Raw SAR radar only */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 overflow-hidden"
              style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={scene.preview_url}
                alt=""
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover brightness-[0.9] contrast-[1.18]"
              />
            </div>

            {/* Corner telemetry labels */}
            <div className="pointer-events-none absolute left-3 top-3 rounded border border-hairline bg-void/80 px-2.5 py-1 font-mono text-[11px] text-ink-primary backdrop-blur-sm">
              RAW SENTINEL-1 SAR
            </div>
            <div className="pointer-events-none absolute right-3 top-3 rounded border border-water/40 bg-void/80 px-2.5 py-1 font-mono text-[11px] text-water backdrop-blur-sm">
              AI WATER MASK · {scene.water_pct.toFixed(1)}%
            </div>

            {/* Divider line + handle */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 w-px bg-water shadow-[0_0_12px_#22D3EE]"
              style={{ left: `${splitPct}%` }}
            >
              <div className="absolute left-1/2 top-1/2 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-water bg-void/90 font-mono text-xs text-water shadow-water-glow">
                ↔
              </div>
            </div>
          </div>

          {/* Keyboard-accessible range control synced with pointer drag */}
          <div className="mt-3 flex items-center justify-between gap-4 px-1">
            <span className="font-mono text-[11px] text-ink-muted">RAW BACKSCATTER</span>
            <input
              type="range"
              min={4}
              max={96}
              step={1}
              value={Math.round(splitPct)}
              onChange={(e) => setSplitPct(Number(e.target.value))}
              aria-label="Compare raw Sentinel-1 radar and AI-detected flood water mask"
              className="mc-slider w-full max-w-md"
            />
            <span className="font-mono text-[11px] text-water">SEGMENTED WATER</span>
          </div>
        </div>
      </div>
    </section>
  );
}
