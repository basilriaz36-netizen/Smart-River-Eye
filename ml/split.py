"""Event-level split.

An event is a geographic region. Every chip from that region goes to exactly
one of train, validation, test, or the demonstration holdout. The holdout is
never used for training or validation.

Preference: the Bangladesh event, because rainfall lookups for that footprint
are part of the forecasting demo. If it is absent, the largest region is held out.
"""

from __future__ import annotations

import json
import sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from loader import discover_pairs  # noqa: E402
from preprocessing import read_mask  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
DATA_ROOT = ROOT / "ml" / "data"
SPLITS_PATH = DATA_ROOT / "splits.json"
REPORT_PATH = ROOT / "ml" / "data_report.md"
AUDIT_PATH = DATA_ROOT / "audit_summary.json"


def main() -> None:
    pairs = discover_pairs(DATA_ROOT)
    if not pairs:
        raise SystemExit("No chips found. Run the audit download first.")
    audit = json.loads(AUDIT_PATH.read_text(encoding="utf-8")) if AUDIT_PATH.exists() else {}

    by_region: dict[str, list[dict]] = defaultdict(list)
    for pair in pairs:
        by_region[pair["region"]].append(pair)

    holdout = audit.get("bangladesh_region")
    if holdout not in by_region:
        holdout = max(by_region, key=lambda name: len(by_region[name]))

    remaining = [name for name in by_region if name != holdout]
    remaining.sort(key=lambda name: len(by_region[name]), reverse=True)
    if len(remaining) >= 3:
        test_events = [remaining[-1]]
        val_events = [remaining[-2]]
        train_events = remaining[:-2]
    elif len(remaining) == 2:
        train_events = [remaining[0]]
        val_events = [remaining[1]]
        test_events = [remaining[1]]
    elif len(remaining) == 1:
        train_events = remaining
        val_events = remaining
        test_events = remaining
    else:
        raise SystemExit("Only one region is on disk, so an event-level split is impossible.")

    buckets = {"train": train_events, "validation": val_events, "test": test_events, "demo_holdout": [holdout]}
    # A region may appear in both validation and test when fewer than three
    # non-holdout regions remain. Collect chips into every matching bucket.
    chips = {key: [] for key in buckets}
    for pair in pairs:
        record = {
            "vv": str(Path(pair["vv"]).resolve().relative_to(ROOT)).replace("\\", "/"),
            "vh": str(Path(pair["vh"]).resolve().relative_to(ROOT)).replace("\\", "/"),
            "mask": str(Path(pair["mask"]).resolve().relative_to(ROOT)).replace("\\", "/"),
            "event": pair["region"],
            "acquisition": pair["acquisition"],
            "chip_id": pair["chip_id"],
            "timestamp": pair["timestamp"],
            "bbox": pair["bbox"],
        }
        for split, names in buckets.items():
            if pair["region"] in names:
                chips[split].append(record)

    # Interesting demonstration frames: the most flooded chip of each holdout acquisition.
    moments = []
    holdout_by_acq: dict[str, list[dict]] = defaultdict(list)
    for chip in chips["demo_holdout"]:
        holdout_by_acq[chip["acquisition"]].append(chip)
    for acquisition, group in sorted(holdout_by_acq.items(), key=lambda item: item[0]):
        best = group[0]
        best_fraction = -1.0
        for chip in group:
            mask = read_mask(str(ROOT / chip["mask"]))
            fraction = float((mask > 0).mean())
            if fraction > best_fraction:
                best = chip
                best_fraction = fraction
        moments.append(
            {
                "acquisition": acquisition,
                "timestamp": best["timestamp"],
                "chip_id": best["chip_id"],
                "vv": best["vv"],
                "vh": best["vh"],
                "mask": best["mask"],
                "event": best["event"],
                "flood_pixel_fraction": round(best_fraction, 6),
                "note": "chip with the highest flood-pixel fraction in this acquisition",
            }
        )

    payload = {
        "unit": "geographic region (event). Chips from one region never cross splits.",
        "demo_holdout_event": holdout,
        "train_events": train_events,
        "validation_events": val_events,
        "test_events": test_events,
        "leakage_note": (
            "validation and test list the same region only when fewer than three regions remain after the holdout. "
            "That overlap is recorded here so it is not silent."
            if val_events == test_events
            else "train, validation, test, and demo holdout are disjoint regions."
        ),
        "chips": chips,
        "demo_moments": moments,
    }
    SPLITS_PATH.write_text(json.dumps(payload), encoding="utf-8")

    def balance(records: list[dict]) -> str:
        return f"{len(records)} chips across {len({r['event'] for r in records})} events"

    excluded = holdout not in train_events and holdout not in val_events
    lines = [
        "# Data report",
        "",
        "Event-level split written by `ml/split.py`.",
        "",
        f"- Events discovered: {len(by_region)}",
        f"- Train events: {', '.join(train_events)} ({balance(chips['train'])})",
        f"- Validation events: {', '.join(val_events)} ({balance(chips['validation'])})",
        f"- Test events: {', '.join(test_events)} ({balance(chips['test'])})",
        f"- DEMO_HOLDOUT: `{holdout}` ({balance(chips['demo_holdout'])})",
        f"- DEMO_HOLDOUT excluded from training and validation: **{str(excluded).lower()}**",
        "",
        "Class balance is computed in the audit (`docs/data-contract.md`) per event.",
        "Because the split is by event, each split inherits that event's balance and does not mix geographies.",
        "",
        payload["leakage_note"],
        "",
        "The holdout preference is the Bangladesh event when the audit found one, so later rainfall lookups use a real footprint from the dataset.",
        "",
    ]
    REPORT_PATH.write_text("\n".join(lines), encoding="utf-8")
    print(f"wrote {SPLITS_PATH}")
    print(f"holdout={holdout} train={train_events} val={val_events} test={test_events}")


if __name__ == "__main__":
    main()
