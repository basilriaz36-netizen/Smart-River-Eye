"""Replay the demonstration holdout through segmentation, extent, and forecast.

Appends an evaluation chapter to docs/results.md. Does not train on the holdout.
"""

from __future__ import annotations

import json
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np
import torch

sys.path.insert(0, str(Path(__file__).resolve().parent))

from evaluate import scores  # noqa: E402
from extent_index import flood_extent_percentage  # noqa: E402
from lstm_model import ExtentLSTM  # noqa: E402
from model import UNet  # noqa: E402
from preprocessing import load_stats, prepare_arrays  # noqa: E402
from train_lstm import day_sin  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
WINDOW = 4


def main() -> None:
    splits = json.loads((ROOT / "ml" / "data" / "splits.json").read_text(encoding="utf-8"))
    seg_ckpt = torch.load(ROOT / "ml" / "models" / "flood_unet.pt", map_location="cpu", weights_only=False)
    stats = load_stats(ROOT / "ml" / "data" / "norm_stats.json")
    segmenter = UNet(in_channels=2, base=seg_ckpt["base_channels"])
    segmenter.load_state_dict(seg_ckpt["state_dict"])
    segmenter.eval()

    holdout = splits["chips"]["demo_holdout"]
    by_acq: dict[str, list[dict]] = defaultdict(list)
    for record in holdout:
        by_acq[record["acquisition"]].append(record)

    ious = []
    f1s = []
    series = []
    for acquisition, chips in sorted(by_acq.items(), key=lambda item: item[0]):
        sample = chips[:8]
        extents = []
        for record in sample:
            pair = {
                "vv": str(ROOT / record["vv"]),
                "vh": str(ROOT / record["vh"]),
                "mask": str(ROOT / record["mask"]),
            }
            image, mask, valid = prepare_arrays(
                pair, stats, seg_ckpt["size"], seg_ckpt["flood_values"], seg_ckpt["nodata_values"]
            )
            with torch.no_grad():
                prob = torch.sigmoid(segmenter(torch.from_numpy(image).unsqueeze(0))).squeeze().numpy()
            iou, f1 = scores(prob, mask, valid)
            ious.append(iou)
            f1s.append(f1)
            extents.append(flood_extent_percentage(prob, valid))
        series.append(
            {
                "acquisition": acquisition,
                "timestamp": chips[0]["timestamp"],
                "extent": float(np.mean(extents)),
            }
        )

    forecast_rmse = None
    false_alarm_model = None
    false_alarm_naive = None
    lstm_path = ROOT / "ml" / "models" / "extent_lstm.pt"
    if lstm_path.exists() and len(series) > WINDOW:
        ckpt = torch.load(lstm_path, map_location="cpu", weights_only=False)
        lstm = ExtentLSTM()
        lstm.load_state_dict(ckpt["state_dict"])
        lstm.eval()
        sq_err = []
        model_alarms = []
        naive_alarms = []
        threshold = 5.0
        for index in range(WINDOW, len(series)):
            window_rows = []
            for point in series[index - WINDOW : index]:
                window_rows.append([point["extent"] / 100.0, 0.0, 0.0, day_sin(point["timestamp"] or "")])
            x = torch.tensor(np.asarray(window_rows, dtype=np.float32)).unsqueeze(0)
            with torch.no_grad():
                pred = float(lstm(x).item()) * 100.0
            actual = series[index]["extent"]
            sq_err.append((pred - actual) ** 2)
            previous = series[index - 1]["extent"]
            naive_alarms.append(previous >= threshold and actual < threshold)
            model_alarms.append(pred >= threshold and actual < threshold)
        forecast_rmse = float(np.sqrt(np.mean(sq_err))) if sq_err else None
        false_alarm_model = float(np.mean(model_alarms)) if model_alarms else None
        false_alarm_naive = float(np.mean(naive_alarms)) if naive_alarms else None

    chapter = [
        "",
        "## Backtest on DEMO_HOLDOUT",
        "",
        "The holdout event was excluded from segmentation training and from LSTM training.",
        "Each acquisition contributes up to 8 chips. Segmentation scores are the mean over those chips.",
        "The naive baseline raises an alarm when the previous extent is at least 5%.",
        "The model baseline raises an alarm when the one-step forecast is at least 5%.",
        "A false alarm is an alarm on a step whose actual extent stays under 5%.",
        "",
        f"- Holdout event: `{splits['demo_holdout_event']}`",
        f"- Segmentation IoU (flood class): **{float(np.mean(ious)):.4f}** over {len(ious)} chips",
        f"- Segmentation F1 (flood class): **{float(np.mean(f1s)):.4f}**",
        f"- Forecast RMSE (extent percentage, horizon 1): **{forecast_rmse}**",
        f"- False-alarm rate, forecast rule: **{false_alarm_model}**",
        f"- False-alarm rate, naive previous-extent rule: **{false_alarm_naive}**",
        "",
    ]
    results = ROOT / "docs" / "results.md"
    existing = results.read_text(encoding="utf-8")
    marker = "## Backtest on DEMO_HOLDOUT"
    if marker in existing:
        existing = existing.split(marker)[0].rstrip() + "\n"
    results.write_text(existing + "\n".join(chapter), encoding="utf-8")
    print("appended backtest to docs/results.md")


if __name__ == "__main__":
    main()
