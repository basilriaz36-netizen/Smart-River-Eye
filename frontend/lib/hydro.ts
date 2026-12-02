/**
 * Live hydrometric data from Open-Meteo (free, no key, CORS-enabled):
 *  - Flood API: GloFAS v4 river discharge (5-year reanalysis history + ~30-day ensemble forecast)
 *  - Forecast API: hourly precipitation (past 3 days + next 2 days)
 * Thresholds follow GloFAS practice: return-period flows estimated from annual maxima.
 */

export interface Station {
  id: string;
  name: string;
  river: string;
  country: string;
  lat: number;
  lon: number;
  sarSite?: string;
}

export const STATIONS: Station[] = [
  { id: "sukkur", name: "Sukkur Barrage", river: "Indus", country: "Pakistan", lat: 27.925, lon: 68.975 },
  { id: "kotri", name: "Kotri Barrage", river: "Indus", country: "Pakistan", lat: 25.175, lon: 68.325 },
  { id: "attock", name: "Attock / Tarbela reach", river: "Indus", country: "Pakistan", lat: 33.775, lon: 72.025 },
  { id: "nowshera", name: "Nowshera", river: "Kabul", country: "Pakistan", lat: 33.825, lon: 72.175 },
  { id: "mangla", name: "Mangla", river: "Jhelum", country: "Pakistan", lat: 33.225, lon: 73.625 },
  { id: "marala", name: "Marala Headworks", river: "Chenab", country: "Pakistan", lat: 32.625, lon: 74.275 },
  { id: "sylhet", name: "Sylhet basin", river: "Surma / Meghna", country: "Bangladesh", lat: 24.725, lon: 91.925, sarSite: "bangladesh" },
  { id: "redriver", name: "Grand Forks", river: "Red River of the North", country: "United States", lat: 47.93, lon: -97.03, sarSite: "redrivernorth" },
];

export interface HydroSnapshot {
  station: Station;
  fetchedAt: string;
  days: { date: string; q: number | null; p25?: number | null; p75?: number | null; normal: number | null; forecast: boolean }[];
  today: number;
  qNormalToday: number;
  q2: number; // ~2-year return flow (median annual max)
  q5: number; // ~5-year return flow (80th pct annual max)
  peakNext7: number;
  peakNext7Date: string;
  hourly: { time: string; rain: number; forecast: boolean }[];
  rainPast24: number;
  rainNext48: number;
  score: number;
  components: { e: number; t: number; r: number };
  qYesterday: number;
  change24: number; // % change vs yesterday
  pctOfQ2: number; // today as % of the 2-year flood flow
  q7: number; // forecast discharge 7 days ahead
  sourceTime?: string; // when the upstream data was fetched (proxy cache time)
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const iso = (d: Date) => d.toISOString().slice(0, 10);

function quantile(arr: number[], q: number) {
  if (!arr.length) return NaN;
  const s = [...arr].sort((a, b) => a - b);
  const pos = (s.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}

/**
 * Upstream Open-Meteo URLs for a location. Open-Meteo bills long ranges as many calls, so:
 *  - histUrl: 6 years of discharge only (for return-period flows and seasonal normals), cached for days
 *  - recentUrl: last 60 days + 30-day forecast with ensemble spread, cached 15 min
 */
export function hydroUrls(lat: number, lon: number, asOf?: string) {
  const now = asOf ? new Date(asOf + "T12:00:00Z") : new Date();
  const start = new Date(now);
  start.setFullYear(now.getFullYear() - 6);
  start.setMonth(0, 1); // year-aligned so the cached history URL stays stable for a long time
  const split = new Date(now);
  split.setDate(split.getDate() - 61);
  split.setDate(1); // month-aligned for cache stability
  const histEnd = new Date(split);
  histEnd.setDate(histEnd.getDate() - 1);
  const end = new Date(now);
  end.setDate(end.getDate() + 30);
  const base = `https://flood-api.open-meteo.com/v1/flood?latitude=${lat}&longitude=${lon}`;
  const histUrl = `${base}&daily=river_discharge&start_date=${iso(start)}&end_date=${iso(histEnd)}`;
  const recentUrl =
    `${base}&daily=river_discharge,river_discharge_p25,river_discharge_p75&start_date=${iso(split)}&end_date=${iso(end)}`;
  const rStart = new Date(now);
  rStart.setDate(rStart.getDate() - 3);
  const rEnd = new Date(now);
  rEnd.setDate(rEnd.getDate() + 1);
  const rainUrl = asOf
    ? `https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lon}` +
      `&hourly=precipitation&start_date=${iso(rStart)}&end_date=${iso(rEnd)}&timezone=auto`
    : `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      `&hourly=precipitation&past_days=3&forecast_days=2&timezone=auto`;
  return { histUrl, recentUrl, rainUrl };
}

type Daily = { time: string[]; river_discharge: (number | null)[]; river_discharge_p25?: (number | null)[]; river_discharge_p75?: (number | null)[] };

/** Join the long discharge-only history with the recent window (which carries the ensemble spread). */
export function mergeFlood(hist: { daily: Daily }, recent: { daily: Daily }) {
  const h = hist.daily;
  const r = recent.daily;
  const first = r.time[0];
  const keep = h.time.filter((d) => d < first).length;
  const pad = (n: number) => Array<null>(n).fill(null);
  return {
    daily: {
      time: [...h.time.slice(0, keep), ...r.time],
      river_discharge: [...h.river_discharge.slice(0, keep), ...r.river_discharge],
      river_discharge_p25: [...pad(keep), ...(r.river_discharge_p25 ?? pad(r.time.length))],
      river_discharge_p75: [...pad(keep), ...(r.river_discharge_p75 ?? pad(r.time.length))],
    },
  };
}

async function fetchRaw(station: Station, asOf?: string, signal?: AbortSignal) {
  // 1) shared cached proxy (upstream is hit once per station per 15 min for every visitor)
  try {
    const qs = new URLSearchParams({ lat: String(station.lat), lon: String(station.lon) });
    if (asOf) qs.set("asOf", asOf);
    const r = await fetch(`/api/hydro?${qs}`, { signal });
    if (r.ok) {
      const j = await r.json();
      if (j?.flood?.daily && j?.rain?.hourly) return { flood: j.flood, rain: j.rain, cachedAt: j.cachedAt as string | undefined };
    }
  } catch (e) {
    if (signal?.aborted) throw e;
  }
  // 2) direct upstream fallback (proxy outage)
  const { histUrl, recentUrl, rainUrl } = hydroUrls(station.lat, station.lon, asOf);
  const [hr, fr, rr] = await Promise.all([fetch(histUrl, { signal }), fetch(recentUrl, { signal }), fetch(rainUrl, { signal })]);
  if (!hr.ok || !fr.ok) throw new Error(`Discharge service returned ${hr.ok ? fr.status : hr.status}`);
  if (!rr.ok) throw new Error(`Rainfall service returned ${rr.status}`);
  return { flood: mergeFlood(await hr.json(), await fr.json()), rain: await rr.json(), cachedAt: undefined };
}

export async function fetchHydro(station: Station, asOf?: string, signal?: AbortSignal): Promise<HydroSnapshot> {
  // asOf (YYYY-MM-DD) replays a historical date: "future" days are then reanalysis, not forecast.
  const now = asOf ? new Date(asOf + "T12:00:00Z") : new Date();
  const { flood, rain, cachedAt } = await fetchRaw(station, asOf, signal);

  const t: string[] = flood.daily.time;
  const q: (number | null)[] = flood.daily.river_discharge;
  const p25: (number | null)[] = flood.daily.river_discharge_p25 ?? [];
  const p75: (number | null)[] = flood.daily.river_discharge_p75 ?? [];
  const todayIso = iso(now);
  let todayIdx = t.indexOf(todayIso);
  if (todayIdx < 0) todayIdx = t.findIndex((d) => d > todayIso) - 1;

  // annual maxima over complete past years
  const byYear = new Map<number, number>();
  for (let i = 0; i < todayIdx; i++) {
    const v = q[i];
    if (v == null) continue;
    const y = Number(t[i].slice(0, 4));
    byYear.set(y, Math.max(byYear.get(y) ?? 0, v));
  }
  const thisYear = now.getFullYear();
  const maxima = [...byYear.entries()].filter(([y]) => y < thisYear).map(([, v]) => v);
  const q2 = quantile(maxima, 0.5);
  const q5 = quantile(maxima, 0.8);

  // seasonal normal: median of same calendar window (±10 days) in previous years
  const doy = (s: string) => {
    const d = new Date(s + "T00:00:00Z");
    return Math.floor((d.getTime() - Date.UTC(d.getUTCFullYear(), 0, 0)) / 864e5);
  };
  const doyBuckets = new Map<number, number[]>();
  for (let i = 0; i < todayIdx; i++) {
    const v = q[i];
    if (v == null || Number(t[i].slice(0, 4)) >= thisYear) continue;
    const k = doy(t[i]);
    if (!doyBuckets.has(k)) doyBuckets.set(k, []);
    doyBuckets.get(k)!.push(v);
  }
  const normalFor = (s: string) => {
    const k = doy(s);
    const vals: number[] = [];
    for (let d = -10; d <= 10; d++) {
      const kk = ((k + d + 365) % 366) || 366;
      const b = doyBuckets.get(kk);
      if (b) vals.push(...b);
    }
    return vals.length ? quantile(vals, 0.5) : null;
  };

  const from = Math.max(0, todayIdx - 60);
  const to = Math.min(t.length - 1, todayIdx + 30);
  const days = [];
  for (let i = from; i <= to; i++) {
    days.push({ date: t[i], q: q[i], p25: p25[i], p75: p75[i], normal: normalFor(t[i]), forecast: i > todayIdx });
  }
  const today = q[todayIdx] ?? 0;
  const qYesterday = q[Math.max(0, todayIdx - 1)] ?? today;
  const qNormalToday = normalFor(t[todayIdx]) ?? today;
  let peakNext7 = today;
  let peakNext7Date = t[todayIdx];
  for (let i = todayIdx; i <= Math.min(t.length - 1, todayIdx + 7); i++) {
    if ((q[i] ?? 0) > peakNext7) {
      peakNext7 = q[i] ?? 0;
      peakNext7Date = t[i];
    }
  }

  const ht: string[] = rain.hourly.time;
  const hp: (number | null)[] = rain.hourly.precipitation;
  const localNow = asOf
    ? `${asOf}T12`
    : new Date(now.getTime() + (rain.utc_offset_seconds ?? 0) * 1000).toISOString().slice(0, 13);
  const hourly = ht.map((time, i) => ({ time, rain: hp[i] ?? 0, forecast: time.slice(0, 13) > localNow }));
  const nowIdx = hourly.findIndex((h) => h.forecast);
  const cut = nowIdx < 0 ? hourly.length : nowIdx;
  const rainPast24 = hourly.slice(Math.max(0, cut - 24), cut).reduce((a, h) => a + h.rain, 0);
  const rainNext48 = hourly.slice(cut, cut + 48).reduce((a, h) => a + h.rain, 0);

  // Hydrometric risk index: same structure and weights as the §5.5 SAR formula,
  // with discharge anomaly standing in for extent anomaly.
  const span = Math.max(1e-6, q5 - qNormalToday);
  const e = clamp01((peakNext7 - qNormalToday) / span);
  const tr = clamp01((peakNext7 - today) / (0.25 * span));
  const r = clamp01((rainPast24 + rainNext48) / 150);
  const score = 100 * (0.6 * e + 0.25 * tr + 0.15 * r);

  return {
    station,
    fetchedAt: new Date().toISOString(),
    days,
    today,
    qNormalToday,
    q2,
    q5,
    peakNext7,
    peakNext7Date,
    hourly,
    rainPast24,
    rainNext48,
    score,
    components: { e, t: tr, r },
    qYesterday,
    change24: qYesterday > 0 ? ((today - qYesterday) / qYesterday) * 100 : 0,
    pctOfQ2: q2 > 0 ? (today / q2) * 100 : 0,
    q7: q[Math.min(t.length - 1, todayIdx + 7)] ?? today,
    sourceTime: cachedAt,
  };
}
