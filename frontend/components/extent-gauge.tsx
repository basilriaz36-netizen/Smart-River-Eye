"use client";

import { severityColors, severityFor } from "@/lib/severity";

export function ExtentGauge({
  value,
  source,
  upper,
}: {
  value: number | null;
  source: string | null;
  upper?: number | null;
}) {
  const shown = value ?? 0;
  const clamped = Math.max(0, Math.min(shown, 100));
  const up = upper ?? clamped;
  const severity = severityFor(clamped, up);
  const colors = severityColors(severity);

  return (
    <section
      className="relative overflow-hidden rounded-3xl border p-6 transition-colors duration-700"
      style={{
        borderColor: colors.stroke,
        background: `linear-gradient(160deg, #0b1c27 0%, ${colors.fill} 120%)`,
        boxShadow: `inset 0 0 60px ${colors.glow}`,
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs uppercase tracking-[0.22em] text-mist">Live flood extent</p>
        <span
          className="rounded-full border px-2 py-0.5 text-[10px] uppercase tracking-[0.16em]"
          style={{ borderColor: colors.stroke, color: colors.text }}
        >
          {severity}
        </span>
      </div>
      <p className="mt-3 font-display text-6xl leading-none text-foam sm:text-7xl">
        {value === null ? "—" : clamped.toFixed(1)}
        <span className="ml-2 text-2xl text-tide">%</span>
      </p>
      <p className="mt-3 max-w-sm text-sm text-mist">
        Share of valid pixels classified as flooded — the proactive radar signal. Not a river stage in meters.
      </p>
      <div className="mt-6 h-2.5 overflow-hidden rounded-full bg-ink/80">
        <div
          className="h-full rounded-full transition-all duration-700"
          style={{
            width: `${clamped}%`,
            background: `linear-gradient(90deg, ${colors.map[2]}, ${colors.stroke})`,
          }}
        />
      </div>
      <div className="mt-3 flex justify-between text-[10px] uppercase tracking-[0.14em] text-mist">
        <span>0 calm</span>
        <span>5 watch</span>
        <span>15 warn</span>
        <span>30 severe</span>
      </div>
      <p className="mt-4 text-xs uppercase tracking-[0.16em]" style={{ color: colors.text }}>
        Source {source ?? "waiting"} · upper bound {up.toFixed(1)}% · eases between revisits
      </p>
    </section>
  );
}
