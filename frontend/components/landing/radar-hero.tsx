"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useReducedMotion } from "framer-motion";
import { type SceneItem, preloadSceneImages } from "@/lib/sre-api";
import { HeroMap } from "@/components/landing/hero-map";
import { type HydroSnapshot, STATIONS, fetchHydro } from "@/lib/hydro";

const PK = STATIONS.filter((s) => s.country === "Pakistan");
const lvl = (s: number) => (s >= 75 ? ["DANGER", "#EF4444"] : s >= 55 ? ["WARNING", "#F97316"] : s >= 30 ? ["WATCH", "#EAB308"] : ["NORMAL", "#22C55E"]);

interface RadarHeroProps {
  scenes: SceneItem[];
  mock: boolean;
}

export function RadarHero({ scenes, mock }: RadarHeroProps) {
  const prefersReducedMotion = useReducedMotion();
  const [snaps, setSnaps] = useState<Record<string, HydroSnapshot>>({});
  const [idx, setIdx] = useState(0);

  // live GloFAS readings for the Pakistani stations (shared, edge-cached via /api/hydro)
  useEffect(() => {
    let alive = true;
    (async () => {
      for (const st of PK) {
        try {
          const s = await fetchHydro(st);
          if (alive) setSnaps((cur) => ({ ...cur, [st.id]: s }));
        } catch {
          /* chip simply skips this station */
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const ready = useMemo(() => PK.filter((s) => snaps[s.id]), [snaps]);
  useEffect(() => {
    if (ready.length <= 1 || prefersReducedMotion) return;
    const id = window.setInterval(() => setIdx((i) => (i + 1) % ready.length), 3000);
    return () => window.clearInterval(id);
  }, [ready.length, prefersReducedMotion]);

  // warm the radar-replay images for /live
  useEffect(() => {
    if (scenes.length) preloadSceneImages(scenes[0]);
  }, [scenes]);

  const cur = ready.length ? snaps[ready[idx % ready.length].id] : undefined;
  const [curLabel, curColor] = cur ? lvl(cur.score) : ["", ""];

  return (
    <section
      aria-label="Radar flood detection hero"
      className="relative flex min-h-[100svh] w-full flex-col justify-between overflow-hidden bg-void pt-14"
    >
      {/* Live true-colour satellite view of the Indus basin with GloFAS station markers */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className={`absolute inset-0 ${prefersReducedMotion ? "" : "sre-kenburns"}`}>
          <HeroMap snaps={snaps} active={cur?.station.id} />
        </div>
        <div className="absolute inset-0 overflow-hidden opacity-30">
          <div className="radar-sweep-disc" />
        </div>
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(90deg, rgba(4,16,28,0.92) 0%, rgba(4,16,28,0.72) 38%, rgba(4,16,28,0.18) 70%, rgba(4,16,28,0.10) 100%), linear-gradient(180deg, rgba(4,16,28,0.45) 0%, rgba(4,16,28,0) 30%, rgba(4,16,28,0) 70%, rgba(4,16,28,0.85) 100%)",
          }}
        />
      </div>

      {/* Top instrument coordinate strip */}
      <div className="relative z-10 mx-auto flex w-full max-w-7xl items-center justify-between px-4 pt-6 sm:px-6 lg:px-8">
        <div className="inline-flex items-center gap-2 rounded-full border border-hairline bg-void/70 px-3 py-1 font-mono text-[11px] text-ink-muted backdrop-blur-md">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#22C55E] opacity-70" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-[#22C55E]" />
          </span>
          <span>LIVE · INDUS BASIN, PAKISTAN<span className="hidden sm:inline"> · GLOFAS DISCHARGE + SENTINEL-1 RADAR</span></span>
        </div>
        <span className="hidden font-mono text-[11px] text-ink-muted xl:inline">
          TRUE-COLOUR SATELLITE · 24–37°N · 61–78°E
        </span>
      </div>

      {/* Main hero headline + actions */}
      <div className="relative z-10 mx-auto w-full max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <h1 className="max-w-4xl font-heading text-4xl font-bold leading-[1.04] tracking-[-0.03em] text-ink-primary drop-shadow-[0_4px_24px_rgba(4, 16, 28,0.95)] sm:text-6xl lg:text-7xl">
          <span className="block">Every flood starts as</span>
          <span
            className="block text-water"
            style={{ textShadow: "0 2px 14px rgba(4, 16, 28,0.95), 0 0 22px rgba(46, 230, 214,0.45)" }}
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

        <div className="mt-5 flex flex-wrap gap-2 font-mono text-[11px] tracking-wider uppercase">
          {[
            { href: "/monitor", label: "● Live river monitor" },
            { href: "/analyze", label: "Analyze your image" },
            { href: "/simulate", label: "Flood simulator" },
          ].map((l) => (
            <Link key={l.href} href={l.href} className="rounded-full border border-water/30 bg-void/60 px-3 py-1.5 text-water backdrop-blur-md transition-colors hover:border-water hover:bg-water/10">
              {l.label}
            </Link>
          ))}
        </div>
      </div>

      {/* Bottom bar: scroll cue + cycling LIVE station chip */}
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

        {cur && (
          <Link
            href="/monitor"
            aria-live="off"
            className="mc-panel flex flex-wrap items-center gap-2.5 rounded-xl px-3.5 py-2.5 font-mono text-xs shadow-lg transition-colors hover:border-water/50"
          >
            <span className="inline-flex items-center gap-1.5 rounded border border-[#22C55E]/40 bg-[#22C55E]/10 px-1.5 py-0.5 text-[10px] font-semibold tracking-wider text-[#22C55E]">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#22C55E]" /> LIVE
            </span>
            <span className="text-ink-primary">
              {cur.station.river.toUpperCase()} @ {cur.station.name.split(" ")[0].toUpperCase()}
            </span>
            <span className="text-white/25">·</span>
            <span className="tabular-nums text-ink-primary">
              <span className="font-semibold text-water">{Math.round(cur.today).toLocaleString()}</span> m³/s
            </span>
            <span className="text-white/25">·</span>
            <span className="tabular-nums text-ink-muted">{((cur.today / Math.max(1, cur.qNormalToday)) * 100).toFixed(0)}% of normal</span>
            <span className="text-white/25">·</span>
            <span className="tabular-nums font-semibold" style={{ color: curColor }}>
              RISK {Math.round(cur.score)} {curLabel}
            </span>
          </Link>
        )}
      </div>
    </section>
  );
}
