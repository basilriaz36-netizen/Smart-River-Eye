"use client";

import { useEffect, useMemo, useRef } from "react";
import { severityColors, severityFor, type Severity } from "@/lib/severity";

/**
 * Live risk color-map: a stylized basin / floodplain that fills and recolors
 * as flood_extent_percentage (and forecast upper bound) change.
 *
 * This is inundation-extent visualization for early warning — not a river
 * stage gauge in meters.
 */
export function RiskColorMap({
  extent,
  upper,
  pulse,
}: {
  extent: number;
  upper: number;
  pulse?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const severity = severityFor(extent, upper);
  const colors = severityColors(severity);
  const fillPct = Math.max(0, Math.min(100, extent));

  const zones = useMemo(
    () => [
      { name: "Upstream", weight: 0.22 },
      { name: "Mid basin", weight: 0.38 },
      { name: "Floodplain", weight: 0.28 },
      { name: "Low ground", weight: 0.12 },
    ],
    [],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    let frame = 0;
    let raf = 0;

    const draw = (t: number) => {
      frame = t;
      ctx.clearRect(0, 0, w, h);

      // Atmosphere
      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, "#07141c");
      sky.addColorStop(1, "#0b1c27");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      // Terrain base
      ctx.fillStyle = "#132833";
      ctx.beginPath();
      ctx.moveTo(0, h * 0.42);
      ctx.bezierCurveTo(w * 0.2, h * 0.35, w * 0.45, h * 0.5, w * 0.7, h * 0.38);
      ctx.bezierCurveTo(w * 0.85, h * 0.32, w * 0.95, h * 0.48, w, h * 0.44);
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fill();

      // Flood fill rising with extent (proactive inundation signal)
      const waterTop = h * (0.92 - (fillPct / 100) * 0.55);
      const shimmer = pulse ? Math.sin(t / 400) * 3 : 0;
      const flood = ctx.createLinearGradient(0, waterTop, 0, h);
      const stops = colors.map;
      flood.addColorStop(0, stops[2]);
      flood.addColorStop(0.55, stops[3]);
      flood.addColorStop(1, stops[4] ?? stops[3]);
      ctx.globalAlpha = 0.55 + Math.min(fillPct, 60) / 200;
      ctx.fillStyle = flood;
      ctx.beginPath();
      ctx.moveTo(0, waterTop + shimmer);
      ctx.bezierCurveTo(w * 0.25, waterTop - 8 + shimmer, w * 0.55, waterTop + 10, w, waterTop - 4);
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;

      // River centerline
      ctx.strokeStyle = colors.stroke;
      ctx.lineWidth = 2.5;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.moveTo(w * 0.12, h * 0.2);
      ctx.bezierCurveTo(w * 0.28, h * 0.55, w * 0.48, h * 0.4, w * 0.62, waterTop + 20);
      ctx.bezierCurveTo(w * 0.75, h * 0.85, w * 0.88, h * 0.7, w * 0.96, h * 0.9);
      ctx.stroke();
      ctx.globalAlpha = 1;

      // Zone chips with live risk tint
      let x = 16;
      zones.forEach((zone, index) => {
        const local = Math.max(0, fillPct - index * 12);
        const sev: Severity = severityFor(local, local + (upper - extent));
        const c = severityColors(sev);
        const zw = zone.weight * (w - 48);
        ctx.fillStyle = c.fill;
        ctx.strokeStyle = c.stroke;
        ctx.lineWidth = 1;
        roundRect(ctx, x, 14, zw, 36, 10);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = c.text;
        ctx.font = "600 11px Outfit, sans-serif";
        ctx.fillText(zone.name, x + 10, 30);
        ctx.font = "10px Outfit, sans-serif";
        ctx.fillStyle = "#9eb4c2";
        ctx.fillText(`${Math.min(100, local).toFixed(0)}%`, x + 10, 44);
        x += zw + 8;
      });

      // Legend bar
      const barY = h - 28;
      const grad = ctx.createLinearGradient(16, 0, w - 16, 0);
      colors.map.forEach((hex, i) => grad.addColorStop(i / Math.max(colors.map.length - 1, 1), hex));
      ctx.fillStyle = grad;
      ctx.fillRect(16, barY, w - 32, 8);
      ctx.fillStyle = "#9eb4c2";
      ctx.font = "10px Outfit, sans-serif";
      ctx.fillText("dry", 16, barY - 6);
      ctx.fillText("inundated", w - 70, barY - 6);

      if (pulse) raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [colors, extent, fillPct, pulse, upper, zones]);

  return (
    <section className="relative overflow-hidden rounded-3xl border border-line bg-[#081820]">
      <div className="flex items-start justify-between gap-3 px-5 py-4">
        <div>
          <p className="text-xs uppercase tracking-[0.22em] text-mist">Live inundation map</p>
          <h2 className="font-display text-xl text-foam">Basin risk color map</h2>
          <p className="mt-1 max-w-md text-sm text-mist">
            Fill height tracks <strong className="text-foam">flood extent %</strong> from Sentinel-1 —
            the early radar signal, not a stage gauge in meters.
          </p>
        </div>
        <div
          className="rounded-2xl border px-3 py-2 text-right"
          style={{ borderColor: colors.stroke, background: colors.fill, boxShadow: `0 0 24px ${colors.glow}` }}
        >
          <p className="text-[10px] uppercase tracking-[0.18em]" style={{ color: colors.text }}>
            {severity}
          </p>
          <p className="font-display text-2xl text-foam">{fillPct.toFixed(1)}%</p>
        </div>
      </div>
      <canvas ref={canvasRef} className="mx-4 mb-4 w-[calc(100%-2rem)] rounded-2xl border border-line" height={320} width={720} />
    </section>
  );
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
