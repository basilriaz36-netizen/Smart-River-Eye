# Smart River Eye — Plan and Integration Contract

> **STATUS: DRAFT v0.1 — written by the engineering assistant, NOT exported from Colab.**
> The original contract file was not present in the repository. This draft was
> reconstructed from the project brief so work could continue. When the real
> Colab contract arrives, diff it against this file; anything that disagrees is
> changed in the **adapter layer** (`backend/services/export_adapter.py`) first.

## 1. Honesty rules (apply everywhere)

- Data = real Sentinel-1 passes, 5 regions, 2017–2019. **No live feed.**
- Measured quantity = **water extent %** of valid pixels. Never metres.
- "Live" = time-compressed **REPLAY** of stored model outputs → `REPLAY` badge.
- What-if storm values → `SIMULATED` badge, `simulated: true` in every API object.
- Mock export (`scripts/make_mock_export.py`) sets `read_log.json.mock = true`;
  the UI must show `MOCK DATA` whenever that flag is true.

## 2. Sites

| site_id | name | country | scenes |
|---|---|---|---|
| bangladesh | Bangladesh (Sylhet basin) | Bangladesh | 3 |
| florence | Hurricane Florence, North Carolina | United States | 10 |
| nebraska | Nebraska / Missouri River | United States | 11 |
| northal | North Alabama | United States | 15 |
| redrivernorth | Red River of the North | United States | 13 |

## 3. Export folder layout (`sre_export/`)

```
sre_export/
  read_log.json
  sites.json
  scenes.json
  forecasts.json
  risk_config.json
  metrics.json
  scenes/<site_id>/<scene_id>/preview.webp   # RGB SAR quick-look
  scenes/<site_id>/<scene_id>/mask.png       # model prediction, L mode, 0 / 255
  scenes/<site_id>/<scene_id>/label.png      # reference label,   L mode, 0 / 255
```
All three images of a scene have **identical width × height**.
`scene_id` = `<site_id>_<YYYYMMDD>t<HHMMSS>` (same convention as the ETCI folders).

## 4. JSON schemas (all keys required unless marked nullable)

### 4.1 `read_log.json`
`{ "contract_version": "0.1", "generated_at": ISO8601, "generator": str, "mock": bool, "source": str, "notes": [str] }`

### 4.2 `sites.json` — array of
`{ "site_id": str, "name": str, "country": str, "bounds": [west, south, east, north], "centroid": [lat, lon], "n_scenes": int }`

### 4.3 `scenes.json` — array of (sorted by site_id, then acquired_at)
```
{ "scene_id": str, "site_id": str, "index": int (0-based within site),
  "acquired_at": ISO8601 UTC, "split": "train" | "val" | "test",
  "width": int, "height": int,
  "water_pct": float,        # model mask: water pixels / valid pixels * 100
  "label_water_pct": float | null,   # same from reference label
  "valid_pct": float,        # valid pixels / all pixels * 100
  "rain_mm_7d": float,       # 7-day rainfall before the pass (archive)
  "preview": str, "mask": str, "label": str }   # paths relative to export root
```

### 4.4 `forecasts.json` — array of
`{ "site_id": str, "after_scene_id": str, "horizon_days": int, "pred_pct": float, "lower_pct": float, "upper_pct": float, "method": str }`

### 4.5 `risk_config.json`
```
{ "version": "0.1",
  "weights": { "extent": float, "trend": float, "rain": float },   # sum = 1
  "trend_scale_pct": float, "rain_scale_mm": float,
  "levels": { "watch": float, "warning": float, "danger": float }, # score 0..100
  "sites": { "<site_id>": { "baseline_pct": float, "scale_pct": float } },
  "storm": { "gain_pct_per_mm": float, "cap_pct": float, "base_rain_mm": float } }
```

### 4.6 `metrics.json`
`{ "model": str, "threshold": float, "overall": {"iou","f1","precision","recall"}, "per_site": { "<site_id>": {"iou","f1"} }, "protocols"?: { "same_river_later_dates": {...}, "unseen_us_river": {...}, "south_asia_transfer": {...} }, "limitations"?: [str] }`
*(Note: `protocols`, `limitations`, and `read_log.per_site` are contract v0.2 optional evidence extensions; `backend/services/evidence.py` reports any absent fields in `missing_fields` rather than inventing numbers.)*

## 5. Formulas and API

### 5.5 Risk formula (single source of truth: `risk.py` == `risk.ts`)

```
clamp01(x)      = min(1, max(0, x))
e               = clamp01((extent - baseline_pct) / scale_pct)
t               = previous_extent is null ? 0 : clamp01((extent - previous_extent) / trend_scale_pct)
r               = clamp01(rain_mm / rain_scale_mm)
risk_score      = 100 * (w.extent*e + w.trend*t + w.rain*r)          # 0..100, unrounded
risk_level      = score >= danger ? "danger" : score >= warning ? "warning"
                : score >= watch ? "watch" : "normal"
```
No rounding inside the formula. Display rounds to 1 decimal.

**What-if storm** `simulate_storm(start_extent, start_rain_mm, rain_mm_per_hour, hours, step_hours, site_cfg, cfg)`:
```
extent_0 = start_extent; rain_cum = 0
for k = 1 .. floor(hours / step_hours):
    rain_step = rain_mm_per_hour * step_hours
    rain_cum += rain_step
    extent_k  = min(cap_pct, extent_{k-1} + gain_pct_per_mm * rain_step * (1 - extent_{k-1} / 100))
    score_k   = risk_score(extent_k, previous_extent = start_extent,
                           rain_mm = start_rain_mm + rain_cum)
    emit { step: k, hour: k*step_hours, rain_cum_mm, extent_pct: extent_k,
           risk_score, risk_level, simulated: true }
```
Trend is measured against `start_extent`, so the score is **non-decreasing** by construction.
Validation: `0 <= rain_mm_per_hour <= 200`, `1 <= hours <= 72`, `1 <= step_hours <= 6`, `step_hours <= hours`.

`risk_golden.json`: `{ "risk_cases": [{input, expected_score, expected_level}], "storm_cases": [{input, expected_steps}] }`, tolerance 1e-9.

### 5.7 HTTP API (prefix `/api`, JSON)

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | `{status, mock, sites, scenes, export_dir}` |
| GET | `/api/sites` | list of sites + latest scene summary + thresholds |
| GET | `/api/sites/{site_id}` | one site |
| PATCH | `/api/sites/{site_id}/thresholds` | edit watch/warning/danger (admin key) |
| GET | `/api/sites/{site_id}/timeline` | ordered scenes: extent, risk, forecast, split badge, absolute image URLs, `badge:"REPLAY"` |
| GET | `/api/scenes/{scene_id}` | one scene |
| GET | `/api/risk/config` | risk_config.json |
| GET | `/api/metrics` | metrics.json |
| POST | `/api/simulate/storm` | body `{site_id, rain_mm_per_hour, hours, step_hours, from_scene_id?}` → `{simulated:true, badge:"SIMULATED", steps:[...]}` |
| GET/POST | `/api/subscribers` | list / create (E.164 phone, consent required) |
| DELETE | `/api/subscribers/{id}` | deactivate |
| POST | `/api/alerts/dispatch` | `{site_id, scene_id?, simulated, dry_run}` → creates alert + deliveries |
| POST | `/api/alerts/test` | `{subscriber_id? | phone?, name?, language?, preferred_channel?}` → test alert |
| GET | `/api/alerts/preview` | English & Urdu rendered messages for all 4 risk levels |
| GET | `/api/alerts` | alert log with deliveries + recipient metadata |
| GET | `/api/evidence` | protocols, baselines, pred-vs-label scatter, forecast vs persistence, read-success, limitations |

Images are served from `EXPORT_DIR` at `/static/...`.
