"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { MissionNav } from "@/components/mission-nav";
import { MissionFooter } from "@/components/mission-footer";
import { type HydroSnapshot, STATIONS, type Station, fetchHydro } from "@/lib/hydro";
import { riskLevel, type RiskLevel } from "@/lib/risk";
import { CountUp } from "@/components/ui/count-up";
import { RiskMap } from "@/components/monitor/risk-map";
import type { ReactNode } from "react";
import { CalendarDays, CloudRain, FileText, Lightbulb, type LucideIcon, Ruler, Telescope, TrendingDown, TrendingUp, Waves } from "lucide-react";

const LEVELS = { watch: 30, warning: 55, danger: 75 };
const LEVEL_COLOR: Record<RiskLevel, string> = { normal: "#16803D", watch: "#A87800", warning: "#D6580C", danger: "#C41E1E" };
const REFRESH_MS = 10 * 60 * 1000;

const REPLAYS = [
  { id: "live", label: "Live (today)", asOf: undefined as string | undefined, focus: "sukkur" },
  { id: "pk2022", label: "Replay: 2022 Pakistan mega-flood (25 Aug 2022)", asOf: "2022-08-25", focus: "sukkur" },
  { id: "pk2010", label: "Replay: 2010 Indus flood (5 Aug 2010)", asOf: "2010-08-05", focus: "attock" },
  { id: "pk2014", label: "Replay: 2014 Jhelum–Chenab flood (6 Sep 2014)", asOf: "2014-09-06", focus: "marala" },
];

const n0 = (v: number) => (Number.isFinite(v) ? Math.round(v).toLocaleString() : "–");

export function MonitorView() {
  const [snaps, setSnaps] = useState<Record<string, HydroSnapshot>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<string>("sukkur");
  const [custom, setCustom] = useState({ lat: "", lon: "" });
  const [customStation, setCustomStation] = useState<Station | null>(null);
  const [tick, setTick] = useState(0);
  const [replay, setReplay] = useState(REPLAYS[0]);
  const [lastAt, setLastAt] = useState<number | null>(null);
  const [nextAt, setNextAt] = useState<number>(() => Date.now() + REFRESH_MS);

  const load = useCallback(async (st: Station, asOf?: string) => {
    try {
      const s = await fetchHydro(st, asOf);
      setSnaps((cur) => ({ ...cur, [st.id]: s }));
      setLastAt(Date.now());
      setErrors((cur) => {
        const n = { ...cur };
        delete n[st.id];
        return n;
      });
      try {
        if (!asOf) localStorage.setItem(`sre_hydro_${st.id}`, JSON.stringify(s));
      } catch {
        /* ignore */
      }
    } catch (e) {
      setErrors((cur) => ({ ...cur, [st.id]: e instanceof Error ? e.message : "fetch failed" }));
      try {
        const c = asOf ? null : localStorage.getItem(`sre_hydro_${st.id}`);
        if (c) setSnaps((cur) => (cur[st.id] ? cur : { ...cur, [st.id]: JSON.parse(c) }));
      } catch {
        /* ignore */
      }
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    setSnaps({});
    (async () => {
      // stagger to stay polite with the free API
      for (const st of STATIONS) {
        if (cancelled) return;
        await load(st, replay.asOf);
        await new Promise((r) => setTimeout(r, 250));
      }
    })();
    setNextAt(Date.now() + REFRESH_MS);
    const id = window.setInterval(() => {
      setTick((t) => t + 1);
      setNextAt(Date.now() + REFRESH_MS);
    }, REFRESH_MS);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [load, replay]);

  useEffect(() => {
    if (tick === 0 || replay.asOf) return;
    STATIONS.forEach((st, i) => setTimeout(() => load(st), i * 300));
    if (customStation) load(customStation);
  }, [tick, load, customStation, replay]);

  const allStations = useMemo(() => (customStation ? [...STATIONS, customStation] : STATIONS), [customStation]);
  const station = allStations.find((s) => s.id === selected) ?? STATIONS[0];
  const snap = snaps[station.id];
  const level = snap ? riskLevel(snap.score, LEVELS) : "normal";

  const addCustom = () => {
    const lat = Number(custom.lat);
    const lon = Number(custom.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return;
    const st: Station = { id: "custom", name: `Custom ${lat.toFixed(2)}, ${lon.toFixed(2)}`, river: "nearest GloFAS cell", country: "—", lat, lon };
    setCustomStation(st);
    setSelected("custom");
    load(st, replay.asOf);
  };

  const ranked = useMemo(
    () => [...allStations].sort((a, b) => (snaps[b.id]?.score ?? -1) - (snaps[a.id]?.score ?? -1)),
    [allStations, snaps],
  );

  const dayData = snap?.days.map((d) => ({
    ...d,
    label: d.date.slice(5),
    band: d.p25 != null && d.p75 != null && d.forecast ? [d.p25, d.p75] : undefined,
    obs: d.forecast ? null : d.q,
    fc: d.forecast ? d.q : null,
  }));
  const todayLabel = snap?.days.find((d) => !d.forecast && snap.days[snap.days.indexOf(d) + 1]?.forecast)?.date.slice(5);
  const rainData = snap?.hourly.map((h) => ({ ...h, label: h.time.slice(5, 13).replace("T", " "), past: h.forecast ? 0 : h.rain, next: h.forecast ? h.rain : 0 }));

  return (
    <div className="flex min-h-screen flex-col bg-void">
      <MissionNav />
      <main className="mx-auto w-full max-w-7xl flex-1 space-y-6 px-4 pt-20 pb-16 sm:px-6 lg:px-8">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-2">
            <p className="flex items-center gap-2 font-mono text-[11px] tracking-[0.2em] text-water uppercase">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-risk-normal opacity-60" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-risk-normal" />
              </span>
              Live hydrometric monitoring
            </p>
            <h1 className="font-heading text-3xl font-semibold text-ink-primary sm:text-4xl">River discharge, rainfall and flood risk, right now.</h1>
            <p className="max-w-3xl text-sm text-ink-muted">
              Real data: GloFAS v4 river discharge (Copernicus EMS) with a 30-day ensemble forecast, and hourly rainfall,
              both via Open-Meteo. Thresholds are return-period flows computed from 6 years of annual maxima. Refreshes every 10 minutes.
            </p>
          </div>
          <div className="flex flex-col items-end gap-2">
            <select
              value={replay.id}
              onChange={(e) => {
                const r = REPLAYS.find((x) => x.id === e.target.value)!;
                setReplay(r);
                setSelected(r.focus);
              }}
              className="rounded-lg border border-hairline bg-surface px-3 py-2 text-sm text-ink-primary"
            >
              {REPLAYS.map((r) => (
                <option key={r.id} value={r.id}>{r.label}</option>
              ))}
            </select>
            {replay.asOf ? (
              <span className="rounded border border-risk-watch/40 bg-risk-watch/10 px-2 py-1 font-mono text-[11px] text-risk-watch">HISTORICAL REPLAY · AS OF {replay.asOf} · days after = reanalysis</span>
            ) : (
              <LiveStatus lastAt={lastAt} nextAt={nextAt} />
            )}
          </div>
        </header>

        <section className="grid gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
          <div className="glow-card h-[340px] p-1.5">
            <RiskMap stations={allStations} scores={Object.fromEntries(allStations.map((s) => [s.id, snaps[s.id]?.score]))} selected={selected} onSelect={setSelected} info={Object.fromEntries(allStations.map((x) => [x.id, snaps[x.id] ? `${n0(snaps[x.id].today)} m³/s · ${trendTxt(snaps[x.id].change24)} 24 h` : undefined]))} />
          </div>
          <div className="glow-card flex flex-col justify-between gap-3 p-5">
            {(() => {
              const ni = nationalInsights(snaps, replay.asOf);
              return (
                <div>
                  <p className="flex items-center gap-2 font-mono text-[10px] tracking-wider text-ink-muted uppercase">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-water" />
                    Live insights · Pakistan river network{replay.asOf ? ` · as of ${replay.asOf}` : ""}
                  </p>
                  <p className="mt-1 font-heading text-xl font-semibold text-ink-primary">{ni.headline}</p>
                  <ul className="mt-3 space-y-2">
                    {ni.items.map((it, k) => (
                      <li key={k} className="flex gap-2.5 text-sm leading-snug text-ink-primary">
                        <span className="mt-px flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-water/10 text-water" aria-hidden="true"><it.icon size={14} strokeWidth={1.8} /></span>
                        <span>{it.text}</span>
                      </li>
                    ))}
                    {ni.items.length === 0 && <li className="text-sm text-ink-muted">Reading the river network…</li>}
                  </ul>
                </div>
              );
            })()}
            <div className="grid grid-cols-4 gap-2 text-center font-mono text-[10px]">
              {[["NORMAL", "#16803D", "<30"], ["WATCH", "#A87800", "30–54"], ["WARNING", "#D6580C", "55–74"], ["DANGER", "#C41E1E", "≥75"]].map(([l, c, r]) => (
                <div key={l} className="rounded-lg border border-hairline px-1 py-1.5" style={{ color: c }}>
                  {l}
                  <div className="text-ink-muted">{r}</div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* station strip */}
        <section className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
          {ranked.map((st) => {
            const s = snaps[st.id];
            const lv = s ? riskLevel(s.score, LEVELS) : "normal";
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => setSelected(st.id)}
                className={`lift rounded-xl border px-3 py-2 text-left transition-colors ${selected === st.id ? "border-water bg-water/10" : "border-hairline bg-surface/80 hover:border-water/40"}`}
              >
                <p className="truncate text-xs font-semibold text-ink-primary">{st.river}</p>
                <p className="truncate font-mono text-[10px] text-ink-muted">{st.name}</p>
                <div className="mt-1 flex items-end justify-between gap-1">
                  <p className="font-heading text-lg leading-none font-semibold" style={{ color: s ? LEVEL_COLOR[lv] : "#566470" }}>
                    {s ? s.score.toFixed(0) : errors[st.id] ? "!" : "…"}
                    <span className="ml-1 text-[10px] uppercase">{s ? lv : ""}</span>
                  </p>
                  {s && <Spark snap={s} color={LEVEL_COLOR[lv]} />}
                </div>
                {s && (
                  <>
                    <p className={`mt-1 font-mono text-[10px] ${s.change24 > 0.5 ? "text-risk-warning" : s.change24 < -0.5 ? "text-water" : "text-ink-muted"}`}>
                      {trendTxt(s.change24)} · {n0(s.today)} m³/s
                    </p>
                    <div className="mt-1 h-1 rounded-full bg-black/5" title={`${s.pctOfQ2.toFixed(0)}% of the 2-year flood flow`}>
                      <div className="h-1 rounded-full" style={{ width: `${Math.min(100, s.pctOfQ2)}%`, background: LEVEL_COLOR[lv] }} />
                    </div>
                  </>
                )}
              </button>
            );
          })}
        </section>

        <section className="grid grid-cols-2 gap-4 lg:grid-cols-5">
          <Kpi label="Discharge today" value={snap ? <CountUp value={snap.today} /> : "…"} sub={snap ? `m³/s · ${trendTxt(snap.change24)} vs yesterday` : "m³/s"} />
          <Kpi label="vs seasonal normal" value={snap ? `${((snap.today / Math.max(1, snap.qNormalToday)) * 100).toFixed(0)}%` : "…"} sub={snap ? `normal ${n0(snap.qNormalToday)}` : ""} />
          <Kpi label="Flood headroom" value={snap ? `${snap.pctOfQ2.toFixed(0)}%` : "…"} sub={snap ? `of 2-yr flood flow (${n0(snap.q2)})` : ""} />
          <Kpi label="7-day forecast peak" value={snap ? <CountUp value={snap.peakNext7} /> : "…"} sub={snap ? `on ${snap.peakNext7Date.slice(5)}` : ""} />
          <Kpi label="Hydrometric risk" value={snap ? <CountUp value={snap.score} /> : "…"} sub={snap ? level.toUpperCase() : ""} color={LEVEL_COLOR[level]} />
        </section>

        {snap && (
          <section className="glow-card flex gap-3 border-l-4 p-4" style={{ borderLeftColor: LEVEL_COLOR[level] }}>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-water/10 text-water" aria-hidden="true"><Lightbulb size={16} strokeWidth={1.8} /></span>
            <div>
              <p className="font-mono text-[10px] tracking-wider text-ink-muted uppercase">What this means · {station.river} @ {station.name}</p>
              <p className="mt-1 text-sm leading-relaxed text-ink-primary">{stationInsight(snap, level)}</p>
            </div>
          </section>
        )}

        {errors[station.id] && (
          <p className="rounded-lg border border-risk-watch/40 bg-risk-watch/10 px-3 py-2 text-sm text-risk-watch">
            Live fetch failed ({errors[station.id]}). {snap ? "Showing the last cached reading." : "Retrying at next refresh."}
          </p>
        )}

        <section className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <div className="glow-card p-4">
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-heading text-sm font-semibold text-ink-primary">
                {station.river} @ {station.name}: discharge, last 60 days + 30-day forecast
              </h2>
              <span className="font-mono text-[10px] text-ink-muted">{station.lat.toFixed(3)}, {station.lon.toFixed(3)} · {station.country}</span>
            </div>
            <div className="h-72">
              {dayData ? (
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={dayData} margin={{ top: 8, right: 8, bottom: 0, left: 4 }}>
                    <CartesianGrid stroke="rgba(22,34,44,0.06)" vertical={false} />
                    <XAxis dataKey="label" tick={{ fill: "#566470", fontSize: 10 }} minTickGap={24} />
                    <YAxis tick={{ fill: "#566470", fontSize: 10 }} width={52} tickFormatter={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(Math.round(v)))} />
                    <Tooltip contentStyle={{ background: "#FFFFFF", border: "1px solid rgba(22,34,44,0.1)", fontSize: 12 }} formatter={(v: number | number[]) => (Array.isArray(v) ? v.map((x) => n0(x)).join(" – ") : n0(v))} />
                    <Area dataKey="band" name="forecast p25–p75" fill="rgba(124,58,237,0.22)" stroke="none" isAnimationActive={false} />
                    <Line dataKey="normal" name="seasonal normal" stroke="#566470" strokeDasharray="4 4" dot={false} isAnimationActive={false} />
                    <Line dataKey="obs" name="observed/reanalysis" stroke="#0C6196" strokeWidth={2} dot={false} isAnimationActive={false} />
                    <Line dataKey="fc" name="forecast" stroke="#7C3AED" strokeWidth={2} dot={false} isAnimationActive={false} />
                    {snap && <ReferenceLine y={snap.q2} stroke="#D6580C" strokeDasharray="3 3" label={{ value: "2-yr flow", fill: "#D6580C", fontSize: 10, position: "insideTopLeft" }} />}
                    {snap && <ReferenceLine y={snap.q5} stroke="#C41E1E" strokeDasharray="3 3" label={{ value: "5-yr flow", fill: "#C41E1E", fontSize: 10, position: "insideTopLeft" }} />}
                    {todayLabel && <ReferenceLine x={todayLabel} stroke="#16222C" strokeOpacity={0.5} label={{ value: "today", fill: "#16222C", fontSize: 10, position: "top" }} />}
                  </ComposedChart>
                </ResponsiveContainer>
              ) : (
                <Skeleton />
              )}
            </div>
          </div>

          <div className="space-y-4">
            <div className="glow-card p-4">
              <h2 className="mb-2 font-heading text-sm font-semibold text-ink-primary">Hourly rainfall: past 72 h + next 48 h</h2>
              <div className="h-40">
                {rainData ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={rainData} margin={{ top: 4, right: 4, bottom: 0, left: -20 }} barCategoryGap={0}>
                      <XAxis dataKey="label" tick={{ fill: "#566470", fontSize: 9 }} minTickGap={40} />
                      <YAxis tick={{ fill: "#566470", fontSize: 10 }} />
                      <Tooltip contentStyle={{ background: "#FFFFFF", border: "1px solid rgba(22,34,44,0.1)", fontSize: 12 }} />
                      <Bar dataKey="past" stackId="r" name="observed mm" fill="#2563EB" isAnimationActive={false} />
                      <Bar dataKey="next" stackId="r" name="forecast mm" fill="#7C3AED" isAnimationActive={false} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <Skeleton />
                )}
              </div>
              {snap && (
                <p className="mt-1 font-mono text-[11px] text-ink-muted">
                  past 24 h <b className="text-ink-primary">{snap.rainPast24.toFixed(1)} mm</b> · next 48 h <b className="text-ink-primary">{snap.rainNext48.toFixed(1)} mm</b>
                </p>
              )}
            </div>
            <div className="glow-card p-4">
              <h2 className="mb-2 font-heading text-sm font-semibold text-ink-primary">Risk breakdown</h2>
              {snap ? (
                <div className="space-y-2">
                  <Bar3 label="Discharge anomaly (×0.60)" v={snap.components.e} />
                  <Bar3 label="Rising trend, 7 d (×0.25)" v={snap.components.t} />
                  <Bar3 label="Rain 24 h + 48 h (×0.15)" v={snap.components.r} />
                  <p className="pt-1 font-mono text-[10px] text-ink-muted">
                    2-yr flow {n0(snap.q2)} · 5-yr flow {n0(snap.q5)} m³/s. Same weights as the SAR risk formula, with discharge in place of extent.
                  </p>
                </div>
              ) : (
                <Skeleton />
              )}
            </div>
          </div>
        </section>

        <section className="flex flex-wrap items-end gap-3 glow-card p-4">
          <div className="flex-1">
            <h2 className="font-heading text-sm font-semibold text-ink-primary">Monitor any river on Earth</h2>
            <p className="text-xs text-ink-muted">Enter coordinates on or near a river channel. GloFAS uses a ~5 km grid.</p>
          </div>
          <input value={custom.lat} onChange={(e) => setCustom((c) => ({ ...c, lat: e.target.value }))} placeholder="lat e.g. 30.20" inputMode="decimal" className="w-32 rounded-lg border border-hairline bg-void px-3 py-2 text-sm text-ink-primary" />
          <input value={custom.lon} onChange={(e) => setCustom((c) => ({ ...c, lon: e.target.value }))} placeholder="lon e.g. 71.45" inputMode="decimal" className="w-32 rounded-lg border border-hairline bg-void px-3 py-2 text-sm text-ink-primary" />
          <button type="button" onClick={addCustom} className="rounded-lg bg-water px-4 py-2 text-sm font-semibold text-void">Track</button>
        </section>
        <div className="flex flex-wrap items-center gap-3">
          <a
            href={`/bulletin?station=${station.id === "custom" ? "sukkur" : station.id}${replay.asOf ? `&asOf=${replay.asOf}` : ""}`}
            className="lift inline-flex items-center gap-2 rounded-lg border border-water/50 bg-water/10 px-4 py-2 text-sm font-semibold text-water"
          >
            <FileText size={16} strokeWidth={1.8} aria-hidden="true" /> Generate official flood bulletin (PDF) for {station.river} @ {station.name}
          </a>
          <span className="text-xs text-ink-muted">One page, English + Urdu, ready to send to district control rooms.</span>
        </div>
        {station.sarSite && (
          <p className="text-sm text-ink-muted">
            This station overlaps SAR study site <b className="text-ink-primary">{station.sarSite}</b>. See the radar replay on{" "}
            <a href={`/live?site=${station.sarSite}`} className="text-water underline">/live</a>.
          </p>
        )}
      </main>
      <MissionFooter mock={false} />
    </div>
  );
}

function Kpi({ label, value, sub, color }: { label: string; value: ReactNode; sub?: string; color?: string }) {
  return (
    <div className="glow-card lift px-4 py-3">
      <p className="font-mono text-[10px] tracking-wider text-ink-muted uppercase">{label}</p>
      <p className="font-heading text-3xl font-semibold" style={{ color: color ?? "#16222C" }}>{value}</p>
      {sub && <p className="font-mono text-[11px] text-ink-muted">{sub}</p>}
    </div>
  );
}

function Bar3({ label, v }: { label: string; v: number }) {
  return (
    <div>
      <div className="flex justify-between text-xs text-ink-muted">
        <span>{label}</span>
        <span className="font-mono text-ink-primary">{(v * 100).toFixed(0)}%</span>
      </div>
      <div className="mt-1 h-1.5 rounded-full bg-black/5">
        <div className="h-1.5 rounded-full bg-water transition-all duration-700" style={{ width: `${v * 100}%` }} />
      </div>
    </div>
  );
}

function Skeleton() {
  return <div className="h-full w-full animate-pulse rounded-lg bg-black/[0.03]" />;
}

const trendTxt = (c: number) => (Math.abs(c) < 0.5 ? "→ steady" : c > 0 ? `▲ ${c.toFixed(1)}%` : `▼ ${Math.abs(c).toFixed(1)}%`);

function LiveStatus({ lastAt, nextAt }: { lastAt: number | null; nextAt: number }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const t = now ?? nextAt;
  const ago = lastAt && now ? Math.max(0, Math.round((now - lastAt) / 1000)) : null;
  const left = Math.max(0, Math.round((nextAt - t) / 1000));
  const agoTxt = ago === null ? "connecting…" : ago < 60 ? `${ago}s ago` : `${Math.floor(ago / 60)} min ago`;
  return (
    <div className="flex flex-col items-end gap-1">
      <span className="inline-flex items-center gap-2 rounded border border-risk-normal/40 bg-risk-normal/10 px-2 py-1 font-mono text-[11px] text-risk-normal">
        <span className="relative flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-risk-normal opacity-60" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-risk-normal" />
        </span>
        LIVE · {now ? new Date(now).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "--:--:--"}
      </span>
      <span className="font-mono text-[10px] text-ink-muted">
        updated {agoTxt} · next refresh {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")} · GloFAS v4 + Open-Meteo
      </span>
    </div>
  );
}

function Spark({ snap, color }: { snap: HydroSnapshot; color: string }) {
  const ti = snap.days.findIndex((d) => d.forecast);
  const cut = ti < 0 ? snap.days.length : ti;
  const start = Math.max(0, cut - 30);
  const pts = snap.days.slice(start, cut + 7).map((d) => d.q ?? 0);
  const obsN = cut - start;
  if (pts.length < 2 || obsN < 1) return null;
  const lo = Math.min(...pts);
  const hi = Math.max(...pts);
  const W = 54;
  const H = 18;
  const xy = (v: number, i: number) =>
    `${((i / (pts.length - 1)) * W).toFixed(1)},${(H - ((v - lo) / Math.max(1e-6, hi - lo)) * (H - 2) - 1).toFixed(1)}`;
  const obs = pts.slice(0, obsN).map(xy).join(" ");
  const fc = pts.slice(obsN - 1).map((v, i) => xy(v, i + obsN - 1)).join(" ");
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true" className="shrink-0">
      <polyline points={obs} fill="none" stroke={color} strokeWidth="1.5" strokeLinejoin="round" />
      <polyline points={fc} fill="none" stroke="#7C3AED" strokeWidth="1.3" strokeDasharray="2 2" />
    </svg>
  );
}

function stationInsight(s: HydroSnapshot, level: RiskLevel) {
  const rel = (s.today / Math.max(1, s.qNormalToday)) * 100;
  const relTxt =
    rel > 115
      ? `${rel.toFixed(0)}% of normal for this time of year (above normal)`
      : rel < 85
        ? `${rel.toFixed(0)}% of normal for this time of year (below normal)`
        : `close to normal for this time of year (${rel.toFixed(0)}%)`;
  const ch7 = s.today > 0 ? ((s.q7 - s.today) / s.today) * 100 : 0;
  const out =
    Math.abs(ch7) < 3
      ? "GloFAS expects flows to stay steady over the next 7 days"
      : ch7 > 0
        ? `GloFAS expects a ${ch7.toFixed(0)}% rise over the next 7 days`
        : `GloFAS expects flows to recede ${Math.abs(ch7).toFixed(0)}% over the next 7 days`;
  const head =
    s.q2 > s.today
      ? `It would need ${(s.q2 / Math.max(1, s.today)).toFixed(1)}× today's flow to reach the 2-year flood level.`
      : `It is above the 2-year flood level (${n0(s.q2)} m³/s).`;
  const rain =
    s.rainNext48 >= 20
      ? ` ${s.rainNext48.toFixed(0)} mm of rain is forecast in the next 48 h, so watch for local flash flooding.`
      : s.rainNext48 >= 2
        ? ` Light rain (${s.rainNext48.toFixed(1)} mm) is forecast in the next 48 h.`
        : " No meaningful rain is forecast in the next 48 h.";
  const act =
    level === "danger"
      ? " Action: evacuate low-lying areas now."
      : level === "warning"
        ? " Action: prepare to evacuate and move livestock."
        : level === "watch"
          ? " Action: monitor closely and check alert contacts."
          : " Action: no action needed; routine monitoring.";
  return `The river is carrying ${n0(s.today)} m³/s (${trendTxt(s.change24)} since yesterday), ${relTxt}. ${out}. ${head}${rain}${act}`;
}

function nationalInsights(snaps: Record<string, HydroSnapshot>, asOf?: string) {
  const pk = STATIONS.filter((st) => st.country === "Pakistan")
    .map((st) => snaps[st.id])
    .filter(Boolean) as HydroSnapshot[];
  const nm = (x: HydroSnapshot) => `${x.station.river} @ ${x.station.name}`;
  const items: { icon: LucideIcon; text: string }[] = [];
  if (!pk.length) return { headline: "Connecting to the river network…", items };
  const hot = pk.filter((x) => x.score >= 30);
  const headline =
    hot.length === 0
      ? `All ${pk.length} monitored Pakistani rivers are within normal range.`
      : `${hot.length} of ${pk.length} Pakistani river stations are elevated. Highest: ${nm([...hot].sort((a, b) => b.score - a.score)[0])}.`;
  const relOf = (x: HydroSnapshot) => x.today / Math.max(1, x.qNormalToday);
  const byRel = [...pk].sort((a, b) => relOf(b) - relOf(a))[0];
  items.push({ icon: Waves, text: `${nm(byRel)} is running at ${(relOf(byRel) * 100).toFixed(0)}% of its seasonal normal, the highest relative flow in the network.` });
  const byHead = [...pk].sort((a, b) => b.pctOfQ2 - a.pctOfQ2)[0];
  items.push({ icon: Ruler, text: `Closest to flood level: ${nm(byHead)} at ${byHead.pctOfQ2.toFixed(0)}% of its 2-year flood flow.` });
  const byCh = [...pk].sort((a, b) => Math.abs(b.change24) - Math.abs(a.change24))[0];
  if (Math.abs(byCh.change24) >= 0.5)
    items.push({ icon: byCh.change24 > 0 ? TrendingUp : TrendingDown, text: `Biggest 24 h change: ${nm(byCh)} is ${byCh.change24 > 0 ? "rising" : "falling"} ${Math.abs(byCh.change24).toFixed(1)}% since yesterday.` });
  const byRain = [...pk].sort((a, b) => b.rainNext48 - a.rainNext48)[0];
  items.push({
    icon: CloudRain,
    text:
      byRain.rainNext48 >= 2
        ? `Heaviest rain ahead: ${byRain.rainNext48.toFixed(0)} mm in the next 48 h near ${byRain.station.name}.`
        : "Dry skies: under 2 mm of rain is forecast at every station in the next 48 h.",
  });
  const g7 = (x: HydroSnapshot) => (x.today > 0 ? (x.q7 - x.today) / x.today : 0);
  const rising = pk.filter((x) => g7(x) > 0.1).sort((a, b) => g7(b) - g7(a));
  items.push({
    icon: Telescope,
    text: rising.length
      ? `7-day outlook: ${nm(rising[0])} is forecast to rise ${(g7(rising[0]) * 100).toFixed(0)}% over the next week.`
      : "7-day outlook: GloFAS shows steady or receding flows at every station; no station is forecast to cross WATCH.",
  });
  const m = (asOf ? new Date(asOf) : new Date()).getMonth();
  items.push({
    icon: CalendarDays,
    text:
      m >= 5 && m <= 8
        ? "Monsoon season (Jun–Sep): flood risk is highest now, so this page re-checks every 10 minutes."
        : m >= 2 && m <= 4
          ? "Pre-monsoon: snow- and glacier-melt start to raise northern rivers (Indus, Kabul, Jhelum)."
          : "Dry season: low flows are normal now. Risk rises with snowmelt in spring and the monsoon from late June.",
  });
  return { headline, items };
}
