"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { MissionNav } from "@/components/mission-nav";
import { MissionFooter } from "@/components/mission-footer";
import { ModelV2Card } from "@/components/evidence/model-v2-card";
import { useAppShell } from "@/components/providers";
import { type EvidenceBundle } from "@/lib/evidence";
import { fetchEvidence } from "@/lib/sre-api";

function pctFmt(v: number | null | undefined, digits = 1): string {
  if (typeof v !== "number" || !Number.isFinite(v)) return "n/a";
  return `${(v * 100).toFixed(digits)}%`;
}

function numFmt(v: number | null | undefined, digits = 2): string {
  if (typeof v !== "number" || !Number.isFinite(v)) return "n/a";
  return v.toFixed(digits);
}

const TECH_STACK = [
  { layer: "Radar Observation", items: "Copernicus Sentinel-1 C-band SAR (VV & VH dual-polarisation, 256×256 tiles)" },
  { layer: "Segmentation & Export", items: "U-Net CNN (Dice + weighted BCE), ONNX Runtime, deterministic sre_export contract" },
  { layer: "Risk & Storm Formula", items: "Shared contract §5.5 engine in Python (risk.py) and TypeScript (risk.ts), verified by risk_golden.json" },
  { layer: "Backend & Storage", items: "FastAPI, Pydantic v2, SQLAlchemy 2.x, SQLite (sre.db), static /export fallback" },
  { layer: "Alert Pipeline", items: "Meta WhatsApp Cloud API → CallMeBot → On-screen Log Preview (EN & Urdu, E.164 PK normalisation)" },
  { layer: "Frontend Instrument", items: "Next.js 14 (App Router), TypeScript, Tailwind CSS, Leaflet, Recharts, Framer Motion" },
];

function ArchitectureDiagramSvg() {
  const steps = [
    { title: "Radar passes", sub: "Sentinel-1 VV/VH" },
    { title: "Tiles", sub: "256×256 chips" },
    { title: "Segmentation net", sub: "Flood U-Net" },
    { title: "Water extent", sub: "% valid area" },
    { title: "Risk & forecast", sub: "risk.py == risk.ts" },
    { title: "Alerts", sub: "EN/UR WhatsApp" },
    { title: "Dashboard", sub: "Replay & What-if" },
  ];

  return (
    <div className="overflow-x-auto">
      <svg
        viewBox="0 0 1080 120"
        role="img"
        aria-label="System architecture pipeline: radar passes to tiles, segmentation network, water extent, risk and forecast, alerts, and dashboard"
        className="min-w-[780px] w-full h-auto"
      >
        <defs>
          <marker
            id="arch-arrow"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#0C6196" />
          </marker>
        </defs>

        {steps.map((st, i) => {
          const x = 12 + i * 152;
          const y = 22;
          const w = 128;
          const h = 76;
          return (
            <g key={st.title}>
              <rect
                x={x}
                y={y}
                width={w}
                height={h}
                rx={12}
                fill="#FFFFFF"
                stroke={i === 3 || i === 4 ? "rgba(12, 97, 150, 0.55)" : "rgba(22,34,44,0.14)"}
                strokeWidth="1.25"
              />
              <text
                x={x + w / 2}
                y={y + 33}
                textAnchor="middle"
                fill="#16222C"
                fontSize="12"
                fontWeight="600"
                fontFamily="var(--font-heading), sans-serif"
              >
                {st.title}
              </text>
              <text
                x={x + w / 2}
                y={y + 54}
                textAnchor="middle"
                fill="#566470"
                fontSize="10.5"
                fontFamily="var(--font-mono), monospace"
              >
                {st.sub}
              </text>
              {i < steps.length - 1 && (
                <line
                  x1={x + w + 3}
                  y1={y + h / 2}
                  x2={x + 152 - 5}
                  y2={y + h / 2}
                  stroke="#0C6196"
                  strokeWidth="1.5"
                  markerEnd="url(#arch-arrow)"
                />
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function EvidenceView({ initialEvidence }: { initialEvidence: EvidenceBundle }) {
  const { forceStatic } = useAppShell();
  const [evidence, setEvidence] = useState<EvidenceBundle>(initialEvidence);
  const [activeProtoKey, setActiveProtoKey] = useState<string>(
    initialEvidence.protocols[0]?.key || "same_river_later_dates",
  );

  useEffect(() => {
    let active = true;
    fetchEvidence()
      .then((fresh) => {
        if (!active) return;
        setEvidence(fresh);
        if (fresh.protocols.length && !fresh.protocols.some((p) => p.key === activeProtoKey)) {
          setActiveProtoKey(fresh.protocols[0].key);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [forceStatic, activeProtoKey]);

  const activeProto = useMemo(
    () =>
      evidence.protocols.find((p) => p.key === activeProtoKey) || evidence.protocols[0] || null,
    [evidence.protocols, activeProtoKey],
  );

  const scatterSplit = useMemo(() => {
    const testPts = evidence.scatter.filter((p) => p.split === "test");
    const devPts = evidence.scatter.filter((p) => p.split !== "test");
    const maxAxis = Math.ceil(
      Math.max(
        20,
        ...evidence.scatter.map((p) => Math.max(p.predicted_pct, p.label_pct)),
      ) + 2,
    );
    return { testPts, devPts, maxAxis };
  }, [evidence.scatter]);

  const forecastBarData = useMemo(
    () =>
      evidence.forecast.per_site.map((s) => ({
        name: s.site_id,
        model_mae: s.mae_model !== null ? Number(s.mae_model.toFixed(2)) : 0,
        persistence_mae: s.mae_persistence !== null ? Number(s.mae_persistence.toFixed(2)) : 0,
      })),
    [evidence.forecast.per_site],
  );

  return (
    <div className="flex min-h-screen flex-col bg-void text-ink-primary">
      <MissionNav />

      <main className="mx-auto w-full max-w-7xl flex-1 space-y-8 px-4 pt-20 pb-16 sm:px-6 lg:px-8">
        <ModelV2Card />
        {/* Page Header */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2 font-mono text-xs tracking-[0.15em] text-water uppercase">
            <span>Examination Panel Dossier · Source: /api/evidence</span>
            {evidence.mock && (
              <span className="rounded border border-risk-watch/45 bg-risk-watch/12 px-2 py-0.5 text-[10px] text-risk-watch">
                MOCK METRICS (PRE-COLAB EXPORT)
              </span>
            )}
          </div>
          <h1 className="font-heading text-3xl font-bold tracking-tight sm:text-4xl">
            Model Evidence, Baselines &amp; Plainly Stated Limitations
          </h1>
          <p className="max-w-3xl text-sm text-ink-muted">
            Every figure on this page is read directly from{" "}
            <code className="font-mono text-ink-primary">/api/evidence</code> (backed by{" "}
            <code className="font-mono">metrics.json</code>,{" "}
            <code className="font-mono">read_log.json</code>, and seeded scene/forecast rows).
          </p>
        </div>

        {/* 1. Evaluation Protocols Tabs + Metric Cards + Baseline Comparison */}
        <section aria-labelledby="protocols-heading" className="mc-panel rounded-2xl p-5 sm:p-6">
          <div className="flex flex-col gap-3 border-b border-hairline pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 id="protocols-heading" className="font-heading text-xl font-semibold">
                Evaluation Protocols &amp; Baseline Comparison
              </h2>
              <p className="mt-0.5 text-xs text-ink-muted">
                Model: <span className="font-mono text-ink-primary">{evidence.model || "n/a"}</span>{" "}
                · Decision threshold:{" "}
                <span className="font-mono text-water">
                  {evidence.threshold !== null ? evidence.threshold.toFixed(2) : "n/a"}
                </span>
              </p>
            </div>
          </div>

          {evidence.protocols.length === 0 ? (
            <div className="py-8 font-mono text-xs text-ink-muted">
              Protocol breakdown absent from export (reported in missing_fields).
            </div>
          ) : (
            <>
              {/* Protocol Tabs */}
              <div
                role="tablist"
                aria-label="Evaluation protocols"
                className="mt-4 flex flex-wrap gap-2"
              >
                {evidence.protocols.map((p) => {
                  const selected = activeProto?.key === p.key;
                  return (
                    <button
                      key={p.key}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => setActiveProtoKey(p.key)}
                      className={`rounded-xl border px-4 py-2 text-left text-xs font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-water ${
                        selected
                          ? "border-water bg-water/15 text-water"
                          : "border-hairline bg-void/70 text-ink-muted hover:text-ink-primary"
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>

              {activeProto && (
                <div className="mt-5 space-y-6">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-hairline bg-void/60 px-4 py-3 text-xs">
                    <span className="text-ink-primary">{activeProto.question}</span>
                    <span className="font-mono text-[11px] text-ink-muted">
                      Sites: {activeProto.sites.join(", ")} ({activeProto.n_scenes} passes)
                    </span>
                  </div>

                  {/* 4 Metric Cards with 1-line plain-language meaning */}
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="rounded-xl border border-hairline bg-void/75 p-4">
                      <div className="font-mono text-xs text-ink-muted">WATER IoU</div>
                      <div className="mt-1 font-mono text-3xl font-bold tabular-nums text-water">
                        {pctFmt(activeProto.model.iou)}
                      </div>
                      <p className="mt-2 text-xs leading-relaxed text-ink-muted">
                        Overlap between predicted and true flood pixels divided by their combined footprint.
                      </p>
                    </div>

                    <div className="rounded-xl border border-hairline bg-void/75 p-4">
                      <div className="font-mono text-xs text-ink-muted">F1 SCORE</div>
                      <div className="mt-1 font-mono text-3xl font-bold tabular-nums text-ink-primary">
                        {pctFmt(activeProto.model.f1)}
                      </div>
                      <p className="mt-2 text-xs leading-relaxed text-ink-muted">
                        Balanced score combining false-alarm control and missed-water detection.
                      </p>
                    </div>

                    <div className="rounded-xl border border-hairline bg-void/75 p-4">
                      <div className="font-mono text-xs text-ink-muted">PRECISION</div>
                      <div className="mt-1 font-mono text-3xl font-bold tabular-nums text-ink-primary">
                        {pctFmt(activeProto.model.precision)}
                      </div>
                      <p className="mt-2 text-xs leading-relaxed text-ink-muted">
                        When the model flags a pixel as flooded, how often it is genuinely water.
                      </p>
                    </div>

                    <div className="rounded-xl border border-hairline bg-void/75 p-4">
                      <div className="font-mono text-xs text-ink-muted">RECALL</div>
                      <div className="mt-1 font-mono text-3xl font-bold tabular-nums text-ink-primary">
                        {pctFmt(activeProto.model.recall)}
                      </div>
                      <p className="mt-2 text-xs leading-relaxed text-ink-muted">
                        Share of all genuinely flooded pixels in the pass that the model catches.
                      </p>
                    </div>
                  </div>

                  {/* Baseline comparison table */}
                  <div className="overflow-x-auto rounded-xl border border-hairline bg-void/65 p-4">
                    <div className="mb-2 font-mono text-xs font-semibold text-ink-primary uppercase">
                      Comparison Against Naive Baselines ({activeProto.label})
                    </div>
                    <table className="w-full text-left font-mono text-xs">
                      <thead>
                        <tr className="border-b border-hairline text-[10px] text-ink-muted uppercase">
                          <th className="py-2 pr-4">Method</th>
                          <th className="py-2 pr-4">Water IoU</th>
                          <th className="py-2 pr-4">F1</th>
                          <th className="py-2 pr-4">Precision</th>
                          <th className="py-2">Recall</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.06] tabular-nums">
                        <tr className="text-water font-semibold">
                          <td className="py-2.5 pr-4">Segmented Model (Flood U-Net)</td>
                          <td className="py-2.5 pr-4">{pctFmt(activeProto.model.iou)}</td>
                          <td className="py-2.5 pr-4">{pctFmt(activeProto.model.f1)}</td>
                          <td className="py-2.5 pr-4">{pctFmt(activeProto.model.precision)}</td>
                          <td className="py-2.5">{pctFmt(activeProto.model.recall)}</td>
                        </tr>
                        {activeProto.baselines.dark_pixel_rule && (
                          <tr className="text-ink-primary">
                            <td className="py-2.5 pr-4">Baseline: Dark-pixel threshold rule</td>
                            <td className="py-2.5 pr-4">
                              {pctFmt(activeProto.baselines.dark_pixel_rule.iou)}
                            </td>
                            <td className="py-2.5 pr-4">
                              {pctFmt(activeProto.baselines.dark_pixel_rule.f1)}
                            </td>
                            <td className="py-2.5 pr-4">
                              {pctFmt(activeProto.baselines.dark_pixel_rule.precision)}
                            </td>
                            <td className="py-2.5">
                              {pctFmt(activeProto.baselines.dark_pixel_rule.recall)}
                            </td>
                          </tr>
                        )}
                        {activeProto.baselines.always_dry && (
                          <tr className="text-ink-muted">
                            <td className="py-2.5 pr-4">Baseline: Always-dry (predict 0% water)</td>
                            <td className="py-2.5 pr-4">
                              {pctFmt(activeProto.baselines.always_dry.iou)}
                            </td>
                            <td className="py-2.5 pr-4">
                              {pctFmt(activeProto.baselines.always_dry.f1)}
                            </td>
                            <td className="py-2.5 pr-4">
                              {pctFmt(activeProto.baselines.always_dry.precision)}
                            </td>
                            <td className="py-2.5">
                              {pctFmt(activeProto.baselines.always_dry.recall)}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </section>

        {/* 2. Scatter (Predicted vs Expert-Label Extent) + 3. Forecast Error vs Persistence */}
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Scatter */}
          <section className="mc-panel rounded-2xl p-5 sm:p-6 lg:col-span-6">
            <h2 className="font-heading text-lg font-semibold text-ink-primary">
              Predicted vs. Expert-Label Water Extent ({evidence.scatter.length} Passes)
            </h2>
            <p className="mt-1 text-xs text-ink-muted">
              Each dot is one radar pass (% of valid area). Points along the dashed 1:1 line indicate close extent agreement.
            </p>

            <div className="mt-4 h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ScatterChart margin={{ top: 10, right: 16, bottom: 8, left: -8 }}>
                  <CartesianGrid stroke="rgba(22,34,44,0.06)" strokeDasharray="3 3" />
                  <XAxis
                    type="number"
                    dataKey="label_pct"
                    name="Expert Label"
                    domain={[0, scatterSplit.maxAxis]}
                    unit="%"
                    stroke="#566470"
                    tick={{ fill: "#566470", fontSize: 11 }}
                  />
                  <YAxis
                    type="number"
                    dataKey="predicted_pct"
                    name="Model Predicted"
                    domain={[0, scatterSplit.maxAxis]}
                    unit="%"
                    stroke="#0C6196"
                    tick={{ fill: "#566470", fontSize: 11 }}
                  />
                  <Tooltip
                    cursor={{ strokeDasharray: "3 3" }}
                    contentStyle={{
                      backgroundColor: "#FFFFFF",
                      border: "1px solid rgba(22,34,44,0.12)",
                      borderRadius: "10px",
                      fontSize: "11px",
                      fontFamily: "var(--font-mono)",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: "11px", fontFamily: "var(--font-mono)" }} />
                  <ReferenceLine
                    segment={[
                      { x: 0, y: 0 },
                      { x: scatterSplit.maxAxis, y: scatterSplit.maxAxis },
                    ]}
                    stroke="rgba(22,34,44,0.28)"
                    strokeDasharray="4 4"
                  />
                  <Scatter
                    name="Held-out test passes"
                    data={scatterSplit.testPts}
                    fill="#0C6196"
                    isAnimationActive={false}
                  />
                  <Scatter
                    name="Train / val passes"
                    data={scatterSplit.devPts}
                    fill="#566470"
                    isAnimationActive={false}
                  />
                </ScatterChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Forecast Error vs Persistence */}
          <section className="mc-panel rounded-2xl p-5 sm:p-6 lg:col-span-6">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="font-heading text-lg font-semibold text-ink-primary">
                  Next-Pass Forecast Error vs. Persistence
                </h2>
                <p className="mt-1 text-xs text-ink-muted">
                  Mean absolute error (percentage points) comparing{" "}
                  <code className="font-mono text-water">
                    {evidence.forecast.method || "forecast"}
                  </code>{" "}
                  against assuming the next pass equals the current pass.
                </p>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2.5 font-mono text-xs">
              <div className="rounded-xl border border-hairline bg-void/70 p-3">
                <div className="text-[10px] text-ink-muted">MODEL MAE</div>
                <div className="mt-1 text-lg font-bold tabular-nums text-water">
                  {numFmt(evidence.forecast.overall.mae_model)} pp
                </div>
              </div>
              <div className="rounded-xl border border-hairline bg-void/70 p-3">
                <div className="text-[10px] text-ink-muted">PERSISTENCE MAE</div>
                <div className="mt-1 text-lg font-bold tabular-nums text-ink-primary">
                  {numFmt(evidence.forecast.overall.mae_persistence)} pp
                </div>
              </div>
              <div className="rounded-xl border border-hairline bg-void/70 p-3">
                <div className="text-[10px] text-ink-muted">INTERVAL COVERAGE</div>
                <div className="mt-1 text-lg font-bold tabular-nums text-risk-low">
                  {pctFmt(evidence.forecast.overall.interval_coverage, 0)}
                </div>
              </div>
            </div>

            <div className="mt-4 h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={forecastBarData} margin={{ top: 6, right: 12, bottom: 0, left: -14 }}>
                  <CartesianGrid stroke="rgba(22,34,44,0.06)" strokeDasharray="3 3" />
                  <XAxis
                    dataKey="name"
                    stroke="#566470"
                    tick={{ fill: "#566470", fontSize: 10, fontFamily: "var(--font-mono)" }}
                  />
                  <YAxis
                    stroke="#566470"
                    tick={{ fill: "#566470", fontSize: 10, fontFamily: "var(--font-mono)" }}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#FFFFFF",
                      border: "1px solid rgba(22,34,44,0.12)",
                      borderRadius: "10px",
                      fontSize: "11px",
                      fontFamily: "var(--font-mono)",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: "11px", fontFamily: "var(--font-mono)" }} />
                  <Bar
                    dataKey="model_mae"
                    name="Forecast MAE (pp)"
                    fill="#0C6196"
                    radius={[3, 3, 0, 0]}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="persistence_mae"
                    name="Persistence MAE (pp)"
                    fill="rgba(138,153,173,0.45)"
                    radius={[3, 3, 0, 0]}
                    isAnimationActive={false}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
        </div>

        {/* 4. Read-Success Rate per Site + 5. Plainly Stated Limitations */}
        <div className="grid gap-6 lg:grid-cols-12">
          <section className="mc-panel rounded-2xl p-5 sm:p-6 lg:col-span-5">
            <h2 className="font-heading text-lg font-semibold text-ink-primary">
              Archive Read-Success Rate per Site
            </h2>
            <p className="mt-1 text-xs text-ink-muted">
              Pass ingestion audit from <code className="font-mono">read_log.json</code>.
            </p>

            <div className="mt-4 space-y-3">
              {evidence.read_success.map((r) => {
                const pct = r.rate !== null ? Math.round(r.rate * 100) : 0;
                return (
                  <div
                    key={r.site_id}
                    className="rounded-xl border border-hairline bg-void/65 p-3 font-mono text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-sans font-medium text-ink-primary">{r.name}</span>
                      <span className="tabular-nums text-water">
                        {r.read}/{r.expected} ({pct}%)
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-black/10">
                      <div
                        className="h-full rounded-full bg-water"
                        style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                      />
                    </div>
                    {r.notes.length > 0 && (
                      <p className="mt-1.5 font-sans text-[11px] text-risk-watch">
                        {r.notes.join(" · ")}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          <section className="mc-panel rounded-2xl p-5 sm:p-6 lg:col-span-7">
            <h2 className="font-heading text-lg font-semibold text-ink-primary">
              Limitations, Stated Plainly
            </h2>
            <p className="mt-1 text-xs text-ink-muted">
              Loaded verbatim from <code className="font-mono">metrics.json</code> so scope boundaries are explicit to examiners.
            </p>

            <ul className="mt-4 space-y-2.5 text-xs leading-relaxed text-ink-primary">
              {evidence.limitations.map((item, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2.5 rounded-xl border border-hairline bg-void/65 p-3"
                >
                  <span className="mt-0.5 font-mono text-risk-warning">0{idx + 1}</span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>

        {/* 6. Architecture Diagram Drawn in SVG */}
        <section className="mc-panel rounded-2xl p-5 sm:p-6">
          <h2 className="font-heading text-lg font-semibold text-ink-primary">
            End-to-End Pipeline Architecture
          </h2>
          <p className="mt-1 mb-3 text-xs text-ink-muted">
            Offline Colab inference produces the immutable <code className="font-mono">sre_export</code> bundle; FastAPI and Next.js share the identical §5.5 risk engine.
          </p>
          <ArchitectureDiagramSvg />
        </section>

        {/* 7. Data Card + Technology List */}
        <div className="grid gap-6 lg:grid-cols-12">
          <section className="mc-panel rounded-2xl p-5 sm:p-6 lg:col-span-5">
            <h2 className="font-heading text-lg font-semibold text-ink-primary">
              Dataset Card &amp; Licence
            </h2>
            <dl className="mt-3 space-y-2.5 text-xs">
              <div>
                <dt className="font-mono text-[10px] text-ink-muted uppercase">Primary Citation</dt>
                <dd className="mt-0.5 leading-relaxed text-ink-primary">
                  Gahlot et al., 2021, &ldquo;Flood Extent Data for Machine Learning&rdquo;, Radiant
                  MLHub, <strong>CC BY 4.0</strong>,{" "}
                  <a
                    href="https://doi.org/10.34911/rdnt.ebk43x"
                    target="_blank"
                    rel="noreferrer"
                    className="font-mono text-water underline"
                  >
                    doi:10.34911/rdnt.ebk43x
                  </a>
                  .
                </dd>
              </div>
              <div>
                <dt className="font-mono text-[10px] text-ink-muted uppercase">Satellite Attribution</dt>
                <dd className="mt-0.5 text-ink-muted">
                  Contains modified Copernicus Sentinel-1 data (2017–2019), processed via ASF HyP3 / NASA IMPACT ETCI 2021 benchmark.
                </dd>
              </div>
              <div>
                <dt className="font-mono text-[10px] text-ink-muted uppercase">Export Provenance</dt>
                <dd className="mt-0.5 font-mono text-[11px] text-ink-muted">
                  Contract v{evidence.data_card.contract_version || "0.2"} ·{" "}
                  {evidence.data_card.source || "sre_export"}
                </dd>
              </div>
            </dl>
          </section>

          <section className="mc-panel rounded-2xl p-5 sm:p-6 lg:col-span-7">
            <h2 className="font-heading text-lg font-semibold text-ink-primary">
              Technology Stack
            </h2>
            <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
              {TECH_STACK.map((t) => (
                <div key={t.layer} className="rounded-xl border border-hairline bg-void/65 p-3">
                  <div className="font-mono text-[10px] text-water uppercase">{t.layer}</div>
                  <div className="mt-1 text-xs leading-relaxed text-ink-primary">{t.items}</div>
                </div>
              ))}
            </div>
          </section>
        </div>
      </main>

      <MissionFooter mock={evidence.mock} />
    </div>
  );
}
