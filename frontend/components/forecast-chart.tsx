"use client";

import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Forecast, Reading } from "@/lib/api";

export function ForecastChart({
  history,
  forecast,
  liveExtent,
  liveUpper,
}: {
  history: Reading[];
  forecast: Forecast | null;
  liveExtent?: number;
  liveUpper?: number;
}) {
  const points = history.slice(-24).map((row) => ({
    label: new Date(row.timestamp).toLocaleString(),
    extent: row.flood_extent_percentage,
    lower: row.flood_extent_percentage,
    upper: row.flood_extent_percentage,
  }));
  if (typeof liveExtent === "number" && points.length) {
    points.push({
      label: "live now",
      extent: liveExtent,
      lower: liveExtent,
      upper: liveUpper ?? liveExtent,
    });
  }
  if (forecast && points.length) {
    points.push({
      label: "forecast",
      extent: forecast.flood_extent_percentage,
      lower: forecast.lower_bound,
      upper: forecast.upper_bound,
    });
  }
  return (
    <section className="rounded-3xl border border-line bg-panel/80 p-5">
      <p className="text-xs uppercase tracking-[0.18em] text-mist">Forecast · live tip</p>
      <p className="mt-1 text-sm text-foam">
        {forecast
          ? `${forecast.method} · ${forecast.flood_extent_percentage.toFixed(1)}% (${forecast.lower_bound.toFixed(1)}–${forecast.upper_bound.toFixed(1)})`
          : "Run a forecast from the demo panel or wait for the 15-minute job."}
        {typeof liveExtent === "number" ? ` · live ${liveExtent.toFixed(1)}%` : ""}
      </p>
      <div className="mt-4 h-56">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={points}>
            <CartesianGrid stroke="#1d3a4a" vertical={false} />
            <XAxis dataKey="label" hide />
            <YAxis stroke="#9eb4c2" width={32} />
            <Tooltip contentStyle={{ background: "#0e2230", border: "1px solid #1d3a4a", borderRadius: 12 }} />
            <Area dataKey="upper" type="monotone" stroke="none" fill="#7ee0c6" fillOpacity={0.18} isAnimationActive={false} />
            <Area dataKey="lower" type="monotone" stroke="none" fill="#07141c" fillOpacity={1} isAnimationActive={false} />
            <Line dataKey="extent" type="monotone" stroke="#f0a35e" strokeWidth={2} dot={false} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
