# Smart River Eye

Flood early warning from Sentinel-1 radar. A segmentation model turns a VV/VH scene into `flood_extent_percentage` (the share of valid pixels classified as flooded). A short LSTM forecasts that percentage. The dashboard, chatbot, and alerts all use that percentage. It is not a water level in meters.

This is a complement to the Federal Flood Commission, the Flood Forecasting Division, and NDMA. It does not replace them.

## Layout

| Path | Role |
| --- | --- |
| `ml/` | Dataset audit, U-Net, extent LSTM, backtest |
| `backend/` | FastAPI service |
| `frontend/` | Next.js dashboard, demo panel, PWA |
| `simulator/` | Holdout replay, scenarios, single-scene upload |
| `docs/` | Contract, API, results, deployment |
| `supabase/migrations/` | Postgres schema and row-level security |

Member A owns `ml/`. Member B owns `backend/`, `frontend/`, and `simulator/`. See `docs/scope-and-division-of-labor.md`.

## Data

The NASA Flood Extent Detection dataset (DOI `10.34911/rdnt.ebk43x`) was not in the workspace at the start of the build. The GeoTIFF bundle is no longer anonymously available from Radiant MLHub. The labeled public release is the ETCI 2021 tile set cut from those GeoTIFFs:

```powershell
python -m pip install -r ml/requirements.txt
python ml/scripts/download_etci.py
python ml/audit_dataset.py
```

Read `docs/data-contract.md` before changing the model or the split. That file is the record of what the files actually contain.

```powershell
python ml/split.py
python ml/train.py --epochs 6 --max-per-event 80
python ml/evaluate.py
python ml/export.py
python ml/build_timeseries.py
python ml/train_lstm.py
python ml/evaluate_lstm.py
python ml/export_lstm.py
python ml/backtest.py
```

`--max-per-event 0` uses every chip. The default cap is there so a CPU can finish a real training run.

## API

```powershell
python -m pip install -r backend/requirements.txt
cd backend
uvicorn main:app --reload --port 8000
```

Copy `.env.example` to `.env` before deploying. Local development uses SQLite. Production uses `DATABASE_URL` for Supabase Postgres.

## Dashboard

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000/dashboard`. The demonstration panel is `/admin/demo`.

## Tests

```powershell
cd backend
pytest
cd ../frontend
npm run lint
npm run typecheck
```

## Deployment

See `docs/deployment.md`.
