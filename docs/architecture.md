# Architecture

Smart River Eye turns a Sentinel-1 scene into a flood-extent percentage, a short forecast, and an alert decision. The live dashboard and the demonstration replay are two clients of the same API.

```
Sentinel-1 VV/VH scene
        │
        ▼
POST /ingest/scene          replay, upload, live stream, scenario, or future camera
        │
        ▼
U-Net (ONNX)                per-pixel flood probability
        │
        ▼
flood_extent_percentage     valid pixels classified as flooded, 0–100
        │
        ├── readings table
        ├── LSTM forecast (ONNX) + rainfall covariate (cached Open-Meteo)
        └── alert check ── local PK SMS gateway, Resend email, Web Push
                │
                ▼
        Next.js dashboard (PWA) and grounded chat
```

## Repositories inside this repo

- `ml/` trains the segmentation model and the extent LSTM, and writes ONNX files plus `ml/data/splits.json`.
- `backend/` loads those ONNX files once at startup and serves the API. Local development uses SQLite. Deployment uses Supabase Postgres via `DATABASE_URL`. Rainfall responses are cached (~90s) to cut free-API load.
- `simulator/` pushes holdout scenes, live phone frames, and synthetic scenarios into the API. Offline buffering lives in `simulator/buffer_client.py`. Synthetic rows use `source_type = "scenario"`.
- `frontend/` polls the API every 30 seconds. Satellite revisits in this dataset are days apart, so the dashboard interpolates the displayed gauge between real readings. That interpolation is a display aid. It is not a new observation.
- `docs/simulation-strategy.md` is the panel-defense note for the hardware-free design.

## Data rule

`docs/data-contract.md` is the record of what the files actually contain. Training splits, the loss function, and the forecasting branch follow that file. An event is a geographic region (one river basin or storm footprint), not a single chip. Chips from the same event never cross the train, validation, test, and demonstration-holdout sets. That is what stops the network from memorizing a shoreline.

## Alert rule

`POST /alerts/check` looks at the latest `flood_extent_percentage` and the upper bound of the latest forecast. Either one crossing a severity threshold opens an alert. Delivery is logged with a status (`dry_run`, `sent`, or `failed`) for every channel.

## Failure posture

If the segmentation weights are missing, `/health` stays up and reports `degraded`, and `/ingest/scene` returns 503. If the chatbot model key is missing or the provider errors, `/chat` answers from a grounded template. If that route itself is unreachable, the widget shows canned safety guidance on the device.
