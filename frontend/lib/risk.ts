/**
 * Risk formula — contract section 5.5 (DRAFT v0.1).
 * Must stay equivalent to backend/services/risk.py; both are checked against
 * tests/risk_golden.json. Do not round inside the formula.
 */

export type RiskLevel = "normal" | "watch" | "warning" | "danger";

export interface Levels { watch: number; warning: number; danger: number }
export interface SiteRiskCfg { baseline_pct: number; scale_pct: number }
export interface RiskConfig {
  version?: string;
  weights: { extent: number; trend: number; rain: number };
  trend_scale_pct: number;
  rain_scale_mm: number;
  levels: Levels;
  sites?: Record<string, SiteRiskCfg>;
  storm: { gain_pct_per_mm: number; cap_pct: number; base_rain_mm: number };
}

export interface StormStep {
  step: number;
  hour: number;
  rain_cum_mm: number;
  extent_pct: number;
  risk_score: number;
  risk_level: RiskLevel;
  simulated: true;
}

export function clamp01(x: number): number {
  return Math.min(1, Math.max(0, x));
}

export function riskScore(
  extent: number,
  previousExtent: number | null,
  rainMm: number,
  site: SiteRiskCfg,
  cfg: RiskConfig,
): number {
  const w = cfg.weights;
  const e = clamp01((extent - site.baseline_pct) / site.scale_pct);
  const t = previousExtent === null ? 0 : clamp01((extent - previousExtent) / cfg.trend_scale_pct);
  const r = clamp01(rainMm / cfg.rain_scale_mm);
  return 100 * (w.extent * e + w.trend * t + w.rain * r);
}

export function riskLevel(score: number, levels: Levels): RiskLevel {
  if (score >= levels.danger) return "danger";
  if (score >= levels.warning) return "warning";
  if (score >= levels.watch) return "watch";
  return "normal";
}

export function validateStorm(rainMmPerHour: number, hours: number, stepHours: number): void {
  if (!(rainMmPerHour >= 0 && rainMmPerHour <= 200)) throw new Error("rain_mm_per_hour must be between 0 and 200");
  if (!(hours >= 1 && hours <= 72)) throw new Error("hours must be between 1 and 72");
  if (!(stepHours >= 1 && stepHours <= 6)) throw new Error("step_hours must be between 1 and 6");
  if (stepHours > hours) throw new Error("step_hours must not exceed hours");
}

export function simulateStorm(
  startExtent: number,
  startRainMm: number,
  rainMmPerHour: number,
  hours: number,
  stepHours: number,
  site: SiteRiskCfg,
  cfg: RiskConfig,
  levels: Levels = cfg.levels,
): StormStep[] {
  validateStorm(rainMmPerHour, hours, stepHours);
  const storm = cfg.storm;
  const steps: StormStep[] = [];
  let extent = startExtent;
  let rainCum = 0;
  const n = Math.floor(hours / stepHours);
  for (let k = 1; k <= n; k++) {
    const rainStep = rainMmPerHour * stepHours;
    rainCum += rainStep;
    extent = Math.min(storm.cap_pct, extent + storm.gain_pct_per_mm * rainStep * (1 - extent / 100));
    const score = riskScore(extent, startExtent, startRainMm + rainCum, site, cfg);
    steps.push({
      step: k,
      hour: k * stepHours,
      rain_cum_mm: rainCum,
      extent_pct: extent,
      risk_score: score,
      risk_level: riskLevel(score, levels),
      simulated: true,
    });
  }
  return steps;
}
