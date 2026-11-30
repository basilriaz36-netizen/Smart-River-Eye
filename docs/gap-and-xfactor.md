# Gap closure vs proposal / X-factor / optimization

## Proposal alignment (v5 satellite + v3 hardware-free)

| Capability | Status |
| --- | --- |
| SAR flood segmentation → `flood_extent_percentage` | Done |
| Event-level split + DEMO_HOLDOUT | Done (`bangladesh`) |
| LSTM forecast + confidence | Done (`real_temporal`) |
| Source-agnostic ingest | Done |
| Replay / scenario / upload adapters | Done |
| Live stream adapter (phone as camera) | Done (`simulator/stream.py`) |
| Dashboard + demo panel + chat EN/UR | Done |
| Alerts (PK SMS dry-run + email + push hooks) | Done |
| PWA offline shell | Done |
| Backtest + results | Done |
| Simulation strategy doc | Done |

## X-factor (differentiators to state in the viva)

1. **Radar-first, camera-ready** — trained on Sentinel-1; ingest stays open to phone stream / future Pi camera.
2. **Probabilistic early warning** — alert uses extent **and** forecast upper bound.
3. **Bilingual grounded chat** — English / Urdu from live readings.
4. **Demonstration control room** — replay speed, jump moments, scenarios, test SMS.
5. **Honest labeling** — every reading carries `source_type`.

## System optimization (this pass)

- Open-Meteo rainfall cached ~90s
- Offline buffer + retry for simulator POSTs
- Models loaded once at API startup (ONNX)
- Stronger U-Net retrain for supervisor metrics
- Public `/api-docs` page for read-only surface

## Still manual (accounts)

Supabase / Render / Vercel / real SMS gateway credentials — not required for a local supervisor demo.
