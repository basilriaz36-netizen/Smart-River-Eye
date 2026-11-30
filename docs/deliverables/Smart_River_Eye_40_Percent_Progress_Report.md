# Smart River Eye — 40% Progress Report

**Document type:** Mid-project progress deliverable (≈40% completion milestone)  
**Project:** Smart River Eye — Flood Early Warning from Satellite Radar  
**Team:** Two-member final-year capstone (Member A = ML, Member B = systems)  
**Date:** 27 September 2026  

---

## 1. Executive summary

At the **40% milestone**, the team has locked the problem statement, architecture, data plan, and division of labor, and has a working repository skeleton with the critical research gate (dataset audit / data contract) defined. End-to-end product polish, competitive model scores, and cloud deployment remain for the remaining work toward the final demonstration.

This report is the academic progress package for supervisor review. It freezes the **40% narrative**. The live repository may already contain additional implementation beyond this checkpoint.

---

## 2. Objectives (from proposal)

| Objective | 40% status |
| --- | --- |
| Segment flood extent from Sentinel-1 VV/VH | Architecture + data contract defined; training pipeline scaffolding in place |
| Forecast near-term flood extent % with confidence | LSTM design chosen; branch gated on temporal audit (`HAS_REAL_TEMPORAL_SEQUENCES`) |
| Source-agnostic ingestion (no hardware purchase) | API contract designed (`POST /ingest/scene`; `replay` / `upload` / future `camera`) |
| Dashboard, alerts, bilingual chat | Route plan complete; implementation continues in later sprint |
| Complementary to FFC / FFD / NDMA — not a replacement | Stated in scope document |

---

## 3. Work completed (≈40%)

### 3.1 Documentation and planning (done)

- Scope and division of labor (Member A `/ml`, Member B `/backend` `/frontend` `/simulator`)
- Architecture and API field naming (`flood_extent_percentage`, never `water_level` in meters)
- Simulation strategy: adapters replace field hardware for the capstone
- Data-contract process for the NASA / ETCI flood-extent dataset audit

### 3.2 Repository scaffolding (done)

- Monorepo folders: `ml/`, `backend/`, `frontend/`, `simulator/`, `docs/`, `supabase/`
- CI stub (lint + type-check), `.env.example`, root README
- FastAPI and Next.js project shells

### 3.3 Research gate

- Dataset path: ETCI tiled release of DOI `10.34911/rdnt.ebk43x` (TorchGeo / Google Drive mirror; Radiant MLHub GeoTIFF bundle no longer anonymously available)
- Event-level split rule: never leak one basin across train and test
- DEMO_HOLDOUT reserved for panel replay only (prefer Bangladesh for rainfall context)

---

## 4. X-factor (novelty claim at 40%)

1. **SAR-first sensing** — radar works under cloud and at night.
2. **Source-agnostic backend** — replay, upload, or future camera share one ingest route.
3. **Extent %, not stage in meters** — honest scalar for alerts and chat.
4. **Probabilistic alerting** — uses forecast confidence upper bound, not a single hard threshold alone.
5. **Hardware-free demo path** — supervisor can see a live system without riverside devices.

---

## 5. System optimization plan (after 40%)

| Area | Planned optimization |
| --- | --- |
| Inference | Load ONNX once at API startup |
| Weather API | Short TTL cache for Open-Meteo |
| Training | Event-level split + imbalance-aware Dice/BCE loss |
| Demo reliability | Offline buffer + scenario injector |
| Ops | `GET /health` for uptime monitors |

---

## 6. Remaining work toward final demo

1. Prefer a clean MD5-valid full dataset extract; re-audit if chip counts change
2. Longer / GPU training for competitive IoU; refresh ONNX and results
3. Cloud accounts (Supabase, Render/Railway, Vercel, local Pakistani SMS gateway)
4. Supervisor walkthrough on dashboard + demo control panel
5. Optional: camera adapter on the same `/ingest/scene` contract (future work)

---

## 7. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Large dataset download fails / corrupts | TorchGeo ETCI mirror + recovery scripts; train on recovered chips |
| Weak IoU on short CPU train | Report honestly; longer train before final viva |
| No SMS credentials yet | Dry-run delivery until local gateway keys are issued |

---

## 8. Supervisor checkpoint ask

Please confirm:

1. SAR + extent-percentage framing is accepted (vs camera water-level regression).
2. Hardware-free simulation strategy is accepted for the demonstration.
3. Local demo (not mandatory cloud hosting) is sufficient for the next review.

---

## Appendices (in this ZIP)

- `supporting/scope-and-division-of-labor.md`
- `supporting/architecture.md`
- `supporting/simulation-strategy.md`
- `supporting/gap-and-xfactor.md`
- `supporting/PROGRESS.md` — live build checkpoint (may be ahead of this 40% freeze)
