"use client";

import { useMemo, useState } from "react";
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Reading } from "@/lib/api";

export function HistoryChart({ readings }: { readings: Reading[] }) {
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const data = useMemo(() => {
    return readings
      .filter((row) => {
        const time = new Date(row.timestamp).getTime();
        if (start && time < new Date(start).getTime()) return false;
        if (end && time > new Date(end).getTime() + 86_400_000) return false;
        return true;
      })
      .map((row) => ({
        label: new Date(row.timestamp).toLocaleString(),
        extent: row.flood_extent_percentage,
      }));
  }, [readings, start, end]);

  return (
    <section className="rounded-3xl border border-line bg-panel/80 p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.18em] text-mist">History</p>
          <p className="text-sm text-foam">Extent percentage over ingested scenes</p>
        </div>
        <div className="flex gap-2 text-xs">
          <label className="text-mist">
            From
            <input className="mt-1 block rounded-xl border border-line bg-ink px-2 py-1 text-foam" type="date" value={start} onChange={(event) => setStart(event.target.value)} />
          </label>
          <label className="text-mist">
            To
            <input className="mt-1 block rounded-xl border border-line bg-ink px-2 py-1 text-foam" type="date" value={end} onChange={(event) => setEnd(event.target.value)} />
          </label>
        </div>
      </div>
      <div className="mt-4 h-52">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data}>
            <XAxis dataKey="label" hide />
            <YAxis stroke="#9eb4c2" width={32} />
            <Tooltip contentStyle={{ background: "#0e2230", border: "1px solid #1d3a4a", borderRadius: 12 }} />
            <Line dataKey="extent" type="monotone" stroke="#7ee0c6" strokeWidth={2} dot={false} isAnimationActive animationDuration={700} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
