# Build summary

Written at the end of the Smart River Eye masterprompt v5 one-shot run.

## Forecasting branch (Step 5)

**Branch taken: `real_temporal`.**

`docs/data-contract.md` records `HAS_REAL_TEMPORAL_SEQUENCES = true`. Nebraska (5 timestamps) and North Alabama (10 timestamps) each repeat the same chip coordinates across dated acquisitions. The LSTM was therefore trained on per-event chronological extent series paired with Open-Meteo historical rainfall for each event centroid — not on a constructed cross-event series.

Those series are still sparse satellite revisits (days to weeks apart), not an hourly river gauge. Production deployment would still need continuous satellite tasking or ground-sensor telemetry for a hydrograph-grade forecast.

## Segmentation versus published baselines

This run (CPU, 6 epochs, 80 chips/event cap):

| Metric | This run | Sen1Floods11 FCNN (Bonafilia et al. 2020) | Sen1Floods11 U-Net (Konapala et al. 2021) |
| --- | --- | --- | --- |
| Flood IoU | 0.0205 | 0.493 | 0.450 |
| Flood F1 | 0.0349 | 0.660 | 0.620 |

Sources for the published figures: Yadav, Nascetti, and Ban, *Frontiers in Remote Sensing*, 2022 (comparison table citing Bonafilia and Konapala). Full write-up: `docs/results.md`.

The gap is expected for a short CPU training budget on a heavily imbalanced label set (~1.7% flood pixels). The architecture, loss (Dice + weighted BCE), event-level split, and ONNX export path are in place. Re-train with `--max-per-event 0` and more epochs on a GPU before claiming competitive IoU in the viva.

DEMO_HOLDOUT backtest segmentation on Bangladesh also scored near zero on the same short checkpoint; forecast RMSE on the holdout is `None` because Bangladesh has too few dated revisits to fill the LSTM window (`WINDOW=4`). Temporal learning was demonstrated on North Alabama / Nebraska sequences instead.

## Assumptions and where they are documented

| Assumption | Where recorded |
| --- | --- |
| Use ETCI 2021 tiled PNGs (TorchGeo Google Drive) instead of the Radiant MLHub GeoTIFF bundle, which is no longer anonymously downloadable | `README.md`, `docs/data-contract.md`, `ml/scripts/download_etci.py` |
| Bounding boxes come from Gahlot et al. 2021 Table 1 (arXiv:2311.09276), not from PNG metadata | `ml/loader.py`, `docs/data-contract.md` |
| Partial `train.zip` resume corruption: recovered members via local-header walk while a fresh MD5-checked download continued | `docs/PROGRESS.md`, `ml/scripts/recover_train_zip.py` |
| With only three regions after holding out Bangladesh, validation and test share Nebraska | `ml/data_report.md`, `ml/data/splits.json` `leakage_note` |
| Local backend uses SQLite when `DATABASE_URL` is unset | `backend/database.py`, `docs/deployment.md` |
| SMS goes through a configurable local Pakistani gateway URL; dry-run when unset | `backend/services/notifier.py`, `docs/api-spec.md` |

## What remains for manual deployment

Checklist (Cursor cannot create these accounts):

- [ ] Create a Supabase project; run `supabase/migrations/001_init.sql`; set `DATABASE_URL`
- [ ] Create Render or Railway service for the backend; fill env vars from `.env.example` / `backend/.env.example`
- [ ] Create a Vercel project for `frontend/`; set `NEXT_PUBLIC_API_URL` to the live API URL after backend deploy
- [ ] Obtain credentials for a **local Pakistani bulk messaging gateway** (not an international SMS provider)
- [ ] Optional: Resend API key for email alerts
- [ ] Optional: LLM API key (Groq / OpenAI-compatible) for richer `/chat` replies
- [ ] Optional: VAPID keys for Web Push
- [ ] Point a free uptime monitor at `GET /health`
- [ ] Prefer a GPU re-train (`python ml/train.py --epochs 40 --max-per-event 0`) and refresh ONNX weights before the panel demo
- [ ] Finish a clean MD5-valid `train.zip` extract (`python ml/scripts/download_etci.py`) so all 29 training folders are present, then re-audit if chip counts change materially

## Artifact checklist produced by this run

- `docs/data-contract.md` — audit findings
- `ml/data/splits.json`, `ml/data_report.md` — event-level split, DEMO_HOLDOUT=`bangladesh`
- `ml/models/flood_unet.pt` / `.onnx`, `ml/models/extent_lstm.pt` / `.onnx`
- `ml/data/timeseries.json`, `ml/data/norm_stats.json`, `ml/data/audit_summary.json`
- `docs/results.md` — segmentation, forecasting, backtest chapters
- Backend pytest: 6/6 passed; frontend typecheck/lint passed in prior session
- PWA: `frontend/public/manifest.json`, `sw.js`, offline banner
- CI stub: `.github/workflows/ci.yml` (ruff + frontend lint/typecheck)
