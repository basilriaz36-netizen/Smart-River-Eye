"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Area, ComposedChart, Line, ReferenceLine, ResponsiveContainer, XAxis, YAxis } from "recharts";
import { type HydroSnapshot, STATIONS, fetchHydro } from "@/lib/hydro";
import { LiveLogo } from "@/components/ui/live-logo";

type Lvl = "NORMAL" | "WATCH" | "WARNING" | "DANGER";
const lvl = (s: number): Lvl => (s >= 75 ? "DANGER" : s >= 55 ? "WARNING" : s >= 30 ? "WATCH" : "NORMAL");
const LVL_COLOR: Record<Lvl, string> = { NORMAL: "#059669", WATCH: "#CA8A04", WARNING: "#EA580C", DANGER: "#DC2626" };
const UR: Record<Lvl, string> = { NORMAL: "معمول", WATCH: "نگرانی", WARNING: "انتباہ", DANGER: "خطرہ" };

const ACTIONS: Record<Lvl, { en: string[]; ur: string }> = {
  NORMAL: {
    en: ["Routine monitoring. No action required.", "Review evacuation plans and contact lists ahead of the monsoon."],
    ur: "معمول کی نگرانی جاری رکھیں۔ مون سون سے پہلے انخلا کے منصوبے اور رابطہ فہرستیں تازہ کریں۔",
  },
  WATCH: {
    en: ["Alert district control rooms and union-council focal persons.", "Pre-position boats, sandbags and first-aid stock.", "Inform riverine communities through mosques and local radio."],
    ur: "ضلعی کنٹرول رومز کو مطلع کریں، کشتیاں اور ریت کی بوریاں تیار رکھیں، اور دریا کنارے آبادیوں کو مساجد اور ریڈیو کے ذریعے آگاہ کریں۔",
  },
  WARNING: {
    en: ["Activate relief camps and verify capacity.", "Begin voluntary evacuation of katcha (riverbed) areas, starting with elderly people, children and livestock.", "Coordinate with PDMA, Rescue 1122 and Irrigation Department."],
    ur: "ریلیف کیمپ فعال کریں۔ کچے کے علاقوں سے بزرگوں، بچوں اور مویشیوں کا رضاکارانہ انخلا شروع کریں۔ پی ڈی ایم اے اور ریسکیو 1122 سے رابطہ رکھیں۔",
  },
  DANGER: {
    en: ["Mandatory evacuation of low-lying settlements.", "Deploy rescue teams and boats; open all relief camps.", "Issue public warnings every 3 hours; restrict travel on flood-prone roads."],
    ur: "نشیبی آبادیوں کا لازمی انخلا کریں، ریسکیو ٹیمیں اور کشتیاں تعینات کریں، تمام ریلیف کیمپ کھولیں اور ہر تین گھنٹے بعد عوامی انتباہ جاری کریں۔",
  },
};

const n0 = (v: number) => (Number.isFinite(v) ? Math.round(v).toLocaleString() : "–");

export function BulletinView() {
  const params = useSearchParams();
  const stationId = params.get("station") ?? "sukkur";
  const asOf = params.get("asOf") ?? undefined;
  const station = STATIONS.find((s) => s.id === stationId) ?? STATIONS[0];
  const [snap, setSnap] = useState<HydroSnapshot | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    setSnap(null);
    fetchHydro(station, asOf).then(setSnap).catch((e) => setErr(e instanceof Error ? e.message : "failed"));
  }, [station, asOf]);

  const level = snap ? lvl(snap.score) : "NORMAL";
  const [issued, setIssued] = useState<Date>(() => new Date(0));
  useEffect(() => setIssued(new Date()), []);
  const ref = useMemo(() => `SRE-${station.id.toUpperCase()}-${(asOf ?? issued.toISOString().slice(0, 10)).replace(/-/g, "")}`, [station, asOf, issued]);
  const data = snap?.days.slice(-45).map((d) => ({ label: d.date.slice(5), q: d.q, normal: d.normal, fc: d.forecast ? d.q : null }));

  return (
    <div className="min-h-screen px-4 pt-6 pb-16 print:p-0">
      <div className="no-print mx-auto mb-4 flex max-w-[820px] flex-wrap items-center justify-between gap-2">
        <Link href="/monitor" className="text-sm text-water underline">← Back to Monitor</Link>
        <div className="flex flex-wrap gap-2">
          <select
            value={station.id}
            onChange={(e) => {
              const u = new URL(window.location.href);
              u.searchParams.set("station", e.target.value);
              window.location.href = u.toString();
            }}
            className="rounded-lg border border-hairline bg-surface px-3 py-2 text-sm text-ink-primary"
          >
            {STATIONS.map((s) => (
              <option key={s.id} value={s.id}>{s.river} @ {s.name}</option>
            ))}
          </select>
          <button type="button" onClick={() => window.print()} disabled={!snap} className="rounded-lg bg-water px-4 py-2 text-sm font-semibold text-void disabled:opacity-50">
            Print / Save as PDF
          </button>
        </div>
      </div>

      <article className="mx-auto max-w-[820px] rounded-xl bg-white p-8 text-slate-900 shadow-2xl print:max-w-none print:rounded-none print:shadow-none">
        <header className="flex items-start justify-between border-b-4 pb-4" style={{ borderColor: LVL_COLOR[level] }}>
          <div className="flex items-start gap-3">
            <LiveLogo size={46} />
            <div>
            <p className="text-xs font-semibold tracking-[0.2em] text-slate-500 uppercase">Smart River Eye · Flood Early-Warning Bulletin</p>
            <h1 className="mt-1 text-2xl font-bold">{station.river} at {station.name}</h1>
            <p className="text-sm text-slate-600">{station.country} · {station.lat.toFixed(3)}°, {station.lon.toFixed(3)}°</p>
            </div>
          </div>
          <div className="text-right text-xs text-slate-600">
            <p>Ref: <b className="font-mono">{ref}</b></p>
            <p suppressHydrationWarning>Issued: {issued.getTime() ? issued.toLocaleString() : "…"}</p>
            {asOf && <p className="font-semibold text-amber-700">Historical replay, as of {asOf}</p>}
          </div>
        </header>

        {err && <p className="mt-4 text-red-600">Data unavailable: {err}</p>}
        {!snap && !err && <p className="mt-6 animate-pulse text-slate-500">Fetching live hydrometric data…</p>}

        {snap && (
          <>
            <section className="mt-5 grid grid-cols-[auto_1fr] items-center gap-5">
              <div className="rounded-xl px-6 py-4 text-center text-white" style={{ background: LVL_COLOR[level] }}>
                <p className="text-xs tracking-widest uppercase opacity-90">Alert level</p>
                <p className="text-3xl font-black">{level}</p>
                <p className="font-urdu text-lg" dir="rtl">{UR[level]}</p>
                <p className="mt-1 text-sm">Risk {snap.score.toFixed(0)}/100</p>
              </div>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <Fact k="Discharge today" v={`${n0(snap.today)} m³/s`} />
                <Fact k="Seasonal normal" v={`${n0(snap.qNormalToday)} m³/s (${((snap.today / Math.max(1, snap.qNormalToday)) * 100).toFixed(0)}%)`} />
                <Fact k="7-day forecast peak" v={`${n0(snap.peakNext7)} m³/s on ${snap.peakNext7Date}`} />
                <Fact k="2-yr / 5-yr return flow" v={`${n0(snap.q2)} / ${n0(snap.q5)} m³/s`} />
                <Fact k="Rain, past 24 h" v={`${snap.rainPast24.toFixed(1)} mm`} />
                <Fact k="Rain, next 48 h" v={`${snap.rainNext48.toFixed(1)} mm`} />
              </div>
            </section>

            <section className="mt-5">
              <h2 className="text-sm font-bold tracking-wide text-slate-700 uppercase">Discharge: last 30 days and forecast</h2>
              <div className="mt-1 h-44">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={data} margin={{ top: 6, right: 6, bottom: 0, left: 0 }}>
                    <XAxis dataKey="label" tick={{ fontSize: 9, fill: "#475569" }} minTickGap={24} />
                    <YAxis tick={{ fontSize: 9, fill: "#475569" }} width={44} tickFormatter={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(Math.round(v)))} />
                    <Area dataKey="q" fill="#BAE6FD" stroke="#0284C7" strokeWidth={1.5} isAnimationActive={false} />
                    <Line dataKey="fc" stroke="#7C3AED" strokeWidth={2} dot={false} isAnimationActive={false} />
                    <Line dataKey="normal" stroke="#64748B" strokeDasharray="4 3" dot={false} isAnimationActive={false} />
                    <ReferenceLine y={snap.q2} stroke="#EA580C" strokeDasharray="3 3" />
                    <ReferenceLine y={snap.q5} stroke="#DC2626" strokeDasharray="3 3" />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
              <p className="text-[10px] text-slate-500">Blue = discharge, violet = forecast, grey dashed = seasonal normal, orange/red dashed = 2-yr/5-yr return flows.</p>
            </section>

            <section className="mt-5 grid gap-5 md:grid-cols-2 print:grid-cols-2">
              <div>
                <h2 className="text-sm font-bold tracking-wide text-slate-700 uppercase">Recommended actions</h2>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
                  {ACTIONS[level].en.map((a) => <li key={a}>{a}</li>)}
                </ul>
              </div>
              <div dir="rtl">
                <h2 className="font-urdu text-base font-bold text-slate-700">سفارش کردہ اقدامات</h2>
                <p className="mt-2 font-urdu text-base leading-loose">{ACTIONS[level].ur}</p>
              </div>
            </section>

            <section className="mt-5 rounded-lg bg-slate-100 p-3 text-xs text-slate-600">
              <p><b>Method.</b> Risk = 100 × (0.60·discharge anomaly vs. 5-yr flow + 0.25·rising trend + 0.15·rain 24 h + 48 h). Watch ≥ 30, Warning ≥ 55, Danger ≥ 75. Return flows come from 6 years of annual maxima.</p>
              <p className="mt-1"><b>Sources.</b> GloFAS v4 river discharge (Copernicus Emergency Management Service) and hourly precipitation, via Open-Meteo. Generated {issued.getTime() ? issued.toUTCString() : "…"}.</p>
              <p className="mt-1"><b>Disclaimer.</b> Decision-support only. It supplements, and does not replace, official warnings from PMD / FFD, NDMA and PDMAs. Emergency: <b>Rescue 1122</b>.</p>
            </section>
            <footer className="mt-4 flex items-center justify-between border-t pt-3 text-[10px] text-slate-500">
              <span>smart-river-eye.vercel.app/bulletin?station={station.id}</span>
              <span>Smart River Eye · Final-year project · Early warning for NGOs and authorities</span>
            </footer>
          </>
        )}
      </article>
    </div>
  );
}

function Fact({ k, v }: { k: string; v: string }) {
  return (
    <div className="rounded-lg border border-slate-200 px-3 py-2">
      <p className="text-[10px] tracking-wider text-slate-500 uppercase">{k}</p>
      <p className="font-semibold">{v}</p>
    </div>
  );
}
