"""Download the public ETCI 2021 tiled release of the NASA flood-extent dataset.

The GeoTIFF bundle was published as DOI 10.34911/rdnt.ebk43x on Radiant MLHub.
That registry is no longer anonymously downloadable. TorchGeo mirrors the tiled
PNG release (tiles cut from those GeoTIFFs) on Google Drive. This script fetches
the labeled train and validation archives into ml/data and extracts them.

The unlabeled contest test set is skipped because it has no flood masks.

MD5 checksums match TorchGeo's etci2021 metadata so a truncated Google Drive
resume cannot silently poison later training.
"""

from __future__ import annotations

import hashlib
import sys
import zipfile
from pathlib import Path

ARCHIVES = {
    "train.zip": {
        "id": "14HqNW5uWLS92n7KrxKgDwUTsSEST6LCr",
        "md5": "1e95792fe0f6e3c9000abdeab2a8ab0f",
        "directory": "train",
    },
    "val_with_ref_labels.zip": {
        "id": "19sriKPHCZLfJn_Jmk3Z_0b3VaCBVRVyn",
        "md5": "fd18cecb318efc69f8319f90c3771bdf",
        "directory": "test",
    },
}


def md5_file(path: Path, chunk: int = 8 * 1024 * 1024) -> str:
    digest = hashlib.md5()
    with path.open("rb") as handle:
        while True:
            block = handle.read(chunk)
            if not block:
                break
            digest.update(block)
    return digest.hexdigest()


def extract_archive(archive: Path, data_dir: Path) -> None:
    with zipfile.ZipFile(archive) as handle:
        for info in handle.infolist():
            name = info.filename.replace("\\", "/")
            if name.startswith("__MACOSX") or name.endswith(".DS_Store"):
                continue
            handle.extract(info, data_dir)


def main() -> None:
    try:
        import gdown
    except ImportError:
        sys.exit("gdown is not installed. Run: python -m pip install gdown")

    data_dir = Path(__file__).resolve().parents[1] / "data"
    data_dir.mkdir(parents=True, exist_ok=True)
    force = "--force" in sys.argv

    for name, meta in ARCHIVES.items():
        destination = data_dir / name
        marker = data_dir / f".{name}.ok"
        extracted_dir = data_dir / meta["directory"]

        if marker.exists() and extracted_dir.exists() and not force:
            print(f"already extracted: {name}")
            continue

        need_download = force or not destination.exists()
        if destination.exists() and not need_download:
            print(f"checksumming existing {name} ...", flush=True)
            got = md5_file(destination)
            if got != meta["md5"]:
                print(f"MD5 mismatch for {name}: got {got}, expected {meta['md5']}")
                print("deleting corrupt/incomplete archive and re-downloading", flush=True)
                destination.unlink()
                need_download = True
            else:
                print(f"MD5 ok: {name}")

        if need_download:
            print(f"downloading {name}", flush=True)
            # Never resume into a known-bad file; start clean.
            for remnant in data_dir.glob(f"{name}*"):
                if remnant.name.startswith(name):
                    try:
                        remnant.unlink()
                    except OSError:
                        pass
            gdown.download(id=meta["id"], output=str(destination), quiet=False, resume=False, retries=8)
            got = md5_file(destination)
            if got != meta["md5"]:
                raise SystemExit(
                    f"download finished but MD5 still wrong for {name}: {got} != {meta['md5']}"
                )

        print(f"extracting {name}", flush=True)
        extract_archive(destination, data_dir)
        marker.write_text("ok\n", encoding="utf-8")
        print(f"done: {name}", flush=True)


if __name__ == "__main__":
    main()
