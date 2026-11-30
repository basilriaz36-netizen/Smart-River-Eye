"""Train the flood U-Net on the train and validation events only.

The demonstration holdout is not in either loader. When the audit flags severe
class imbalance, the loss is Dice plus positive-weighted BCE rather than plain
cross-entropy.

Accuracy knobs used for early-warning quality:
- geometric augmentation (flip / 90° rotate) on training chips only
- checkpoint on validation flood-class IoU, not only loss
- cosine learning-rate schedule
"""

from __future__ import annotations

import argparse
import json
import random
import sys
from pathlib import Path

import numpy as np
import torch
from torch.utils.data import DataLoader, Dataset

sys.path.insert(0, str(Path(__file__).resolve().parent))

from model import UNet, dice_bce_loss  # noqa: E402
from preprocessing import compute_norm_stats, prepare_arrays, save_stats  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]


def resolve(record: dict) -> dict:
    return {
        **record,
        "vv": str(ROOT / record["vv"]),
        "vh": str(ROOT / record["vh"]),
        "mask": str(ROOT / record["mask"]),
    }


def augment(image: np.ndarray, mask: np.ndarray, valid: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Cheap geometric augments that preserve SAR geometry semantics."""
    if random.random() < 0.5:
        image = np.flip(image, axis=2).copy()
        mask = np.flip(mask, axis=1).copy()
        valid = np.flip(valid, axis=1).copy()
    if random.random() < 0.5:
        image = np.flip(image, axis=1).copy()
        mask = np.flip(mask, axis=0).copy()
        valid = np.flip(valid, axis=0).copy()
    k = random.randint(0, 3)
    if k:
        image = np.rot90(image, k, axes=(1, 2)).copy()
        mask = np.rot90(mask, k, axes=(0, 1)).copy()
        valid = np.rot90(valid, k, axes=(0, 1)).copy()
    return image, mask, valid


class ChipDataset(Dataset):
    def __init__(self, records, stats, size, flood_values, nodata_values, augment_on: bool = False):
        self.records = records
        self.stats = stats
        self.size = size
        self.flood_values = flood_values
        self.nodata_values = nodata_values
        self.augment_on = augment_on

    def __len__(self) -> int:
        return len(self.records)

    def __getitem__(self, index: int):
        image, mask, valid = prepare_arrays(
            self.records[index],
            self.stats,
            self.size,
            self.flood_values,
            self.nodata_values,
        )
        if self.augment_on:
            image, mask, valid = augment(image, mask, valid)
        return (
            torch.from_numpy(np.ascontiguousarray(image)),
            torch.from_numpy(np.ascontiguousarray(mask)).unsqueeze(0),
            torch.from_numpy(np.ascontiguousarray(valid)).unsqueeze(0),
        )


def limit_records(records: list[dict], max_per_event: int, seed: int) -> list[dict]:
    if max_per_event <= 0:
        return records
    rng = random.Random(seed)
    grouped: dict[str, list[dict]] = {}
    for record in records:
        grouped.setdefault(record["event"], []).append(record)
    kept = []
    for event, items in grouped.items():
        rng.shuffle(items)
        kept.extend(items[:max_per_event])
    rng.shuffle(kept)
    return kept


def batch_iou(logits: torch.Tensor, mask: torch.Tensor, valid: torch.Tensor) -> float:
    pred = (torch.sigmoid(logits) >= 0.5) & (valid > 0.5)
    truth = (mask > 0.5) & (valid > 0.5)
    inter = (pred & truth).sum().item()
    union = (pred | truth).sum().item()
    return float(inter / max(union, 1.0))


def run_epoch(model, loader, optimizer, device, pos_weight, train: bool) -> tuple[float, float]:
    model.train(train)
    total = 0.0
    iou_total = 0.0
    count = 0
    for image, mask, valid in loader:
        image = image.to(device)
        mask = mask.to(device)
        valid = valid.to(device)
        if train:
            optimizer.zero_grad(set_to_none=True)
        logits = model(image)
        loss = dice_bce_loss(logits, mask, valid, pos_weight)
        if train:
            loss.backward()
            optimizer.step()
        total += float(loss.item())
        iou_total += batch_iou(logits.detach(), mask, valid)
        count += 1
    return total / max(count, 1), iou_total / max(count, 1)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--epochs", type=int, default=6)
    parser.add_argument("--batch-size", type=int, default=8)
    parser.add_argument("--size", type=int, default=128)
    parser.add_argument("--max-per-event", type=int, default=80)
    parser.add_argument("--lr", type=float, default=1e-3)
    parser.add_argument("--base-channels", type=int, default=16)
    parser.add_argument("--workers", type=int, default=0)
    args = parser.parse_args()

    audit = json.loads((ROOT / "ml" / "data" / "audit_summary.json").read_text(encoding="utf-8"))
    splits = json.loads((ROOT / "ml" / "data" / "splits.json").read_text(encoding="utf-8"))
    if splits["demo_holdout_event"] in splits["train_events"] + splits["validation_events"]:
        raise SystemExit("DEMO_HOLDOUT leaked into train or validation. Refusing to train.")

    train_records = limit_records([resolve(r) for r in splits["chips"]["train"]], args.max_per_event, 11)
    val_records = limit_records([resolve(r) for r in splits["chips"]["validation"]], max(args.max_per_event // 2, 1), 13)
    print(f"train chips {len(train_records)}  val chips {len(val_records)}")

    stats = compute_norm_stats(train_records)
    save_stats(stats, ROOT / "ml" / "data" / "norm_stats.json")

    flood_values = audit["flood_values"] or [255]
    nodata_values = audit["nodata_values"]
    pos_weight = 1.0
    if audit.get("severe_imbalance"):
        flood_pct = max(audit["flood_pixel_percent"], 0.05) / 100.0
        pos_weight = float(min((1.0 - flood_pct) / flood_pct, 50.0))
        print(f"imbalance: using Dice + weighted BCE, pos_weight={pos_weight:.2f}")
    else:
        print("class balance is acceptable; still using Dice + BCE for stable overlap training")

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    train_loader = DataLoader(
        ChipDataset(train_records, stats, args.size, flood_values, nodata_values, augment_on=True),
        batch_size=args.batch_size,
        shuffle=True,
        num_workers=args.workers,
    )
    val_loader = DataLoader(
        ChipDataset(val_records, stats, args.size, flood_values, nodata_values, augment_on=False),
        batch_size=args.batch_size,
        num_workers=args.workers,
    )
    model = UNet(in_channels=2, base=args.base_channels).to(device)
    optimizer = torch.optim.AdamW(model.parameters(), lr=args.lr, weight_decay=1e-4)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=max(args.epochs, 1))
    history = []
    best_iou = -1.0
    ckpt = ROOT / "ml" / "models" / "flood_unet.pt"
    ckpt.parent.mkdir(parents=True, exist_ok=True)
    for epoch in range(1, args.epochs + 1):
        train_loss, train_iou = run_epoch(model, train_loader, optimizer, device, pos_weight, True)
        with torch.no_grad():
            val_loss, val_iou = run_epoch(model, val_loader, optimizer, device, pos_weight, False)
        scheduler.step()
        history.append(
            {
                "epoch": epoch,
                "train_loss": train_loss,
                "val_loss": val_loss,
                "train_iou": train_iou,
                "val_iou": val_iou,
                "lr": float(scheduler.get_last_lr()[0]),
            }
        )
        print(
            f"epoch {epoch} train {train_loss:.4f} iou {train_iou:.4f}  "
            f"val {val_loss:.4f} iou {val_iou:.4f}"
        )
        if val_iou >= best_iou:
            best_iou = val_iou
            torch.save(
                {
                    "state_dict": model.state_dict(),
                    "size": args.size,
                    "base_channels": args.base_channels,
                    "pos_weight": pos_weight,
                    "flood_values": flood_values,
                    "nodata_values": nodata_values,
                    "best_val_iou": best_iou,
                },
                ckpt,
            )
            print(f"  checkpoint (best val IoU {best_iou:.4f})")
    (ROOT / "ml" / "models" / "train_history.json").write_text(json.dumps(history, indent=2), encoding="utf-8")
    print(f"saved {ckpt} best_val_iou={best_iou:.4f}")


if __name__ == "__main__":
    main()
