# Smart River Eye — Cursor Masterprompt, Version 3
## Hardware-Free / Simulation-First Build (Two-Member Scope)

Revised from Version 2. **No physical hardware is purchased or deployed.** The system is built around a source-agnostic ingestion layer with three interchangeable input adapters. Every phase is tagged with owner (Member A = model side, Member B = systems side) and **CORE** or **OPTIONAL**. Paste one phase at a time into Cursor.

### The architectural principle that makes this defensible

The backend never knows where a frame came from. It receives a timestamped image over HTTP and processes it. Three adapters produce those frames:

1. **Replay adapter** — streams held-out dataset frames on a configurable clock
2. **Live stream adapter** — pulls from any HTTP/RTSP video stream (a phone acting as a network camera)
3. **Upload adapter** — accepts a manually uploaded image or clip

A Raspberry Pi in the field would be a fourth adapter requiring no backend changes. State this explicitly in your documentation and your defense.

---

## PHASE 0 — Repo Scaffolding — CORE — Joint

```
Scaffold a monorepo called "smart-river-eye":

/frontend       -> Next.js 14 App Router, TypeScript, TailwindCSS, shadcn/ui
/backend        -> FastAPI (Python): routers/, models/, services/, utils/
/ml             -> CV + forecasting training (data/, notebooks/, models/, scripts/)
/simulator      -> replaces the /edge folder: replay adapter, live-stream adapter, scenario injector
/docs           -> architecture.md, api-spec.md, scope-and-division-of-labor.md, simulation-strategy.md

Write docs/simulation-strategy.md explaining the source-agnostic ingestion design: the backend accepts timestamped frames over HTTP from any adapter (dataset replay, live phone stream, manual upload, or a future field device), so physical hardware is a deployment configuration rather than a code dependency. This document is for panel defense — make it clear and concise.

Write docs/scope-and-division-of-labor.md: two-person team, Member A owns /ml, Member B owns /backend + /frontend + /simulator, with CORE vs OPTIONAL features listed.

Set up .env.example files, root README, .gitignore, CI stub (lint + type-check).
```

---

## PHASE 1 — Dataset Exploration and Chronological Split — CORE — Member A

**This phase is now more important than in Version 2. Do not skip the split.**

```
In /ml, write explore_dataset.py that loads the dataset from /ml/data and:
1. Prints summary stats: frame count, timestamp coverage, rainfall range, missing values
2. Plots sample frames with any existing annotations
3. Performs a CHRONOLOGICAL three-way split — train / validation / DEMO_HOLDOUT — where DEMO_HOLDOUT is the final continuous time slice (aim for a period containing an interesting water-level rise). Save the split indices to /ml/data/splits.json.
4. Saves data_report.md

CRITICAL: DEMO_HOLDOUT must never be used in training or validation. It is reserved exclusively for the live panel demonstration replay, so the demo shows genuine unseen-data inference. Add a loud comment and a README note enforcing this.

Ask me about the dataset's exact structure before writing code if it isn't obvious.
```

---

## PHASE 2 — Water-Level Regression Model — CORE — Member A

```
In /ml, build a CNN regression pipeline (regression only, not segmentation — deliberate scope decision given two-person annotation capacity):

1. preprocessing.py — OpenCV: ROI cropping, stabilization, normalization, augmentation for lighting/debris robustness
2. model.py — PyTorch, ResNet18 or MobileNetV3 pretrained backbone with a regression head
3. train.py — trains on the train/validation split ONLY, reading splits.json, never touching DEMO_HOLDOUT. Early stopping, checkpoints to /ml/models
4. evaluate.py — RMSE, MAE, predicted-vs-actual plot
5. export.py — ONNX export for FastAPI serving

Document in comments why regression was chosen over segmentation (annotation cost, timeline) so it reads as a scope decision, not a shortcut.
```

---

## PHASE 3 — Forecasting with Confidence Intervals — CORE — Member A

```
In /ml, build the forecasting pipeline — the project's strongest novelty claim, do not simplify:

1. build_timeseries.py — combine CV-extracted water levels with rainfall into a resampled timestamped dataset, interpolating gaps
2. lstm_model.py — PyTorch LSTM, lookback window, 1–24 hour horizon, WITH confidence intervals via quantile regression or Monte Carlo Dropout
3. train_lstm.py / evaluate_lstm.py — RMSE per horizon, forecast-vs-actual plot with confidence bands. Respect splits.json — DEMO_HOLDOUT stays sealed.
4. export_lstm.py — TorchScript/ONNX export
```

---

## PHASE 4 — Source-Agnostic Backend API — CORE — Member B

```
In /backend, build FastAPI with a source-agnostic ingestion design:

- POST /ingest/frame  -> accepts multipart image + timestamp + source_id + source_type ("replay" | "stream" | "upload"). Runs the CV model, stores the reading tagged with its source. The handler must be identical regardless of source_type — only the metadata differs.
- GET  /water-level/latest, GET /water-level/history
- POST /forecast/run, GET /forecast/latest
- POST /alerts/check  -> threshold + probabilistic logic, dispatch via LOCAL Pakistani bulk messaging gateway only (no international SMS provider — see docs/costing.md)
- GET  /alerts/history
- POST /chat  -> grounded in current readings/forecast, replies in English or Urdu matching input language
- GET  /rainfall/current -> fetches live precipitation for configured coordinates from a free weather API (Open-Meteo or similar, no key required), cached briefly
- GET  /health

SQLAlchemy models against Supabase Postgres: readings (including source_type column), forecasts, alerts, users (single is_admin boolean, no role hierarchy).
Load ML models once at startup. Dockerfile for Render/Railway.
```

---

## PHASE 5 — Database Schema — CORE — Member B

```
Supabase migration creating: readings (id, timestamp, water_level, confidence, source_type, source_id, created_at), forecasts, alerts, users. Row Level Security: public reads readings/forecasts, admin flag required to write/resolve alerts.

No community_reports table yet — optional scope only.
```

---

## PHASE 6 — The Simulator (replaces the edge device) — CORE — Member B

**This is the phase that substitutes for hardware. Build it well — it carries your demonstration.**

```
In /simulator, build three input adapters plus a scenario injector:

1. replay.py — reads DEMO_HOLDOUT frames per splits.json in chronological order and POSTs to /ingest/frame. Configurable:
   --speed (1.0 = real time, 60.0 = one minute per simulated hour)
   --loop (restart at end)
   --start-offset (jump to an interesting moment)
   Maps original frame timestamps onto the demo wall clock so the system sees a coherent time series.
   Include a --dry-run mode that validates without posting.

2. stream.py — pulls frames from any HTTP/MJPEG or RTSP stream URL at a configurable interval and POSTs them. This lets a mobile phone running a network-camera app act as a live camera with zero hardware purchase. The URL is a config value — a Raspberry Pi stream would work identically.

3. upload_adapter.py — small helper to POST a single image or short clip manually.

4. scenario.py — injects synthetic readings on demand for demonstration control: "normal", "steady_rise", "rapid_onset", "sensor_offline", "connectivity_loss". Writes clearly-flagged synthetic readings (source_type="scenario") so real and synthetic data are never confused in the database.

All four share a common client module handling retries and local buffering — the same buffering logic a real field device would need. Document that offline buffering is implemented and tested, so field deployment needs no new code.
```

---

## PHASE 7 — Frontend Dashboard — CORE — Member B

```
In /frontend, build /app/dashboard/page.tsx:
- Live water-level card, polling every 30 seconds, showing the active source type ("Replay — historical holdout" / "Live stream" / "Scenario") so the display is always honest about its data origin
- Forecast chart (Recharts) with shaded confidence band
- Historical trend chart with date range picker
- Severity-colored alert banner
- Live frame viewer showing the most recently ingested frame with the model's predicted level overlaid — this is your visual proof the CV model is working, and matters more than ever without physical hardware
- Live rainfall panel pulling GET /rainfall/current

Mobile-first, dark mode default. Follow frontend-design principles — intentional design, not generic defaults.
```

---

## PHASE 8 — Demonstration Control Panel — CORE — Member B

**New phase, specific to the hardware-free approach. This is what lets you run a tight, time-boxed panel demonstration.**

```
Build /app/admin/demo/page.tsx, an admin-only control panel:
- Start / pause / reset the replay, with a speed slider (1x to 120x)
- Jump-to-moment buttons for pre-identified interesting points in DEMO_HOLDOUT ("calm baseline", "onset of rise", "threshold breach")
- Scenario injection buttons calling scenario.py's endpoints
- A "send test alert to this number" field, so a panelist can receive a real message on their own phone during the demonstration
- Current system status: active source, frames ingested, last forecast run, alerts dispatched today

Keep this visually distinct from the public dashboard so it is obvious during the presentation which screen is the product and which is the demonstration harness.
```

---

## PHASE 9 — Chatbot, English and Urdu — CORE — Member B

```
Chatbot widget calling POST /chat. Backend injects current readings, forecast, and active alerts into the system prompt. Replies in plain non-technical language, detects English or Urdu input and replies in kind, with canned safety-guidance fallback if the API is unreachable.
```

---

## PHASE 10 — Alerting Pipeline — CORE — Member B

```
1. Scheduled job every 15 minutes: /forecast/run then /alerts/check
2. Threshold + probabilistic trigger logic using the forecast confidence interval upper bound
3. Local Pakistani bulk messaging gateway for SMS
4. Resend email as secondary channel
5. Web Push for installed PWA users
Log every dispatch with delivery status.
```

---

## PHASE 11 — Progressive Web Application — CORE — Member B

```
Installable PWA: service worker, manifest.json, cached dashboard shell, offline banner reading "offline — showing data from [time]".
```

---

## PHASE 12 — Backtesting & Evaluation — CORE — Member A

```
Backtesting script in /ml replaying DEMO_HOLDOUT through the full pipeline, reporting RMSE, false-alarm rate, and lead-time improvement versus a naive reactive-threshold baseline. Produce results.md — your evaluation chapter and strongest panel evidence.
```

---

## PHASE 13 — Testing & Deployment — CORE — Joint

```
Backend: pytest per endpoint, mocking ML calls.
Frontend: one Playwright e2e test for dashboard load + alert banner.
Deployment: vercel.json if needed, Dockerfile + render.yaml for backend, /health wired to a free uptime monitor, docs/deployment.md with redeploy steps.
```

Deploy backend first, set its URL as `NEXT_PUBLIC_API_URL` in Vercel, redeploy frontend.

---

## PHASE 14 — OPTIONAL (only after all CORE phases run end-to-end without errors)

**Tabletop calibrated demonstration** — highest demonstration value of the optional items:
```
Photograph a clear container with a marked measurement scale at 200–300 varying water levels. Label each by reading the scale. Fine-tune a small secondary regression model on this set, saved separately as /ml/models/tabletop.pt. Add a source_type="tabletop" mode so the live phone stream routes to this model instead of the river model.

Label this clearly in the interface as a calibrated demonstration mode, distinct from the river model. Never present tabletop accuracy figures as river-model performance.
```

Other optional items — pick at most one:
- WhatsApp bot mirroring the chatbot
- Community reporting table and map
- Public read-only API documentation page

---

## Panel defense notes for the hardware-free build

**Anticipated question: "You have no camera — is this a real system?"**
The ingestion layer is source-agnostic by design. We validated it against three independent input adapters, including a live video stream. A field device is a fourth adapter requiring a configuration change, not a code change. We deliberately invested our limited time in the model and system layers rather than in hardware procurement and weatherproofing, which are solved commodity problems.

**Anticipated question: "Are you just replaying data the model already learned?"**
No. The dataset was split chronologically before any training occurred, and the final continuous time slice was sealed as a demonstration holdout. Every prediction shown during this demonstration is inference on data the model has never seen. Point to splits.json and the training scripts that read it.

**Anticipated question: "How do we know the alerts actually work?"**
Offer to send a live alert to a panelist's own phone from the demonstration control panel.

**Say this unprompted:** this is a complementary last-mile layer, not a replacement for the existing Federal Flood Commission, Flood Forecasting Division, or National Disaster Management Authority systems.
