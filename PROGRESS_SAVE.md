# Smart River Eye — Progress Save

**Saved:** 2026-09-28  
**Location:** `F:\smartRiverEye\docs\PROGRESS.md` (this file)  
**Also mirrored:** `F:\smartRiverEye\PROGRESS_SAVE.md`

---

## How to resume next session

1. Open this file.
2. Start backend + frontend (commands below).
3. Continue from **Next priorities**.

### Start locally

```powershell
cd F:\smartRiverEye\backend
python -m uvicorn main:app --host 127.0.0.1 --port 8000

cd F:\smartRiverEye\frontend
npm run dev -- --port 3000
```

| URL | What it is |
| --- | --- |
| http://localhost:3000/dashboard | Live early-warning desk |
| http://localhost:3000/guide | Operator guide |
| http://localhost:3000/progress | 40% progress detail |
| http://localhost:3000/admin/demo | Demo / scenarios / replay |
| http://127.0.0.1:8000/health | API health |

---

## Completed (masterprompt + extras)

| Area | Status |
| --- | --- |
| Monorepo scaffold (ml/backend/frontend/simulator/docs) | DONE |
| Dataset audit → `docs/data-contract.md` | DONE (`HAS_REAL_TEMPORAL_SEQUENCES = true`) |
| Event-level split, DEMO_HOLDOUT=`bangladesh` | DONE |
| Flood U-Net + ONNX export | DONE (short CPU train) |
| Extent LSTM (real_temporal) + ONNX | DONE |
| FastAPI: ingest, readings, forecast, alerts, chat, rainfall, health | DONE |
| Simulator: replay / scenario / upload | DONE |
| Live dashboard: gauge, risk color map, **1s live graphs**, SAR overlay | DONE |
| Admin demo panel | DONE |
| Chatbot (EN/Urdu), PWA, CI stub | DONE |
| Operator guide `/guide`, progress page `/progress` | DONE |
| 40% ZIP package | DONE → `docs/deliverables/` |
| `docs/build-summary.md`, `docs/results.md` | DONE |

---

## Accuracy snapshot (last eval)

| Metric | Value |
| --- | --- |
| Flood IoU (test) | ~0.0071 |
| Flood F1 (test) | ~0.0135 |
| LSTM RMSE horizon 1 / 2 | ~7.00 / ~6.81 |
| Forecast branch | **real_temporal** |

Primary field everywhere: **`flood_extent_percentage`** (not water level in meters).

### Improve accuracy (next session)

```powershell
cd F:\smartRiverEye
python ml/train.py --epochs 40 --max-per-event 0 --batch-size 8 --base-channels 32 --size 160 --lr 5e-4
python ml/evaluate.py
python ml/export.py
python ml/build_timeseries.py
python ml/train_lstm.py
python ml/evaluate_lstm.py
python ml/export_lstm.py
# then restart uvicorn so new ONNX loads
```

Optional clean dataset: `python ml/scripts/download_etci.py`

---

## Important paths on F:

```
F:\smartRiverEye\
  docs\PROGRESS.md              ← this checkpoint
  PROGRESS_SAVE.md              ← same snapshot at repo root
  docs\build-summary.md
  docs\data-contract.md
  docs\results.md
  docs\deliverables\Smart_River_Eye_40_Percent_Progress_Package.zip
  frontend\app\dashboard\page.tsx
  frontend\app\guide\page.tsx
  frontend\app\progress\page.tsx
  frontend\components\live-tracking-panel.tsx
  frontend\components\risk-colormap.tsx
  ml\train.py
  ml\models\flood_unet.onnx
  ml\models\extent_lstm.onnx
```

---

## Next priorities

1. Longer / GPU U-Net train → refresh ONNX + LSTM + `docs/results.md`
2. Demo walkthrough: `/admin/demo` → rising / rapid_onset → watch live graphs on `/dashboard`
3. Optional full ETCI download if chip counts need to grow
4. Manual deploy accounts (Supabase, Render/Railway, Vercel, SMS gateway) — see `docs/build-summary.md`

---

*End of save — 2026-09-28*
