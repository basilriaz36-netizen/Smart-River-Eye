"""Generate a complete FAKE sre_export that obeys docs/00_Plan_and_Integration_Contract.md.

    python scripts/make_mock_export.py                # -> backend/data/export
    python scripts/make_mock_export.py --out sre_export --size 384

Everything here is synthetic. read_log.json carries "mock": true so the UI can
show a MOCK DATA badge. Water percentages are measured from the generated masks,
so the JSON always agrees with the pixels. Output is deterministic (seeded).
"""

from __future__ import annotations

import argparse
import json
import math
import shutil
from datetime import datetime, timedelta, timezone
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]

# site_id, name, country, bounds (W,S,E,N), first pass (UTC), n_scenes, split, peak index
SITES = [
    ("bangladesh", "Bangladesh (Sylhet basin)", "Bangladesh", [90.54, 23.54, 93.74, 27.01], "2017-03-14T11:56:09", 3, "test", 1),
    ("florence", "Hurricane Florence, North Carolina", "United States", [-79.50, 33.80, -77.00, 35.60], "2018-08-20T23:10:05", 10, "val", 3),
    ("nebraska", "Nebraska / Missouri River", "United States", [-98.50, 40.60, -95.30, 42.50], "2019-02-03T00:21:12", 11, "train", 4),
    ("northal", "North Alabama", "United States", [-88.31, 33.73, -85.19, 35.67], "2019-01-07T23:46:51", 15, "train", 6),
    ("redrivernorth", "Red River of the North", "United States", [-97.60, 46.50, -96.40, 49.00], "2019-02-22T00:12:40", 13, "test", 5),
]


def scene_id_for(site_id: str, t: datetime) -> str:
    return f"{site_id}_{t.strftime('%Y%m%d')}t{t.strftime('%H%M%S')}"


def flood_factor(i: int, n: int, peak: int) -> float:
    sigma = max(1.2, n / 4)
    return math.exp(-(((i - peak) / sigma) ** 2))


def draw_scene(rng: np.random.Generator, size: int, site_seed: int, f: float, i: int):
    """Return (preview RGB uint8, mask uint8, label uint8, valid bool)."""
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    srng = np.random.default_rng(site_seed)  # geometry fixed per site
    amp1, amp2 = srng.uniform(0.08, 0.16) * size, srng.uniform(0.03, 0.06) * size
    lam1, lam2 = srng.uniform(0.7, 1.1) * size, srng.uniform(0.25, 0.4) * size
    ph1, ph2 = srng.uniform(0, 2 * np.pi, 2)
    cx = size * srng.uniform(0.4, 0.6)
    center = cx + amp1 * np.sin(2 * np.pi * yy / lam1 + ph1) + amp2 * np.sin(2 * np.pi * yy / lam2 + ph2)
    dist = np.abs(xx - center)

    half_width = size * (0.018 + 0.05 * f) + rng.normal(0, size * 0.002)
    water = dist < half_width
    # floodplain pools that appear as the flood factor rises
    blobs = srng.uniform(0, 1, (6, 3))
    for bx, by, br in blobs:
        r = size * (0.02 + 0.09 * br) * f
        if r < 1:
            continue
        px = cx + (bx - 0.5) * size * 0.6
        py = by * size
        water |= ((xx - px) ** 2 + ((yy - py) * 1.4) ** 2) < r**2

    # label: same physics, slightly different edge (annotator vs model)
    label = dist < half_width * rng.uniform(0.92, 1.08)
    for bx, by, br in blobs:
        r = size * (0.02 + 0.09 * br) * f * rng.uniform(0.85, 1.1)
        if r < 1:
            continue
        px = cx + (bx - 0.5) * size * 0.6
        py = by * size
        label |= ((xx - px) ** 2 + ((yy - py) * 1.4) ** 2) < r**2
    # model false positives / negatives: speckle
    flip = rng.random((size, size)) < 0.002
    water ^= flip

    # invalid swath edge on some passes (no-data wedge)
    valid = np.ones((size, size), bool)
    if i % 4 == 3:
        valid &= xx + 0.35 * yy < size * 1.15

    # SAR-like amplitude: speckled land, dark water
    land = 0.45 + 0.12 * np.sin(xx / 17.0) * np.cos(yy / 23.0)
    speckle = rng.gamma(4.0, 0.25, (size, size))
    vv = np.where(water, 0.08, land) * speckle
    vh = np.where(water, 0.05, land * 0.6) * rng.gamma(4.0, 0.25, (size, size))
    rgb = np.stack([vv, vh, np.clip(vv - vh + 0.25, 0, None)], -1)
    rgb = np.clip(rgb / 1.1 * 255, 0, 255).astype(np.uint8)
    rgb[~valid] = 0

    mask = np.where(water & valid, 255, 0).astype(np.uint8)
    lab = np.where(label & valid, 255, 0).astype(np.uint8)
    return rgb, mask, lab, valid


def pct(mask: np.ndarray, valid: np.ndarray) -> float:
    v = int(valid.sum())
    return 0.0 if v == 0 else float((mask[valid] > 0).sum()) * 100.0 / v


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", default=str(ROOT / "backend" / "data" / "export"))
    ap.add_argument("--size", type=int, default=384)
    ap.add_argument("--seed", type=int, default=7)
    args = ap.parse_args()

    out = Path(args.out).resolve()
    if out.exists():
        shutil.rmtree(out)
    (out / "scenes").mkdir(parents=True)
    rng = np.random.default_rng(args.seed)

    sites_json, scenes_json, forecasts_json = [], [], []
    site_risk: dict[str, dict] = {}
    per_site_metrics: dict[str, dict] = {}

    for s_idx, (sid, name, country, b, first, n, split, peak) in enumerate(SITES):
        t0 = datetime.fromisoformat(first).replace(tzinfo=timezone.utc)
        site_scenes = []
        for i in range(n):
            t = t0 + timedelta(days=12 * i, seconds=int(rng.integers(-40, 40)))
            scid = scene_id_for(sid, t)
            f = flood_factor(i, n, peak)
            rgb, mask, lab, valid = draw_scene(rng, args.size, 1000 + s_idx, f, i)
            d = out / "scenes" / sid / scid
            d.mkdir(parents=True)
            Image.fromarray(rgb, "RGB").save(d / "preview.webp", "WEBP", quality=80)
            Image.fromarray(mask, "L").save(d / "mask.png", optimize=True)
            Image.fromarray(lab, "L").save(d / "label.png", optimize=True)
            rel = f"scenes/{sid}/{scid}"
            rec = {
                "scene_id": scid,
                "site_id": sid,
                "index": i,
                "acquired_at": t.strftime("%Y-%m-%dT%H:%M:%SZ"),
                "split": split,
                "width": args.size,
                "height": args.size,
                "water_pct": round(pct(mask, valid), 4),
                "label_water_pct": round(pct(lab, valid), 4),
                "valid_pct": round(float(valid.mean()) * 100, 4),
                "rain_mm_7d": round(max(0.0, 12 + 130 * f + rng.normal(0, 8)), 1),
                "preview": f"{rel}/preview.webp",
                "mask": f"{rel}/mask.png",
                "label": f"{rel}/label.png",
            }
            site_scenes.append(rec)
        scenes_json.extend(site_scenes)

        w = [r["water_pct"] for r in site_scenes]
        base = min(w)
        site_risk[sid] = {"baseline_pct": round(base, 4), "scale_pct": round(max(8.0, (max(w) - base) * 1.1), 4)}
        lat, lon = (b[1] + b[3]) / 2, (b[0] + b[2]) / 2
        sites_json.append({"site_id": sid, "name": name, "country": country, "bounds": b,
                           "centroid": [round(lat, 4), round(lon, 4)], "n_scenes": n})
        for k, r in enumerate(site_scenes):
            prev = site_scenes[k - 1]["water_pct"] if k else r["water_pct"]
            delta = r["water_pct"] - prev
            pred = max(0.0, r["water_pct"] + 0.5 * delta)
            spread = 1.5 + 0.4 * abs(delta)
            forecasts_json.append({"site_id": sid, "after_scene_id": r["scene_id"], "horizon_days": 12,
                                   "pred_pct": round(pred, 4), "lower_pct": round(max(0.0, pred - spread), 4),
                                   "upper_pct": round(min(100.0, pred + spread), 4), "method": "mock_damped_trend"})
        per_site_metrics[sid] = {"iou": round(float(rng.uniform(0.62, 0.78)), 4), "f1": round(float(rng.uniform(0.75, 0.87)), 4)}

    risk_config = {
        "version": "0.1",
        "weights": {"extent": 0.6, "trend": 0.25, "rain": 0.15},
        "trend_scale_pct": 6.0,
        "rain_scale_mm": 150.0,
        "levels": {"watch": 30.0, "warning": 55.0, "danger": 75.0},
        "sites": site_risk,
        "storm": {"gain_pct_per_mm": 0.06, "cap_pct": 95.0, "base_rain_mm": 0.0},
    }
    def _scores(iou: float, prec: float, rec: float) -> dict:
        f1 = 2 * prec * rec / (prec + rec) if prec + rec > 0 else 0.0
        return {"iou": round(iou, 4), "f1": round(f1, 4), "precision": round(prec, 4), "recall": round(rec, 4)}

    n_by_site = {s["site_id"]: s["n_scenes"] for s in sites_json}
    # contract v0.2: metrics.protocols / metrics.limitations (MOCK values)
    protocols = {
        "same_river_later_dates": {
            "label": "Same river, later dates (deployed model)",
            "question": "Trained on early passes of a river; how well does it read later passes of the same river?",
            "sites": ["northal", "nebraska"],
            "n_scenes": n_by_site["northal"] + n_by_site["nebraska"],
            "model": _scores(0.7412, 0.8630, 0.8395),
            "baselines": {"always_dry": _scores(0.0, 0.0, 0.0) | {"precision": None},
                          "dark_pixel_rule": _scores(0.4630, 0.5512, 0.7425)},
        },
        "unseen_us_river": {
            "label": "Unseen US river",
            "question": "A river the model never saw in training (Red River of the North).",
            "sites": ["redrivernorth"],
            "n_scenes": n_by_site["redrivernorth"],
            "model": _scores(0.6824, 0.8105, 0.8122),
            "baselines": {"always_dry": _scores(0.0, 0.0, 0.0) | {"precision": None},
                          "dark_pixel_rule": _scores(0.4108, 0.4980, 0.7012)},
        },
        "south_asia_transfer": {
            "label": "South Asia transfer",
            "question": "Trained on US rivers only; how well does it transfer to Bangladesh?",
            "sites": ["bangladesh"],
            "n_scenes": n_by_site["bangladesh"],
            "model": _scores(0.5931, 0.7420, 0.7473),
            "baselines": {"always_dry": _scores(0.0, 0.0, 0.0) | {"precision": None},
                          "dark_pixel_rule": _scores(0.3815, 0.4433, 0.7321)},
        },
    }
    limitations = [
        "Only five flood regions (2017-2019) were available; results may not hold for other rivers or seasons.",
        "There is no live satellite feed. 'Live' is a time-compressed replay of archived passes.",
        "We measure water extent (% of valid land area), not river depth or level in metres.",
        "Radar misses water under dense trees and in built-up areas, and wind-roughened water can look like land.",
        "The next-pass forecast uses only a few past passes, so its interval is wide.",
        "Rainfall is a 7-day archive total for context, not a weather forecast.",
        "Storm scenarios are illustrative what-if calculations, not hydrological simulations.",
    ]
    metrics = {"model": "flood_unet (MOCK METRICS)", "threshold": 0.5,
               "overall": {"iou": 0.7012, "f1": 0.8243, "precision": 0.8411, "recall": 0.8082},
               "per_site": per_site_metrics,
               "protocols": protocols,
               "limitations": limitations}
    # contract v0.2: read_log.per_site (expected passes vs passes read successfully)
    per_site_read = {}
    for s in sites_json:
        expected = s["n_scenes"] + (1 if s["site_id"] == "florence" else 0)
        per_site_read[s["site_id"]] = {
            "expected": expected,
            "read": s["n_scenes"],
            "failed": expected - s["n_scenes"],
            "notes": ["1 pass skipped: corrupted tile archive (mock)"] if expected > s["n_scenes"] else [],
        }
    read_log = {"contract_version": "0.2", "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                "generator": "scripts/make_mock_export.py", "mock": True,
                "source": "SYNTHETIC — procedural images, not Sentinel-1",
                "per_site": per_site_read,
                "notes": ["All values are fake and exist only to build the app before the Colab export arrives.",
                          f"seed={args.seed} size={args.size}"]}

    for fname, obj in [("sites.json", sites_json), ("scenes.json", scenes_json), ("forecasts.json", forecasts_json),
                       ("risk_config.json", risk_config), ("metrics.json", metrics), ("read_log.json", read_log)]:
        (out / fname).write_text(json.dumps(obj, indent=2), encoding="utf-8")

    print(f"Mock export written to {out}")
    for s in sites_json:
        ws = [r["water_pct"] for r in scenes_json if r["site_id"] == s["site_id"]]
        print(f"  {s['site_id']:<14} {s['n_scenes']:>2} scenes  water% {min(ws):5.2f} .. {max(ws):5.2f}")
    print(f"  total scenes: {len(scenes_json)}, forecasts: {len(forecasts_json)}")


if __name__ == "__main__":
    main()
