# Smart River Eye — Progress Checkpoint

**Saved:** 2026-11-30  
**Repository:** `F:\smartRiverEye` (Git initialised, working tree clean)  
**Mirrored at:** `F:\smartRiverEye\PROGRESS_SAVE.md` and `F:\smartRiverEye\docs\PROGRESS.md`

---

## 1. Quick Resume & Local Startup

### Terminal 1 — FastAPI Backend (`http://localhost:8000`)
```powershell
cd F:\smartRiverEye
# (Optional) Regenerate mock export + sync static fallback + seed SQLite DB:
python scripts/make_mock_export.py
python scripts/sync_public_export.py
.\backend\.venv\Scripts\python scripts/seed_db.py

# Start backend server:
cd F:\smartRiverEye\backend
.\.venv\Scripts\python -m uvicorn main:app --host 127.0.0.1 --port 8000
```

### Terminal 2 — Next.js Frontend (`http://localhost:3000`)
```powershell
cd F:\smartRiverEye\frontend
npm.cmd run build
npm.cmd run start -- -p 3000
# (or for hot reload: npm.cmd run dev -- -p 3000)
```

### Key Application Routes
| Route | Purpose |
| --- | --- |
| `http://localhost:3000/` | Mission-control landing page: rotating radar sweep igniting peak Red River AI water mask in cyan + 5 interactive scroll chapters |
| `http://localhost:3000/live` | Historical pass replay (600 ms cross-fade, 60fps `risk.ts` tweening), Compare swipe, What-If Storm simulator, Recharts trajectory, Live Alert Feed, and Presenter Drawer (`P`) |
| `http://localhost:3000/regions` | All 5 radar sites (`Demo river` + 4 `Region` cards), thumbnails, extent sparklines, and password-free threshold editing persisted to SQLite |
| `http://localhost:3000/alerts` | Pakistani E.164 subscriber opt-in (`0300 1234567` → `+923001234567`), Meta WhatsApp / CallMeBot setup, English & RTL Urdu (`Noto Nastaliq Urdu`) templates, test sender, and expandable delivery audit |
| `http://localhost:3000/evidence` | Examination panel dossier (`/api/evidence`): 3 evaluation protocols, naive baselines, 52-pass predicted-vs-label scatter, forecast MAE vs persistence, read-success rates, plainly stated limitations, SVG pipeline diagram, and CC BY 4.0 data card |
| `http://localhost:8000/api/health` | Contract API health & export summary |

---

## 2. Completed Stages & Git History

| Stage | Commit | Summary |
| --- | --- | --- |
| **Stages 1 & 2** | `c804ee8` | Draft contract (`docs/00_Plan_and_Integration_Contract.md`), deterministic 52-scene mock generator (`scripts/make_mock_export.py`), shared §5.5 `risk.py` + `risk.ts` passing `tests/risk_golden.json`, SQLAlchemy 2.x models, idempotent `scripts/seed_db.py`, `/static` mount, §5.7 `/api/*` endpoints, and `scripts/verify_integration.py`. |
| **Stage 3** | `45922e9` | WhatsApp alert specification (`docs/03_WhatsApp_Alerts_Setup_and_Masterprompt.md`) and 3-step fallback chain (`meta_whatsapp` → `callmebot` → `log_preview`) with zero Twilio dependencies, Pakistani phone normalisation, EN/UR templates, `DEMO_ALLOWED_PHONES` allowlist, cooldown + presenter `force`, Meta error-code mapping, and 21 unit tests. |
| **Stage 4** | `72ff519` | Mission-control design system (`#05080D` / `#0B121B` / `#22D3EE`), `Space Grotesk` + `Inter` + `JetBrains Mono` + `Noto Nastaliq Urdu`, typed API client with automatic `/public/export` static fallback (`scripts/sync_public_export.py`), and full-viewport radar Hero + 5 scroll chapters on `/`. |
| **Stage 5** | `fb3fd33` | `/live` console: Leaflet map with aligned bounds, zero-gap 600 ms pass cross-fade, automatic dark-grid fallback when CARTO tiles fail/watermark, Compare swipe, despeckled SVG morphological storm swell, pivoting needle gauge, Recharts timeline + alert feed, and Presenter Drawer (`P`). |
| **Stage 6** | `6f0e598` | `/regions` with password-free SQLite threshold editor, `/alerts` with live Pakistani E.164 normalisation + RTL Urdu Nastaliq previews + expandable delivery history, and `/api/evidence` + `/evidence` panel dossier. |

---

## 3. Verification Status (All Green)

- **Backend unit & golden tests:** `51 passed` (`backend/.venv/Scripts/python -m pytest -q`)
- **TypeScript golden risk test:** `3/3 passed` (`node frontend/tests/risk.golden.test.ts`)
- **End-to-end integration verifier:** `12/12 checks OK` (`backend/.venv/Scripts/python scripts/verify_integration.py`)
- **Frontend production build & typecheck:** `0 errors` (`npm.cmd run typecheck && npm.cmd run build`)

---

## 4. Dropping in Real Colab `sre_export` & Live WhatsApp Credentials

1. **Swap in the real Colab export (when ready):**
   - Place the exported folder at `F:\smartRiverEye\backend\data\export` (or point `EXPORT_DIR` in `.env` to it).
   - Run:
     ```powershell
     cd F:\smartRiverEye
     python scripts/sync_public_export.py
     .\backend\.venv\Scripts\python scripts/seed_db.py
     .\backend\.venv\Scripts\python scripts/verify_integration.py
     ```
   - If Colab's schema differs from `docs/00_Plan_and_Integration_Contract.md`, adjust the mapping in one place only: `backend/services/export_adapter.py`.
   - Replace `tests/risk_golden.json` with Colab's golden file and re-run pytest + `node frontend/tests/risk.golden.test.ts`.

2. **Enable live WhatsApp messages (optional — `log_preview` works without keys):**
   - Copy `.env.example` to `F:\smartRiverEye\.env` (git-ignored) and set `DEMO_ALLOWED_PHONES=+923...` plus `WHATSAPP_TOKEN` & `WHATSAPP_PHONE_NUMBER_ID` (and/or `CALLMEBOT_API_KEY`). See `docs/03_WhatsApp_Alerts_Setup_and_Masterprompt.md`.
