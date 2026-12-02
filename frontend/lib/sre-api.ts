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

export type HonestDeliveryStatus = "queued" | "accepted" | "failed" | "skipped" | "ready";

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
  recipient_name?: string;
  recipient_phone?: string | null;
}

export interface SubscriberRecord {
  id: number;
  name: string;
  phone: string;
  language: "en" | "ur";
  preferred_channel: string;
  has_callmebot_apikey: boolean;
  site_id: string | null;
  consent_at: string | null;
  active: boolean;
  created_at: string | null;
}

export interface AlertTemplateItem {
  level: RiskLevel | string;
  example_score: number;
  en: string;
  ur: string;
}

export interface AlertPreviewResponse {
  site_id: string;
  site_name: string;
  scene_id: string | null;
  items: AlertTemplateItem[];
}

export interface AlertsConfigResponse {
  provider_chain: string[];
  meta_configured: boolean;
  callmebot_configured: boolean;
  allowlist_active: boolean;
  allowlist_count: number;
  cooldown_minutes: number;
  dry_run_default: boolean;
  valid_statuses: string[];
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

const API_BASE_CONFIGURED = Boolean(process.env.NEXT_PUBLIC_API_BASE || process.env.NEXT_PUBLIC_API_URL);

/**
 * A public deployment (e.g. Vercel) with no backend configured cannot reach the default
 * http://localhost:8000; browsers block that request and log errors. Skip straight to static data.
 */
function backendUnreachableByDesign(): boolean {
  if (API_BASE_CONFIGURED || typeof window === "undefined") return false;
  const h = window.location.hostname;
  return !(h === "localhost" || h === "127.0.0.1" || h === "[::1]" || h.endsWith(".localhost") || /^(10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(h));
}

function skipApi(): boolean {
  return isForceStaticMode() || backendUnreachableByDesign();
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
  if (skipApi()) {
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
  if (skipApi()) {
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
  site_name?: string;
  callmebot_apikey?: string;
}): Promise<SiteAlertRecord> {
  try {
    if (skipApi()) throw new Error("static");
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
    const norm = normalizePkPhone(input.phone);
    if (!norm.ok) throw new Error(norm.error);
    const lang = input.language || "en";
    const msg = testAlertText(lang, input.site_name || input.site_id || "your area");
    const { deliveries } = await sendWhatsApp(norm.e164, msg, input.callmebot_apikey);
    const nowIso = new Date().toISOString();
    const id = ++staticAlertSeq;
    const rec: SiteAlertRecord = {
      id,
      site_id: input.site_id || "redrivernorth",
      scene_id: null,
      level: "watch",
      risk_score: 0,
      simulated: true,
      badge: "SIMULATED",
      dry_run: false,
      message: msg,
      created_at: nowIso,
      normalized_phone: norm.e164,
      deliveries: deliveries.map((d, i) => ({
        id: id * 10 + i + 1,
        alert_id: id,
        subscriber_id: 0,
        channel: d.channel,
        status: d.status as HonestDeliveryStatus,
        provider_message_id: d.provider_message_id,
        error_text: d.error_text,
        created_at: nowIso,
        updated_at: nowIso,
        recipient_name: input.name || "Test recipient",
        recipient_phone: norm.e164,
      })),
    };
    staticAlertsStore.unshift(rec);
    return rec;
  }
}

/** Send one alert text to every active subscriber (static/public mode). */
export async function broadcastToSubscribers(
  subs: SubscriberRecord[],
  textFor: (s: SubscriberRecord) => string,
  meta: { site_id: string; level: string; score: number },
): Promise<SiteAlertRecord> {
  const nowIso = new Date().toISOString();
  const id = ++staticAlertSeq;
  const rows: AlertDeliveryRecord[] = [];
  for (const sub of subs) {
    const { deliveries } = await sendWhatsApp(sub.phone, textFor(sub));
    deliveries.forEach((d, i) =>
      rows.push({
        id: id * 1000 + rows.length + i + 1,
        alert_id: id,
        subscriber_id: sub.id,
        channel: d.channel,
        status: d.status as HonestDeliveryStatus,
        provider_message_id: d.provider_message_id,
        error_text: d.error_text,
        created_at: nowIso,
        updated_at: nowIso,
        recipient_name: sub.name,
        recipient_phone: sub.phone,
      }),
    );
  }
  const rec: SiteAlertRecord = {
    id,
    site_id: meta.site_id,
    scene_id: null,
    level: meta.level,
    risk_score: meta.score,
    simulated: true,
    badge: "SIMULATED",
    dry_run: false,
    message: subs.length ? textFor(subs[0]) : "",
    created_at: nowIso,
    deliveries: rows,
  };
  staticAlertsStore.unshift(rec);
  return rec;
}

export function resolveSceneAssetUrl(url: string, relFallback: string, forceStatic = false): string {
  if (forceStatic || skipApi() || !url) {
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
  const staticNow = skipApi();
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

// ---------------------------------------------------------------------------
// Stage 6: Regions thresholds, Subscribers, Bilingual Previews, and Evidence
// ---------------------------------------------------------------------------

import { type EvidenceBundle, buildStaticEvidence } from "@/lib/evidence";
import { normalizePkPhone } from "@/lib/phone";
import { fetchWaConfig, sendWhatsApp, setCallMeBotKey, testAlertText } from "@/lib/whatsapp";

const staticThresholdOverrides = new Map<string, Levels>();
let staticSubSeq = 500;
const SUBS_LS = "sre_static_subscribers";
const staticSubscribersStore: SubscriberRecord[] = (() => {
  try {
    return typeof window === "undefined" ? [] : (JSON.parse(localStorage.getItem(SUBS_LS) || "[]") as SubscriberRecord[]);
  } catch {
    return [];
  }
})();
if (staticSubscribersStore.length) staticSubSeq = Math.max(staticSubSeq, ...staticSubscribersStore.map((x) => x.id));
function persistStaticSubscribers() {
  try {
    localStorage.setItem(SUBS_LS, JSON.stringify(staticSubscribersStore));
  } catch {
    /* storage unavailable */
  }
}

function applyStaticThresholdOverride(site: SiteItem, scenes?: SceneItem[]): SiteItem {
  const ov = staticThresholdOverrides.get(site.site_id);
  if (!ov) return site;
  const latest = site.latest_scene
    ? { ...site.latest_scene, risk_level: riskLevel(site.latest_scene.risk_score, ov) }
    : null;
  if (scenes) {
    scenes.forEach((sc) => {
      sc.risk_level = riskLevel(sc.risk_score, ov);
    });
  }
  return {
    ...site,
    thresholds: { ...ov, edited: true },
    latest_scene: latest,
  };
}

export async function fetchAllSitesAndTimelines(): Promise<{
  mock: boolean;
  sites: SiteItem[];
  timelines: Record<string, TimelineResponse>;
}> {
  try {
    const sitesRes = await apiFetch<{ mock: boolean; sites: SiteItem[] }>("/api/sites");
    const tlList = await Promise.all(
      sitesRes.sites.map((s) =>
        apiFetch<TimelineResponse>(`/api/sites/${encodeURIComponent(s.site_id)}/timeline`),
      ),
    );
    const timelines: Record<string, TimelineResponse> = {};
    for (const tl of tlList) {
      timelines[tl.site.site_id] = tl;
    }
    return { mock: sitesRes.mock, sites: sitesRes.sites, timelines };
  } catch {
    setConnectionMode("static");
    const st = await loadStaticExport();
    const sites = st.sites.map((s) =>
      applyStaticThresholdOverride(s, st.timelines[s.site_id]?.scenes),
    );
    return { mock: st.mock, sites, timelines: st.timelines };
  }
}

export async function patchSiteThresholds(
  siteId: string,
  thresholds: Levels,
): Promise<SiteItem> {
  if (!(thresholds.watch < thresholds.warning && thresholds.warning < thresholds.danger)) {
    throw new Error("Thresholds must strictly increase: watch < warning < danger");
  }
  try {
    return await apiFetch<SiteItem>(`/api/sites/${encodeURIComponent(siteId)}/thresholds`, {
      method: "PATCH",
      body: JSON.stringify(thresholds),
    });
  } catch {
    setConnectionMode("static");
    staticThresholdOverrides.set(siteId, thresholds);
    const st = await loadStaticExport();
    const found = st.sites.find((s) => s.site_id === siteId);
    if (!found) throw new Error(`Site '${siteId}' not found`);
    return applyStaticThresholdOverride(found, st.timelines[siteId]?.scenes);
  }
}

export async function fetchSubscribers(): Promise<SubscriberRecord[]> {
  try {
    const res = await apiFetch<{ count: number; subscribers: SubscriberRecord[] }>(
      "/api/subscribers",
    );
    return res.subscribers;
  } catch {
    setConnectionMode("static");
    return staticSubscribersStore.filter((s) => s.active);
  }
}

export async function createSubscriber(input: {
  name: string;
  phone: string;
  language: "en" | "ur";
  preferred_channel: "meta_whatsapp" | "callmebot" | "whatsapp" | "preview";
  callmebot_apikey?: string;
  site_id?: string | null;
  consent: boolean;
}): Promise<SubscriberRecord> {
  try {
    return await apiFetch<SubscriberRecord>("/api/subscribers", {
      method: "POST",
      body: JSON.stringify({
        name: input.name,
        phone: input.phone,
        language: input.language,
        preferred_channel: input.preferred_channel,
        callmebot_apikey: input.callmebot_apikey || null,
        site_id: input.site_id || null,
        consent: input.consent,
      }),
    });
  } catch (err) {
    // Surface 422 validation errors directly if we are connected to the API
    if (!skipApi() && getConnectionMode() === "api") {
      throw err;
    }
    setConnectionMode("static");
    if (!input.consent) {
      throw new Error("Explicit opt-in consent is required");
    }
    const norm = normalizePkPhone(input.phone);
    if (!norm.ok) {
      throw new Error(norm.error);
    }
    const nowIso = new Date().toISOString();
    const rec: SubscriberRecord = {
      id: ++staticSubSeq,
      name: input.name.trim(),
      phone: norm.e164,
      language: input.language,
      preferred_channel: input.preferred_channel,
      has_callmebot_apikey: Boolean(input.callmebot_apikey?.trim()),
      site_id: input.site_id || null,
      consent_at: nowIso,
      active: true,
      created_at: nowIso,
    };
    staticSubscribersStore.unshift(rec);
    if (input.callmebot_apikey?.trim()) setCallMeBotKey(norm.e164, input.callmebot_apikey);
    persistStaticSubscribers();
    return rec;
  }
}

export async function deleteSubscriber(subscriberId: number): Promise<void> {
  try {
    await apiFetch(`/api/subscribers/${subscriberId}`, { method: "DELETE" });
  } catch {
    setConnectionMode("static");
    const target = staticSubscribersStore.find((s) => s.id === subscriberId);
    if (target) target.active = false;
    persistStaticSubscribers();
  }
}

const LEVEL_UR_MAP: Record<string, string> = {
  normal: "معمول",
  watch: "نگرانی",
  warning: "انتباہ",
  danger: "شدید خطرہ",
};

function staticAlertTemplate(
  siteName: string,
  lv: string,
  score: number,
  extPct: number,
  rainMm: number,
  dateStr: string,
): AlertTemplateItem {
  const en = `[REPLAY] Smart River Eye — ${siteName}\nRisk level: ${lv.toUpperCase()} (score ${score.toFixed(1)}/100)\nWater extent: ${extPct.toFixed(1)}% of valid land area, 7d rain ${rainMm.toFixed(1)} mm (satellite pass ${dateStr})\nNote: Historical radar replay / what-if output, NOT a real-time river gauge. Follow NDMA / PDMA / local authority guidance.`;
  const ur = `[REPLAY | سیٹلائٹ ری پلے] اسمارٹ ریور آئی — ${siteName}\nخطرے کی سطح: ${LEVEL_UR_MAP[lv] || lv} (اسکور ${score.toFixed(1)}/100)\nپانی کا پھیلاؤ: قابلِ پیمائش رقبے کا ${extPct.toFixed(1)}%， 7 روزہ بارش ${rainMm.toFixed(1)} ملی میٹر (پاس تاریخ ${dateStr})\nنوٹ: یہ سیٹلائٹ ری پلے/فرضی ماڈل آؤٹ پٹ ہے، دریا کی براہِ راست پیمائش نہیں۔ این ڈی ایم اے / مقامی انتظامیہ کی ہدایات پر عمل کریں۔`;
  return { level: lv, example_score: score, en, ur };
}

export async function fetchAlertPreviews(siteId?: string): Promise<AlertPreviewResponse> {
  try {
    const qs = siteId ? `?site_id=${encodeURIComponent(siteId)}` : "";
    return await apiFetch<AlertPreviewResponse>(`/api/alerts/preview${qs}`);
  } catch {
    setConnectionMode("static");
    const st = await loadStaticExport();
    const target =
      (siteId && st.sites.find((s) => s.site_id === siteId)) ||
      st.sites.find((s) => s.site_id === "redrivernorth") ||
      st.sites[0];
    const latest = target?.latest_scene;
    const th = target?.thresholds || { watch: 30, warning: 55, danger: 75 };
    const ext = latest?.water_pct ?? 12.4;
    const rain = latest?.rain_mm_7d ?? 85.0;
    const dt = latest?.acquired_at ? latest.acquired_at.slice(0, 10) : "2019-04-23";
    const sName = target?.name || "Red River of the North";
    return {
      site_id: target?.site_id || "redrivernorth",
      site_name: sName,
      scene_id: latest?.scene_id || null,
      items: [
        staticAlertTemplate(sName, "normal", th.watch / 2, ext, rain, dt),
        staticAlertTemplate(sName, "watch", (th.watch + th.warning) / 2, ext, rain, dt),
        staticAlertTemplate(sName, "warning", (th.warning + th.danger) / 2, ext, rain, dt),
        staticAlertTemplate(sName, "danger", (th.danger + 100) / 2, ext, rain, dt),
      ],
    };
  }
}

export async function fetchAlertsConfig(): Promise<AlertsConfigResponse> {
  try {
    return await apiFetch<AlertsConfigResponse>("/api/alerts/config");
  } catch {
    setConnectionMode("static");
    const wa = await fetchWaConfig();
    return {
      provider_chain: ["meta_whatsapp", "callmebot", "whatsapp_click"],
      meta_configured: Boolean(wa?.meta_configured),
      callmebot_configured: true,
      allowlist_active: false,
      allowlist_count: 0,
      cooldown_minutes: 30,
      dry_run_default: true,
      valid_statuses: ["queued", "accepted", "failed"],
    };
  }
}

export async function fetchEvidence(): Promise<EvidenceBundle> {
  try {
    return await apiFetch<EvidenceBundle>("/api/evidence");
  } catch {
    setConnectionMode("static");
    const raw = await (staticCachePromise ||
      Promise.all([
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
      })));
    const built = buildFromRawExport(raw);
    return buildStaticEvidence(raw.readLog, raw.metrics, built.sites, built.timelines);
  }
}
