# API specification

Base URL: `http://localhost:8000` in development, or the deployed backend URL.

The flood measurement field is **`flood_extent_percentage`**. It is the percentage of valid pixels classified as flooded. It is never a stage, depth, or `water_level` in meters. Do not rename it.

Timestamps are ISO-8601 UTC. `source_type` is one of `replay`, `upload`, `stream` (phone / IP camera snapshot adapter), `camera` (reserved future field device), or `scenario`.

## Health

`GET /health`

```json
{ "status": "ok", "model_loaded": true, "lstm_loaded": true, "database": "ok" }
```

`status` is `degraded` when the process is up but a model file is missing. The HTTP status is 503 only when the database cannot be reached. Point an uptime monitor at this route.

## Ingestion

`POST /ingest/scene` (`multipart/form-data`)

| Field | Required | Notes |
| --- | --- | --- |
| `vv` | yes | VV polarization raster (PNG or GeoTIFF) |
| `vh` | yes | VH polarization raster |
| `timestamp` | yes | Acquisition time |
| `source_id` | yes | Stable id of this scene or chip |
| `source_type` | yes | `replay`, `upload`, `stream`, or `camera` |
| `event_id` | no | Geographic event id |

Response includes the stored reading and `preview_url` for the overlay image.

`POST /demo/scenario` injects a synthetic reading. `source_type` is forced to `scenario`.

## Readings

`GET /readings/latest`

`GET /readings/history?start=&end=&limit=500`

Each item:

```json
{
  "id": 1,
  "timestamp": "2017-07-12T11:56:15Z",
  "flood_extent_percentage": 12.4,
  "source_type": "replay",
  "source_id": "bangladesh_20170712t115615",
  "event_id": "bangladesh",
  "created_at": "2026-09-27T00:00:00Z",
  "preview_url": "/media/1.png"
}
```

## Forecast

`POST /forecast/run` fits the latest extent series and stores a forecast.

`GET /forecast/latest` returns:

```json
{
  "flood_extent_percentage": 14.2,
  "lower_bound": 9.1,
  "upper_bound": 21.0,
  "method": "lstm_mc_dropout",
  "horizons": []
}
```

`lower_bound` and `upper_bound` are the 10th and 90th percentile of Monte Carlo dropout samples. They are extent percentages, not meters.

## Rainfall

`GET /rainfall/current?lat=&lon=`

`GET /rainfall/historical?lat=&lon=&start=YYYY-MM-DD&end=YYYY-MM-DD`

Both call Open-Meteo. No API key. `current` is for the dashboard. `historical` is the daily precipitation sum used to line up dataset event dates.

## Alerts

`POST /alerts/check` applies threshold and upper-bound logic, then dispatches.

`GET /alerts/history`

`POST /alerts/{id}/resolve` requires header `X-Admin-Key`.

`POST /alerts/test` with `{ "phone": "03xx..." }` sends one test message through the local gateway.

`POST /push/subscribe` stores a Web Push subscription for an installed PWA.

Severity uses `flood_extent_percentage` and the forecast `upper_bound`:

| Severity | Extent or forecast upper bound |
| --- | --- |
| watch | ≥ 5 |
| warning | ≥ 15 |
| severe | ≥ 30 |

The higher of the two inputs wins. A high upper bound can open an alert while the mean extent is still below the line.

Channels, in order: local Pakistani bulk SMS (subscribed users with a phone, or the test number), Resend email, Web Push. Every attempt is stored with `delivery_status`.

## Chat

`POST /chat` with `{ "message": "..." }`.

The reply is grounded in the latest extent, the latest forecast, and open alerts. Urdu script in the message selects an Urdu reply. Anything else is answered in English. If the optional LLM call fails, the same facts are returned from a template.

## Demonstration control

`GET /demo/status`

`POST /demo/replay/start` body `{ "speed": 1, "start_offset": 0 }`

`POST /demo/replay/pause`

`POST /demo/replay/reset`

`POST /demo/replay/jump` body `{ "source_id": "..." }`

`POST /demo/scenario` body `{ "name": "calm" | "rising" | "rapid_onset" | "connectivity_loss" }`

These routes are for the demonstration panel. They are not part of the public monitoring contract.
