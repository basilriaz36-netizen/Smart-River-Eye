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

export type HonestDeliveryStatus = "queued" | "accepted" | "failed";

export interface AlertDeliveryRecord {
  id: number;
  alert_id: number;
  subscriber_id: number;
  channel: "meta_whatsapp" | "callmebot" | "log_preview" | string;
  status: HonestDeliveryStatus;
  provider_message_id: string | null;
  error_text: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface AlertPreviewItem {
  subscriber_id: number;
  recipient_name: string;
  phone: string;
  language: "en" | "ur";
  channel: string;
  reason: string;
  message: string;
}

export interface SiteAlertRecord {
  id: number;
  site_id: string;
  scene_id: string | null;
  level: RiskLevel | string;
  risk_score: number;
  simulated: boolean;
  badge: "REPLAY" | "SIMULATED";
  dry_run: boolean;
  message: string;
  created_at: string | null;
  deliveries: AlertDeliveryRecord[];
  previews?: AlertPreviewItem[];
  cooldown_skipped?: boolean;
  cooldown_remaining_seconds?: number;
  normalized_phone?: string;
}

// ---------------------------------------------------------------------------
// Connection status & runtime static override listeners
// ---------------------------------------------------------------------------

let runtimeForceStatic = false;
let currentMode: DataConnectionMode = FORCE_STATIC_MODE ? "static" : "checking";
const listeners = new Set<(mode: DataConnectionMode) => void>();

export function isForceStaticMode(): boolean {
  return FORCE_STATIC_MODE || runtimeForceStatic;
}

export function setForceStaticOverride(enabled: boolean): void {
  runtimeForceStatic = enabled;
  if (enabled) {
    setConnectionMode("static");
  } else if (!FORCE_STATIC_MODE) {
    probeApiConnection().catch(() => undefined);
  }
}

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
  if (isForceStaticMode()) {
    throw new Error("Static mode active");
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
  if (isForceStaticMode()) {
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
// Alerts API + Static Fallback Log
// ---------------------------------------------------------------------------

let staticAlertSeq = 9000;
const staticAlertsStore: SiteAlertRecord[] = [];

export async function fetchSiteAlerts(siteId?: string, limit = 25): Promise<SiteAlertRecord[]> {
  try {
    const qs = new URLSearchParams({ limit: String(limit) });
    if (siteId) qs.set("site_id", siteId);
    const data = await apiFetch<{ count: number; alerts: SiteAlertRecord[] }>(
      `/api/alerts?${qs.toString()}`,
    );
    return data.alerts;
  } catch {
    setConnectionMode("static");
    return siteId
      ? staticAlertsStore.filter((a) => a.site_id === siteId).slice(0, limit)
      : staticAlertsStore.slice(0, limit);
  }
}

export async function dispatchSiteAlert(input: {
  site_id: string;
  scene_id?: string | null;
  simulated: boolean;
  dry_run?: boolean;
  force?: boolean;
  override_risk_score?: number;
  override_extent_pct?: number;
  site_name?: string;
}): Promise<SiteAlertRecord> {
  try {
    return await apiFetch<SiteAlertRecord>(
      "/api/alerts/dispatch",
      {
        method: "POST",
        body: JSON.stringify({
          site_id: input.site_id,
          scene_id: input.scene_id || null,
          simulated: input.simulated,
          dry_run: Boolean(input.dry_run),
          force: Boolean(input.force),
          override_risk_score: input.override_risk_score,
          override_extent_pct: input.override_extent_pct,
        }),
      },
      6000,
    );
  } catch {
    setConnectionMode("static");
    const st = await loadStaticExport();
    const tl = st.timelines[input.site_id];
    const score = Number.isFinite(input.override_risk_score)
      ? (input.override_risk_score as number)
      : tl?.site.latest_scene?.risk_score ?? 60;
    const ext = Number.isFinite(input.override_extent_pct)
      ? (input.override_extent_pct as number)
      : tl?.site.latest_scene?.water_pct ?? 10;
    const lv = riskLevel(score, tl?.site.thresholds || st.riskConfig.levels);
    const nowIso = new Date().toISOString();
    const id = ++staticAlertSeq;
    const tag = input.simulated ? "SIMULATED" : "REPLAY";
    const siteLabel = input.site_name || tl?.site.name || input.site_id;
    const msg = `[${tag}] Smart River Eye — ${siteLabel}\nRisk level: ${lv.toUpperCase()} (score ${score.toFixed(1)}/100)\nWater extent: ${ext.toFixed(1)}% of valid land area\nNote: Static demo fallback preview (not a real-time river gauge). Follow NDMA / local authority guidance.`;
    const fallbackAlert: SiteAlertRecord = {
      id,
      site_id: input.site_id,
      scene_id: input.scene_id || null,
      level: lv,
      risk_score: score,
      simulated: input.simulated,
      badge: input.simulated ? "SIMULATED" : "REPLAY",
      dry_run: true,
      message: msg,
      created_at: nowIso,
      deliveries: [
        {
          id: id * 10 + 1,
          alert_id: id,
          subscriber_id: 0,
          channel: "meta_whatsapp",
          status: "failed",
          provider_message_id: null,
          error_text: "Static demo mode: external provider skipped",
          created_at: nowIso,
          updated_at: nowIso,
        },
        {
          id: id * 10 + 2,
          alert_id: id,
          subscriber_id: 0,
          channel: "callmebot",
          status: "failed",
          provider_message_id: null,
          error_text: "Static demo mode: external provider skipped",
          created_at: nowIso,
          updated_at: nowIso,
        },
        {
          id: id * 10 + 3,
          alert_id: id,
          subscriber_id: 0,
          channel: "log_preview",
          status: "accepted",
          provider_message_id: "static-log-preview",
          error_text: "On-screen preview recorded in static demo mode",
          created_at: nowIso,
          updated_at: nowIso,
        },
      ],
      previews: [
        {
          subscriber_id: 0,
          recipient_name: "Static Demo Preview",
          phone: "+923001234567",
          language: "en",
          channel: "log_preview",
          reason: "static_mode",
          message: msg,
        },
      ],
      cooldown_skipped: false,
      cooldown_remaining_seconds: 0,
    };
    staticAlertsStore.unshift(fallbackAlert);
    return fallbackAlert;
  }
}

export async function sendTestWhatsApp(input: {
  phone: string;
  name?: string;
  language?: "en" | "ur";
  site_id?: string;
}): Promise<SiteAlertRecord> {
  try {
    return await apiFetch<SiteAlertRecord>(
      "/api/alerts/test",
      {
        method: "POST",
        body: JSON.stringify({
          phone: input.phone,
          name: input.name || "Presenter",
          language: input.language || "en",
          site_id: input.site_id || "redrivernorth",
        }),
      },
      6000,
    );
  } catch {
    setConnectionMode("static");
    const nowIso = new Date().toISOString();
    const id = ++staticAlertSeq;
    const msg = `[TEST ALERT] Smart River Eye WhatsApp channel check for ${input.name || "Presenter"} (${input.phone}). Static demo mode on-screen preview.`;
    const rec: SiteAlertRecord = {
      id,
      site_id: input.site_id || "redrivernorth",
      scene_id: null,
      level: "watch",
      risk_score: 0,
      simulated: true,
      badge: "SIMULATED",
      dry_run: true,
      message: msg,
      created_at: nowIso,
      normalized_phone: input.phone,
      deliveries: [
        {
          id: id * 10 + 1,
          alert_id: id,
          subscriber_id: 0,
          channel: "meta_whatsapp",
          status: "failed",
          provider_message_id: null,
          error_text: "Static demo mode: external provider skipped",
          created_at: nowIso,
          updated_at: nowIso,
        },
        {
          id: id * 10 + 2,
          alert_id: id,
          subscriber_id: 0,
          channel: "callmebot",
          status: "failed",
          provider_message_id: null,
          error_text: "Static demo mode: external provider skipped",
          created_at: nowIso,
          updated_at: nowIso,
        },
        {
          id: id * 10 + 3,
          alert_id: id,
          subscriber_id: 0,
          channel: "log_preview",
          status: "accepted",
          provider_message_id: "static-test-preview",
          error_text: "On-screen test preview recorded in static demo mode",
          created_at: nowIso,
          updated_at: nowIso,
        },
      ],
      previews: [
        {
          subscriber_id: 0,
          recipient_name: input.name || "Presenter",
          phone: input.phone,
          language: input.language || "en",
          channel: "log_preview",
          reason: "static_mode",
          message: msg,
        },
      ],
    };
    staticAlertsStore.unshift(rec);
    return rec;
  }
}

export function resolveSceneAssetUrl(url: string, relFallback: string, forceStatic = false): string {
  if (forceStatic || isForceStaticMode() || !url) {
    return `/export/${relFallback.replace(/^\/+/, "")}`;
  }
  return url;
}

// ---------------------------------------------------------------------------
// Preload next-pass radar + mask + label images for smooth 60fps replay
// ---------------------------------------------------------------------------

const preloadedUrls = new Set<string>();

export function preloadSceneImages(scene: SceneItem | undefined | null): void {
  if (typeof window === "undefined" || !scene) return;
  const staticNow = isForceStaticMode();
  const urls = [
    resolveSceneAssetUrl(scene.preview_url, scene.preview, staticNow),
    resolveSceneAssetUrl(scene.mask_url, scene.mask, staticNow),
    resolveSceneAssetUrl(scene.label_url, scene.label, staticNow),
  ];
  for (const url of urls) {
    if (!url || preloadedUrls.has(url)) continue;
    preloadedUrls.add(url);
    const img = new window.Image();
    img.decoding = "async";
    img.src = url;
  }
}
