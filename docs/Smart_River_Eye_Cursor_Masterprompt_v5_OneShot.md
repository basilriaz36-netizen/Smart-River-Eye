# Smart River Eye — Cursor Masterprompt, Version 5
## Single-Session, One-Shot Execution

This supersedes Version 4's "paste one phase at a time" format. Everything below is **one continuous prompt** — paste the whole block inside "BEGIN PROMPT" / "END PROMPT" into Cursor's agent mode in a single message and let it run the full build without stopping for manual phase-by-phase pasting. The step numbers and owner tags are for your own reference during the run and for your viva defense — they are not separate submissions.

The two points that used to require you to stop and decide manually are now resolved by the agent itself, in-session, from its own audit output: it writes the data contract, reads it back, and picks the correct path — you only need to review the result afterward, not gate it mid-run.

---

## BEGIN PROMPT

```
You are building "Smart River Eye," a two-person final year capstone project: a flood early-warning system using satellite radar imagery, deep learning segmentation, and time-series forecasting. Work through the following steps in order, in a single continuous session, without stopping to ask for confirmation between steps unless you hit a genuine blocking ambiguity (in which case, state the ambiguity, make the most reasonable assumption, note it clearly in the relevant doc file, and continue — do not halt the whole run over it).

Owner tags (Member A = model/ML side, Member B = systems/backend/frontend side) are for the team's later reference in their documentation and viva defense — build everything regardless of tag.

====================================================================
STEP 1 — REPO SCAFFOLDING (Member A + Member B)
====================================================================
Scaffold a monorepo called "smart-river-eye":

/frontend       -> Next.js 14 App Router, TypeScript, TailwindCSS, shadcn/ui
/backend        -> FastAPI (Python): routers/, models/, services/, utils/
/ml             -> CNN segmentation + forecasting (data/, notebooks/, models/, scripts/)
/simulator      -> scene replay adapter, scenario injector
/docs           -> architecture.md, api-spec.md, scope-and-division-of-labor.md, data-contract.md (empty for now, populated in Step 2), results.md (empty for now)

Write scope-and-division-of-labor.md documenting the two-person split (Member A: /ml; Member B: /backend, /frontend, /simulator) and that this system uses satellite radar imagery, not physical field hardware.
Set up .env.example files, root README, .gitignore, a CI stub (lint + type-check only).

====================================================================
STEP 2 — DATASET AUDIT (Member A) — THIS STEP GATES EVERYTHING AFTER IT
====================================================================
The dataset is the NASA Flood Extent Detection dataset (DOI 10.34911/rdnt.ebk43x, hosted on Source Cooperative): Sentinel-1 Synthetic Aperture Radar imagery, VV and VH polarization channels, paired with flood/water GeoTIFF segmentation masks, covering flood events in the United States and Bangladesh. It is already downloaded to /ml/data.

Write and run /ml/audit_dataset.py that inspects the raw data and writes findings to docs/data-contract.md, in plain language (not just raw print output), covering:

1. FILE STRUCTURE: how images and masks are organized and named, and the exact naming convention linking one to the other.
2. RASTER PROPERTIES: for a sample of at least 20 files — pixel dimensions, band count, data type, coordinate reference system, nodata value.
3. BAND IDENTITY: confirm which band is VV and which is VH from file naming or embedded metadata — never assume order.
4. LABEL FORMAT: confirm whether masks are binary (flood / no-flood) or three-class (flood / no-flood / no-data-or-cloud), and the exact integer values used.
5. EVENT AND TEMPORAL STRUCTURE — the critical finding: how many distinct flood events exist, how many chips per event, and — explicitly, with evidence — whether ANY event has more than one timestamp at the same or overlapping location. Record the answer as a clear boolean: HAS_REAL_TEMPORAL_SEQUENCES = true or false.
6. TEMPORAL METADATA: acquisition dates from filenames/metadata, and the overall date range covered.
7. GEOGRAPHIC METADATA: which scenes are United States vs. Bangladesh, with bounding coordinates for at least one Bangladesh event (needed later for real rainfall lookups).
8. CLASS BALANCE: percentage of flooded vs. non-flooded labeled pixels, aggregate and per event — flag if severely imbalanced, since this determines the loss function in Step 4.

Once docs/data-contract.md is written, READ IT BACK before proceeding to Step 3. Every step from here onward must follow what this file says, not any assumption made before it existed. If anything in a later step below conflicts with what the audit found, the audit wins — adjust your approach and note the deviation in the relevant file's comments.

====================================================================
STEP 3 — DATA PREPARATION (Member A)
====================================================================
Using ONLY the structure documented in docs/data-contract.md:

1. /ml/loader.py — loads matched VV/VH image and mask pairs using the real naming convention found in Step 2.
2. /ml/preprocessing.py — normalize SAR backscatter using dataset-wide per-band mean/standard deviation (not naive 0–255 scaling), exclude the no-data/cloud class from loss computation, resize/tile to a consistent input size.
3. /ml/split.py — an EVENT-LEVEL train/validation/test split (never split within the same event across sets, to prevent geography memorization). Reserve one full event entirely as DEMO_HOLDOUT — never used in training or validation, reserved solely for the later demonstration replay. Prefer the largest event, or a Bangladesh event if it gives cleaner rainfall-context relevance. Save to /ml/data/splits.json.
4. /ml/data_report.md — event counts, chip counts per split, class balance per split, and explicit confirmation DEMO_HOLDOUT was excluded from training.

====================================================================
STEP 4 — FLOOD EXTENT SEGMENTATION MODEL (Member A)
====================================================================
1. /ml/model.py — a compact U-Net (pretrained encoder adapted to 2-channel VV/VH input, or trained from scratch if adapting a 3-channel pretrained backbone is impractical) outputting a per-pixel flood probability map.
2. /ml/train.py — reads splits.json, trains on train/validation only. If Step 2 found class imbalance, use weighted cross-entropy or Dice loss instead of plain cross-entropy. Checkpoints to /ml/models.
3. /ml/evaluate.py — Intersection over Union and F1 score for the flood class, plus qualitative predicted-vs-ground-truth plots.
4. /ml/extent_index.py — given a predicted mask, compute a single flood extent percentage (share of valid pixels classified as flooded). This scalar feeds Step 5 and the dashboard/alerts downstream.
5. /ml/export.py — export to ONNX.
6. Before writing results.md, do a web search for published Intersection over Union / F1 figures on the Sen1Floods11 benchmark (the same underlying dataset family, published by NASA/International Business Machines) and record them alongside your own model's scores in results.md as a comparison baseline — this is a citable evaluation anchor for the project's defense. If no comparable figures can be found, note that explicitly rather than fabricating a number.

====================================================================
STEP 5 — FORECASTING (Member A) — DECISION MADE FROM STEP 2's FINDING
====================================================================
Read HAS_REAL_TEMPORAL_SEQUENCES from docs/data-contract.md and proceed automatically:

IF true:
  Build /ml/build_timeseries.py combining the real per-event sequence of extent-index values with rainfall data (from Step 6) for that event's location and date range, then an LSTM forecasting near-term extent trend with confidence intervals (quantile regression or Monte Carlo Dropout).

IF false (the more likely outcome for this dataset):
  Build the LSTM architecture and training loop against a CONSTRUCTED sequence: take extent-index values the trained segmentation model produces across the available single-timestamp events, ordered by date, paired with real historical rainfall per event's approximate location and date (via the free weather API set up in Step 6). Write explicit, unambiguous notes — in code comments AND in results.md — stating this is a proof-of-concept demonstration of the forecasting architecture on a constructed sequence, not a validated continuous hydrograph forecast, and that production deployment would need continuous satellite tasking or ground-sensor telemetry. State this limitation plainly; do not obscure it.

Either path: /ml/lstm_model.py, /ml/train_lstm.py, /ml/evaluate_lstm.py (RMSE per horizon, forecast-vs-actual plot with confidence bands), /ml/export_lstm.py.

Record which branch was taken, and why, as the first lines of results.md's forecasting section.

====================================================================
STEP 6 — RAINFALL INTEGRATION (Member B)
====================================================================
In /backend, add GET /rainfall/current and GET /rainfall/historical, calling a free weather API (Open-Meteo or equivalent, no key required) for configured coordinates. Used for live dashboard context and for Step 5's historical rainfall lookups matched to dataset event dates.

====================================================================
STEP 7 — BACKEND API (Member B)
====================================================================
FastAPI service with source-agnostic ingestion for raster input:

- POST /ingest/scene   -> accepts a two-band raster (VV/VH), timestamp, source_id, source_type ("replay" | "upload" | future "camera"). Runs the segmentation model, computes extent_index, stores the reading.
- GET  /readings/latest, GET /readings/history  (field name is flood_extent_percentage, never "water_level" — write this explicitly into docs/api-spec.md so it's never confused with a meters value)
- POST /forecast/run, GET /forecast/latest
- POST /alerts/check  -> threshold + probabilistic logic on extent_percentage and its forecast confidence upper bound, dispatched via a LOCAL Pakistani bulk messaging gateway only — do not integrate any international SMS provider
- GET  /alerts/history
- POST /chat  -> grounded in current extent_percentage, forecast, and active alerts; replies in English or Urdu matching the input language
- GET  /rainfall/current (Step 6)
- GET  /health

SQLAlchemy models against Supabase Postgres: readings (id, timestamp, flood_extent_percentage, source_type, source_id, event_id, created_at), forecasts, alerts, users (id, name, phone, email, is_admin boolean, subscribed boolean — a single boolean flag, not a role hierarchy). Load ML models once at startup. Dockerfile for Render/Railway.

====================================================================
STEP 8 — DATABASE SCHEMA (Member B)
====================================================================
Supabase migration creating the tables from Step 7. Row Level Security: public reads readings/forecasts; only the is_admin flag can write or resolve alerts.

====================================================================
STEP 9 — SIMULATOR (Member B)
====================================================================
In /simulator:
1. replay.py — reads DEMO_HOLDOUT scenes in chronological order per splits.json, POSTs each to /ingest/scene as source_type="replay". Configurable --speed and --start-offset. Since satellite revisits are sparse (days apart), have the frontend interpolate between real scenes for a smooth live-feeling display rather than simulating continuous capture.
2. scenario.py — injects synthetic readings for demo control ("calm", "rising extent", "rapid onset", "connectivity loss"), tagged source_type="scenario" so real and synthetic data are never confused.
3. upload_adapter.py — manually POST a single scene for ad hoc testing.

Document that a ground-camera adapter is architecturally supported by the same /ingest/scene contract but not implemented in this version, since no real camera dataset is available — future work, not a current gap.

====================================================================
STEP 10 — FRONTEND DASHBOARD (Member B)
====================================================================
/app/dashboard/page.tsx:
- Live flood extent percentage card, polling every 30 seconds, labeled with the active data source
- Forecast chart (Recharts) with confidence band
- Historical trend chart with date range picker
- Severity-colored alert banner
- Scene viewer: most recent SAR scene with the predicted flood mask overlaid as a semi-transparent colored heatmap — invest real effort here, it is the strongest single visual for a panel demonstration
- Live rainfall panel

Mobile-first, dark mode default, intentional design (not generic component defaults).

====================================================================
STEP 11 — DEMONSTRATION CONTROL PANEL (Member B)
====================================================================
/app/admin/demo/page.tsx: start/pause/reset the replay with a speed control, jump-to-scene buttons for pre-identified interesting moments in DEMO_HOLDOUT, scenario injection buttons, a "send test alert to this number" field, and live system status. Visually distinct from the public dashboard.

====================================================================
STEP 12 — CHATBOT (Member B)
====================================================================
Chatbot widget calling POST /chat, grounded in live extent percentage, forecast, and alerts. Plain non-technical language, English or Urdu matching input, canned safety-guidance fallback if the API is unreachable.

====================================================================
STEP 13 — ALERTING PIPELINE (Member B)
====================================================================
Scheduled job every 15 minutes running /forecast/run then /alerts/check. Threshold + probabilistic logic on extent percentage and its confidence upper bound. Dispatch via the local Pakistani bulk messaging gateway, Resend email as secondary channel, Web Push for installed users. Log every dispatch with delivery status.

====================================================================
STEP 14 — PROGRESSIVE WEB APPLICATION (Member B)
====================================================================
Installable PWA: service worker, manifest.json, cached dashboard shell for offline viewing, an "offline — showing data from [time]" banner.

====================================================================
STEP 15 — BACKTESTING (Member A)
====================================================================
Backtesting script replaying DEMO_HOLDOUT through the full pipeline (segmentation, extent index, forecast), reporting Intersection over Union and F1 for segmentation, RMSE for forecasting, and false-alarm rate versus a naive reactive-threshold baseline. Append results to results.md — this is the evaluation chapter.

====================================================================
STEP 16 — TESTING & DEPLOYMENT PREPARATION (Joint)
====================================================================
Backend: pytest per endpoint, mocking ML calls. Frontend: one Playwright e2e test for dashboard load and alert banner rendering. Deployment: Dockerfile + render.yaml (or railway.json) for backend, vercel.json if needed for frontend, GET /health wired to a free uptime monitor, docs/deployment.md with full redeploy steps.

====================================================================
FINAL — SUMMARY
====================================================================
When all steps are complete, write /docs/build-summary.md listing: which forecasting branch was taken in Step 5 and why, the segmentation model's Intersection over Union/F1 versus the published benchmark comparison, any assumptions you made at ambiguous points and where they're documented, and a checklist of what remains for manual deployment (environment variables to fill in, accounts to create: Supabase, Render/Railway, Vercel, the local SMS gateway, an LLM API key).
```

## END PROMPT

---

## After the run: manual steps Cursor cannot do for you

- Create accounts and get credentials for: Supabase, Render or Railway, Vercel, a local Pakistani bulk messaging gateway, and a Large Language Model API for the chatbot.
- Fill in the real values in `.env` files (never committed).
- Deploy backend first, copy its live URL into `NEXT_PUBLIC_API_URL` in Vercel's environment variables, then deploy frontend.
- Read `docs/data-contract.md` and `docs/build-summary.md` together as a team before your viva — these two files, generated by Cursor during the run, are your primary evidence trail for defending every architectural decision.

## Optional scope — add only after the above runs cleanly end to end

- Ground-camera adapter implementation (same `/ingest/scene` contract, different preprocessing — a strong "beyond scope" talking point)
- WhatsApp bot mirroring the chatbot
- Community reporting table and map
- Public read-only API documentation page

## Panel defense notes

**"Why satellite data instead of the camera-based approach you described earlier?"**
The available labeled dataset is Synthetic Aperture Radar imagery, which directly solves the core failure mode our own proposal identified: cameras fail in exactly the low-visibility, heavy-rain conditions when flood monitoring matters most, while radar backscatter is unaffected by cloud cover or darkness. The ingestion layer stayed source-agnostic, so a ground camera remains a supported future extension.

**"Is your forecast validated on real continuous data?"**
Answer directly from `docs/build-summary.md`'s recorded branch decision. If the constructed-sequence path was taken, say so plainly and describe it as a validated architecture demonstrated on a constructed sequence, not a validated continuous hydrograph forecast.

**Say this unprompted:** this is a complementary layer, not a replacement for the Federal Flood Commission, Flood Forecasting Division, or National Disaster Management Authority's existing systems.
