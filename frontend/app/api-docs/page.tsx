"use client";

import Link from "next/link";

const ROUTES = [
  { method: "GET", path: "/health", note: "Process + DB + model status" },
  { method: "POST", path: "/ingest/scene", note: "VV/VH scene → flood_extent_percentage" },
  { method: "GET", path: "/readings/latest", note: "Newest extent reading" },
  { method: "GET", path: "/readings/history", note: "Time series of extents" },
  { method: "POST", path: "/forecast/run", note: "Run near-term extent forecast" },
  { method: "GET", path: "/forecast/latest", note: "Latest forecast + confidence band" },
  { method: "POST", path: "/alerts/check", note: "Threshold + probabilistic alert check" },
  { method: "GET", path: "/alerts/history", note: "Dispatched alerts + delivery status" },
  { method: "POST", path: "/chat", note: "English/Urdu grounded assistant" },
  { method: "GET", path: "/rainfall/current", note: "Open-Meteo precipitation (cached)" },
  { method: "GET", path: "/rainfall/historical", note: "Archive rainfall for event dates" },
];

export default function ApiDocsPage() {
  return (
    <main className="min-h-screen bg-[radial-gradient(circle_at_top,#163247,#07141c_55%)] px-4 py-10 text-slate-100">
      <div className="mx-auto max-w-3xl">
        <p className="text-xs uppercase tracking-[0.3em] text-cyan-300/80">Public read-only</p>
        <h1 className="mt-2 font-display text-4xl text-white">API surface</h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-300">
          Smart River Eye speaks in <code className="text-cyan-200">flood_extent_percentage</code> —
          the share of valid pixels classified as flooded. It is not a water level in meters.
          Full field notes live in <code className="text-cyan-200">docs/api-spec.md</code>.
        </p>
        <div className="mt-8 overflow-hidden rounded-2xl border border-white/10">
          <table className="w-full text-left text-sm">
            <thead className="bg-white/5 text-xs uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-4 py-3">Method</th>
                <th className="px-4 py-3">Path</th>
                <th className="px-4 py-3">Role</th>
              </tr>
            </thead>
            <tbody>
              {ROUTES.map((row) => (
                <tr className="border-t border-white/10" key={row.path + row.method}>
                  <td className="px-4 py-3 font-mono text-cyan-300">{row.method}</td>
                  <td className="px-4 py-3 font-mono text-white">{row.path}</td>
                  <td className="px-4 py-3 text-slate-300">{row.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-6 text-sm text-slate-400">
          <Link className="text-cyan-300 underline-offset-4 hover:underline" href="/dashboard">
            Open dashboard
          </Link>
          {" · "}
          <Link className="text-cyan-300 underline-offset-4 hover:underline" href="/admin/demo">
            Demonstration panel
          </Link>
        </p>
      </div>
    </main>
  );
}
