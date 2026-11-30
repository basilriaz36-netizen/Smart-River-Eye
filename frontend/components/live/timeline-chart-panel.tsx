"use client";

import { useMemo } from "react";
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { type StormStep } from "@/lib/risk";
import {
  type HonestDeliveryStatus,
  type SceneItem,
  type SiteAlertRecord,
  riskDisplayLabel,
  riskHex,
} from "@/lib/sre-api";

export type ReplaySpeed = 1 | 4 | 16;

function channelShort(channel: string): { icon: string; label: string } {
  if (channel === "meta_whatsapp") return { icon: "WA", label: "Meta Cloud" };
  if (channel === "callmebot") return { icon: "CB", label: "CallMeBot" };
  return { icon: "LOG", label: "Preview" };
}

function statusBadgeClass(st: HonestDeliveryStatus | string): string {
  if (st === "accepted") return "border-risk-low/40 bg-risk-low/12 text-risk-low";
  if (st === "failed") return "border-risk-danger/40 bg-risk-danger/12 text-risk-danger";
  return "border-risk-watch/40 bg-risk-watch/12 text-risk-watch";
}

export function TimelineAndFeedSection({
  scenes,
  activeIdx,
  playing,
  speed,
  onTogglePlay,
  onStepBack,
  onStepForward,
  onSelectPass,
  onChangeSpeed,
  stormSteps,
  stormStepIdx,
  alerts,
  alertsLoading,
}: {
  scenes: SceneItem[];
  activeIdx: number;
  playing: boolean;
  speed: ReplaySpeed;
  onTogglePlay: () => void;
  onStepBack: () => void;
  onStepForward: () => void;
  onSelectPass: (idx: number) => void;
  onChangeSpeed: (s: ReplaySpeed) => void;
  stormSteps: StormStep[];
  stormStepIdx: number;
  alerts: SiteAlertRecord[];
  alertsLoading: boolean;
}) {
  const chartData = useMemo(() => {
    const base = scenes.map((sc, i) => {
      const label = `P${String(i + 1).padStart(2, "0")}`;
      const fcLow = sc.forecast?.lower_pct ?? sc.water_pct;
      const fcHigh = sc.forecast?.upper_pct ?? sc.water_pct;
      return {
        key: label,
        date: sc.acquired_at.slice(0, 10),
        water_pct: Number.isFinite(sc.water_pct) ? Number(sc.water_pct.toFixed(2)) : 0,
        rain_mm: Number.isFinite(sc.rain_mm_7d) ? Number(sc.rain_mm_7d.toFixed(1)) : 0,
        fc_band: [Number(fcLow.toFixed(2)), Number(fcHigh.toFixed(2))] as [number, number],
        fc_pred:
          sc.forecast && Number.isFinite(sc.forecast.pred_pct)
            ? Number(sc.forecast.pred_pct.toFixed(2))
            : null,
        sim_extent:
          stormSteps.length > 0 && i === activeIdx
            ? Number(sc.water_pct.toFixed(2))
            : null,
      };
    });

    if (stormSteps.length > 0 && stormStepIdx >= 0) {
      const visibleStorm = stormSteps.slice(0, stormStepIdx + 1);
      for (const st of visibleStorm) {
        base.push({
          key: `+${st.hour}h`,
          date: `SIM +${st.hour}h`,
          water_pct: null as unknown as number,
          rain_mm: Number(st.rain_cum_mm.toFixed(1)),
          fc_band: [Number(st.extent_pct.toFixed(2)), Number(st.extent_pct.toFixed(2))],
          fc_pred: null,
          sim_extent: Number(st.extent_pct.toFixed(2)),
        });
      }
    }
    return base;
  }, [scenes, activeIdx, stormSteps, stormStepIdx]);

  const currentMarkerKey = `P${String(activeIdx + 1).padStart(2, "0")}`;

  return (
    <div className="space-y-4">
      {/* 1. Timeline Scrubber Bar */}
      <div className="mc-panel rounded-2xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Transport controls */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onStepBack}
              aria-label="Previous pass"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-hairline bg-void/80 font-mono text-xs text-ink-primary hover:border-water/50 hover:text-water focus-visible:outline focus-visible:outline-2 focus-visible:outline-water"
            >
              ◀
            </button>
            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={playing ? "Pause replay" : "Play replay"}
              className="inline-flex h-8 items-center justify-center rounded-lg bg-water px-3.5 font-mono text-xs font-bold text-void shadow-water-glow hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-water"
            >
              {playing ? "PAUSE" : "PLAY"}
            </button>
            <button
              type="button"
              onClick={onStepForward}
              aria-label="Next pass"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-hairline bg-void/80 font-mono text-xs text-ink-primary hover:border-water/50 hover:text-water focus-visible:outline focus-visible:outline-2 focus-visible:outline-water"
            >
              ▶
            </button>
          </div>

          {/* Pass dots coloured by risk level */}
          <div
            role="group"
            aria-label="Radar pass timeline dots"
            className="flex flex-1 flex-wrap items-center justify-center gap-2 px-2"
          >
            {scenes.map((sc, i) => {
              const dotColor = riskHex(sc.risk_level);
              const isCurrent = i === activeIdx;
              return (
                <button
                  key={sc.scene_id}
                  type="button"
                  onClick={() => onSelectPass(i)}
                  title={`Pass ${i + 1}/${scenes.length} (${sc.acquired_at.slice(0, 10)}) · Water ${sc.water_pct.toFixed(1)}% · Risk ${Math.round(sc.risk_score)} ${riskDisplayLabel(sc.risk_level)}`}
                  aria-label={`Jump to pass ${i + 1} of ${scenes.length}, ${sc.acquired_at.slice(0, 10)}, risk ${riskDisplayLabel(sc.risk_level)}`}
                  aria-current={isCurrent ? "step" : undefined}
                  className={`group relative flex h-6 w-6 items-center justify-center rounded-full transition-transform focus-visible:outline focus-visible:outline-2 focus-visible:outline-water ${
                    isCurrent ? "scale-125" : "hover:scale-110"
                  }`}
                >
                  {isCurrent && (
                    <span
                      className="absolute inset-0 rounded-full border-2"
                      style={{ borderColor: dotColor }}
                    />
                  )}
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{
                      backgroundColor: dotColor,
                      boxShadow: isCurrent ? `0 0 10px ${dotColor}` : "none",
                    }}
                  />
                </button>
              );
            })}
          </div>

          {/* Speed selector: 1x / 4x / 16x */}
          <div className="inline-flex items-center rounded-lg border border-hairline bg-void/80 p-0.5 font-mono text-xs">
            {([1, 4, 16] as ReplaySpeed[]).map((sp) => (
              <button
                key={sp}
                type="button"
                onClick={() => onChangeSpeed(sp)}
                aria-pressed={speed === sp}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-water ${
                  speed === sp
                    ? "bg-water/20 text-water"
                    : "text-ink-muted hover:text-ink-primary"
                }`}
              >
                {sp}x
              </button>
            ))}
          </div>
        </div>

        {/* Continuous drag scrubber */}
        {scenes.length > 1 && (
          <div className="mt-3 flex items-center gap-3">
            <span className="font-mono text-[10px] tabular-nums text-ink-muted">
              {scenes[0]?.acquired_at.slice(0, 10)}
            </span>
            <input
              type="range"
              min={0}
              max={scenes.length - 1}
              step={1}
              value={activeIdx}
              onChange={(e) => onSelectPass(Number(e.target.value))}
              aria-label="Timeline pass scrubber"
              className="mc-slider flex-1"
            />
            <span className="font-mono text-[10px] tabular-nums text-ink-muted">
              {scenes[scenes.length - 1]?.acquired_at.slice(0, 10)}
            </span>
          </div>
        )}
      </div>

      {/* 2. Bottom Grid: Recharts Extent/Forecast/Rain Chart (8 cols) + Live Alert Feed (4 cols) */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="mc-panel rounded-2xl p-4 sm:p-5 lg:col-span-8">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-heading text-sm font-semibold text-ink-primary">
                Water Extent Trajectory, Forecast Band &amp; 7-Day Rainfall
              </h2>
              <p className="font-mono text-[11px] text-ink-muted">
                Cyan: AI water % · Shaded band: next-pass forecast interval · Bars: 7d rain (mm)
              </p>
            </div>
            {stormSteps.length > 0 && (
              <span className="rounded border border-risk-warning/45 bg-risk-warning/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-risk-warning">
                + STORM PROJECTION (SIMULATED)
              </span>
            )}
          </div>

          {chartData.length === 0 ? (
            <div className="flex h-56 items-center justify-center font-mono text-xs text-ink-muted">
              No pass series available.
            </div>
          ) : (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={chartData} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
                  <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
                  <XAxis
                    dataKey="key"
                    stroke="#8A99AD"
                    tick={{ fill: "#8A99AD", fontSize: 11, fontFamily: "var(--font-mono)" }}
                  />
                  <YAxis
                    yAxisId="extent"
                    stroke="#22D3EE"
                    tick={{ fill: "#8A99AD", fontSize: 11, fontFamily: "var(--font-mono)" }}
                    unit="%"
                  />
                  <YAxis
                    yAxisId="rain"
                    orientation="right"
                    stroke="#8A99AD"
                    tick={{ fill: "#8A99AD", fontSize: 10, fontFamily: "var(--font-mono)" }}
                    unit="mm"
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#0B121B",
                      border: "1px solid rgba(255,255,255,0.12)",
                      borderRadius: "10px",
                      fontSize: "12px",
                      fontFamily: "var(--font-mono)",
                    }}
                  />
                  <Bar
                    yAxisId="rain"
                    dataKey="rain_mm"
                    name="7d Rain (mm)"
                    fill="rgba(138, 153, 173, 0.22)"
                    radius={[3, 3, 0, 0]}
                    isAnimationActive={false}
                  />
                  <Area
                    yAxisId="extent"
                    type="monotone"
                    dataKey="fc_band"
                    name="Forecast Interval (%)"
                    stroke="none"
                    fill="rgba(34, 211, 238, 0.14)"
                    isAnimationActive={false}
                  />
                  <Line
                    yAxisId="extent"
                    type="monotone"
                    dataKey="fc_pred"
                    name="Forecast Mean (%)"
                    stroke="rgba(34, 211, 238, 0.5)"
                    strokeDasharray="4 4"
                    strokeWidth={1.5}
                    dot={false}
                    isAnimationActive={false}
                  />
                  <Line
                    yAxisId="extent"
                    type="monotone"
                    dataKey="water_pct"
                    name="Measured Water (%)"
                    stroke="#22D3EE"
                    strokeWidth={2.5}
                    dot={{ r: 3, fill: "#22D3EE" }}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                  <Line
                    yAxisId="extent"
                    type="monotone"
                    dataKey="sim_extent"
                    name="Simulated Storm (%)"
                    stroke="#FB923C"
                    strokeWidth={2.5}
                    strokeDasharray="5 3"
                    dot={{ r: 3, fill: "#FB923C" }}
                    connectNulls={true}
                    isAnimationActive={false}
                  />
                  <ReferenceLine
                    yAxisId="extent"
                    x={currentMarkerKey}
                    stroke="#E6EDF5"
                    strokeDasharray="3 3"
                    label={{
                      value: "CURRENT",
                      position: "insideTopRight",
                      fill: "#E6EDF5",
                      fontSize: 10,
                    }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Live Alert Feed */}
        <div className="mc-panel flex flex-col rounded-2xl p-4 sm:p-5 lg:col-span-4">
          <div className="mb-3 flex items-center justify-between border-b border-hairline pb-2.5">
            <span className="font-mono text-[11px] tracking-[0.14em] text-ink-primary uppercase">
              Live Alert Feed
            </span>
            <span className="font-mono text-[10px] text-ink-muted">
              {alertsLoading ? "SYNCING…" : `${alerts.length} LOGGED`}
            </span>
          </div>

          {alerts.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center py-8 text-center">
              <p className="font-mono text-xs text-ink-muted">No alerts dispatched yet.</p>
              <p className="mt-1 max-w-xs text-[11px] text-ink-muted/80">
                Unleash a storm past WARNING or trigger a test WhatsApp from the Presenter drawer (P).
              </p>
            </div>
          ) : (
            <div className="max-h-60 space-y-2.5 overflow-y-auto pr-1">
              {alerts.map((al) => {
                const badgeClass = al.simulated
                  ? "border-risk-warning/50 bg-risk-warning/15 text-risk-warning"
                  : "border-water/40 bg-water/12 text-water";
                return (
                  <article
                    key={al.id}
                    className="rounded-xl border border-hairline bg-void/75 p-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5 font-mono text-[10px]">
                        <span className={`rounded border px-1.5 py-0.5 font-semibold ${badgeClass}`}>
                          {al.simulated ? "SIMULATED" : "REPLAY"}
                        </span>
                        <span className="font-semibold uppercase text-ink-primary">
                          {al.level}
                        </span>
                        <span className="tabular-nums text-ink-muted">
                          ({Math.round(Number.isFinite(al.risk_score) ? al.risk_score : 0)}/100)
                        </span>
                      </div>
                      <span className="font-mono text-[10px] tabular-nums text-ink-muted">
                        {al.created_at ? al.created_at.slice(11, 19) : "now"}
                      </span>
                    </div>

                    <p className="mt-1.5 line-clamp-2 whitespace-pre-line font-sans text-[11px] leading-relaxed text-ink-muted">
                      {al.message}
                    </p>

                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {al.deliveries.map((d) => {
                        const ch = channelShort(d.channel);
                        return (
                          <span
                            key={d.id}
                            title={d.error_text || `${ch.label}: ${d.status}`}
                            className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] ${statusBadgeClass(d.status)}`}
                          >
                            <span className="font-bold">{ch.icon}</span>
                            <span>{d.status}</span>
                          </span>
                        );
                      })}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
