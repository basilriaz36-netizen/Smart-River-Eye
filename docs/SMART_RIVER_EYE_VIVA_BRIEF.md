# Smart River Eye: Complete Project Brief for the Viva and Open-House Review

> **How to use this file.** Upload it to ChatGPT (or any AI assistant) and say:
> *"You are my project partner's tutor. Using only this file, explain Smart River Eye to me step by step, then quiz me with viva questions and correct my answers."*
> Everything below is factual and matches the deployed system as of 3 December 2026. Numbers come from the project's own metric files.

- **Live system:** https://smart-river-eye.vercel.app
- **Source code:** https://github.com/basilriaz36-netizen/Smart-River-Eye
- **Code & database page (for reviewers):** https://smart-river-eye.vercel.app/system — GitHub links to every backend, ML and web file, plus a browsable, downloadable copy of the SQLite database (phone numbers and keys masked)
- **Type:** Final-year project, team of two
- **Audience:** NGOs, district authorities (PDMAs / district control rooms) and communities in Pakistan

---

## 1. The project in 30 seconds

Smart River Eye is a **free, web-based flood early-warning tool for Pakistan**. It combines three things:

1. **Satellite radar AI.** A small deep-learning model (LightUNet) maps flood water in Sentinel-1 radar images. Radar sees through cloud and works at night, unlike normal photos.
2. **Live river data.** Real-time and forecast river discharge (GloFAS) plus rainfall for the Indus, Kabul, Jhelum and Chenab.
3. **One transparent risk score from 0 to 100**, turned into **plain English + Urdu warnings**, voice alerts and a one-page printable bulletin.

The one-line pitch: *"Forecasts already exist. Smart River Eye turns satellite and river data into one clear risk score and an Urdu warning that an NGO worker can act on."*

---

## 2. The problem: why this project exists

- The **2022 Pakistan floods** affected about **33 million people** and killed **more than 1,700**. The Post-Disaster Needs Assessment estimated about **US$30 billion** in damage and losses.
- Forecasts were issued, but there is a **last-mile gap**:
  - bulletins are technical and mostly in English;
  - local NGOs often receive the information late, or in a form they can't act on;
  - optical satellites are blind under monsoon cloud.
- Small NGOs and district offices have **no GIS team and no budget** for commercial tools.

**Our goal:** close that last-mile gap with a free tool that needs only a browser.

---

## 3. What the system does: pages and features

Every screen is labelled **LIVE**, **AI**, **SIMULATED** or **REPLAY**, so nobody confuses real data with demo data.

| Page | Label | What it does |
|---|---|---|
| `/` Home | LIVE | Real satellite view of the Indus basin with live river stations and a cycling LIVE chip. Feature overview, "How it works" and a QR code so visitors can open the site on their phones. |
| `/monitor` Live River Monitor | LIVE / REPLAY | Live discharge and rainfall for 6 Pakistani stations (plus Bangladesh and USA reference stations). Satellite risk map, plain-language insights, sparklines, 24-hour trends, a flood-headroom bar, a 60-day + 30-day forecast chart and hourly rain. **Historical replays** of the 2010, 2014 and 2022 floods. Track any coordinates on Earth. |
| `/analyze` Analyze Your Image | AI | Upload a satellite image and get water %, flood risk, confidence and an overlay. Includes **50 downloadable test images sorted into High / Slight / No risk** (with 12-day before/after pairs) and a **live accuracy benchmark** computed in the browser. |
| `/simulate` Flood Simulator | SIMULATED | You control rainfall, drainage and starting water level. Watch the risk score, an illustrative river-gauge drawing and **English + Urdu voice alerts** react hour by hour. Scenario presets include Cloudburst. |
| `/bulletin` Official Bulletin | LIVE / REPLAY | One-page English + Urdu flood bulletin with recommended actions, printable to PDF. |
| `/live` Radar Replay | REPLAY | Steps through real Sentinel-1 passes (Red River of the North, USA) with AI water masks, before/after comparison and a "what-if storm" swell. |
| `/regions` | — | Per-site risk thresholds (baseline and scale) for each study region. |
| `/alerts` | PREVIEW | WhatsApp/SMS alert composer (Pakistani +92 numbers, Urdu right-to-left text). **Preview only: no real messages are sent.** |
| `/evidence` | — | Model card: train/validation/test metrics, baselines, training curves, ground-truth time series and plainly stated limitations. |
| `/about` | — | Why the project exists, what other organisations do, what we do differently, and a comparison table. |
| Assistant (bottom-right on every page) | — | Answers questions about live river risk, the model and flood safety, in English or Urdu. It works offline from a built-in knowledge base and uses a large language model (Groq, Llama 3.3 70B) only if an API key is configured. |

*Note:* `/progress`, `/guide`, `/dashboard` and `/admin/demo` are **older pages from earlier project stages**, kept for history and not linked in the menu. `/progress` shows the old Stage-3 model score (0.7 % IoU), which the v2 model replaced.

---

## 4. How it works, end to end

```
Sentinel-1 radar image ──► LightUNet (runs in the browser) ──► water extent %
                                                                   │
GloFAS river discharge + rainfall (Open-Meteo) ──► discharge anomaly, trend, rain
                                                                   │
                                     ┌─────────────────────────────┘
                                     ▼
                     Risk score 0–100 (same weights for both paths)
                                     ▼
          NORMAL <30 · WATCH 30–54 · WARNING 55–74 · DANGER ≥75
                                     ▼
       English + Urdu alerts · voice alerts · printable bulletin · map
```

The home page summarises this in four steps: **Observe → Detect → Score → Warn.**

---

## 5. Architecture and technology

### 5.1 Stack

| Layer | Technology | Why |
|---|---|---|
| Frontend | **Next.js 14 (App Router), TypeScript, Tailwind CSS** | Modern React framework, type safety, fast styling |
| Charts / maps / motion | Recharts, react-leaflet (Leaflet), framer-motion, lucide-react icons | Interactive charts, maps, smooth transitions |
| AI in the browser | **ONNX Runtime Web 1.20.1 (WebAssembly)** | Runs the model on the user's device, with no GPU server |
| Server routes | Next.js serverless routes on Vercel: `/api/hydro` (cached data proxy), `/api/chat` (optional LLM) | No separate server to maintain |
| Hosting | **Vercel** (free tier) | Instant global deployment over HTTPS |
| ML training | Python, **PyTorch**, exported to ONNX | Standard deep-learning toolchain |
| Original backend (local) | **FastAPI + SQLAlchemy + SQLite** (`backend/`, database `backend/sre.db`) | Built in Stages 1–6 for the API, alerts and scheduler. The public site works without it, using static data plus live APIs. |

### 5.2 Folder structure

```
smartRiverEye/
├── frontend/            Next.js website (deployed to Vercel)
│   ├── app/             pages (monitor, analyze, simulate, bulletin, about, …) and api/ routes
│   ├── components/      UI per page (monitor/, analyze/, simulate/, landing/, ui/live-logo.tsx …)
│   ├── lib/             flood-ai.ts (in-browser AI), hydro.ts (live river data),
│   │                    risk.ts (risk formula), assistant-kb.ts (chatbot knowledge)
│   └── public/          models/ (ONNX model + metrics), samples/ (50 test images + manifest + zip), db/ (sanitized database snapshot),
│                        export/ (radar replay data), ort/ (ONNX Runtime files)
├── ml/                  training scripts (train_lightunet.py, calibrate_v2.py), models/, data/
├── backend/             FastAPI + SQLite (local development only)
└── docs/                DEFENSE_PLAYBOOK.md, this brief
```

### 5.3 Key design decisions

1. **The AI runs in the browser.** No hosting cost, it works offline once loaded, NGO images never leave the device, and it scales to any number of users.
2. **A cached proxy for live data.** All visitors share one cached copy (live data 15 minutes, history 7 days), so a room full of phones can't exceed the free API's limits. Each request is split into a long discharge-only history (needed for climatology) and a short recent window with the forecast spread. That cuts API usage by more than 95 %.
3. **Static fallback.** On the public site the app doesn't call the local FastAPI backend; it uses bundled static data. The footer shows "Static demo mode".
4. **Honest labelling** on every screen.

---

## 6. Data sources

| Data | Source | Used for |
|---|---|---|
| Sentinel-1 SAR chips with expert flood labels | **ETCI 2021 Flood Detection dataset** (Gahlot et al., 2021, Radiant MLHub, CC BY 4.0; contains modified Copernicus Sentinel-1 data). Regions: Northal (USA), Nebraska (USA), Florence (USA), Bangladesh, Red River North (USA) | Training and testing the AI, the radar replay |
| River discharge | **GloFAS v4** (Copernicus Emergency Management Service), via the Open-Meteo Flood API. About 5 km grid, multi-year reanalysis plus a 30-day ensemble forecast | `/monitor`, home page, bulletin, assistant |
| Rainfall | Open-Meteo Forecast API (hourly; past 3 days + next 2 days). Open-Meteo Archive API for historical replays | Risk score rain term, rain charts |
| Basemap imagery | Esri World Imagery (Maxar, Earthstar Geographics) | Satellite maps |

Monitored stations (snapped to the GloFAS river cell):
- Indus @ Sukkur Barrage
- Indus @ Kotri Barrage
- Indus @ Attock / Tarbela reach
- Kabul @ Nowshera
- Jhelum @ Mangla
- Chenab @ Marala Headworks
- Reference stations: Surma/Meghna @ Sylhet (Bangladesh) and Red River @ Grand Forks (USA)

---

## 7. The AI model

### 7.1 Why a CNN (U-Net), and where an RNN fits

- Sentinel-1 gives **one image every 6–12 days**, not a continuous stream. Finding water in an image is a **spatial** problem, which convolutional networks (CNNs) are built for. U-Net is the standard architecture for pixel-level segmentation.
- The **temporal** part (how flood extent changes over time) is handled by a small **LSTM (an RNN)** forecaster over the extent series. Saved model: `ml/models/extent_lstm.onnx`. Error: RMSE about 7.0 percentage points one pass ahead and 6.8 two passes ahead. It was evaluated on only 14 and 12 sequences, because few dated revisits exist.
- **So the design is a hybrid: CNN for space plus RNN for time.** A pure RNN can't segment images.
- ConvLSTM and video transformers were rejected: with about 5 regions and 35 acquisitions they would overfit badly.
- "Water level changes every hour" is covered by **live river discharge and hourly rain**, not by the satellite.

### 7.2 LightUNet v2: specification

| Item | Value |
|---|---|
| Architecture | U-Net encoder–decoder with skip connections, channels 16-32-64-128, BatchNorm, Dropout2d 0.15 in the bottleneck |
| Parameters | **482,593 (about 0.48 M)**, small enough to run in a browser |
| Input | 2 channels: **VV and VH** radar polarisations, normalised with training-set mean/std |
| Output | Per-pixel water probability, thresholded at **0.8** |
| Target | flood_label OR water_body_label (all water) |
| Loss | Hybrid: weighted binary cross-entropy (pos_weight 4) + Dice loss, for the class imbalance (only about 2–7 % of pixels are water) |
| Optimiser | AdamW (lr 2e-3, weight decay 1e-4), cosine schedule |
| Training | 128×128 random crops on CPU, batch 16, up to 9 epochs, **early stopping (patience 3)**. Best epoch 5. About 62 minutes. |
| Augmentation | Flips, 90° rotations, speckle noise, VH→VV channel dropout (so VV-only uploads still work) |
| Export | ONNX (opset 17). Max difference from PyTorch: 5×10⁻⁶ |
| In-browser extras | 4-way flip test-time augmentation, per-pixel uncertainty, confidence score, out-of-distribution warning |
| Invalid pixels | Radar values 0 (no data) and 255 (saturated) are ignored everywhere |

### 7.3 Evaluation protocol (preventing overfitting and leakage)

- **Geographic split:** no region appears in more than one split.
  - **Train:** Northal + Nebraska (USA), 2,400 chips.
  - **Validation:** Florence (USA), 500 chips, used for early stopping.
  - **Calibration:** 700 held-out Northal + Nebraska chips **never used in training**, used to choose the decision threshold.
  - **Test:** **Bangladesh, zero-shot**, 1,400 chips, never trained on.
- **Baselines:** "predict all dry" (IoU 0), and a **radar-darkness threshold** (water = VV below a tuned value), tuned on the same calibration set.

### 7.4 Results (from `ml/models/v2/metrics_v2.json`)

IoU (Intersection over Union) is the overlap between predicted and true water. 100 % is perfect.

| Set | IoU | F1 | Precision | Recall |
|---|---|---|---|---|
| Calibration (held-out USA chips, open river water) | **70.9 %** | 83.0 % | 86.9 % | 79.4 % |
| Validation (Florence) | 91.5 % | 95.6 % | 98.5 % | 92.8 % |
| **Test (Bangladesh, zero-shot)** | **20.6 %** | 34.1 % | 35.9 % | 32.5 % |
| Baseline: radar threshold (VV < 50), Bangladesh | 19.6 % | 32.8 % | 42.3 % | 26.8 % |
| Baseline: all dry | 0 % | 0 % | — | — |

- Per-chip water-percentage error on Bangladesh: **6.3 percentage points** (mean absolute error).
- Train and validation scores were computed at the earlier threshold of 0.2. Validation is flat across thresholds (90.8–91.5 %), so they barely change.

### 7.5 Interpreting the numbers honestly (important for the viva)

- **Where the water is open and radar-dark, the model works well:** 70.9 % IoU on unseen USA chips, and held-out sample #06 is predicted at 16.6 % water against 16.5 % truth.
- **Bangladesh is hard for everyone:** the model only slightly beats the baseline (20.6 % vs 19.6 %). We measured why. In most Bangladesh chips the pixels labelled "water" are **nearly as bright on radar as dry land**: mean VV about 95–130, against about 140 for land, while open water is about 30. Those labels mark **flooded paddy fields and vegetation**, which don't look dark on radar. A model trained on US rivers learns "dark means water", so it misses them.
- **The fix is regional training data:** South-Asian labelled chips and a longer GPU training run. The Colab prompt for this is in `docs/DEFENSE_PLAYBOOK.md`.
- **Disclosure: threshold selection.** The first threshold was chosen on Florence. Florence is 23 % water, so every threshold scored about the same there, and the sweep picked 0.2, which over-predicted water on Bangladesh (test IoU 22.5 % vs a baseline of 28.5 %). We then re-chose **both** the model's and the baseline's thresholds on held-out training-region chips, which are about 5.6 % water like real deployments. That happened after the first test result was seen, and we say so openly; both results are stored in the metrics file.
- **History:** the Stage-3 model scored 0.7 % IoU because it was trained on one region only. A first v2 run scored 25 % because saturated radar pixels (value 255) were wrongly treated as valid. Fixing both bugs gave the current model.

### 7.6 What happens when a user uploads an image (`/analyze`)

1. The image is decoded in the browser and resized (longest side 512 px, dimensions a multiple of 8).
2. The system detects the image type:
   - **SAR composite** (R = VV, G = VH, B ≈ 0) or **grey VV-only** radar → the LightUNet model runs (with 4 flips averaged).
   - **Optical photo** (e.g. phone or Google Maps) → a **labelled heuristic**: a visible-band water index plus an automatic Otsu threshold. This is clearly marked as not the AI model.
3. Output: water %, overlay, confidence, uncertainty, an out-of-distribution warning if the image doesn't look like training data, and a risk score using site calibration, rain and the previous extent.
4. For the 50 samples, the ground truth is shown, so pixel IoU can be checked live. Clicking a sample also fills in its region calibration and the previous-pass water %, so the risk uses the 12-day trend.

### The 50 test images (on `/analyze`)

| Range | Source | What it is |
|---|---|---|
| #01–20 | Bangladesh 2017 | Zero-shot test region: never used for training or for choosing the threshold. |
| #21–36 | Hurricane Florence, USA (2018) | **8 before/after pairs 12 days apart** where the expert-labelled water rose and the risk is WARNING after. Pairs #21→22, #23→24 and #25→26 **escalate from WATCH to WARNING within 12 days**. |
| #37–43 | Florence | **Slight risk** tiles (score 10–50). |
| #44–50 | Florence | **No risk** tiles (almost no water). |

Florence is the **validation** region: used only to stop training early, never to fit the weights. The colour tag (High ≥ 55, Slight ≥ 10, None < 10) is the risk computed from the **expert label** with the published formula (rain set to 0 because rain is not in the dataset), not from the model, so the panel can compare the model against it. Totals: 27 high, 12 slight, 11 no-risk.

Honest caveat: the expert labels change little between passes (the largest 12-day rise in the whole region is about 3–4 percentage points), so real escalations are few; we show the three that exist rather than inventing more. The model also under-detects some Florence flood water (e.g. #22: 2.9 % predicted vs 16.5 % labelled), which is the same "not radar-dark" limitation discussed below.

---

## 8. The risk formula (published, auditable)

### 8.1 Satellite (SAR) risk, from `frontend/lib/risk.ts` (identical to `backend/services/risk.py`)

```
e = clamp01((extent% − site_baseline%) / site_scale%)     # how far above normal the water is
t = clamp01((extent% − previous_extent%) / 6)             # how fast it is rising
r = clamp01(rain_mm / 150)                                # how much rain
risk = 100 × (0.60·e + 0.25·t + 0.15·r)
```

- Site baselines and scales come from each region's own history (e.g. Bangladesh baseline 9.54 %, scale 8.22 %).
- **Levels:** NORMAL < 30, WATCH 30–54, WARNING 55–74, DANGER ≥ 75.
- Both implementations are checked against a shared "golden" test file.

### 8.2 River (hydrometric) risk on `/monitor`: same structure and weights

```
e = clamp01((peak_next_7_days − seasonal_normal) / (Q5 − seasonal_normal))
t = clamp01((peak_next_7_days − today) / (0.25 × (Q5 − seasonal_normal)))
r = clamp01((rain_past_24h + rain_next_48h) / 150)
risk = 100 × (0.60·e + 0.25·t + 0.15·r)
```

- **Seasonal normal** = median flow for the same calendar window (±10 days) in previous years.
- **Q2 (≈ 2-year flood flow)** = median of annual maximum flows. **Q5 (≈ 5-year)** = 80th percentile. These are estimated from about 6 years of GloFAS reanalysis, an approximation of standard return-period analysis.
- **Flood headroom** = today's flow as a % of Q2. For example, "Sukkur at 12 % of its 2-year flood flow".

### 8.3 Storm simulator

- Rain adds extent at 0.06 % per mm, capped at 95 %. Drainage removes water each hour. The risk formula is re-evaluated every simulated hour.
- The river-gauge drawing uses an **illustrative** stage curve (`1.2 + 6.3·√(extent/100)` metres). It's labelled illustrative because radar measures **extent, not height**.

---

## 9. Live monitoring details

- **Refresh:** the page re-fetches every 10 minutes and shows a ticking clock, "updated N s ago" and a countdown.
- **Insights are generated automatically** from live data:
  - which river is highest relative to its normal;
  - which is closest to flood level;
  - the biggest 24-hour change;
  - rain in the next 48 hours;
  - the 7-day GloFAS outlook;
  - a seasonal context line.
- **"What this means" box** for the selected station: flow, trend, normality, outlook, how many times today's flow is needed to reach the 2-year flood level, rain, and a **recommended action**.
- **Replays:**
  - 2022 Pakistan mega-flood (25 Aug 2022): Kotri reaches DANGER;
  - 2010 Indus flood (5 Aug 2010);
  - 2014 Jhelum–Chenab flood (6 Sep 2014).
  In replays, the "future" days are reanalysis, not a forecast, and the page says so.
- **Why risk is low right now (December):** it's the dry season, so low flows are normal. Risk rises with spring snowmelt and the monsoon from late June.

---

## 10. Alerts, language and accessibility

- **Bilingual:** English + Urdu alerts. The Urdu UI is right-to-left. Voice alerts use the browser's speech engine (Web Speech API).
- **Bulletin:** one A4 page with the station, risk level, chart and **recommended actions per level** in English and Urdu, ready for district control rooms.
- **Alerts are preview-only** in this deployment. Real WhatsApp/SMS sending is implemented in the local backend (`backend/services/alert_dispatch.py`, `notifier.py`) but disabled publicly to avoid spam and costs.
- Works on phones (tested at 375 px width), respects "reduce motion" settings, and the animated logo stops for those users.

---

## 11. How we differ from existing systems

| | FFD / PMD | GloFAS | Google Flood Hub | Copernicus EMS / UNOSAT | **Smart River Eye** |
|---|---|---|---|---|---|
| Sees through cloud / at night | partial | no | no | yes | **yes (SAR)** |
| Live river discharge | yes | yes | yes | no | **yes** |
| Available before a disaster | yes | yes | yes | no (activated after) | **yes** |
| Urdu alerts and guidance | partial | no | no | no | **yes** |
| Upload your own image | no | no | no | no | **yes** |
| Explainable risk score | partial | yes | partial | partial | **yes (published weights)** |
| Printable NGO bulletin | yes | no | no | partial | **yes** |
| Free | yes | yes | yes | yes | **yes** |

**Key message:** *we build on these systems, not against them.* Our live discharge comes from GloFAS itself. We add the last mile: radar AI, one explainable score, Urdu action messages and NGO tools.

---

## 12. Limitations and future work (say these confidently)

1. **Zero-shot accuracy on Bangladesh is low** (20.6 % IoU) because flooded vegetation isn't radar-dark. Future work: South-Asian training chips, GPU training at full resolution, and adding terrain (DEM) and land-cover inputs.
2. **No labelled Pakistani SAR chips** exist in ETCI, so Bangladesh is used as the closest monsoon-floodplain proxy.
3. **Radar measures extent, not depth.** Height insight comes from discharge, and the simulator stage curve is illustrative.
4. **Return periods come from about 6 years** of reanalysis, which is approximate. Official thresholds from FFD/PMD would be better.
5. **The LSTM forecaster was evaluated on few sequences** (14 and 12), because few dated revisits exist.
6. **Alerts are preview-only.** Production use needs agreements with NDMA/PDMAs and a messaging provider.
7. **GloFAS cells are about 5 km,** so small streams and urban flash floods aren't captured.

---

## 13. Six-minute demo script

Present from **https://smart-river-eye.vercel.app** in Chrome, full screen. Keep a phone hotspot as backup.

1. **Home (40 s):** "This is the Indus basin right now: real satellite imagery, and each dot is a live river station." Point at the LIVE chip. Scroll to the feature cards, mention the labels, and invite the panel to scan the QR code.
2. **/monitor (90 s):** read the Live insights card. Show the station cards and the "What this means" box. Switch to **Replay: 2022 Pakistan mega-flood**: Kotri turns DANGER. Click **Generate official flood bulletin**.
3. **/analyze (75 s):** click sample **#06** (near-perfect). Run the live benchmark and read the amber honesty note.
4. **/simulate (60 s):** tick "Speak new alerts aloud", choose Cloudburst, and run. Thresholds trip and the voice alert plays. Play the Urdu voice.
5. **Assistant (30 s):** ask "Why CNN and not RNN?" and "Indus risk now".
6. **/evidence (30 s):** model card, honest verdict, limitations.

---

## 14. Viva and invigilator questions with model answers

**Q1. What problem does your project solve?**
The last-mile gap in flood warning. Forecasts exist, but NGOs and communities get them late, in English and in technical form. We turn satellite and river data into one clear risk score with Urdu action messages.

**Q2. Who are the users?**
NGOs and relief workers, district authorities and PDMAs, and communities, through Urdu alerts and the assistant.

**Q3. Why satellite radar (SAR) instead of normal satellite photos?**
Radar sends its own microwave signal, so it sees through cloud and works at night. During the monsoon, optical satellites are blind. Calm water reflects the radar signal away, so it looks dark.

**Q4. What are VV and VH?**
Two radar polarisations: vertical transmit/vertical receive, and vertical transmit/horizontal receive. Together they help separate water from land and vegetation.

**Q5. Why a CNN and not an RNN?**
Segmenting water in an image is spatial, which is what CNNs do. RNNs model sequences, and satellite passes come only every 6–12 days. So we use a U-Net CNN for space and a small LSTM for the extent time series: a hybrid.

**Q6. What is a U-Net?**
An encoder–decoder CNN. The encoder compresses the image to learn context, the decoder expands it back to full resolution, and skip connections carry fine detail across, so every pixel gets a label.

**Q7. Why so small (0.48 M parameters)?**
So it runs in any browser, even on a phone, with no GPU server. That means zero hosting cost, privacy, and it works for any number of users.

**Q8. How did you prevent overfitting?**
- Geographic splits, so no region is shared between train and test.
- Early stopping on validation.
- Augmentation: flips, rotations, noise and channel dropout.
- Dropout and weight decay.
- We report the train, validation and test scores side by side.

**Q9. And underfitting?**
A hybrid BCE + Dice loss with positive weighting stops the model collapsing to "all dry" (only 2–7 % of pixels are water). It beats the all-dry baseline and slightly beats the radar-threshold baseline.

**Q10. What is IoU? Why not accuracy?**
IoU is the overlap between predicted and true water divided by their union. Accuracy is misleading when 95 % of pixels are dry: predicting "all dry" would score 95 % accuracy but 0 % IoU.

**Q11. Your test IoU is only 20.6 %. Isn't that bad?**
It's a zero-shot test on a different country. On unseen chips from the training regions the model reaches 70.9 %. Bangladesh labels mostly mark flooded paddy and vegetation that isn't radar-dark (we measured this), so every radar-darkness method struggles; the tuned baseline scores 19.6 %. We report it honestly and the fix is regional training data. For context, ETCI 2021 competition winners reached about 0.76 IoU with large GPU ensembles.

**Q12. Did you tune on the test set?**
No. The first threshold (chosen on Florence) gave 22.5 %. Because Florence is 23 % water, its threshold sweep was flat, so we re-chose both the model's and the baseline's thresholds on held-out training-region chips. We disclose that this was done after seeing the first test result, and both results are stored.

**Q13. Why Bangladesh and not Pakistan for testing?**
ETCI has no labelled Pakistani SAR chips. Bangladesh is the closest monsoon floodplain. Pakistan is covered by live river monitoring and the 2010, 2014 and 2022 replays.

**Q14. How is the risk score calculated?**
`100 × (0.60 × extent anomaly + 0.25 × rising trend + 0.15 × rainfall)`, each part scaled 0–1. Levels: WATCH 30, WARNING 55, DANGER 75. The weights are published, so anyone can audit why it said DANGER.

**Q15. Why those weights?**
Extent or discharge anomaly is the most direct flood evidence (0.60). A rising trend gives early warning (0.25). Rain is a leading but noisy signal (0.15). They're configurable in `risk_config.json`, and calibrating them with authorities is future work.

**Q16. Where does live data come from? Is it really live?**
GloFAS v4 from Copernicus EMS, via the Open-Meteo API, plus hourly rainfall. The page refreshes every 10 minutes, and our server caches it for 15 minutes so all visitors share one copy.

**Q17. What are the 2-year and 5-year flows?**
The flows expected to be exceeded once every 2 or 5 years on average. We estimate them from annual maximum flows over about 6 years (median and 80th percentile).

**Q18. Can it measure water level or depth?**
Radar measures extent (area), not depth. Level-related insight comes from discharge compared with return-period flows. The simulator's gauge is illustrative and labelled as such.

**Q19. What happens if the internet fails during a flood?**
The AI and simulator run inside the browser once loaded, and the monitor shows the last cached reading. Bulletins can be printed in advance.

**Q20. Is user data safe?**
Uploaded images are processed on the user's own device and never uploaded. No accounts or personal data are needed.

**Q21. How is it deployed? What does it cost?**
Vercel free tier for the website plus serverless routes. Live data APIs are free. Running cost is zero.

**Q22. What is the backend and database?**
The original FastAPI + SQLAlchemy + SQLite backend (`backend/`) provides the API, alert dispatch and scheduler for local or institutional deployment. The public demo uses static data plus live APIs, so it needs no server. Reviewers can open **/system** on the live site: it links straight to `backend/main.py`, `backend/routers/`, `backend/services/risk.py`, `backend/models/tables.py` (the schema) and the ML scripts on GitHub, and shows a browsable copy of the database (`sre.db`: 5 regions, 52 scenes, 52 forecasts, alerts and deliveries) with phone numbers and keys masked. The `.db` file can be downloaded and opened in DB Browser for SQLite.

**Q23. How does the chatbot work? Does it hallucinate?**
It first answers from live data and our own metric files, then from a curated knowledge base (with Urdu safety guidance). It calls a large language model only if a key is configured, under a grounded system prompt.

**Q24. What happens if someone uploads a normal phone photo?**
The system detects that it's optical, not radar, and uses a clearly labelled heuristic water index instead of the AI model. It also warns when an image is out of distribution.

**Q25. What is test-time augmentation?**
We run the model on 4 flipped versions of the image and average the predictions. That makes results more stable, and the disagreement between them gives an uncertainty estimate.

**Q26. How are you different from Google Flood Hub?**
Flood Hub is strong at ML forecasting but closed, with limited explanation of why a warning was issued and no NGO workflow tools. We offer radar image analysis, an explainable published formula, Urdu action guidance, printable bulletins, and we're free and open.

**Q27. Can alerts actually be sent?**
The sending code exists in the backend, but the public demo is preview-only by design. Real use requires agreements with authorities and a messaging provider.

**Q28. What would you do with 6 more months?**
- Train on South-Asian labelled chips with a GPU.
- Add DEM terrain and land-cover inputs.
- Calibrate thresholds with FFD/PMD.
- Pilot with an NGO in Sindh.
- Turn on real alerts with NDMA/PDMA partners.

**Q29. What was the hardest bug?**
Saturated radar pixels (value 255) were being treated as valid data. That made the model no better than a simple threshold. Treating them as invalid in both training and the browser fixed it.

**Q30. What was each team member's role?**
*(Fill in honestly before the viva: e.g., Member A: ML training and evaluation; Member B: web app, live data and deployment. Both: design, testing and documentation.)*

---

## 15. Glossary

- **SAR (Synthetic Aperture Radar):** a satellite radar that images the ground day or night, through cloud.
- **Sentinel-1:** the European Space Agency's radar satellite mission (Copernicus programme).
- **Segmentation:** labelling every pixel (here, water or not water).
- **IoU / F1 / Precision / Recall:** overlap metrics. Precision = how many predicted water pixels are really water. Recall = how much of the real water was found.
- **Zero-shot test:** testing on a region the model never saw.
- **GloFAS:** Global Flood Awareness System (Copernicus). Global river discharge forecasts.
- **Discharge (m³/s):** volume of water flowing past a point per second.
- **Return period:** the average interval between floods of a given size (2-year, 5-year).
- **ONNX:** a portable model format. ONNX Runtime Web runs it in the browser.
- **Reanalysis:** a consistent historical reconstruction from models and observations.
- **TTA:** test-time augmentation.
- **OOD:** out-of-distribution, an input unlike the training data.

---

## 16. Key numbers cheat sheet

| Fact | Number |
|---|---|
| 2022 floods | ~33 M affected · 1,700+ deaths · ~US$30 B damage and losses |
| Model size | 482,593 parameters (0.48 M) |
| Training chips / val / test | 2,400 / 500 / 1,400 (+ 700 calibration) |
| Calibration IoU (open water) | 70.9 % |
| Bangladesh zero-shot IoU | 20.6 % (baseline 19.6 %) |
| Per-chip water % error | 6.3 points |
| Decision threshold | 0.8 |
| LSTM forecast error | RMSE ~7.0 pp (1 pass ahead), ~6.8 pp (2 passes) |
| Risk weights | extent 0.60 · trend 0.25 · rain 0.15 |
| Risk levels | WATCH 30 · WARNING 55 · DANGER 75 |
| Live refresh / server cache | 10 min / 15 min |
| Pakistani stations | 6 (Sukkur, Kotri, Attock, Nowshera, Mangla, Marala) |
| Replays | 2010, 2014, 2022 |
| Downloadable test images | 50 (20 Bangladesh zero-shot + 30 Florence; 27 high, 12 slight, 11 no-risk; 8 twelve-day pairs) |
| Hosting cost | Free (Vercel + free APIs) |

---

*Smart River Eye complements official warnings from the Flood Forecasting Division (PMD) and NDMA/PDMAs. It does not replace them.*
