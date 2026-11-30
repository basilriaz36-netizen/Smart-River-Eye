"use client";

import Link from "next/link";

export default function GuidePage() {
  return (
    <main className="mx-auto min-h-screen max-w-3xl px-4 py-8 pb-24">
      <header className="mb-8 border-b border-line pb-6">
        <p className="text-xs uppercase tracking-[0.28em] text-tide">Smart River Eye</p>
        <h1 className="font-display text-4xl text-foam">Operator guide</h1>
        <p className="mt-2 text-sm text-mist">
          How to run the frontend, what each panel shows, and how to improve model accuracy.
        </p>
        <div className="mt-4 flex flex-wrap gap-2 text-sm">
          <Link className="rounded-full bg-tide px-4 py-2 text-ink" href="/dashboard">
            Open live desk
          </Link>
          <Link className="rounded-full border border-line px-4 py-2 text-mist" href="/admin/demo">
            Demo panel
          </Link>
          <Link className="rounded-full border border-line px-4 py-2 text-mist" href="/progress">
            40% progress
          </Link>
        </div>
      </header>

      <section className="mb-10 space-y-3 text-sm text-mist">
        <h2 className="font-display text-2xl text-foam">1. Start the system</h2>
        <ol className="list-decimal space-y-2 pl-5">
          <li>
            Backend (API): in <code className="text-tide">backend/</code> run{" "}
            <code className="text-tide">python -m uvicorn main:app --host 127.0.0.1 --port 8000</code>
          </li>
          <li>
            Frontend: in <code className="text-tide">frontend/</code> run{" "}
            <code className="text-tide">npm run dev -- --port 3000</code>
          </li>
          <li>
            Open <code className="text-tide">http://localhost:3000/dashboard</code>
          </li>
        </ol>
        <p>
          Confirm API health at <code className="text-tide">http://127.0.0.1:8000/health</code> — look for{" "}
          <code className="text-tide">model_loaded: true</code>.
        </p>
      </section>

      <section className="mb-10 space-y-4 text-sm text-mist">
        <h2 className="font-display text-2xl text-foam">2. What the live desk shows</h2>
        <p className="rounded-2xl border border-tide/30 bg-tide/10 p-4 text-foam">
          Primary metric is <strong>flood extent %</strong> — share of valid SAR pixels classified as flooded.
          It is <strong>not</strong> river stage in meters. That is intentional for early warning.
        </p>
        <dl className="space-y-3">
          <div className="rounded-2xl border border-line bg-panel/70 p-4">
            <dt className="font-medium text-foam">Alert banner</dt>
            <dd className="mt-1">Open alert severity (watch / warning / severe) or calm / feed-interrupted state.</dd>
          </div>
          <div className="rounded-2xl border border-line bg-panel/70 p-4">
            <dt className="font-medium text-foam">Live flood tracking</dt>
            <dd className="mt-1">
              Severity bands, a <em>real-time</em> extent trail (updates every 1s from the eased signal), and rainfall
              context from Open-Meteo. Graphs keep moving between satellite revisits.
            </dd>
          </div>
          <div className="rounded-2xl border border-line bg-panel/70 p-4">
            <dt className="font-medium text-foam">Basin risk color map</dt>
            <dd className="mt-1">
              Stylized floodplain fill height and zone tints track current extent % and forecast upper bound.
            </dd>
          </div>
          <div className="rounded-2xl border border-line bg-panel/70 p-4">
            <dt className="font-medium text-foam">SAR scene + flood mask</dt>
            <dd className="mt-1">
              Latest Sentinel-1 VV chip with predicted flood heatmap overlay (when source is replay/upload, not pure
              scenario).
            </dd>
          </div>
          <div className="rounded-2xl border border-line bg-panel/70 p-4">
            <dt className="font-medium text-foam">Extent gauge</dt>
            <dd className="mt-1">Large live % with severity color; eases smoothly when a new reading arrives.</dd>
          </div>
          <div className="rounded-2xl border border-line bg-panel/70 p-4">
            <dt className="font-medium text-foam">Forecast &amp; history charts</dt>
            <dd className="mt-1">
              Near-term LSTM forecast with confidence band, plus historical extent with optional date filters.
            </dd>
          </div>
          <div className="rounded-2xl border border-line bg-panel/70 p-4">
            <dt className="font-medium text-foam">Chat</dt>
            <dd className="mt-1">
              Grounded answers in English or Urdu from current extent, forecast, and alerts (safety fallback if API
              down).
            </dd>
          </div>
        </dl>
      </section>

      <section className="mb-10 space-y-3 text-sm text-mist">
        <h2 className="font-display text-2xl text-foam">3. How to operate a live demo</h2>
        <ol className="list-decimal space-y-2 pl-5">
          <li>
            Open <Link className="text-tide underline" href="/admin/demo">/admin/demo</Link>.
          </li>
          <li>
            <strong className="text-foam">Scenario buttons</strong> (calm / rising / rapid onset / connectivity loss)
            inject synthetic readings tagged <code className="text-tide">source_type=scenario</code> — graphs and map
            update immediately.
          </li>
          <li>
            <strong className="text-foam">Holdout replay</strong> POSTs real DEMO_HOLDOUT SAR chips in order; use speed
            control. Dashboard polls faster while replay runs; SAR overlay appears when chips include images.
          </li>
          <li>
            Click <strong className="text-foam">Run forecast</strong> (or wait for the 15‑minute scheduler) to refresh
            the forecast band.
          </li>
          <li>
            Optional: send a test alert to a phone (dry-run unless SMS gateway env vars are set).
          </li>
        </ol>
        <p>
          Back on the dashboard, watch the 1‑second trail chart, color map fill, and severity chips change as extent
          rises.
        </p>
      </section>

      <section className="mb-10 space-y-3 text-sm text-mist">
        <h2 className="font-display text-2xl text-foam">4. Improve model accuracy</h2>
        <p>Current short CPU scores are low by design of the training budget. To raise IoU / F1 / forecast quality:</p>
        <ol className="list-decimal space-y-2 pl-5">
          <li>
            <strong className="text-foam">Use more chips &amp; epochs</strong>
            <pre className="mt-2 overflow-x-auto rounded-xl bg-ink p-3 text-xs text-tide">{`python ml/train.py --epochs 40 --max-per-event 0 --batch-size 8 --base-channels 32 --size 160 --lr 5e-4`}</pre>
            <span className="text-xs">Prefer a GPU. <code className="text-tide">--max-per-event 0</code> uses every train chip.</span>
          </li>
          <li>
            <strong className="text-foam">Finish a clean full dataset</strong> —{" "}
            <code className="text-tide">python ml/scripts/download_etci.py</code> then re-audit / re-split if counts
            change.
          </li>
          <li>
            <strong className="text-foam">Keep imbalance handling</strong> — Dice + weighted BCE is already on; do not
            switch to plain CE.
          </li>
          <li>
            <strong className="text-foam">Augmentation is on</strong> (flip/rotate). After a better U-Net, refresh the
            chain:
            <pre className="mt-2 overflow-x-auto rounded-xl bg-ink p-3 text-xs text-tide">{`python ml/evaluate.py
python ml/export.py
python ml/build_timeseries.py
python ml/train_lstm.py
python ml/evaluate_lstm.py
python ml/export_lstm.py`}</pre>
          </li>
          <li>
            <strong className="text-foam">Restart the API</strong> so ONNX weights reload; confirm{" "}
            <code className="text-tide">/health</code>.
          </li>
          <li>
            <strong className="text-foam">Optional upgrades</strong> — larger input size, pretrained SAR backbone,
            threshold tuning on validation IoU, more LSTM history if more revisits exist.
          </li>
        </ol>
        <p>
          Honest viva line: short CPU runs prove the pipeline; competitive IoU needs the longer train above. Compare
          to Sen1Floods11 baselines on <Link className="text-tide underline" href="/progress">/progress</Link>.
        </p>
      </section>

      <section className="rounded-3xl border border-line bg-panel/60 p-5 text-sm text-mist">
        <p className="text-xs uppercase tracking-[0.18em] text-tide">Severity thresholds</p>
        <p className="mt-2 text-foam">Calm &lt; 5% · Watch ≥ 5% · Warning ≥ 15% · Severe ≥ 30%</p>
        <p className="mt-1">Uses max(current extent, forecast upper bound) for proactive alerts.</p>
      </section>
    </main>
  );
}
