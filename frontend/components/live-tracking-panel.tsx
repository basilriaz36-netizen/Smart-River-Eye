"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { Forecast, Rainfall, Reading } from "@/lib/api";
import { BANDS, severityFor } from "@/lib/severity";

export type LivePoint = {
  t: string;
  ms: number;
  extent: number;
  upper: number;
};

/**
 * Rolling real-time series: appends the eased extent every second so charts
 * keep moving between API polls (satellite revisits are sparse).
 */
export function useLiveTrail(extent: number, upper: number, maxPoints = 90): LivePoint[] {
  const [trail, setTrail] = useState<LivePoint[]>([]);
  const lastRef = useRef<{ extent: number; upper: number }>({ extent, upper });

  useEffect(() => {
    lastRef.current = { extent, upper };
  }, [extent, upper]);

  useEffect(() => {
    const push = () => {
      const now = Date.now();
      const { extent: e, upper: u } = lastRef.current;
      setTrail((prev) => {
        const next = [
          ...prev,
          {
            ms: now,
            t: new Date(now).toLocaleTimeString(),
            extent: Number(e.toFixed(2)),
            upper: Number(u.toFixed(2)),
          },
        ];
        return next.slice(-maxPoints);
      });
    };
    push();
    const id = window.setInterval(push, 1000);
    return () => window.clearInterval(id);
  }, [maxPoints]);

  return trail;
}

export function LiveTrackingPanel({
  extent,
  upper,
  history,
  forecast,
  rain,
  source,
  live,
  liveTrail,
}: {
  extent: number;
  upper: number;
  history: Reading[];
  forecast: Forecast | null;
  rain: Rainfall | null;
  source: string | null;
  live: boolean;
  liveTrail: LivePoint[];
}) {
  const severity = severityFor(extent, upper);
  const chartKey = liveTrail.length;

  const series = useMemo(() => {
    if (liveTrail.length >= 2) {
      return liveTrail.map((p) => ({
        t: p.t,
        extent: p.extent,
        upper: p.upper,
        forecast: null as number | null,
      }));
    }
    const fromHistory = history.slice(-40).map((row) => ({
      t: new Date(row.timestamp).toLocaleTimeString(),
      extent: row.flood_extent_percentage,
      upper: row.flood_extent_percentage,
      forecast: null as number | null,
    }));
    if (forecast) {
      fromHistory.push({
        t: "forecast",
        extent: forecast.flood_extent_percentage,
        upper: forecast.upper_bound,
        forecast: forecast.flood_extent_percentage,
      });
    }
    return fromHistory;
  }, [liveTrail, history, forecast]);

  const rainHourly = (rain?.hourly_time || []).slice(-12).map((time, index) => ({
    t: time.slice(11, 16),
    mm: rain?.hourly_precipitation_mm?.[index] ?? 0,
  }));

  return (
    <section className="rounded-3xl border border-line bg-panel/80 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.22em] text-mist">Live flood tracking</p>
          <h2 className="font-display text-xl text-foam">Proactive inundation desk</h2>
          <p className="mt-1 max-w-xl text-sm text-mist">
            Graphs refresh every second from the eased extent signal; API polls every few seconds for new scenes.
            This is radar inundation %, not a stage gauge in meters.
          </p>
        </div>
        <div className="flex items-center gap-2 rounded-full border border-line px-3 py-1 text-xs text-mist">
          <span className={`h-2 w-2 rounded-full ${live ? "animate-pulse bg-tide" : "bg-mist/40"}`} />
          {live ? "Live · 1s chart · fast poll" : "Live · 1s chart"} · {source ?? "waiting"}
        </div>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-4">
        {BANDS.map((band) => {
          const active = severity === band.id;
          return (
            <div
              key={band.id}
              className={`rounded-2xl border px-3 py-3 transition duration-500 ${
                active ? "border-tide bg-tide/10 shadow-[0_0_24px_rgba(126,224,198,0.15)]" : "border-line bg-ink/40"
              }`}
            >
              <p className="text-[10px] uppercase tracking-[0.16em] text-mist">≥{band.min}%</p>
              <p className="font-display text-lg text-foam">{band.label}</p>
              <p className="text-xs text-mist">{band.hint}</p>
            </div>
          );
        })}
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <div>
          <p className="mb-2 text-xs uppercase tracking-[0.16em] text-mist">
            Extent % · real-time trail ({liveTrail.length} pts)
          </p>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={series} key={chartKey}>
                <CartesianGrid stroke="#1d3a4a" vertical={false} />
                <XAxis dataKey="t" hide />
                <YAxis stroke="#9eb4c2" domain={[0, "auto"]} width={36} />
                <Tooltip
                  contentStyle={{ background: "#0e2230", border: "1px solid #1d3a4a", borderRadius: 12 }}
                  formatter={(value: number, name: string) => [`${Number(value).toFixed(2)}%`, name]}
                />
                <Area
                  dataKey="upper"
                  type="monotone"
                  stroke="none"
                  fill="#7ee0c6"
                  fillOpacity={0.12}
                  isAnimationActive={false}
                />
                <Line
                  dataKey="extent"
                  type="monotone"
                  stroke="#f0a35e"
                  strokeWidth={2.5}
                  dot={false}
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-2 text-xs text-mist">
            Now <span className="text-foam">{extent.toFixed(2)}%</span> · upper{" "}
            <span className="text-foam">{upper.toFixed(2)}%</span> · band{" "}
            <span className="text-tide">{severity}</span>
          </p>
        </div>
        <div>
          <p className="mb-2 text-xs uppercase tracking-[0.16em] text-mist">Rainfall context · last hours</p>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={rainHourly.length ? rainHourly : [{ t: "—", mm: 0 }]}>
                <CartesianGrid stroke="#1d3a4a" vertical={false} />
                <XAxis dataKey="t" stroke="#9eb4c2" tick={{ fontSize: 10 }} />
                <YAxis stroke="#9eb4c2" width={36} />
                <Tooltip contentStyle={{ background: "#0e2230", border: "1px solid #1d3a4a", borderRadius: 12 }} />
                <Area
                  dataKey="mm"
                  type="monotone"
                  stroke="#5aa0ff"
                  fill="#5aa0ff"
                  fillOpacity={0.2}
                  isAnimationActive
                  animationDuration={600}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-2 text-xs text-mist">
            {rain?.available
              ? `Latest precip ${rain.precipitation_mm ?? rain.rain_mm ?? "—"} mm (Open-Meteo)`
              : "Rainfall feed unavailable — extent tracking still live"}
          </p>
        </div>
      </div>
    </section>
  );
}
