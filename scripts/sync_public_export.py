"""Copy backend/data/export into frontend/public/export for static fallback mode.

Usage:
    python scripts/sync_public_export.py
"""

from __future__ import annotations

import argparse
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--src", default=str(ROOT / "backend" / "data" / "export"))
    ap.add_argument("--dst", default=str(ROOT / "frontend" / "public" / "export"))
    args = ap.parse_args()

    src = Path(args.src).resolve()
    dst = Path(args.dst).resolve()
    if not src.is_dir():
        raise SystemExit(f"Source export directory not found: {src}")
    if dst.exists():
        shutil.rmtree(dst)
    shutil.copytree(src, dst)
    n_files = sum(1 for p in dst.rglob("*") if p.is_file())
    size_mb = sum(p.stat().st_size for p in dst.rglob("*") if p.is_file()) / (1024 * 1024)
    print(f"Synced {src} -> {dst} ({n_files} files, {size_mb:.2f} MB)")


if __name__ == "__main__":
    main()
