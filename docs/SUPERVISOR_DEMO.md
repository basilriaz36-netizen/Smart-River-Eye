# Supervisor presentation script (12-minute walkthrough)

Local URLs:

- Dashboard: http://localhost:3000/dashboard  
- Demo panel: http://localhost:3000/admin/demo  
- API docs: http://localhost:3000/api-docs  
- Health: http://127.0.0.1:8000/health  

## Before they arrive (2 minutes)

```powershell
cd F:\smartRiverEye\backend
python -m uvicorn main:app --host 127.0.0.1 --port 8000
# other terminal
cd F:\smartRiverEye\frontend
npm run dev
# seed
python scripts/seed_demo.py
```

Confirm `/health` shows `"status":"ok","model_loaded":true,"lstm_loaded":true`.

## Talk track

1. **Problem (30s)** — Flood cameras fail in rain and darkness. We use Sentinel-1 SAR.
2. **Scalar (30s)** — System outputs `flood_extent_percentage`, not meters of stage.
3. **Dashboard (2m)** — Show live extent card, scene overlay, forecast band, rainfall, alert banner, chat in English then Urdu.
4. **X-factor (2m)** — Open demo panel: start holdout replay, inject `rising` / `rapid_onset`, mention phone stream adapter (`simulator/stream.py`). Source types stay honest.
5. **Alerts (1m)** — Send test alert (dry-run unless SMS gateway configured). Show delivery status in history.
6. **Evidence (2m)** — Open `docs/data-contract.md` (temporal sequences true), `docs/results.md` (IoU/F1 + Sen1Floods11 baselines), `docs/build-summary.md` (branch + assumptions).
7. **Limits (1m)** — Complementary to FFC/FFD/NDMA. Sparse satellite revisits; LSTM is architecture-validated on real multi-date events, not an hourly gauge.
8. **Close (30s)** — Offer to jump to a holdout moment and re-run forecast/alerts live.

## If something breaks

- Empty dashboard → `python scripts/seed_demo.py`
- `model_loaded:false` → restart uvicorn from `backend/`
- Rainfall unavailable → Open-Meteo blocked; dashboard still works without it
