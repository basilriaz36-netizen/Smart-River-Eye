"use client";

import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Rainfall } from "@/lib/api";

export function RainfallPanel({ rain }: { rain: Rainfall | null }) {
  const hourly = (rain?.hourly_time || []).map((time, index) => ({
    hour: time.slice(11, 16),
    mm: rain?.hourly_precipitation_mm?.[index] ?? 0,
  }));
  return (
    <section className="rounded-3xl border border-line bg-panel/80 p-5">
      <p className="text-xs uppercase tracking-[0.18em] text-mist">Rainfall</p>
      <p className="mt-2 font-display text-4xl text-foam">
        {rain?.available ? (rain.precipitation_mm ?? 0).toFixed(1) : "—"}
        <span className="ml-2 text-base text-mist">mm</span>
      </p>
      <p className="mt-1 text-xs text-mist">
        {rain?.available
          ? `Open-Meteo at ${rain.lat?.toFixed(2)}, ${rain.lon?.toFixed(2)}`
          : rain?.detail || "Rainfall service unreachable"}
      </p>
      <div className="mt-3 h-24">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={hourly}>
            <XAxis dataKey="hour" hide />
            <YAxis hide />
            <Tooltip contentStyle={{ background: "#0e2230", border: "1px solid #1d3a4a", borderRadius: 12 }} />
            <Bar dataKey="mm" fill="#7ee0c6" radius={4} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
