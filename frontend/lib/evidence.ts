/**
 * Types & static-mode builder for /api/evidence (mirrors backend/services/evidence.py).
 */

import { type MetricsData, type ReadLogData, type SiteItem, type TimelineResponse } from "@/lib/sre-api";

export interface ProtocolScores {
  iou: number;
  f1: number;
  precision: number | null;
  recall: number;
}

export interface EvidenceProtocol {
  key: string;
  label: string;
  question: string;
  sites: string[];
  n_scenes: number;
  model: ProtocolScores;
  baselines: {
    always_dry?: ProtocolScores;
    dark_pixel_rule?: ProtocolScores;
    [key: string]: ProtocolScores | undefined;
  };
}

export interface ScatterPoint {
  scene_id: string;
  site_id: string;
  split: "train" | "val" | "test" | string;
  predicted_pct: number;
  label_pct: number;
}

export interface ForecastSiteEval {
  site_id: string;
  name: string;
  n: number;
  mae_model: number | null;
  mae_persistence: number | null;
  interval_coverage: number | null;
}

export interface ForecastPointEval {
  site_id: string;
  target_scene_id: string;
  actual_pct: number;
  forecast_pct: number;
  persistence_pct: number;
  lower_pct: number;
  upper_pct: number;
  inside_interval: boolean;
}

export interface ReadSuccessItem {
  site_id: string;
  name: string;
  expected: number;
  read: number;
  rate: number | null;
  notes: string[];
}

export interface EvidenceBundle {
  mock: boolean;
  model: string | null;
  threshold: number | null;
  overall: ProtocolScores | null;
  protocols: EvidenceProtocol[];
  limitations: string[];
  scatter: ScatterPoint[];
  forecast: {
    method: string | null;
    per_site: ForecastSiteEval[];
    overall: {
      n: number;
      mae_model: number | null;
      mae_persistence: number | null;
      interval_coverage: number | null;
    };
    points: ForecastPointEval[];
  };
  read_success: ReadSuccessItem[];
  data_card: {
    source: string | null;
    generated_at: string | null;
    contract_version: string | null;
    notes: string[];
  };
  missing_fields: string[];
}

const PROTOCOL_ORDER = ["same_river_later_dates", "unseen_us_river", "south_asia_transfer"];

function mean(xs: number[]): number | null {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
}

export function buildStaticEvidence(
  readLog: ReadLogData & {
    per_site?: Record<string, { expected: number; read: number; failed?: number; notes?: string[] }>;
  },
  metrics: MetricsData & {
    protocols?: Record<string, Omit<EvidenceProtocol, "key">>;
    limitations?: string[];
  },
  sites: SiteItem[],
  timelines: Record<string, TimelineResponse>,
): EvidenceBundle {
  const missing: string[] = [];
  const siteById = new Map(sites.map((s) => [s.site_id, s]));

  // 1. Protocols
  const protocols: EvidenceProtocol[] = [];
  if (metrics.protocols && typeof metrics.protocols === "object") {
    const raw = metrics.protocols;
    const keys = [
      ...PROTOCOL_ORDER.filter((k) => k in raw),
      ...Object.keys(raw).filter((k) => !PROTOCOL_ORDER.includes(k)),
    ];
    for (const k of keys) {
      protocols.push({ key: k, ...raw[k] });
    }
  } else {
    missing.push("metrics.protocols");
  }

  const limitations = Array.isArray(metrics.limitations) ? metrics.limitations : [];
  if (!Array.isArray(metrics.limitations)) {
    missing.push("metrics.limitations");
  }

  // 2. Scatter & 3. Forecast vs Persistence
  const scatter: ScatterPoint[] = [];
  const perSiteFc: ForecastSiteEval[] = [];
  const points: ForecastPointEval[] = [];
  let methodName: string | null = null;

  for (const s of sites) {
    const rows = timelines[s.site_id]?.scenes || [];
    for (const sc of rows) {
      if (sc.label_water_pct !== null && Number.isFinite(sc.label_water_pct)) {
        scatter.push({
          scene_id: sc.scene_id,
          site_id: sc.site_id,
          split: sc.split,
          predicted_pct: sc.water_pct,
          label_pct: sc.label_water_pct,
        });
      }
    }

    const modelErr: number[] = [];
    const persistErr: number[] = [];
    let inside = 0;

    for (let i = 0; i < rows.length - 1; i++) {
      const a = rows[i];
      const b = rows[i + 1];
      if (!a.forecast) continue;
      if (!methodName) methodName = a.forecast.method;
      const me = Math.abs(a.forecast.pred_pct - b.water_pct);
      const pe = Math.abs(a.water_pct - b.water_pct);
      const hit = a.forecast.lower_pct <= b.water_pct && b.water_pct <= a.forecast.upper_pct;
      if (hit) inside += 1;
      modelErr.push(me);
      persistErr.push(pe);
      points.push({
        site_id: s.site_id,
        target_scene_id: b.scene_id,
        actual_pct: b.water_pct,
        forecast_pct: a.forecast.pred_pct,
        persistence_pct: a.water_pct,
        lower_pct: a.forecast.lower_pct,
        upper_pct: a.forecast.upper_pct,
        inside_interval: hit,
      });
    }

    if (modelErr.length) {
      perSiteFc.push({
        site_id: s.site_id,
        name: s.name,
        n: modelErr.length,
        mae_model: mean(modelErr),
        mae_persistence: mean(persistErr),
        interval_coverage: inside / modelErr.length,
      });
    }
  }

  // 4. Read-success rate per site
  const readSuccess: ReadSuccessItem[] = [];
  if (readLog.per_site && typeof readLog.per_site === "object") {
    for (const [sid, r] of Object.entries(readLog.per_site)) {
      const exp = r.expected || 0;
      readSuccess.push({
        site_id: sid,
        name: siteById.get(sid)?.name || sid,
        expected: exp,
        read: r.read || 0,
        rate: exp > 0 ? (r.read || 0) / exp : null,
        notes: r.notes || [],
      });
    }
  } else {
    missing.push("read_log.per_site");
  }

  return {
    mock: Boolean(readLog.mock),
    model: metrics.model || null,
    threshold: typeof metrics.threshold === "number" ? metrics.threshold : null,
    overall: metrics.overall || null,
    protocols,
    limitations,
    scatter,
    forecast: {
      method: methodName,
      per_site: perSiteFc,
      overall: {
        n: points.length,
        mae_model: mean(points.map((p) => Math.abs(p.forecast_pct - p.actual_pct))),
        mae_persistence: mean(points.map((p) => Math.abs(p.persistence_pct - p.actual_pct))),
        interval_coverage: points.length
          ? points.filter((p) => p.inside_interval).length / points.length
          : null,
      },
      points,
    },
    read_success: readSuccess,
    data_card: {
      source: readLog.source || null,
      generated_at: readLog.generated_at || null,
      contract_version: readLog.contract_version || null,
      notes: readLog.notes || [],
    },
    missing_fields: missing,
  };
}
