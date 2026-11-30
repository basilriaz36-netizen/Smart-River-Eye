# Gap closure — proposal, x-factor, system optimization

Mapped against masterprompt v5 (satellite SAR path) and v3 hardware-free proposal.

## Proposal CORE vs status

| Proposal item | Status |
| --- | --- |
| Event-level split + DEMO_HOLDOUT | Done |
| SAR U-Net → flood_extent_percentage | Done (retraining for better IoU in progress) |
| LSTM forecast + confidence | Done (`real_temporal` branch) |
| Source-agnostic FastAPI | Done |
| Simulator replay / scenario / upload | Done |
| Live stream adapter (phone) | **Added** `simulator/stream.py` |
| Offline buffering | **Added** `simulator/buffer_client.py` |
| Dashboard + demo panel + chat + PWA | Done |
| Alerts (PK SMS / email / push stubs) | Done |
| Backtest + results | Done |
| Tests + deployment docs | Done |
| simulation-strategy.md | **Added** |

## X-factor (differentiation for supervisor)

1. **SAR over optical cameras** — works in cloud/darkness; cameras fail when floods matter most.
2. **Source-agnostic ingest** — replay / upload / stream / scenario share one route.
3. **Probabilistic alerts** — threshold on extent **and** forecast upper bound.
4. **Bilingual grounded chat** — English / Urdu from live extent + forecast + alerts.
5. **Demonstration control room** — holdout replay, scenarios, test SMS, live stream hook.
6. **Public API docs page** — `/api-docs` (optional polish from proposal).

## System optimization (this pass)

| Optimization | Change |
| --- | --- |
| Rainfall API load | 90s in-memory cache, shorter HTTP timeouts |
| Model serving | ONNX loaded once at startup |
| Simulator reliability | Retry + JSONL offline buffer |
| Demo readiness | `scripts/seed_demo.py` seeds scenarios + holdout scenes |
| Training budget | Longer CPU retrain (12 epochs, 200 chips/event, wider U-Net) |

## Out of scope for 12-hour freeze (say so in viva)

- Cloud deploy accounts (Supabase / Vercel / Render) — local demo is complete
- Real Pakistani SMS gateway credentials — dry-run works; live SMS needs your key
- Clean full ETCI train.zip MD5 re-download if Google Drive stalls
- GPU-scale training to match published Sen1Floods11 IoU
