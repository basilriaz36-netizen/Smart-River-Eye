# Smart River Eye — Comprehensive Technical Progress Report (For Architecture & Exam-Readiness Review)

**Date:** 2026-12-02  
**Project:** Smart River Eye (Final-Year Undergraduate Engineering Project)  
**Repository Location:** `F:\smartRiverEye` (Git branch `master`, latest checkpoint `277c667`)  
**Intended Reviewer:** Claude (External Senior Technical & Academic Defense Reviewer)

---

## 1. Purpose of This Document & Instructions for Reviewer

Smart River Eye detects surface floodwater from Copernicus Sentinel-1 Synthetic Aperture Radar (SAR) imagery, computes a composite flood risk score (`0–100`), projects short-horizon extent forecasts and illustrative "what-if" heavy-rainfall scenarios, and dispatches bilingual (English and Urdu) WhatsApp alerts with resilient offline fallbacks.

Because the system will be **demonstrated live to an university examination panel**, engineering decisions have prioritised **scientific honesty, contract discipline, deterministic parity, and zero-fragility fallbacks** over feature bloat.

**What we would value feedback on from your review:**
1. **Contract & Colab Hand-off Risks:** Are there schema mismatches or edge cases we should guard against in `backend/services/export_adapter.py` before swapping the synthetic mock export for the real Google Colab `sre_export`?
2. **Risk & Storm Formula Critique (§5.5):** Are there mathematical edge cases or tough examiner questions around the composite risk weights, baseline/scale normalisation, or monotonic storm saturation curve?
3. **Live Defense Failure Modes:** Any remaining single points of failure across the FastAPI backend, SQLite persistence, WhatsApp provider chain, Leaflet overlay rendering, or Next.js static fallback mode?
4. **Scientific & UX Honesty:** Any place where an examiner could misunderstand what is `REAL`, `MEASURED`, `REPLAY`, `SIMULATED`, or `MOCK`?

---

## 2. Ground-Truth Audit & Key Architectural Decisions

When implementation began on `F:\smartRiverEye`, an upfront codebase audit surfaced four important differences between the initial project brief and the files actually on disk. Rather than silently guessing, each was resolved transparently:

| Brief Assumption | Actual State Found on Disk | How We Resolved It |
| --- | --- | --- |
| `docs/00_Plan_and_Integration_Contract.md` and `docs/03_WhatsApp_Alerts_Setup_and_Masterprompt.md` exist on disk | Neither file existed in `docs/` (only `docs/data-contract.md` from an earlier 3-region tile audit existed) | Authored explicit, versioned specifications (`00_Plan_and_Integration_Contract.md` v0.2 and `03_WhatsApp_Alerts_Setup_and_Masterprompt.md` v0.1), clearly marked **DRAFT**, and isolated all export file reading inside a single adapter module (`backend/services/export_adapter.py`, `DERIVED_FIELDS = []`). |
| Existing backend has `DBRegion`, `DBFloodEvent`, and a broken Twilio WhatsApp sender | Legacy `backend/models/tables.py` had `Reading`, `Forecast`, `Alert`, `User`, `PushSubscription`, and `notifier.py` used a generic SMS URL / Resend / Web Push (zero Twilio imports) | Preserved all legacy tables and legacy routes untouched so existing tests (`backend/tests/test_api.py`) continue passing, added `DBRegion`, `DBFloodEvent`, `Scene`, `SiteForecast`, `ExportMeta`, `Subscriber`, `SiteAlert`, and `AlertDelivery` cleanly, and verified `twilio` is never imported anywhere. |
| Full 5-region Colab `sre_export` (`bangladesh: 3`, `florence: 10`, `nebraska: 11`, `northal: 15`, `redrivernorth: 13`) | Local `ml/data/` only had a partial 3-region extract (`16` acquisitions) and an early CPU-trained `flood_unet.onnx` | Built `scripts/make_mock_export.py` producing all **5 sites and 52 scenes** deterministically with procedural SAR backscatter (`preview.webp`), binary model masks (`mask.png`), and reference labels (`label.png`) whose `water_pct` values are measured directly from the generated mask pixels, flagged with `read_log.mock = true` so the UI displays `MOCK` badges until the real Colab export is dropped in. |
| Global Python environment runs FastAPI 0.115.4 | Global Python 3.12 had `starlette==1.10.0` installed by another project, crashing `fastapi==0.115.4` at import time | Created an isolated `backend/.venv` with pinned `starlette>=0.40.0,<0.42.0` in `backend/requirements.txt` without disturbing the host machine's global packages. |

---

## 3. Core Mathematical & Data Contracts

### 3.1 Export Folder Contract (`sre_export/`)
```text
sre_export/
  read_log.json       # { contract_version, generated_at, generator, mock: bool, source, per_site, notes }
  sites.json          # [{ site_id, name, country, bounds:[W,S,E,N], centroid:[lat,lon], n_scenes }]
  scenes.json         # [{ scene_id, site_id, index, acquired_at, split, width, height,
                      #    water_pct, label_water_pct, valid_pct, rain_mm_7d, preview, mask, label }]
  forecasts.json      # [{ site_id, after_scene_id, horizon_days, pred_pct, lower_pct, upper_pct, method }]
  risk_config.json    # { version, weights:{extent,trend,rain}, trend_scale_pct, rain_scale_mm,
                      #   levels:{watch,warning,danger}, sites:{<id>:{baseline_pct,scale_pct}},
                      #   storm:{gain_pct_per_mm,cap_pct,base_rain_mm} }
  metrics.json        # { model, threshold, overall:{iou,f1,precision,recall},
                      #   per_site, protocols, limitations }
  scenes/<site_id>/<scene_id>/
    preview.webp      # RGB SAR quick-look (384×384 in mock; identical dimensions per scene)
    mask.png          # 8-bit L-mode binary AI water mask (0 = non-water, 255 = water)
    label.png         # 8-bit L-mode binary reference flood mask (0 = non-water, 255 = water)
```

### 3.2 Single Source of Truth Risk & Storm Formula (§5.5)
Implemented line-for-line identically in **`backend/services/risk.py`** and **`frontend/lib/risk.ts`**, with zero internal rounding and verified to `1e-9` tolerance against **`tests/risk_golden.json`**:

```text
clamp01(x)   = min(1.0, max(0.0, x))
e            = clamp01((extent - site.baseline_pct) / site.scale_pct)
t            = 0.0 if previous_extent is null else clamp01((extent - previous_extent) / cfg.trend_scale_pct)
r            = clamp01(rain_mm / cfg.rain_scale_mm)
risk_score   = 100.0 * (w.extent * e + w.trend * t + w.rain * r)       # Default weights: 0.60, 0.25, 0.15
risk_level   = "danger"  if score >= levels.danger  (75)
             : "warning" if score >= levels.warning (55)
             : "watch"   if score >= levels.watch   (30)
             : "normal"                             (<30, displayed as LOW)
```

**What-If Storm Simulator (`simulate_storm`):**
- Inputs validated strictly: `0 <= rain_mm_per_hour <= 200`, `1 <= hours <= 72`, `1 <= step_hours <= 6`, `step_hours <= hours`.
- At each step $k = 1 \dots \lfloor \text{hours} / \text{step\_hours} \rfloor$:
  $$\Delta\text{rain} = \text{rain\_mm\_per\_hour} \times \text{step\_hours}, \quad \text{rain\_cum}_k = \text{rain\_cum}_{k-1} + \Delta\text{rain}$$
  $$\text{extent}_k = \min\left(\text{cap\_pct},\; \text{extent}_{k-1} + \text{gain\_pct\_per\_mm} \cdot \Delta\text{rain} \cdot \left(1 - \frac{\text{extent}_{k-1}}{100}\right)\right)$$
  $$\text{score}_k = \text{risk\_score}(\text{extent}_k,\; \text{previous\_extent} = \text{start\_extent},\; \text{rain\_mm} = \text{start\_rain\_mm} + \text{rain\_cum}_k)$$
- Because `extent_k` and `rain_cum_k` are non-decreasing and `previous_extent` stays anchored to `start_extent`, `risk_score` is **monotonically non-decreasing by construction** (enforced in both unit tests and `scripts/verify_integration.py`), and every emitted step carries `"simulated": true`.

---

## 4. Stage-by-Stage Engineering Summary (Stages 1–6)

### Stage 1 — Contract, Mock Export Generator, & Golden Risk Parity
- **`scripts/make_mock_export.py`**: Seeded (`seed=7`) procedural generator creating all 5 sites (`bangladesh: 3`, `florence: 10`, `nebraska: 11`, `northal: 15`, `redrivernorth: 13`; 52 passes total, ~12 days apart). Draws a meandering river channel + floodplain pools that swell and recede across passes with SAR gamma-distributed speckle and swath edge masks; computes `water_pct` and `label_water_pct` directly from pixel counts.
- **`backend/services/risk.py` & `frontend/lib/risk.ts`**: Identical Python & TypeScript implementations.
- **`scripts/make_risk_golden.py` & `tests/risk_golden.json`**: 12 risk cases + 5 multi-step storm cases + 6 invalid-input rejection cases, tested in Python (`backend/tests/test_risk_golden.py`) and Node.js (`frontend/tests/risk.golden.test.ts`).

### Stage 2 — FastAPI Backend, SQLAlchemy 2.x Persistence, Seeding, & Integration Verifier
- **`backend/config.py` & `.env.example`**: Environment-driven `DATABASE_URL` (`sqlite:///./sre.db`), `EXPORT_DIR` (`./data/export`, mounted at `/static`), `CORS_ORIGINS`, `PUBLIC_BASE_URL`, `THRESHOLDS_REQUIRE_ADMIN`, and WhatsApp alert settings. Zero secrets in code or Git.
- **`backend/models/tables.py`**: Added `DBRegion` (bounds, centroid, risk baseline/scale/weights, editable watch/warning/danger thresholds + `thresholds_edited` flag), `DBFloodEvent`, `Scene`, `SiteForecast`, `ExportMeta`, `Subscriber`, `SiteAlert`, and `AlertDelivery`.
- **`backend/services/seeding.py` & `scripts/seed_db.py`**: Idempotent loader that updates rows in place, computes per-scene `risk_score` & `risk_level` using the previous pass of the same site, and preserves admin-edited thresholds across reseeds.
- **`backend/routers/api_v1.py`**: Full contract §5.7 REST API under `/api/*` returning absolute `/static/...` image URLs, `REPLAY` / `SIMULATED` badges, and split tags.
- **`scripts/verify_integration.py`**: 12-point automated verification script checking export schema, 156 image files & matching dimensions, DB-vs-export counts, all `/api/*` endpoints, storm monotonicity, `/static` file serving, and dry-run alert logging.

### Stage 3 — Resilient Regional WhatsApp Alert Module
- **`backend/services/alert_dispatch.py`** (documented in `docs/03_WhatsApp_Alerts_Setup_and_Masterprompt.md`):
  - **Deterministic 3-stage provider chain:** `meta_whatsapp` (Meta Graph API `v20.0` test number, free-form text or template mode) → `callmebot` (CallMeBot WhatsApp gateway) → `log_preview` (guaranteed local on-screen preview fallback). Never raises an unhandled exception into the HTTP caller.
  - **Honest delivery statuses only:** `queued`, `accepted`, `failed` — **never `"delivered"`**, because synchronous HTTP 200 from Meta/CallMeBot only confirms API acceptance, not handset receipt.
  - **Pakistani phone normalisation (`normalize_pk_phone`):** Normalises `0300-1234567`, `0300 123 4567`, `923001234567`, `00923001234567`, `3001234567`, and `+9203001234567` to `+923001234567` while rejecting landlines/malformed strings with HTTP 422; mirrored in `frontend/lib/phone.ts`.
  - **Safety controls:** `DEMO_ALLOWED_PHONES` allowlist blocks accidental external sends to unlisted numbers during live exams (falling back cleanly to `log_preview`); `ALERT_COOLDOWN_MINUTES` (default 30m) suppresses duplicate spam per `(site_id, level)` unless overridden by presenter `force: true`.
  - **Meta Cloud API error translation:** Maps Graph API error codes (`190`, `131030`, `131047`, `131026`, `131056`, `130429`, `80007`, `4`, `100`, `131009`, `132000`, `132001`, `368`, `131031`) to plain-English troubleshooting hints.
  - **Bilingual templates (`en` & `ur`):** Explicit `[REPLAY]`, `[SIMULATED]`, or `[TEST ALERT]` header, water extent `% of valid land area`, 7-day rain, pass date, and NDMA/PDMA safety guidance.

### Stage 4 — Mission-Control Design System, Static Fallback Client, & Landing Page (`/`)
- **Design System (`tailwind.config.ts`, `app/globals.css`, `app/layout.tsx`):** Obsidian mission-control palette (`#05080D` void, `#0B121B` surface, `rgba(255,255,255,0.08)` hairlines, `#E6EDF5` primary text, `#8A99AD` muted, `#22D3EE` water cyan, risk colours LOW `#34D399`, WATCH `#FACC15`, WARNING `#FB923C`, DANGER `#EF4444`), SVG fractal-noise film grain, `Space Grotesk` + `Inter` + `JetBrains Mono` (`tabular-nums`) + `Noto Nastaliq Urdu` via `next/font/google`, and `MotionConfig reducedMotion="user"`.
- **Resilient Data Layer (`frontend/lib/sre-api.ts` + `scripts/sync_public_export.py`):** Probes `NEXT_PUBLIC_API_BASE` with a fast 2.4s timeout; if unreachable or `NEXT_PUBLIC_STATIC_MODE=true` (or toggled live via Presenter Mode), seamlessly falls back to static JSON/images under `frontend/public/export/` and computes timelines, risk scores, storm projections, alert previews, and evidence metrics client-side via `risk.ts` and `evidence.ts`. Footer displays live `"API connected"` vs `"Static demo mode"`.
- **Landing Page (`app/page.tsx`, `components/landing/*`):**
  - Full-viewport Hero using the peak `redrivernorth` flood pass, GPU-composited rotating conic radar beam (`transform: rotate(360deg)`) igniting the binary `mask.png` in `#22D3EE` cyan, cycling `REPLAY` telemetry chip every 2.5s, and CTAs to `/live` and `/evidence`.
  - Five interactive scroll chapters: (1) *"Darkness is water"* draggable + keyboard range before/after SAR vs cyan mask slider; (2) *"13 passes. One flood."* auto-playing time-lapse + progressive SVG extent curve; (3) *"Risk, not just pixels."* 3-slider interactive formula sandbox wired to `risk.ts`; (4) *"It finds you where you already are."* self-typing WhatsApp phone frame with live English / RTL `Noto Nastaliq Urdu` toggle; (5) *"What is real, what is simulated."* `REAL` / `MEASURED` / `SIMULATED` transparency cards + CC BY 4.0 footer.

### Stage 5 — `/live` Replay & What-If Storm Console
- **Leaflet Map (`components/live/live-map-inner.tsx`):**
  - Geographically anchored `L.imageOverlay` layers (`[[south, west], [north, east]]`) for Radar (`opacity: 0.9`), AI Water (true-alpha cyan via SVG `<feColorMatrix>`), and Expert Label (true-alpha amber).
  - **Zero-gap 600 ms cross-fade:** Pre-decodes incoming pass bitmaps off-DOM; keeps outgoing radar at `0.9` underneath (`zIndex`) while flushing layout and fading incoming radar `0 → 0.9` on top (`zIndex + 1`) so there is never a blank frame or opacity dip.
  - **Automatic CARTO watermarked-tile fallback:** Detects when `basemaps.cartocdn.com` returns static `"API KEY REQUIRED"` placeholder PNGs on `localhost` and switches automatically to a clean `#05080D` coordinate-grid basemap (`DARK GRID FALLBACK BASEMAP`).
  - **Compare Swipe:** Clips AI Water (`inset(0 X% 0 0)`) against Expert Label (`inset(0 0 0 (100-X)%)`) along the projected geographic scene rectangle.
  - **Despeckled Illustrative Storm Swell:** Applies SVG morphological opening (`<feMorphology operator="erode" radius="1">` → `<feMorphology operator="dilate">` → `<feGaussianBlur>`) scaled by simulated extent gain so isolated 1 px SAR speckle dots are stripped and only the river channel swells organically, badged `SIMULATED · ILLUSTRATIVE MASK SWELL`.
- **60fps Replay Engine & Storm Animator (`components/live/live-console.tsx`):**
  - `1x` (4s/pass), `4x` (1s/pass), `16x` (0.25s/pass), keyboard `←`/`→` step controls, and risk-coloured pass dots. Between passes, cubic ease-in-out tweens extent & rainfall and recomputes `riskScore` via `risk.ts` every animation frame (`INTERPOLATED ⓘ` badge), while preloading upcoming passes.
  - What-If Storm (`0–150 mm/day`, `6–72h`) animates returned steps every `350 ms`; on the first step reaching `WARNING` or `DANGER`, automatically fires `POST /api/alerts/dispatch` (`simulated: true`), surfaces a toast notification, and logs the alert + channel delivery badges to the Live Alert Feed.
  - **Presenter Drawer (hotkey `P`):** Starred passes (`★ Peak water`, `★ Biggest jump`, `★ Highest risk`), speed/storm/reset buttons, runtime `Force static mode` switch, test WhatsApp sender, and collapsible 5-step exam defense script.

### Stage 6 — `/regions`, `/alerts`, & `/evidence`
- **`/regions` (`components/regions/regions-view.tsx`):** Card per site with radar + cyan water thumbnail, risk score badge, SVG extent sparkline, pass count, `"Demo river"` (`redrivernorth`) / `"Region"` badge, click-through to `/live?site=<id>`, and password-free inline threshold editing (`Watch < Warning < Danger`) persisted immediately to SQLite.
- **`/alerts` (`components/alerts/alerts-view.tsx`):** Pre-approved test-mode safety banner, subscribe form with live Pakistani E.164 normalisation preview, English/Urdu selector, Meta WhatsApp vs CallMeBot selector (with API key field + 3-step activation instructions), required consent checkbox, active subscribers table with remove, bilingual risk-level message previews (`dir="rtl"` `Noto Nastaliq Urdu`), test sender, and expandable per-recipient delivery audit table.
- **`/evidence` (`backend/services/evidence.py`, `frontend/lib/evidence.ts`, `components/evidence/evidence-view.tsx`):** Powered by `GET /api/evidence` — 3 evaluation protocol tabs (`Same river, later dates`, `Unseen US river`, `South Asia transfer`) with plain-language Water IoU / F1 / Precision / Recall cards, comparison against `dark_pixel_rule` and `always_dry` baselines, 52-pass Recharts predicted-vs-label scatter plot (`1:1` diagonal), forecast MAE vs persistence MAE bar chart + interval coverage, archive read-success rate bars per site, 7 plainly stated limitations from `metrics.json`, inline SVG architecture pipeline diagram, CC BY 4.0 data card, and technology stack.

---

## 5. HTTP API Inventory (`/api/*` Contract Endpoints)

| Method | Endpoint | Purpose & Key Behaviour |
| --- | --- | --- |
| `GET` | `/api/health` | `{ status, mock, sites, scenes, export_dir }` |
| `GET` | `/api/sites` | All 5 sites with bounds, centroid, risk params, thresholds (`edited` flag), and latest scene |
| `GET` | `/api/sites/{site_id}` | Single site detail |
| `PATCH` | `/api/sites/{site_id}/thresholds` | Validates `watch < warning < danger`, saves to `DBRegion`, recomputes all scene risk levels for that site (password-free in demo mode unless `THRESHOLDS_REQUIRE_ADMIN=true`) |
| `GET` | `/api/sites/{site_id}/timeline` | Ordered scenes with `water_pct`, `risk_score`, `risk_level`, `forecast`, `split_badge`, `badge: "REPLAY"`, and absolute `/static/...` image URLs |
| `GET` | `/api/scenes/{scene_id}` | Single scene + forecast |
| `GET` | `/api/risk/config` | Seeded `risk_config.json` |
| `GET` | `/api/metrics` | Seeded `metrics.json` |
| `GET` | `/api/evidence` | Full examination-panel dossier (`protocols`, `baselines`, `scatter`, `forecast` vs persistence, `read_success`, `limitations`, `data_card`, `missing_fields`) |
| `POST` | `/api/simulate/storm` | Runs §5.5 storm simulation; marks response and every step `simulated: true`, `badge: "SIMULATED"` |
| `GET` | `/api/subscribers` | Active E.164 subscribers |
| `POST` | `/api/subscribers` | Normalises PK mobile to E.164, enforces `consent=true`, stores subscriber |
| `DELETE` | `/api/subscribers/{id}` | Soft-deactivates subscriber (`active = false`) |
| `GET` | `/api/alerts/config` | Non-secret readiness summary (`meta_configured`, `callmebot_configured`, `allowlist_active`, `cooldown_minutes`) |
| `GET` | `/api/alerts/preview` | Rendered English & Urdu templates across all 4 risk levels (`normal`, `watch`, `warning`, `danger`) |
| `POST` | `/api/alerts/dispatch` | Executes `meta_whatsapp` → `callmebot` → `log_preview` chain with cooldown (`force` override) and `DEMO_ALLOWED_PHONES` guard |
| `POST` | `/api/alerts/test` | Sends `[TEST ALERT]` to `subscriber_id` or ad-hoc Pakistani phone through the 3-step chain |
| `GET` | `/api/alerts` | Alert history with nested `deliveries` and recipient name/phone metadata |

---

## 6. Automated Test, Build & Visual QA Summary

| Suite / Check | Command | Result |
| --- | --- | --- |
| Backend Pytest Suite | `backend/.venv/Scripts/python -m pytest -q` | **51 / 51 passed** (`test_risk_golden.py`, `test_whatsapp_alerts.py`, legacy `test_api.py`) |
| TypeScript Golden Risk Parity | `node frontend/tests/risk.golden.test.ts` | **3 / 3 passed** (`1e-9` parity with Python across all 12 risk + 5 storm + 6 validation cases) |
| End-to-End Integration Verifier | `backend/.venv/Scripts/python scripts/verify_integration.py` | **12 / 12 checks OK** |
| Frontend Typecheck & Prod Build | `npm.cmd run typecheck && npm.cmd run build` | **0 errors** (`/` 46.1 kB, `/live` 13.9 kB, `/regions` 6.25 kB, `/alerts` 8.66 kB, `/evidence` 7.82 kB) |
| Live Browser Walkthroughs | Desktop (`1440×960`) & Mobile (`390×844`) | **0 console errors**, **0 `NaN` strings**, pixel-exact `[x:372.8, y:217, w:219, h:677]` Leaflet overlay alignment |

### Notable Visual Bugs Caught & Fixed During Browser QA
1. **Mobile 390px header wrap:** Shortened brand mark to `SRE` below `640px` (`sm:hidden`) so the 5-item nav + `[P]` button stay single-line with zero overflow.
2. **Pass cross-fade opacity dip:** Changed radar `CrossFadeOverlay` to keep the outgoing `preview.webp` solid at `0.9` underneath while fading the pre-decoded incoming pass `0 → 0.9` on top.
3. **CARTO localhost watermark tiles:** Added automatic byte-identity probe on `0/0/0` vs `1/0/0` tiles so watermarked placeholder tiles trigger the clean `#05080D` coordinate-grid fallback automatically.
4. **SAR speckle amplification during storm dilation + scroll bleed:** Added 1 px `<feMorphology operator="erode">` before `dilate` (eliminating boxy cyan speckle squares) and `isolate z-10` on the Leaflet wrapper so panes stay beneath the fixed header.

---

## 7. Key Repository File Index

```text
F:\smartRiverEye\
├── docs/
│   ├── 00_Plan_and_Integration_Contract.md       # DRAFT v0.2 contract (schemas, §5.5 risk/storm, §5.7 API)
│   ├── 03_WhatsApp_Alerts_Setup_and_Masterprompt.md # DRAFT v0.1 WhatsApp chain & 5-min credential setup
│   ├── PROGRESS.md                               # Operational checkpoint (mirrored at /PROGRESS_SAVE.md)
│   └── deliverables/                             # Downloadable reports & review bundles
├── scripts/
│   ├── make_mock_export.py                       # Deterministic 5-site, 52-scene procedural sre_export
│   ├── make_risk_golden.py                       # Generates provisional tests/risk_golden.json
│   ├── sync_public_export.py                     # Copies backend/data/export -> frontend/public/export
│   ├── seed_db.py                                # Idempotent export -> SQLite loader
│   └── verify_integration.py                     # 12-check end-to-end integration verifier
├── tests/
│   └── risk_golden.json                          # Cross-language golden test vectors (tol = 1e-9)
├── backend/
│   ├── config.py                                 # Pydantic Settings (.env)
│   ├── database.py                               # SQLAlchemy 2.x engine & init_db()
│   ├── main.py                                   # FastAPI app, CORS, /static & /media mounts
│   ├── models/tables.py                          # DBRegion, Scene, SiteForecast, Subscriber, SiteAlert, AlertDelivery...
│   ├── routers/api_v1.py                         # All /api/* contract endpoints
│   ├── services/
│   │   ├── export_adapter.py                     # Single adapter boundary for sre_export
│   │   ├── risk.py                               # Python §5.5 risk & storm engine
│   │   ├── seeding.py                            # Idempotent DB seeding & threshold recomputation
│   │   ├── alert_dispatch.py                     # Meta -> CallMeBot -> log_preview, PK E.164, EN/UR templates
│   │   └── evidence.py                           # /api/evidence builder & forecast-vs-persistence evaluator
│   └── tests/
│       ├── test_risk_golden.py                   # Python golden risk parity tests
│       └── test_whatsapp_alerts.py               # 21 WhatsApp chain, allowlist, cooldown, & E.164 tests
└── frontend/
    ├── app/                                      # Next.js 14 App Router (/, /live, /regions, /alerts, /evidence)
    ├── lib/
    │   ├── risk.ts                               # TypeScript §5.5 risk & storm engine
    │   ├── phone.ts                              # Client-side PK E.164 normaliser
    │   ├── evidence.ts                           # Static-mode /api/evidence mirror
    │   ├── sre-api.ts                            # Typed API client + automatic /public/export static fallback
    │   └── static-bundle.server.ts               # Build/SSR initial data loader (zero-CLS first paint)
    ├── components/
    │   ├── mission-nav.tsx & mission-footer.tsx  # Shared instrument shell & connection indicator
    │   ├── providers.tsx                         # Reduced-motion, connection listener, & hotkey P state
    │   ├── landing/*                             # RadarHero + 5 interactive scroll chapters
    │   ├── live/*                                # LiveConsole, LiveMap, RiskNeedleGauge, StormPanel, PresenterDrawer...
    │   ├── regions/regions-view.tsx              # Site cards + password-free SQLite threshold editor
    │   ├── alerts/alerts-view.tsx                # PK E.164 form, CallMeBot guide, RTL Urdu previews, delivery log
    │   └── evidence/evidence-view.tsx            # Protocol tabs, baselines, scatter, forecast MAE, SVG architecture
    └── tests/
        └── risk.golden.test.ts                   # Node test runner golden parity check
```

---

## 8. Open Items & Specific Questions for Claude's Review

1. **Colab `sre_export` Hand-off Readiness:**
   - Because the original Colab export notebook was outside this repo, `docs/00_Plan_and_Integration_Contract.md` (v0.2) was reconstructed from the project specification. What defensive fallbacks (e.g. flexible key aliases, missing `forecasts.json`, PNG vs WebP preview extensions, `0/1` vs `0/255` masks) would you recommend adding to `backend/services/export_adapter.py` so a last-minute Colab export drop-in cannot fail on exam morning?
2. **Critique of the §5.5 Risk & Storm Equations:**
   - In `simulate_storm`, `previous_extent` is held fixed at `start_extent` across storm steps so the trend term measures cumulative storm jump and `risk_score` is guaranteed non-decreasing. Would an examiner question why `previous_extent` doesn't step every `step_hours` (which would cause `trend` to shrink as `1 - extent/100` saturates, making `risk_score` dip mid-storm!), and how should the presenter explain that choice in one sentence?
3. **Playwright E2E Regression & Pre-Defense Runbook:**
   - Before the live defense tomorrow, what top 5 automated smoke checks and presenter rehearsal checks would give the highest protection against demo-day surprises?
4. **Academic Defense Critique on `/evidence`:**
   - Looking at our three evaluation protocols (*Same river, later dates*, *Unseen US river*, *South Asia transfer*), naive baselines (*Always-dry*, *Dark-pixel threshold*), and 7 stated limitations, are there any standard remote-sensing or ML methodological questions from an examination panel that `/evidence` does not yet pre-empt?
