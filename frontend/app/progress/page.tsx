"use client";

import Link from "next/link";

const APPROACHES = [
  {
    title: "SAR-first early warning",
    detail:
      "Sentinel-1 VV/VH radar instead of optical cameras or river gauges. Radar works through cloud and darkness — when floods matter most.",
  },
  {
    title: "Extent %, not stage meters",
    detail:
      "The tracked scalar is flood_extent_percentage: share of valid pixels classified as flooded. Alerts and charts use that proactive inundation signal, not a late gauge crest in meters.",
  },
  {
    title: "Event-level data split",
    detail:
      "Train / validation / test / DEMO_HOLDOUT are split by geographic region so the model cannot memorize one basin. Bangladesh is the demonstration holdout.",
  },
  {
    title: "Imbalance-aware segmentation loss",
    detail:
      "Flood pixels are ~1.7% of labels. Training uses Dice + positive-weighted BCE (not plain cross-entropy).",
  },
  {
    title: "Real-temporal forecasting branch",
    detail:
      "Audit found HAS_REAL_TEMPORAL_SEQUENCES = true (Nebraska & North Alabama revisits). LSTM trains on per-event dated extent series + Open-Meteo rainfall — not a fake cross-event hydrograph.",
  },
  {
    title: "Source-agnostic ingest",
    detail:
      "POST /ingest/scene accepts replay, upload, or future camera. Hardware-free demo via simulator scenarios and holdout replay.",
  },
  {
    title: "Probabilistic alerts",
    detail:
      "Severity uses current extent and forecast upper bound (watch ≥5%, warning ≥15%, severe ≥30%). Local Pakistani SMS gateway + email / Web Push stubs.",
  },
];

const MODELS = [
  {
    name: "Flood U-Net",
    role: "Segmentation",
    stack: "PyTorch → ONNX Runtime",
    input: "2-channel VV/VH chips (128×128)",
    output: "Per-pixel flood probability → flood_extent_percentage",
    notes: "Trained from scratch (not ImageNet RGB). Compact encoder/decoder, base channels 16–32.",
  },
  {
    name: "Extent LSTM",
    role: "Near-term forecast",
    stack: "PyTorch LSTM → ONNX",
    input: "Window of extent % + rainfall features + day-of-year encoding",
    output: "Next-step extent with Monte Carlo dropout confidence band",
    notes: "Branch: real_temporal. Sparse satellite revisits, not hourly gauges.",
  },
];

const ACCURACY = [
  { metric: "Flood-class IoU (test)", value: "0.0071", note: "120 chips; short CPU training budget" },
  { metric: "Flood-class F1 (test)", value: "0.0135", note: "Same evaluation split" },
  { metric: "LSTM RMSE horizon 1", value: "7.00", note: "Extent percentage points · 14 windows" },
  { metric: "LSTM RMSE horizon 2", value: "6.81", note: "12 windows" },
  { metric: "Sen1Floods11 FCNN baseline IoU", value: "0.493", note: "Published comparison (Bonafilia et al. 2020)" },
  { metric: "Sen1Floods11 U-Net baseline IoU", value: "0.450", note: "Konapala et al. 2021" },
];

const COMPLETED = [
  "Monorepo scaffold (ml / backend / frontend / simulator / docs)",
  "Dataset audit → docs/data-contract.md",
  "Event-level splits + DEMO_HOLDOUT=bangladesh",
  "U-Net + LSTM train/export ONNX",
  "FastAPI: ingest, readings, forecast, alerts, chat, rainfall, health",
  "Live dashboard: extent gauge, risk color map, live charts, SAR overlay",
  "Admin demo panel + scenario injector + holdout replay",
  "PWA shell, bilingual chat grounding, CI stub",
];

export default function ProgressPage() {
  return (
    <main className="mx-auto min-h-screen max-w-4xl px-4 py-8 pb-24">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-6">
        <div>
          <p className="text-xs uppercase tracking-[0.28em] text-tide">Smart River Eye</p>
          <h1 className="font-display text-4xl text-foam">40% project progress</h1>
          <p className="mt-2 max-w-2xl text-sm text-mist">
            Mid-project checkpoint for supervisor review. Approaches, models, and measured accuracy
            as of the frozen milestone — with current engineering scores shown honestly.
          </p>
        </div>
        <div className="flex gap-2 text-sm">
          <Link className="rounded-full border border-line px-4 py-2 text-mist" href="/dashboard">
            Live desk
          </Link>
          <Link className="rounded-full bg-tide px-4 py-2 text-ink" href="/admin/demo">
            Demo panel
          </Link>
        </div>
      </header>

      <section className="mb-10 rounded-3xl border border-tide/30 bg-tide/10 p-5">
        <p className="text-xs uppercase tracking-[0.2em] text-tide">Milestone status</p>
        <p className="mt-2 font-display text-2xl text-foam">≈40% academic freeze · live repo further ahead</p>
        <p className="mt-2 text-sm text-mist">
          Problem framing, architecture, data contract, ML pipeline, API, and live dashboard are in place.
          Competitive IoU needs longer / GPU training. Cloud accounts remain manual.
        </p>
      </section>

      <section className="mb-10">
        <h2 className="font-display text-2xl text-foam">Approaches used</h2>
        <ul className="mt-4 space-y-3">
          {APPROACHES.map((item) => (
            <li key={item.title} className="rounded-2xl border border-line bg-panel/70 p-4">
              <p className="font-medium text-foam">{item.title}</p>
              <p className="mt-1 text-sm text-mist">{item.detail}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="mb-10">
        <h2 className="font-display text-2xl text-foam">Models used</h2>
        <div className="mt-4 grid gap-4">
          {MODELS.map((model) => (
            <article key={model.name} className="rounded-2xl border border-line bg-[#0b1c27] p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="font-display text-xl text-foam">{model.name}</h3>
                <span className="rounded-full border border-tide/40 px-3 py-0.5 text-xs uppercase tracking-[0.14em] text-tide">
                  {model.role}
                </span>
              </div>
              <dl className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-mist">Stack</dt>
                  <dd className="text-foam">{model.stack}</dd>
                </div>
                <div>
                  <dt className="text-mist">Input</dt>
                  <dd className="text-foam">{model.input}</dd>
                </div>
                <div>
                  <dt className="text-mist">Output</dt>
                  <dd className="text-foam">{model.output}</dd>
                </div>
                <div>
                  <dt className="text-mist">Notes</dt>
                  <dd className="text-foam">{model.notes}</dd>
                </div>
              </dl>
            </article>
          ))}
        </div>
      </section>

      <section className="mb-10">
        <h2 className="font-display text-2xl text-foam">Accuracy levels</h2>
        <p className="mt-2 text-sm text-mist">
          Capstone CPU runs are short by design. Published Sen1Floods11 figures are comparison anchors,
          not a claim that this run matches them yet.
        </p>
        <div className="mt-4 overflow-x-auto rounded-2xl border border-line">
          <table className="w-full min-w-[520px] text-left text-sm">
            <thead className="bg-panel text-mist">
              <tr>
                <th className="px-4 py-3 font-medium">Metric</th>
                <th className="px-4 py-3 font-medium">Value</th>
                <th className="px-4 py-3 font-medium">Context</th>
              </tr>
            </thead>
            <tbody>
              {ACCURACY.map((row) => (
                <tr key={row.metric} className="border-t border-line">
                  <td className="px-4 py-3 text-foam">{row.metric}</td>
                  <td className="px-4 py-3 font-display text-tide">{row.value}</td>
                  <td className="px-4 py-3 text-mist">{row.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mb-10">
        <h2 className="font-display text-2xl text-foam">Completed at / beyond 40%</h2>
        <ul className="mt-4 grid gap-2 sm:grid-cols-2">
          {COMPLETED.map((item) => (
            <li key={item} className="rounded-xl border border-line/80 bg-ink/50 px-3 py-2 text-sm text-mist">
              <span className="mr-2 text-tide">✓</span>
              {item}
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-3xl border border-line bg-panel/60 p-5 text-sm text-mist">
        <p className="text-xs uppercase tracking-[0.18em] text-tide">Downloadable package</p>
        <p className="mt-2 text-foam">
          ZIP / PDF also live under <code className="text-tide">docs/deliverables/</code>
        </p>
        <p className="mt-2">
          Smart_River_Eye_40_Percent_Progress_Package.zip — markdown, HTML, PDF, and supporting architecture docs.
        </p>
      </section>
    </main>
  );
}
