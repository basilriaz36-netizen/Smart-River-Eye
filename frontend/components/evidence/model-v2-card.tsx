"use client";

import { useEffect, useState } from "react";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

interface Scores { iou: number; f1: number; precision: number; recall: number }
interface Metrics {
  model: string;
  params: number;
  protocol: string;
  target: string;
  threshold: number;
  best_epoch: number;
  train: Scores;
  val: Scores;
  test: Scores;
  baseline_vv_threshold: Scores & { threshold_dn: number };
  test_chip_water_pct_mae: number;
  n_train: number;
  n_val: number;
  n_test: number;
  onnx_max_abs_diff?: number;
  calibration?: { set: string; water_pct: number; scores: Scores; note: string };
}
interface Hist { epoch: number; train_loss: number; val_loss: number; val_iou: number; val_f1: number }

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

export function ModelV2Card() {
  const [m, setM] = useState<Metrics | null>(null);
  const [h, setH] = useState<Hist[]>([]);
  const [gt, setGt] = useState<{ region: string; date: string; flood_pct: number; permanent_pct: number }[]>([]);
  useEffect(() => {
    fetch("/models/gt_timeseries.json").then((r) => (r.ok ? r.json() : [])).then(setGt).catch(() => undefined);
    fetch("/models/metrics_v2.json").then((r) => r.json()).then(setM).catch(() => undefined);
    fetch("/models/history_v2.json").then((r) => (r.ok ? r.json() : [])).then(setH).catch(() => undefined);
  }, []);
  if (!m) return null;
  const gap = m.train.iou - m.test.iou;
  const rows: [string, Scores, string][] = [
    ["Train (Northal + Nebraska, USA)", m.train, `${m.n_train} chips`],
    ["Validation (Florence, USA)", m.val, `${m.n_val} chips · early stopping`],
    ...(m.calibration
      ? ([["Calibration (held-out Northal + Nebraska)", m.calibration.scores, "threshold chosen here"]] as [string, Scores, string][])
      : []),
    ["Test: zero-shot (Bangladesh)", m.test, `${m.n_test} chips · never trained on`],
    ["Baseline: VV radar threshold", m.baseline_vv_threshold, `DN < ${m.baseline_vv_threshold.threshold_dn}, tuned on ${m.calibration ? "calibration set" : "val"}`],
    ["Baseline: predict all dry", { iou: 0, f1: 0, precision: 0, recall: 0 }, "trivial"],
  ];
  return (
    <section className="space-y-4 rounded-2xl border border-water/30 bg-surface/80 p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <p className="font-mono text-[11px] tracking-[0.2em] text-water uppercase">Deployed model · reproducible</p>
          <h2 className="font-heading text-2xl font-semibold text-ink-primary">{m.model}</h2>
          <p className="text-sm text-ink-muted">
            {m.params.toLocaleString()} parameters · {m.protocol} · target = {m.target} · threshold {m.threshold} · best epoch {m.best_epoch}
            {m.onnx_max_abs_diff !== undefined && ` · ONNX vs PyTorch max |Δ| ${m.onnx_max_abs_diff.toExponential(1)}`}
          </p>
        </div>
        <span className={`rounded border px-2 py-1 font-mono text-[11px] ${gap < 0.15 ? "border-risk-normal/40 text-risk-normal" : "border-risk-watch/40 text-risk-watch"}`}>
          train→test IoU gap {(gap * 100).toFixed(1)} pp · {gap < 0.15 ? "no strong overfitting" : "some domain shift"}
        </span>
      </div>
      <p className={`rounded-lg border px-3 py-2 text-sm ${m.test.iou >= m.baseline_vv_threshold.iou ? "border-risk-normal/40 bg-risk-normal/5" : "border-risk-watch/40 bg-risk-watch/5"}`}>
        {m.test.iou >= m.baseline_vv_threshold.iou
          ? `On the unseen Bangladesh test set the model edges the radar-threshold baseline, both tuned on the same calibration set (IoU ${pct(m.test.iou)} vs ${pct(m.baseline_vv_threshold.iou)}). Absolute scores are low because most Bangladesh 'water' labels are flooded paddy and vegetation that are not radar-dark. Where water is open (calibration set) the model reaches ${m.calibration ? pct(m.calibration.scores.iou) : 'high'} IoU.`
          : `Honest result: zero-shot on Bangladesh the model (IoU ${pct(m.test.iou)}) does not yet beat a tuned radar-threshold baseline (${pct(m.baseline_vv_threshold.iou)}). Bangladesh radar and labels differ strongly from the US training regions; closing this gap needs South-Asian training chips and GPU training (see Limitations).`}
        {m.calibration && ` Disclosure: ${m.calibration.note}`}
      </p>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="font-mono text-[11px] text-ink-muted uppercase">
              <tr>
                <th className="py-1 pr-3">Split</th>
                <th className="pr-3">IoU</th>
                <th className="pr-3">F1</th>
                <th className="pr-3">Prec.</th>
                <th className="pr-3">Recall</th>
                <th>Notes</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(([name, s, note]) => (
                <tr key={name} className={`border-t border-hairline ${name.startsWith("Test") ? "text-water" : "text-ink-primary"}`}>
                  <td className="py-1.5 pr-3">{name}</td>
                  <td className="pr-3 font-mono">{pct(s.iou)}</td>
                  <td className="pr-3 font-mono">{pct(s.f1)}</td>
                  <td className="pr-3 font-mono">{pct(s.precision)}</td>
                  <td className="pr-3 font-mono">{pct(s.recall)}</td>
                  <td className="text-xs text-ink-muted">{note}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-ink-muted">
            Per-chip water-% mean absolute error on the zero-shot test set: <b className="text-ink-primary">{m.test_chip_water_pct_mae.toFixed(2)} pp</b>.
            Metrics are pixel-level over valid (non-nodata) pixels. Check them yourself with the live 20-image benchmark on /analyze.
          </p>
        </div>
        <div className="h-56">
          {h.length > 0 && (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={h} margin={{ top: 8, right: 8, bottom: 0, left: -20 }}>
                <CartesianGrid stroke="rgba(22,34,44,0.06)" vertical={false} />
                <XAxis dataKey="epoch" tick={{ fill: "#566470", fontSize: 10 }} />
                <YAxis tick={{ fill: "#566470", fontSize: 10 }} domain={[0, "auto"]} />
                <Tooltip contentStyle={{ background: "#FFFFFF", border: "1px solid rgba(22,34,44,0.1)", fontSize: 12 }} formatter={(v: number) => v.toFixed(3)} />
                <Legend wrapperStyle={{ fontSize: 10 }} />
                <Line dataKey="train_loss" name="train loss" stroke="#0C6196" dot={false} />
                <Line dataKey="val_loss" name="val loss" stroke="#D6580C" dot={false} />
                <Line dataKey="val_iou" name="val IoU" stroke="#16803D" dot />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>
      {gt.length > 0 && (
        <div>
          <h3 className="mb-1 font-heading text-sm font-semibold text-ink-primary">Real temporal data: expert-labelled flood extent for all {gt.length} Sentinel-1 acquisitions</h3>
          <p className="mb-2 text-xs text-ink-muted">
            Flood pixels (excluding permanent water) per pass, from ETCI 2021 labels. Passes are 12+ days apart, which is why the temporal model works on extent and rainfall series rather than on raw pixels.
          </p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {["northal", "nebraska", "florence", "bangladesh"].map((reg) => {
              const d = gt.filter((g) => g.region === reg);
              return (
                <div key={reg} className="rounded-xl border border-hairline bg-void/50 p-2">
                  <p className="font-mono text-[10px] text-ink-muted uppercase">{reg} · {d.length} passes</p>
                  <div className="h-24">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={d} margin={{ top: 4, right: 4, bottom: 0, left: -28 }}>
                        <XAxis dataKey="date" hide />
                        <YAxis tick={{ fill: "#566470", fontSize: 9 }} domain={[0, "auto"]} />
                        <Tooltip contentStyle={{ background: "#FFFFFF", border: "1px solid rgba(22,34,44,0.1)", fontSize: 11 }} formatter={(v: number) => `${v.toFixed(2)}%`} />
                        <Line dataKey="flood_pct" name="flood %" stroke="#0C6196" dot={{ r: 2 }} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}