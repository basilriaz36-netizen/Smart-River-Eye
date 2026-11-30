# 03 — WhatsApp Alerts Setup and Specification

> **STATUS: DRAFT v0.1** — Reconstructed specification and presenter setup guide for Smart River Eye's regional alert pipeline. Twilio is **disabled/removed** because Twilio WhatsApp sandboxes and SMS routes fail reliably in Pakistan.

---

## 1. Architecture & Provider Fallback Chain

Every alert or test dispatch executes a deterministic **3-stage provider chain** per recipient. A failure in an earlier stage **never raises an unhandled exception**; it writes an honest `failed` delivery row and falls through to the next stage:

1. **`meta_whatsapp`** — Meta WhatsApp Cloud API (free developer test number).
2. **`callmebot`** — CallMeBot WhatsApp gateway (per-subscriber `callmebot_apikey` or fallback `CALLMEBOT_API_KEY`).
3. **`log_preview`** — On-screen log preview fallback. Always succeeds (`status="accepted"`) whenever no external provider accepted the message (or when `dry_run=true` / `preferred_channel="preview"`), returning the exact rendered English/Urdu WhatsApp text so the live demo UI can display the message bubble on screen.

### Honest Delivery Statuses
`alert_deliveries.status` uses **only** three values:
- `queued` — row created and waiting to run.
- `accepted` — HTTP 2xx received from the provider API (or recorded in `log_preview`). **Never report `"delivered"`**, because neither Meta's synchronous `POST /messages` response nor CallMeBot guarantees handset receipt without verified webhook receipts.
- `failed` — missing credentials, blocked by `DEMO_ALLOWED_PHONES`, HTTP/network error, or provider rejection (with a human-readable `error_text`).

---

## 2. Pakistani Phone Normalisation

All phone inputs (`POST /api/subscribers`, `POST /api/alerts/test`, and `DEMO_ALLOWED_PHONES`) pass through `normalize_pk_phone()`:
- Strips spaces, hyphens, dots, and parentheses.
- Converts Pakistani formats to strict E.164 (`+923XXXXXXXXX`):
  - `0300-1234567` / `03001234567` → `+923001234567`
  - `923001234567` → `+923001234567`
  - `00923001234567` → `+923001234567`
  - `3001234567` → `+923001234567`
  - `+9203001234567` → `+923001234567`
- Also accepts valid international E.164 numbers (`^\+[1-9]\d{7,14}$`, e.g., `+880...`, `+1...`) for non-PK test numbers, while rejecting invalid digit counts with HTTP 422.

---

## 3. Safety Controls for Live Examination Demo

1. **`DEMO_ALLOWED_PHONES` allowlist** (comma-separated in `.env`, e.g. `+923001234567,+923217654321`):
   - Normalized on load.
   - When non-empty, any phone **not** in `DEMO_ALLOWED_PHONES` is blocked from calling external providers (`meta_whatsapp` and `callmebot` log `status="failed"` with `Blocked by DEMO_ALLOWED_PHONES safety allowlist`) and automatically falls back to `log_preview` (`status="accepted"`). Examiners can type any number without risking unsolicited messages to strangers.
2. **Cooldown with Presenter Force Override**:
   - `ALERT_COOLDOWN_MINUTES` (default `30`): suppresses duplicate dispatches for the same `(site_id, level)` within the cooldown window unless `force=true` is passed.
   - When suppressed, `POST /api/alerts/dispatch` returns HTTP 200 with `cooldown_skipped=true`, `cooldown_remaining_seconds`, and an on-screen preview, without hitting external APIs. Passing `"force": true` bypasses the cooldown immediately for the presenter.

---

## 4. Bilingual Templates (English `en` & Urdu `ur`)

Every message starts with `[REPLAY]` or `[SIMULATED]` (or `[TEST ALERT]` / `[ٹیسٹ الرٹ]` for `/api/alerts/test`), reports **water extent (% of valid land area)** and **risk score (0–100)** rather than river stage in metres, states the satellite pass date, reminds the reader it is **not a real-time measurement**, and advises following NDMA / PDMA / local authority guidance.

---

## 5. Known Meta Cloud API Error Mapping

| Meta Code | Meaning & Friendly Fix |
|---|---|
| `190` | Access token expired or invalid — generate a fresh token in Meta Developer Console (`WHATSAPP_TOKEN`). |
| `131030` | Recipient phone is not in Meta's test-number allowed list — add and verify via OTP in *WhatsApp → API Setup → To*. |
| `131047` | 24-hour customer care window closed — send `"hi"` from the recipient's WhatsApp to the Meta test number (or enable template mode `WHATSAPP_USE_TEMPLATE=true`). |
| `131026` | Message undeliverable — recipient not on WhatsApp, blocked, or outside 24h window. |
| `131056` | Pair rate limit hit — wait ~60s before messaging the same recipient again. |
| `130429` / `80007` / `4` | Cloud API rate limit reached — retry shortly. |
| `100` / `131009` | Invalid parameter — verify `WHATSAPP_PHONE_NUMBER_ID` and E.164 recipient phone. |
| `132000` / `132001` | Template name/parameter mismatch — check `WHATSAPP_TEMPLATE_NAME` and `WHATSAPP_TEMPLATE_LANG`. |
| `368` / `131031` | Meta account temporarily restricted by policy check. |

---

## 6. How to Add Real Credentials (5-Minute Setup)

### Option A — Meta WhatsApp Cloud API (Primary)
1. Open <https://developers.facebook.com/apps/> → Create App → **Other** → **Business** → Add **WhatsApp**.
2. Go to **WhatsApp → API Setup**:
   - Copy **Temporary access token** → `WHATSAPP_TOKEN` in `backend/.env`.
   - Copy **Phone number ID** (under the free test number) → `WHATSAPP_PHONE_NUMBER_ID` in `backend/.env`.
   - Under **To → Manage phone number list**, add your Pakistani mobile number (`+92 3XX XXXXXXX`) and enter the WhatsApp OTP code.
   - From your phone's WhatsApp, send `"hi"` to the Meta test number once (opens the 24-hour free-form text window so bilingual flood alerts arrive verbatim; otherwise set `WHATSAPP_USE_TEMPLATE=true` and `WHATSAPP_TEMPLATE_NAME=hello_world`).

### Option B — CallMeBot (Secondary Fallback)
1. Save `+34 644 51 95 23` in your phone contacts and send via WhatsApp:
   `I allow callmebot to send me messages`
2. Copy the API key CallMeBot replies with into `CALLMEBOT_API_KEY` in `backend/.env` (or pass it per subscriber in `callmebot_apikey`).

### Environment Variables (`backend/.env`)
```ini
ALERT_DRY_RUN=false
ALERT_COOLDOWN_MINUTES=30
DEMO_ALLOWED_PHONES=+923001234567

# Primary: Meta WhatsApp Cloud API
WHATSAPP_TOKEN=
WHATSAPP_PHONE_NUMBER_ID=
WHATSAPP_API_VERSION=v20.0
WHATSAPP_USE_TEMPLATE=false
WHATSAPP_TEMPLATE_NAME=hello_world
WHATSAPP_TEMPLATE_LANG=en_US

# Secondary: CallMeBot
CALLMEBOT_URL=https://api.callmebot.com/whatsapp.php
CALLMEBOT_API_KEY=
```
