"use client";

import { useEffect, useState } from "react";
import { mediaUrl, type Reading } from "@/lib/api";
import { severityColors, severityFor } from "@/lib/severity";

export function SceneViewer({ reading }: { reading: Reading | null }) {
  const [blend, setBlend] = useState(0.72);
  const [mode, setMode] = useState<"overlay" | "sar">("overlay");
  const [tick, setTick] = useState(0);
  const overlay = mediaUrl(reading?.preview_url ?? null);
  const sar = mediaUrl(reading?.vv_url ?? null);
  const shown = mode === "sar" ? sar || overlay : overlay || sar;
  const extent = reading?.flood_extent_percentage ?? 0;
  const colors = severityColors(severityFor(extent));

  useEffect(() => {
    const id = window.setInterval(() => setTick((n) => n + 1), 1200);
    return () => window.clearInterval(id);
  }, []);

  return (
    <section
      className="relative overflow-hidden rounded-3xl border bg-[#081820] transition-colors duration-700"
      style={{ borderColor: colors.stroke, boxShadow: `0 0 0 1px ${colors.glow}` }}
    >
      <div className="flex items-center justify-between px-5 py-4">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-mist">Live SAR flood mask</p>
          <p className="text-sm text-foam">{reading ? reading.source_id : "No scene yet"}</p>
        </div>
        <div className="flex gap-2 text-xs">
          <span
            className="mr-1 inline-flex items-center gap-1 rounded-full border px-2 py-1"
            style={{ borderColor: colors.stroke, color: colors.text, opacity: 0.7 + (tick % 2) * 0.3 }}
          >
            <i className="h-1.5 w-1.5 rounded-full" style={{ background: colors.stroke }} />
            live tint
          </span>
          <button
            className={`rounded-full px-3 py-1 ${mode === "overlay" ? "bg-tide text-ink" : "border border-line text-mist"}`}
            onClick={() => setMode("overlay")}
            type="button"
          >
            Flood mask
          </button>
          <button
            className={`rounded-full px-3 py-1 ${mode === "sar" ? "bg-tide text-ink" : "border border-line text-mist"}`}
            onClick={() => setMode("sar")}
            type="button"
          >
            VV only
          </button>
        </div>
      </div>
      <div className="relative mx-4 mb-4 aspect-square max-h-[520px] overflow-hidden rounded-2xl border border-line bg-black">
        <span className="pointer-events-none absolute left-3 top-3 h-6 w-6 border-l-2 border-t-2 border-tide" />
        <span className="pointer-events-none absolute right-3 top-3 h-6 w-6 border-r-2 border-t-2 border-tide" />
        <span className="pointer-events-none absolute bottom-3 left-3 h-6 w-6 border-b-2 border-l-2 border-tide" />
        <span className="pointer-events-none absolute bottom-3 right-3 h-6 w-6 border-b-2 border-r-2 border-tide" />
        {shown ? (
          // The overlay PNG is already blended on the server. The slider crossfades it with the VV chip.
          <div className="relative h-full w-full">
            {sar ? <img alt="Sentinel-1 VV amplitude" className="absolute inset-0 h-full w-full object-contain" src={sar} /> : null}
            {overlay && mode === "overlay" ? (
              <img
                alt="Predicted flood mask over Sentinel-1 VV"
                className="absolute inset-0 h-full w-full object-contain"
                src={overlay}
                style={{ opacity: blend }}
              />
            ) : null}
          </div>
        ) : (
          <div className="flex h-full items-center justify-center px-8 text-center text-sm text-mist">
            Synthetic scenario readings have no radar chip. Start the holdout replay to see a real Sentinel-1 scene.
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-4 px-5 pb-5 text-xs text-mist">
        <label className="flex items-center gap-2">
          Heatmap
          <input
            aria-label="Flood mask opacity"
            max={1}
            min={0.15}
            onChange={(event) => setBlend(Number(event.target.value))}
            step={0.01}
            type="range"
            value={blend}
          />
        </label>
        <span className="inline-flex items-center gap-2">
          <i className="inline-block h-2 w-6 rounded-full bg-gradient-to-r from-transparent to-[#ff8c28]" />
          predicted flood
        </span>
        {reading ? <span>{new Date(reading.timestamp).toUTCString()}</span> : null}
      </div>
    </section>
  );
}
