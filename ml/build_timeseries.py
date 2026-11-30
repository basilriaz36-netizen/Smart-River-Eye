"""Build per-event extent sequences and attach Open-Meteo rainfall.

Which sequence is legal depends on docs/data-contract.md:

- HAS_REAL_TEMPORAL_SEQUENCES = true: each geographic event contributes its own
  chronological extent series. That is a real repeated view of one footprint.
- HAS_REAL_TEMPORAL_SEQUENCES = false: events are single snapshots. They are
  ordered by date into one constructed series so the LSTM loop can be demonstrated.
  That series is not a hydrograph.
"""

from __future__ import annotations

import json
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np
import torch

sys.path.insert(0, str(Path(__file__).resolve().parent))

from extent_index import flood_extent_percentage  # noqa: E402
from model import UNet  # noqa: E402
from preprocessing import load_stats, prepare_arrays, read_mask  # noqa: E402
from rainfall_client import historical_daily  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]


def contract_flag() -> bool:
    text = (ROOT / "docs" / "data-contract.md").read_text(encoding="utf-8")
    for line in text.splitlines():
        if line.startswith("HAS_REAL_TEMPORAL_SEQUENCES"):
            return "true" in line.lower()
    raise SystemExit("data-contract.md has no HAS_REAL_TEMPORAL_SEQUENCES line. Re-run the audit.")


def centroid(bbox: list[float] | None) -> tuple[float, float]:
    if not bbox:
        return 25.275, 92.14
    west, south, east, north = bbox
    return (south + north) / 2.0, (west + east) / 2.0


def extent_for_chip(model, stats, ckpt, record) -> float:
    pair = {
        "vv": str(ROOT / record["vv"]),
        "vh": str(ROOT / record["vh"]),
        "mask": str(ROOT / record["mask"]),
    }
    image, _mask, valid = prepare_arrays(pair, stats, ckpt["size"], ckpt["flood_values"], ckpt["nodata_values"])
    with torch.no_grad():
        prob = torch.sigmoid(model(torch.from_numpy(image).unsqueeze(0))).squeeze().numpy()
    return flood_extent_percentage(prob, valid)


def label_extent(record) -> float:
    mask = read_mask(str(ROOT / record["mask"]))
    return flood_extent_percentage(mask > 0)


def main() -> None:
    real_sequences = contract_flag()
    splits = json.loads((ROOT / "ml" / "data" / "splits.json").read_text(encoding="utf-8"))
    ckpt = torch.load(ROOT / "ml" / "models" / "flood_unet.pt", map_location="cpu", weights_only=False)
    stats = load_stats(ROOT / "ml" / "data" / "norm_stats.json")
    model = UNet(in_channels=2, base=ckpt["base_channels"])
    model.load_state_dict(ckpt["state_dict"])
    model.eval()

    # Forecasting is fit on train + validation events. The holdout is reserved.
    source_splits = ["train", "validation"]
    if not real_sequences:
        source_splits = ["train", "validation", "test"]

    grouped: dict[str, dict[str, list[dict]]] = defaultdict(lambda: defaultdict(list))
    for split in source_splits:
        for record in splits["chips"][split]:
            grouped[record["event"]][record["acquisition"]].append(record)

    sequences = []
    for event, acquisitions in grouped.items():
        points = []
        for acquisition, chips in sorted(acquisitions.items(), key=lambda item: item[0]):
            # Cap inference cost: score up to 12 chips and average.
            sample = chips[:12]
            predicted = [extent_for_chip(model, stats, ckpt, chip) for chip in sample]
            labeled = [label_extent(chip) for chip in sample]
            stamp = chips[0]["timestamp"] or acquisition
            points.append(
                {
                    "acquisition": acquisition,
                    "timestamp": stamp,
                    "extent_predicted": float(np.mean(predicted)),
                    "extent_label": float(np.mean(labeled)),
                    "bbox": chips[0]["bbox"],
                }
            )
        points.sort(key=lambda item: item["timestamp"])
        if real_sequences and len(points) < 3:
            continue
        lat, lon = centroid(points[0]["bbox"])
        if points[0]["timestamp"] and len(points[-1]["timestamp"]) >= 10:
            try:
                rain_rows = historical_daily(lat, lon, points[0]["timestamp"][:10], points[-1]["timestamp"][:10])
            except Exception as exc:  # network or archive gap
                print(f"rainfall lookup failed for {event}: {exc}")
                rain_rows = []
        else:
            rain_rows = []
        rain_by_day = {row["date"]: row["precipitation_mm"] or 0.0 for row in rain_rows}
        for point in points:
            day = point["timestamp"][:10]
            point["precip_mm"] = rain_by_day.get(day, 0.0)
            point["lat"] = lat
            point["lon"] = lon
        sequences.append({"event": event, "real_temporal": real_sequences, "points": points})

    if not real_sequences:
        # One constructed series: single-timestamp events ordered by date.
        flat = []
        for sequence in sequences:
            flat.extend(sequence["points"])
        flat.sort(key=lambda item: item["timestamp"])
        sequences = [
            {
                "event": "constructed_cross_event",
                "real_temporal": False,
                "points": flat,
                "warning": (
                    "Constructed sequence of single-timestamp events ordered by date. "
                    "Not a continuous hydrograph."
                ),
            }
        ]

    payload = {
        "branch": "real_temporal" if real_sequences else "constructed",
        "reason": (
            "HAS_REAL_TEMPORAL_SEQUENCES = true in docs/data-contract.md, so each event keeps its own dated sequence."
            if real_sequences
            else "HAS_REAL_TEMPORAL_SEQUENCES = false in docs/data-contract.md, so the LSTM is trained on a constructed cross-event sequence."
        ),
        "sequences": sequences,
    }
    destination = ROOT / "ml" / "data" / "timeseries.json"
    destination.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    print(f"wrote {destination} branch={payload['branch']} sequences={len(sequences)}")


if __name__ == "__main__":
    main()
