# Deployment

Redeploy backend first, then point the frontend at that URL.

## 1. Accounts

Create these before the first production deploy. None of them are created by the repository.

- Supabase project (Postgres)
- Render or Railway service for the API
- Vercel project for the Next.js app
- A local Pakistani bulk messaging gateway account (the SMS URL and key). Do not substitute an international SMS provider.
- Resend account, if email should actually send
- Optional LLM key (Groq or another OpenAI-compatible endpoint) for `/chat`
- A free uptime monitor (UptimeRobot, Better Stack, or similar) aimed at `GET /health`

## 2. Database

In the Supabase SQL editor, run `supabase/migrations/001_init.sql`.

Copy the pooled Postgres connection string into `DATABASE_URL`. Use the SQLAlchemy form:

```
postgresql+psycopg://...
```

The backend talks to Postgres with that URL. Row level security in the migration covers direct access through the Supabase API. The FastAPI process is the writer.

`psycopg` is not in `backend/requirements.txt` yet because local development uses SQLite. Add `psycopg[binary]` to the image before the first Postgres deploy.

## 3. Backend on Render

`render.yaml` describes the web service. The Docker build context is the repository root (`backend/Dockerfile`).

Set environment variables from the root `.env.example`:

- `DATABASE_URL`
- `ADMIN_KEY`
- `SMS_GATEWAY_URL`, `SMS_GATEWAY_API_KEY`, `SMS_SENDER_ID`
- `RESEND_API_KEY`, `ALERT_FROM_EMAIL`
- `LLM_API_KEY` (optional)
- `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`
- `DEFAULT_LAT`, `DEFAULT_LON` for the basin you are watching. The default is the Bangladesh event centroid used for dataset rainfall, not a Pakistani gauge.

The image expects trained weights at `ml/models/flood_unet.onnx` and `ml/models/extent_lstm.onnx`, plus `ml/data/norm_stats.json` and `ml/data/splits.json`. Train before building the image. Replay of real scenes also needs the holdout tiles mounted and `REPO_ROOT` set to that tree. Without the tiles, scenario injection and the dashboard still run.

Health check path: `/health`. A free uptime monitor should request that URL every few minutes. HTTP 200 means the process and database are up. The JSON field `status` is `degraded` when a model file is missing.

## 4. Frontend on Vercel

Root directory: `frontend`.

Set `NEXT_PUBLIC_API_URL` to the live backend URL (no trailing slash). Set `NEXT_PUBLIC_DEFAULT_LAT` and `NEXT_PUBLIC_DEFAULT_LON` to the same basin as the API. Redeploy the frontend after the API URL exists, because Next inlines `NEXT_PUBLIC_*` at build time.

## 5. Scheduler

`ENABLE_SCHEDULER=true` runs forecast then alert check every 15 minutes inside the API process. One instance only. Do not scale the worker to two replicas without moving the job to a single cron, or alerts will send twice.

## 6. Redeploy checklist

1. Train or copy weights into `ml/models/`.
2. Push the repository.
3. Redeploy the backend and wait until `/health` returns `"database": "ok"`.
4. Put that URL in `NEXT_PUBLIC_API_URL` and redeploy the frontend.
5. Open `/dashboard`, then `/admin/demo`, start the holdout replay or inject `rising`, and confirm the extent card and alert banner update.
6. Send one test alert to a handset on the local gateway and confirm `delivery_status` in `/alerts/history`.
