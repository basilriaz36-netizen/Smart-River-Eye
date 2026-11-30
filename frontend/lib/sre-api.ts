/**
 * Typed data client for Smart River Eye (contract section 5.7 + static fallback).
 *
 * Reads NEXT_PUBLIC_API_BASE (falls back to NEXT_PUBLIC_API_URL or http://localhost:8000).
 * If NEXT_PUBLIC_STATIC_MODE=true OR the backend API is unreachable, falls back
 * seamlessly to static JSON under /export/* and computes risk/timelines/storms
 * client-side via frontend/lib/risk.ts (exact same formula as backend/services/risk.py).
 */

import {
  type Levels,
  type RiskConfig,
  type RiskLevel,
  type SiteRiskCfg,
  type StormStep,
  riskLevel,
  riskScore,
  simulateStorm,
} from "@/lib/risk";

export const API_BASE = (
  process.env.NEXT_PUBLIC_API_BASE ||
  process.env.NEXT_PUBLIC_API_URL ||
  "http://localhost:8000"
).replace(/\/+$/, "");

export const FORCE_STATIC_MODE =
  String(process.env.NEXT_PUBLIC_STATIC_MODE || "").toLowerCase() === "true";

export type DataConnectionMode = "checking" | "api" | "static";

// ---------------------------------------------------------------------------
// Contract types
// ---------------------------------------------------------------------------

export interface ForecastInfo {
  after_scene_id: string;
  horizon_days: number;
  pred_pct: number;
  lower_pct: number;
  upper_pct: number;
  method: string;
}

export interface SceneItem {
  scene_id: string;
  site_id: string;
  index: number;
  acquired_at: string;
  split: "train" | "val" | "test";
  split_badge: "TRAIN" | "VAL" | "TEST";
  badge: "REPLAY";
  simulated: false;
  width: number;
  height: number;
  water_pct: number;
  label_water_pct: number | null;
  valid_pct: number;
  rain_mm_7d: number;
  risk_score: number;
  risk_level: RiskLevel;
  preview_url: string;
  mask_url: string;
  label_url: string;
  preview: string;
  mask: string;
  label: string;
  forecast: ForecastInfo | null;
}

export interface SiteItem {
  site_id: string;
  name: string;
  country: string;
  bounds: [number, number, number, number]; // [west, south, east, north]
  centroid: [number, number]; // [lat, lon]
  n_scenes: number;
  risk_params: {
    baseline_pct: number;
    scale_pct: number;
    weights: { extent: number; trend: number; rain: number };
    trend_scale_pct: number;
    rain_scale_mm: number;
  };
  thresholds: Levels & { edited: boolean };
  latest_scene: SceneItem | null;
}

export interface TimelineResponse {
  site: SiteItem;
  badge: "REPLAY";
  mock: boolean;
  count: number;
  scenes: SceneItem[];
}

export interface MetricsData {
  model: string;
  threshold: number;
  overall: {
    iou: number;
    f1: number;
    precision: number;
    recall: number;
  };
  per_site: Record<string, { iou: number; f1: number }>;
}

export interface ReadLogData {
  contract_version: string;
  generated_at: string;
  generator: string;
  mock: boolean;
  source: string;
  notes: string[];
}

export interface StormSimInput {
  site_id: string;
  rain_mm_per_hour: number;
  hours: number;
  step_hours: number;
  from_scene_id?: string;
}

export interface StormSimResponse {
  site_id: string;
  from_scene_id: string;
  start_extent_pct: number;
  start_rain_mm: number;
  rain_mm_per_hour: number;
  hours: number;
  step_hours: number;
  simulated: true;
  badge: "SIMULATED";
  steps: StormStep[];
}

export interface LandingDataBundle {
  mock: boolean;
  sites: SiteItem[];
  redRiverTimeline: TimelineResponse;
  riskConfig: RiskConfig;
  metrics: MetricsData;
}

// ---------------------------------------------------------------------------
// Connection status listeners (drives the footer status pill)
// ---------------------------------------------------------------------------

let currentMode: DataConnectionMode = FORCE_STATIC_MODE ? "static" : "checking";
const listeners = new Set<(mode: DataConnectionMode) => void>();

export function getConnectionMode(): DataConnectionMode {
  return currentMode;
}

function setConnectionMode(next: DataConnectionMode): void {
  if (currentMode !== next) {
    currentMode = next;
    listeners.forEach((fn) => fn(currentMode));
  }
}

export function subscribeConnectionMode(fn: (mode: DataConnectionMode) => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

// ---------------------------------------------------------------------------
// Risk display helpers (mission-control design palette)
// ---------------------------------------------------------------------------

export function riskDisplayLabel(level: RiskLevel): "LOW" | "WATCH" | "WARNING" | "DANGER" {
  if (level === "normal") return "LOW";
  return level.toUpperCase() as "WATCH" | "WARNING" | "DANGER";
}

export function riskHex(level: RiskLevel): string {
  switch (level) {
    case "danger":
      return "#EF4444";
    case "warning":
      return "#FB923C";
    case "watch":
      return "#FACC15";
    default:
      return "#34D399";
  }
}

// ---------------------------------------------------------------------------
// Static export loader + client-side timeline builder (via risk.ts)
// ---------------------------------------------------------------------------

interface RawExportBundle {
  readLog: ReadLogData;
  sites: Array<{
    site_id: string;
    name: string;
    country: string;
    bounds: [number, number, number, number];
    centroid: [number, number];
    n_scenes: number;
  }>;
  scenes: Array<{
    scene_id: string;
    site_id: string;
    index: number;
    acquired_at: string;
    split: "train" | "val" | "test";
    width: number;
    height: number;
    water_pct: number;
    label_water_pct: number | null;
    valid_pct: number;
    rain_mm_7d: number;
    preview: string;
    mask: string;
    label: string;
  }>;
  forecasts: Array<{
    site_id: string;
    after_scene_id: string;
    horizon_days: number;
    pred_pct: number;
    lower_pct: number;
    upper_pct: number;
    method: string;
  }>;
  riskConfig: RiskConfig;
  metrics: MetricsData;
}

let staticCachePromise: Promise<RawExportBundle> | null = null;

async function fetchStaticJson<T>(file: string): Promise<T> {
  const res = await fetch(`/export/${file}`, { cache: "force-cache" });
  if (!res.ok) {
    throw new Error(`Static export missing /export/${file} (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export function buildFromRawExport(raw: RawExportBundle): {
  mock: boolean;
  sites: SiteItem[];
  timelines: Record<string, TimelineResponse>;
  riskConfig: RiskConfig;
  metrics: MetricsData;
} {
  const fcByScene = new Map<string, ForecastInfo>();
  for (const fc of raw.forecasts) {
    fcByScene.set(fc.after_scene_id, {
      after_scene_id: fc.after_scene_id,
      horizon_days: fc.horizon_days,
      pred_pct: fc.pred_pct,
      lower_pct: fc.lower_pct,
      upper_pct: fc.upper_pct,
      method: fc.method,
    });
  }

  const scenesBySite = new Map<string, typeof raw.scenes>();
  for (const sc of raw.scenes) {
    const arr = scenesBySite.get(sc.site_id) || [];
    arr.push(sc);
    scenesBySite.set(sc.site_id, arr);
  }

  const sites: SiteItem[] = [];
  const timelines: Record<string, TimelineResponse> = {};
  const mock = Boolean(raw.readLog?.mock);

  for (const s of raw.sites) {
    const siteCfg: SiteRiskCfg = raw.riskConfig.sites?.[s.site_id] || {
      baseline_pct: 3.0,
      scale_pct: 15.0,
    };
    const ordered = [...(scenesBySite.get(s.site_id) || [])].sort((a, b) =>
      a.acquired_at.localeCompare(b.acquired_at),
    );
    let prevExtent: number | null = null;
    const builtScenes: SceneItem[] = ordered.map((sc) => {
      const score = riskScore(sc.water_pct, prevExtent, sc.rain_mm_7d, siteCfg, raw.riskConfig);
      const level = riskLevel(score, raw.riskConfig.levels);
      prevExtent = sc.water_pct;
      return {
        scene_id: sc.scene_id,
        site_id: sc.site_id,
        index: sc.index,
        acquired_at: sc.acquired_at,
        split: sc.split,
        split_badge: sc.split.toUpperCase() as "TRAIN" | "VAL" | "TEST",
        badge: "REPLAY",
        simulated: false,
        width: sc.width,
        height: sc.height,
        water_pct: sc.water_pct,
        label_water_pct: sc.label_water_pct,
        valid_pct: sc.valid_pct,
        rain_mm_7d: sc.rain_mm_7d,
        risk_score: score,
        risk_level: level,
        preview_url: `/export/${sc.preview}`,
        mask_url: `/export/${sc.mask}`,
        label_url: `/export/${sc.label}`,
        preview: sc.preview,
        mask: sc.mask,
        label: sc.label,
        forecast: fcByScene.get(sc.scene_id) || null,
      };
    });

    const siteItem: SiteItem = {
      site_id: s.site_id,
      name: s.name,
      country: s.country,
      bounds: s.bounds,
      centroid: s.centroid,
      n_scenes: s.n_scenes,
      risk_params: {
        baseline_pct: siteCfg.baseline_pct,
        scale_pct: siteCfg.scale_pct,
        weights: raw.riskConfig.weights,
        trend_scale_pct: raw.riskConfig.trend_scale_pct,
        rain_scale_mm: raw.riskConfig.rain_scale_mm,
      },
      thresholds: {
        ...raw.riskConfig.levels,
        edited: false,
      },
      latest_scene: builtScenes.length ? builtScenes[builtScenes.length - 1] : null,
    };

    sites.push(siteItem);
    timelines[s.site_id] = {
      site: siteItem,
      badge: "REPLAY",
      mock,
      count: builtScenes.length,
      scenes: builtScenes,
    };
  }

  return { mock, sites, timelines, riskConfig: raw.riskConfig, metrics: raw.metrics };
}

async function loadStaticExport(): Promise<ReturnType<typeof buildFromRawExport>> {
  if (!staticCachePromise) {
    staticCachePromise = Promise.all([
      fetchStaticJson<ReadLogData>("read_log.json"),
      fetchStaticJson<RawExportBundle["sites"]>("sites.json"),
      fetchStaticJson<RawExportBundle["scenes"]>("scenes.json"),
      fetchStaticJson<RawExportBundle["forecasts"]>("forecasts.json"),
      fetchStaticJson<RiskConfig>("risk_config.json"),
      fetchStaticJson<MetricsData>("metrics.json"),
    ]).then(([readLog, sites, scenes, forecasts, riskConfig, metrics]) => ({
      readLog,
      sites,
      scenes,
      forecasts,
      riskConfig,
      metrics,
    }));
  }
  const raw = await staticCachePromise;
  return buildFromRawExport(raw);
}

// ---------------------------------------------------------------------------
// Network fetch with fast timeout + automatic static fallback
// ---------------------------------------------------------------------------

async function apiFetch<T>(path: string, init?: RequestInit, timeoutMs = 2400): Promise<T> {
  if (FORCE_STATIC_MODE) {
    throw new Error("Static mode forced by NEXT_PUBLIC_STATIC_MODE=true");
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
        ...(init?.headers || {}),
      },
    });
    if (!res.ok) {
      throw new Error(`${path} returned HTTP ${res.status}`);
    }
    const json = (await res.json()) as T;
    setConnectionMode("api");
    return json;
  } finally {
    clearTimeout(timer);
  }
}

export async function probeApiConnection(): Promise<DataConnectionMode> {
  if (FORCE_STATIC_MODE) {
    setConnectionMode("static");
    return "static";
  }
  try {
    await apiFetch<{ status: string }>("/api/health", undefined, 2000);
    setConnectionMode("api");
    return "api";
  } catch {
    setConnectionMode("static");
    return "static";
  }
}

export async function fetchSites(): Promise<{ mock: boolean; sites: SiteItem[] }> {
  try {
    const data = await apiFetch<{ mock: boolean; sites: SiteItem[] }>("/api/sites");
    return { mock: data.mock, sites: data.sites };
  } catch {
    setConnectionMode("static");
    const st = await loadStaticExport();
    return { mock: st.mock, sites: st.sites };
  }
}

export async function fetchSiteTimeline(siteId: string): Promise<TimelineResponse> {
  try {
    return await apiFetch<TimelineResponse>(`/api/sites/${encodeURIComponent(siteId)}/timeline`);
  } catch {
    setConnectionMode("static");
    const st = await loadStaticExport();
    const tl = st.timelines[siteId];
    if (!tl) throw new Error(`Site '${siteId}' not found in static export`);
    return tl;
  }
}

export async function fetchRiskConfig(): Promise<RiskConfig> {
  try {
    return await apiFetch<RiskConfig>("/api/risk/config");
  } catch {
    setConnectionMode("static");
    const st = await loadStaticExport();
    return st.riskConfig;
  }
}

export async function fetchMetrics(): Promise<MetricsData> {
  try {
    return await apiFetch<MetricsData>("/api/metrics");
  } catch {
    setConnectionMode("static");
    const st = await loadStaticExport();
    return st.metrics;
  }
}

export async function runStormSimulation(input: StormSimInput): Promise<StormSimResponse> {
  try {
    return await apiFetch<StormSimResponse>("/api/simulate/storm", {
      method: "POST",
      body: JSON.stringify(input),
    });
  } catch {
    setConnectionMode("static");
    const st = await loadStaticExport();
    const tl = st.timelines[input.site_id];
    if (!tl || !tl.scenes.length) {
      throw new Error(`No scenes available for site '${input.site_id}'`);
    }
    const baseScene = input.from_scene_id
      ? tl.scenes.find((s) => s.scene_id === input.from_scene_id) || tl.scenes[tl.scenes.length - 1]
      : tl.scenes[tl.scenes.length - 1];
    const siteCfg: SiteRiskCfg = {
      baseline_pct: tl.site.risk_params.baseline_pct,
      scale_pct: tl.site.risk_params.scale_pct,
    };
    const steps = simulateStorm(
      baseScene.water_pct,
      baseScene.rain_mm_7d,
      input.rain_mm_per_hour,
      input.hours,
      input.step_hours,
      siteCfg,
      st.riskConfig,
      tl.site.thresholds,
    );
    return {
      site_id: input.site_id,
      from_scene_id: baseScene.scene_id,
      start_extent_pct: baseScene.water_pct,
      start_rain_mm: baseScene.rain_mm_7d,
      rain_mm_per_hour: input.rain_mm_per_hour,
      hours: input.hours,
      step_hours: input.step_hours,
      simulated: true,
      badge: "SIMULATED",
      steps,
    };
  }
}

export async function fetchLandingBundle(): Promise<LandingDataBundle> {
  try {
    const [sitesRes, redRiverTimeline, riskConfig, metrics] = await Promise.all([
      apiFetch<{ mock: boolean; sites: SiteItem[] }>("/api/sites"),
      apiFetch<TimelineResponse>("/api/sites/redrivernorth/timeline"),
      apiFetch<RiskConfig>("/api/risk/config"),
      apiFetch<MetricsData>("/api/metrics"),
    ]);
    return {
      mock: sitesRes.mock,
      sites: sitesRes.sites,
      redRiverTimeline,
      riskConfig,
      metrics,
    };
  } catch {
    setConnectionMode("static");
    const st = await loadStaticExport();
    return {
      mock: st.mock,
      sites: st.sites,
      redRiverTimeline: st.timelines["redrivernorth"] || Object.values(st.timelines)[0],
      riskConfig: st.riskConfig,
      metrics: st.metrics,
    };
  }
}

// ---------------------------------------------------------------------------
// Preload next-pass radar + mask images for smooth 60fps replay
// ---------------------------------------------------------------------------

const preloadedUrls = new Set<string>();

export function preloadSceneImages(scene: SceneItem | undefined | null): void {
  if (typeof window === "undefined" || !scene) return;
  for (const url of [scene.preview_url, scene.mask_url]) {
    if (!url || preloadedUrls.has(url)) continue;
    preloadedUrls.add(url);
    const img = new window.Image();
    img.decoding = "async";
    img.src = url;
  }
}
