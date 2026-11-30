"""Idempotently load an sre_export folder into the Smart River Eye database.

Usage (from repo root or backend/):
    backend/.venv/Scripts/python scripts/seed_db.py
    backend/.venv/Scripts/python scripts/seed_db.py --export backend/data/export

Computes each scene's risk_score and risk_level via backend/services/risk.py
using the previous scene in the same site as previous_extent (None for index 0).
Re-running updates rows in place without duplicating them, and preserves any
admin-edited thresholds on DBRegion.
"""

from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BACKEND = ROOT / "backend"


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--export", dest="export_dir", default=None, help="Path to sre_export folder (defaults to EXPORT_DIR)")
    args = ap.parse_args()

    # Anchor relative sqlite:///./sre.db and ./data/export to backend/ so running
    # from repo root or backend/ always touches the same DB and export directory.
    if args.export_dir is not None:
        os.environ["EXPORT_DIR"] = str(Path(args.export_dir).resolve())
    os.chdir(BACKEND)
    sys.path.insert(0, str(BACKEND))

    from config import settings
    from database import SessionLocal, init_db
    from services.export_adapter import DERIVED_FIELDS, load_export
    from services.seeding import seed

    init_db()
    export_path = Path(settings.export_dir).resolve()
    exp = load_export(export_path)

    with SessionLocal() as db:
        counts = seed(db, exp)

    print(f"Seeded database: {settings.database_url}")
    print(f"Source export:   {exp.root} (mock={exp.mock})")
    print(f"Counts:          regions={counts['regions']}, scenes={counts['scenes']}, "
          f"forecasts={counts['forecasts']}, meta={counts['meta']}")
    if DERIVED_FIELDS:
        print(f"Adapter derived: {', '.join(DERIVED_FIELDS)}")
    for w in exp.warnings:
        print(f"WARNING: {w}")


if __name__ == "__main__":
    main()
