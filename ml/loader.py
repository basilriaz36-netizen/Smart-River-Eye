"""Discover matched VV, VH, and flood-mask rasters.

The scan does not assume band order. Polarization is taken from a parent
folder named vv or vh, or from a _vv / _vh token in the filename. The flood
mask is the file that shares the chip id inside a flood_label folder, which
is the layout of the ETCI 2021 tiles cut from the NASA GeoTIFF bundle.
"""

from __future__ import annotations

import re
from pathlib import Path

IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".tif", ".tiff"}
DATE_RE = re.compile(r"^(?P<region>.+)_(?P<stamp>\d{8})t(?P<clock>\d{6})$", re.IGNORECASE)
CHIP_RE = re.compile(r"x-(\d+)_y-(\d+)", re.IGNORECASE)

# Published footprints from Gahlot et al. 2021, arXiv:2311.09276, Table 1.
# PNG tiles do not carry a CRS, so bounding boxes are attached only when the
# folder region name matches this table. The citation is the evidence.
PUBLISHED_REGIONS = {
    "bangladesh": {
        "country": "Bangladesh",
        "bbox": (90.54, 23.54, 93.74, 27.01),
        "place": "Bangladesh",
    },
    "northal": {
        "country": "United States",
        "bbox": (-88.31, 33.73, -85.19, 35.67),
        "place": "North Alabama, USA",
    },
    "northalabama": {
        "country": "United States",
        "bbox": (-88.31, 33.73, -85.19, 35.67),
        "place": "North Alabama, USA",
    },
    "florence": {
        "country": "United States",
        "bbox": (-80.0, 33.17, -76.8, 35.21),
        "place": "Florence, Alabama, USA",
    },
    "nebraska": {
        "country": "United States",
        "bbox": (-100.03, 47.04, -96.08, 49.01),
        "place": "Red River North, USA",
    },
    "redrivernorth": {
        "country": "United States",
        "bbox": (-100.03, 47.04, -96.08, 49.01),
        "place": "Red River North, USA",
    },
    "redriver": {
        "country": "United States",
        "bbox": (-100.03, 47.04, -96.08, 49.01),
        "place": "Red River North, USA",
    },
    "missouri": {
        "country": "United States",
        "bbox": (-98.02, 39.56, -94.54, 41.61),
        "place": "Missouri River Basin, USA",
    },
}


def normalize_region(name: str) -> str:
    return re.sub(r"[^a-z0-9]", "", name.lower())


def parse_acquisition(folder_name: str) -> tuple[str, str | None]:
    match = DATE_RE.match(folder_name)
    if not match:
        return folder_name, None
    region = match.group("region")
    stamp = match.group("stamp")
    clock = match.group("clock")
    iso = f"{stamp[0:4]}-{stamp[4:6]}-{stamp[6:8]}T{clock[0:2]}:{clock[2:4]}:{clock[4:6]}Z"
    return region, iso


def chip_id_from_name(filename: str) -> str:
    match = CHIP_RE.search(filename)
    if match:
        return f"x-{match.group(1)}_y-{match.group(2)}"
    return Path(filename).stem


def _first_existing(paths: list[Path]) -> Path | None:
    for path in paths:
        if path.exists():
            return path
    return None


def _pair_from_vv(vv_path: Path) -> dict | None:
    tiles = vv_path.parent.parent
    acquisition_dir = tiles.parent if tiles.name == "tiles" else vv_path.parent.parent
    region, when = parse_acquisition(acquisition_dir.name)
    chip = chip_id_from_name(vv_path.name)
    vh_name = vv_path.name.replace("_vv", "_vh").replace("_VV", "_VH")
    # ETCI flood masks drop the _vv / _vh polarization token:
    # bangladesh_..._x-0_y-0_vv.png -> bangladesh_..._x-0_y-0.png
    flood_name = (
        vv_path.name.replace("_vv", "").replace("_VV", "").replace("_vh", "").replace("_VH", "")
    )
    vh_path = _first_existing(
        [
            tiles / "vh" / vh_name,
            tiles / "vh" / vv_path.name,
            vv_path.parent.parent / "vh" / vh_name,
        ]
    )
    flood_path = _first_existing(
        [
            tiles / "flood_label" / flood_name,
            tiles / "flood_label" / vv_path.name,
            tiles / "flood_label" / vh_name,
            tiles / "flood_label" / f"{chip}.png",
            tiles / "flood_label" / f"{acquisition_dir.name}_{chip}.png",
        ]
    )
    if vh_path is None or flood_path is None:
        return None
    water = _first_existing(
        [
            tiles / "water_body_label" / flood_name,
            tiles / "water_body_label" / vv_path.name,
            tiles / "water_body_label" / vh_name,
        ]
    )
    key = normalize_region(region)
    published = PUBLISHED_REGIONS.get(key)
    return {
        "vv": str(vv_path),
        "vh": str(vh_path),
        "mask": str(flood_path),
        "water_body": str(water) if water is not None else None,
        "acquisition": acquisition_dir.name,
        "region": region,
        "region_key": key,
        "chip_id": chip,
        "timestamp": when,
        "country": None if published is None else published["country"],
        "bbox": None if published is None else list(published["bbox"]),
        "place": None if published is None else published["place"],
    }


def discover_pairs(root: Path) -> list[dict]:
    root = Path(root)
    pairs: list[dict] = []
    seen: set[tuple[str, str]] = set()
    for vv_dir in root.rglob("vv"):
        if not vv_dir.is_dir():
            continue
        for vv_path in sorted(vv_dir.iterdir()):
            if vv_path.suffix.lower() not in IMAGE_EXTS:
                continue
            pair = _pair_from_vv(vv_path)
            if pair is None:
                continue
            key = (pair["acquisition"], pair["chip_id"])
            if key in seen:
                continue
            seen.add(key)
            pairs.append(pair)
    return pairs


def load_pair_paths(root: Path) -> list[dict]:
    """Public loader entry: matched VV/VH/mask records for every chip found."""
    return discover_pairs(root)
