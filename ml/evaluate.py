"""IoU and F1 for the flood class, plus predicted-versus-truth plates."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import torch

sys.path.insert(0, str(Path(__file__).resolve().parent))

from model import UNet  # noqa: E402
from preprocessing import load_stats, prepare_arrays, read_band  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]


def scores(pred: np.ndarray, target: np.ndarray, valid: np.ndarray) -> tuple[float, float]:
    pred_b = (pred >= 0.5) & (valid > 0.5)
    truth_b = (target > 0.5) & (valid > 0.5)
    tp = np.logical_and(pred_b, truth_b).sum()
    fp = np.logical_and(pred_b, ~truth_b).sum()
    fn = np.logical_and(~pred_b, truth_b).sum()
    iou = float(tp / max(tp + fp + fn, 1))
    precision = tp / max(tp + fp, 1)
    recall = tp / max(tp + fn, 1)
    f1 = float(2 * precision * recall / max(precision + recall, 1e-8))
    return iou, f1


def main() -> None:
    ckpt_path = ROOT / "ml" / "models" / "flood_unet.pt"
    ckpt = torch.load(ckpt_path, map_location="cpu", weights_only=False)
    stats = load_stats(ROOT / "ml" / "data" / "norm_stats.json")
    splits = json.loads((ROOT / "ml" / "data" / "splits.json").read_text(encoding="utf-8"))
    model = UNet(in_channels=2, base=ckpt["base_channels"])
    model.load_state_dict(ckpt["state_dict"])
    model.eval()
    size = ckpt["size"]
    records = splits["chips"]["test"][:120]
    ious = []
    f1s = []
    plates = []
    for record in records:
        pair = {
            "vv": str(ROOT / record["vv"]),
            "vh": str(ROOT / record["vh"]),
            "mask": str(ROOT / record["mask"]),
        }
        image, mask, valid = prepare_arrays(pair, stats, size, ckpt["flood_values"], ckpt["nodata_values"])
        with torch.no_grad():
            prob = torch.sigmoid(model(torch.from_numpy(image).unsqueeze(0))).squeeze().numpy()
        iou, f1 = scores(prob, mask, valid)
        ious.append(iou)
        f1s.append(f1)
        if len(plates) < 4:
            plates.append((read_band(pair["vv"]), read_band(pair["vh"]), mask, prob, record["acquisition"]))

    metrics = {
        "split": "test",
        "chips": len(records),
        "iou_flood": float(np.mean(ious) if ious else 0.0),
        "f1_flood": float(np.mean(f1s) if f1s else 0.0),
    }
    out = ROOT / "ml" / "models" / "metrics.json"
    out.write_text(json.dumps(metrics, indent=2), encoding="utf-8")
    print(json.dumps(metrics, indent=2))

    plot_dir = ROOT / "ml" / "models" / "eval_plots"
    plot_dir.mkdir(parents=True, exist_ok=True)
    if plates:
        fig, axes = plt.subplots(len(plates), 4, figsize=(12, 3 * len(plates)))
        if len(plates) == 1:
            axes = np.array([axes])
        for row, (vv, vh, mask, prob, title) in enumerate(plates):
            axes[row, 0].imshow(vv, cmap="gray")
            axes[row, 1].imshow(vh, cmap="gray")
            axes[row, 2].imshow(mask, cmap="Blues", vmin=0, vmax=1)
            axes[row, 3].imshow(prob, cmap="inferno", vmin=0, vmax=1)
            axes[row, 0].set_ylabel(title[:22], fontsize=8)
            for col, name in enumerate(["VV", "VH", "Ground truth", "Prediction"]):
                axes[row, col].set_title(name if row == 0 else "", fontsize=9)
                axes[row, col].set_xticks([])
                axes[row, col].set_yticks([])
        fig.tight_layout()
        fig.savefig(plot_dir / "pred_vs_truth.png", dpi=120)
        plt.close(fig)
        print(f"wrote {plot_dir / 'pred_vs_truth.png'}")

    write_segmentation_section(metrics)


def write_segmentation_section(metrics: dict) -> None:
    """Record this run next to published Sen1Floods11 figures. Does not invent a score."""
    path = ROOT / "docs" / "results.md"
    existing = path.read_text(encoding="utf-8") if path.exists() else ""
    rest = ""
    for marker in ("## Forecasting", "## Backtest on DEMO_HOLDOUT"):
        if marker in existing:
            rest = existing[existing.index(marker) :]
            break
    section = f"""# Results

Scores below were written by the training and evaluation scripts. They are this run's numbers, not hand-filled targets.

## Segmentation

The model is a compact U-Net trained from scratch on two-channel VV/VH tiles. The test chips come from events that were held out of training. See `ml/data/splits.json`.

- Flood-class Intersection over Union: **{metrics['iou_flood']:.4f}**
- Flood-class F1: **{metrics['f1_flood']:.4f}**
- Test chips scored: **{metrics['chips']}**
- Qualitative plates: `ml/models/eval_plots/pred_vs_truth.png`

### Published Sen1Floods11 comparison

Sen1Floods11 (Bonafilia et al., CVPR Workshops 2020, DOI-linked dataset family NASA released with IBM/Cloud to Street) is the citable flood-segmentation anchor for Sentinel-1. It is not the same chip set as the ETCI tiles this model was scored on, so the table is a baseline, not a head-to-head.

Figures below are copied from the quantitative comparison table in Yadav, Nascetti, and Ban, "Deep attentive fusion network for flood detection on uni-temporal Sentinel-1 data," Frontiers in Remote Sensing, 14 December 2022. That table reports earlier Sen1Floods11 Sentinel-1 results alongside their own model:

| Method | Input | IoU | F1 |
| --- | --- | --- | --- |
| FCNN (Bonafilia et al., 2020) | Sentinel-1 | 0.493 | 0.660 |
| U-Net (Konapala, Kumar, and Ahmad, 2021) | Sentinel-1 | 0.450 | 0.620 |
| Attentive U-Net (Yadav et al., 2022) | Sentinel-1 VV, VH, and VV/VH | 0.672 | 0.802 |

A same-archive comparison on the ETCI tiles themselves, for a harder three-class task (background, permanent water, flood-on-land), is in the 2026 architecture study arXiv:2606.16302, Table 1. Flood-on-land IoU there is 0.248 (F1 0.398) for a ResNet-34 U-Net and 0.313 (F1 0.477) for SegFormer-b2. Those models saw far more tiles and a different label definition than this capstone run.

"""
    path.write_text(section.rstrip() + "\n\n" + rest, encoding="utf-8")
    print(f"wrote segmentation section of {path}")


if __name__ == "__main__":
    main()
