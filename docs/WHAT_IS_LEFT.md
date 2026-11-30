# What's left — supervisor freeze (12-hour window)

Status as of seed run 2026-09-27: **local demo is fully functional**.

## Already working (show these)

| Capability | Proof |
| --- | --- |
| Health + models | `GET /health` → `ok`, `model_loaded`, `lstm_loaded` |
| Dashboard | http://localhost:3000/dashboard |
| Demo panel | http://localhost:3000/admin/demo |
| API docs page | http://localhost:3000/api-docs |
| Scenarios / forecast / alerts / chat / rainfall | `python scripts/seed_demo.py` → `SEED_OK` |
| Holdout SAR replay overlays | Bangladesh chips ingest with real extent % |
| X-factor adapters | `simulator/stream.py`, offline buffer, source_type honesty |
| 40% progress package | `docs/deliverables/Smart_River_Eye_40_Percent_Progress_Package.zip` |

## Optional polish before walking in (do if time)

1. **Stronger U-Net retrain** (running or re-run): improves IoU for viva numbers — not required for UI demo.
2. Restart uvicorn after new ONNX weights.
3. Re-seed: `python scripts/seed_demo.py`

## Cannot finish without your accounts (say in viva)

- Supabase / Render / Vercel cloud hosting  
- Real Pakistani SMS gateway keys (dry-run already works)  
- Optional LLM / Resend / VAPID keys  

## Script

Follow `docs/SUPERVISOR_DEMO.md` (≈12 minutes).
