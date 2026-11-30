"""Run the audit-dependent ML steps in order. The audit is first and is read back."""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
ML = ROOT / "ml"
STEPS = [
    "audit_dataset.py",
    "split.py",
    "train.py",
    "evaluate.py",
    "export.py",
    "build_timeseries.py",
    "train_lstm.py",
    "evaluate_lstm.py",
    "export_lstm.py",
    "backtest.py",
]


def main() -> None:
    for name in STEPS:
        script = ML / name
        print(f"\n=== {name} ===", flush=True)
        completed = subprocess.run([sys.executable, str(script)], cwd=ROOT)
        if completed.returncode != 0:
            raise SystemExit(completed.returncode)
        if name == "audit_dataset.py":
            contract = (ROOT / "docs" / "data-contract.md").read_text(encoding="utf-8")
            if "HAS_REAL_TEMPORAL_SEQUENCES" not in contract:
                raise SystemExit("audit did not write HAS_REAL_TEMPORAL_SEQUENCES")
            print("read data-contract.md back; later steps follow it", flush=True)


if __name__ == "__main__":
    main()
