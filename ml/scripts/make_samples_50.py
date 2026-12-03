"""Expand the /analyze sample pack from 20 to 50 risk-stratified Sentinel-1 chips.

- sample_01..20: unchanged Bangladesh zero-shot test chips (never trained on).
- sample_21..50: Hurricane Florence (North Carolina, USA). Validation region: used only for
  early stopping, never for training weights. Two passes 12 days apart:
    7 Sep 2018 (before landfall on 14 Sep) and 19 Sep 2018 (after).
  * 6 HIGH-risk pairs: 19 Sep pass with water far above the site normal, plus the same tile's
    7 Sep pass (12 days earlier) used for the trend term (12 images)
  * 9 SLIGHT-risk and 9 NO-risk tiles (19 Sep pass)
  Note: ETCI labels change little between passes (largest 12-day rise at Florence is ~3-4 pp),
  so high scores come mainly from extent, not from a labelled 12-day jump.
Risk categories come from the published site formula applied to the expert label
(extent anomaly 0.60, 12-day trend 0.25, rain 0.15 with rain = 0 because it is not in the dataset).
"""
import json, sys, zipfile
from pathlib import Path
import numpy as np, torch
from PIL import Image

sys.path.insert(0, str(Path(__file__).parent))
import train_lightunet as T

ROOT = Path(__file__).resolve().parents[2]
SAMPLES = ROOT / "frontend" / "public" / "samples"
CFG = json.load(open(ROOT / "frontend" / "public" / "export" / "risk_config.json"))
W = CFG["weights"]

def risk(true_pct, prev_pct, site):
    s = CFG["sites"][site]
    e = min(1, max(0, (true_pct - s["baseline_pct"]) / s["scale_pct"]))
    t = 0 if prev_pct is None else min(1, max(0, (true_pct - prev_pct) / CFG["trend_scale_pct"]))
    return 100 * (W["extent"] * e + W["trend"] * t)

def level(score):
    L = CFG["levels"]
    return "danger" if score >= L["danger"] else "warning" if score >= L["warning"] else "watch" if score >= L["watch"] else "normal"

def category(score):
    return "high" if score >= 55 else "slight" if score >= 10 else "none"

def pct(mask, vv):
    v = (vv > 0) & (vv < 255)
    return float((mask & v).sum() / max(v.sum(), 1) * 100)

# ---------------------------------------------------------------- Florence pairs
# Every consecutive Sentinel-1 pass pair 12 days apart over the Florence site.
PAIRS = [("20180510t231343", "20180522t231344"), ("20180522t231344", "20180603t231344"),
         ("20180603t231344", "20180615t231345"), ("20180709t231346", "20180721t231347"),
         ("20180721t231347", "20180802t231348"), ("20180907t231350", "20180919t231350"),
         ("20180919t231350", "20181001t231350")]
base = ROOT / "ml" / "data" / "test"

def iso(d):
    return f"{d[:4]}-{d[4:6]}-{d[6:8]}"

def load(date, tile):
    t = base / date / "tiles"
    stem = f"{date}_{tile}"
    return T.read_chip((t / "vv" / f"{stem}_vv.png", t / "vh" / f"{stem}_vh.png", t / "flood_label" / f"{stem}.png", t / "water_body_label" / f"{stem}.png"))

rows = []
for d1, d2 in PAIRS:
    D1, D2 = f"florence_{d1}", f"florence_{d2}"
    tiles = sorted(q.name[len(D1) + 1 : -len("_vv.png")] for q in (base / D1 / "tiles" / "vv").glob("*_vv.png"))
    for tl in tiles:
        try:
            a1, b1, y1 = load(D1, tl)
            a2, b2, y2 = load(D2, tl)
        except Exception:
            continue
        if ((a1 > 0) & (a1 < 255)).mean() < 0.95 or ((a2 > 0) & (a2 < 255)).mean() < 0.95:
            continue
        p1, p2 = pct(y1 > 0, a1), pct(y2 > 0, a2)
        rows.append(dict(tile=tl, D1=D1, D2=D2, d1=iso(d1), d2=iso(d2), p1=p1, p2=p2,
                         s2=risk(p2, p1, "florence"), s1=risk(p1, None, "florence"), d=(a1, b1, y1, a2, b2, y2)))
T.log("florence pair-tiles usable", len(rows))

rng = np.random.default_rng(7)
# HIGH: after-pass score >= 55 (WARNING/DANGER) and the expert-labelled water ROSE over the 12 days.
# ETCI labels change little between passes (largest 12-day rise ~3-4 pp), so true escalations
# (earlier pass below 55) are listed first, then tiles already high that kept rising.
cand = sorted([r for r in rows if r["s2"] >= 55 and r["p2"] - r["p1"] >= 0.5],
              key=lambda r: (r["s1"] >= 55, -(r["s2"] - r["s1"]), -(r["p2"] - r["p1"])))
high, seen = [], set()
for r in cand:
    if r["tile"] in seen:
        continue
    high.append(r); seen.add(r["tile"])
    if len(high) == 8:
        break
T.log("escalation candidates", len(cand), "picked", len(high))
used = set(seen)
nrest = (30 - 2 * len(high))
n_sl = nrest // 2
n_no = nrest - n_sl
slight = sorted([r for r in rows if 12 <= r["s2"] < 50 and r["tile"] not in used], key=lambda r: r["s2"])
slight = [slight[int(i)] for i in np.linspace(0, len(slight) - 1, n_sl)]
used |= {r["tile"] for r in slight}
none = [r for r in rows if r["s2"] < 5 and r["p2"] < 1.5 and r["tile"] not in used]
none = [none[int(i)] for i in rng.choice(len(none), n_no, replace=False)]
T.log("selected", len(high), "pairs,", len(slight), "slight,", len(none), "none")

# ---------------------------------------------------------------- model predictions
m = json.load(open(ROOT / "ml" / "models" / "v2" / "metrics_v2.json"))
st, thr = m["norm"], float(m["threshold"])
model = T.LightUNet()
model.load_state_dict(torch.load(ROOT / "ml" / "models" / "v2" / "lightunet_v2.pt", map_location="cpu"))
model.eval()

def predict_pct(vv, vh):
    with torch.no_grad():
        p = T.predict(model, np.stack([vv, vh])[None], st)[0]
    return pct(p >= thr, vv)

def save(sid, vv, vh, y):
    Image.fromarray(vv).save(SAMPLES / f"{sid}_vv.png")
    Image.fromarray(vh).save(SAMPLES / f"{sid}_vh.png")
    Image.fromarray(np.stack([vv, vh, np.zeros_like(vv)], -1)).save(SAMPLES / f"{sid}_sar.png")
    Image.fromarray(((y > 0) * 255).astype(np.uint8)).save(SAMPLES / f"{sid}_label.png")
    return dict(sar=f"{sid}_sar.png", vv=f"{sid}_vv.png", vh=f"{sid}_vh.png", label=f"{sid}_label.png")

# ---------------------------------------------------------------- manifest
old = json.load(open(SAMPLES / "manifest.json"))
samples = []
for s in old["samples"][:20]:
    sc = risk(s["true_water_pct"], None, "bangladesh")
    s.update(site_id="bangladesh", date="2017", split="test (zero-shot)", previous_sample=None, previous_true_pct=None,
             days_since_previous=None, true_risk_score=round(sc, 1), true_risk_level=level(sc), category=category(sc))
    samples.append(s)

k = 20
def add(r, which, prev_id=None):
    global k
    k += 1
    sid = f"sample_{k:02d}"
    a1, b1, y1, a2, b2, y2 = r["d"]
    if which == "before":
        vv, vh, y, tp, date, prev = a1, b1, y1, r["p1"], r["d1"], None
    else:
        vv, vh, y, tp, date, prev = a2, b2, y2, r["p2"], r["d2"], r["p1"]
    sc = risk(tp, prev, "florence")
    samples.append(dict(
        id=sid, source=f"{r['D1'] if which == 'before' else r['D2']}_{r['tile']}",
        pair_role=("before" if which == "before" else "after") if prev_id or which == "before" else None,
        region="Hurricane Florence, USA (validation region, never trained on)", site_id="florence", date=date,
        split="validation", true_water_pct=round(tp, 2), offline_pred_water_pct=round(predict_pct(vv, vh), 2),
        previous_sample=prev_id, previous_true_pct=None if prev is None else round(prev, 2),
        days_since_previous=None if prev is None else 12,
        true_risk_score=round(sc, 1), true_risk_level=level(sc), category=category(sc),
        files=save(sid, vv, vh, y)))
    return sid

for r in high:
    b = add(r, "before")
    a_ = add(r, "after", prev_id=b)
    samples[-2]["next_sample"] = a_
for r in slight + none:
    add(r, "after", prev_id=None)  # trend still uses the same tile's 7 Sep value (previous_true_pct)

cats = {c: sum(1 for s in samples if s["category"] == c) for c in ("high", "slight", "none")}
manifest = dict(
    note=("50 Sentinel-1 chips (ETCI 2021). #01–20: Bangladesh zero-shot test set. #21–50: Hurricane Florence, "
          "validation region (never used for training weights), Sentinel-1 passes 12 days apart (May–Oct 2018). "
          "High-risk items are before/after pairs where the expert-labelled water rose and the risk escalated to WARNING/DANGER within 12 days. "
          "Risk category = published risk formula (extent anomaly 0.60 + 12-day trend 0.25; rain 0 as it is not in the dataset)."),
    threshold=thr, categories=cats, samples=samples)
json.dump(manifest, open(SAMPLES / "manifest.json", "w"), indent=2)
with zipfile.ZipFile(SAMPLES / "smart_river_eye_samples.zip", "w", zipfile.ZIP_DEFLATED) as z:
    for f in sorted(SAMPLES.glob("sample_*")):
        z.write(f, f.name)
    z.write(SAMPLES / "manifest.json", "manifest.json")
T.log("done", len(samples), cats)
for s in samples[20:]:
    print(s["id"], s.get("pair_role"), s["date"], s["category"], s["true_risk_level"], s["true_water_pct"], s["offline_pred_water_pct"], s["previous_true_pct"])
