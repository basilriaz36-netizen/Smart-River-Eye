"""SAR preprocessing.

The public ETCI tiles are uint8 contrast-stretched amplitude, not raw decibel
backscatter. Mean and standard deviation are still computed per polarization
across the training chips and applied as a z-score. That is dataset-wide
normalization, not a hard-coded divide by 255.

Pixels whose mask value is in the no-data set are marked invalid and must be
excluded from the loss.
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
from PIL import Image

try:
    import rasterio
except ImportError:  # pragma: no cover - optional, PNG release does not need it
    rasterio = None


def read_band(path: str) -> np.ndarray:
    """Return one 2D array. A 3-channel PNG is the same grayscale copied thrice."""
    suffix = Path(path).suffix.lower()
    if suffix in {".tif", ".tiff"} and rasterio is not None:
        with rasterio.open(path) as src:
            array = src.read(1).astype(np.float32)
        return array
    with Image.open(path) as image:
        array = np.asarray(image)
    if array.ndim == 3:
        array = array[:, :, 0]
    return array.astype(np.float32)


def read_mask(path: str) -> np.ndarray:
    suffix = Path(path).suffix.lower()
    if suffix in {".tif", ".tiff"} and rasterio is not None:
        with rasterio.open(path) as src:
            array = src.read(1)
        return array
    with Image.open(path) as image:
        array = np.asarray(image.convert("L"))
    return array


def resize_image(array: np.ndarray, size: int) -> np.ndarray:
    image = Image.fromarray(array.astype(np.float32), mode="F")
    image = image.resize((size, size), Image.BILINEAR)
    return np.asarray(image, dtype=np.float32)


def resize_mask(array: np.ndarray, size: int) -> np.ndarray:
    image = Image.fromarray(array.astype(np.int32), mode="I")
    image = image.resize((size, size), Image.NEAREST)
    return np.asarray(image)


def compute_norm_stats(pairs: list[dict], sample_cap: int | None = None) -> dict:
    """Per-band mean and standard deviation over the training chips."""
    chosen = pairs if sample_cap is None else pairs[:sample_cap]
    sums = np.zeros(2, dtype=np.float64)
    sumsq = np.zeros(2, dtype=np.float64)
    count = 0
    for pair in chosen:
        bands = [read_band(pair["vv"]), read_band(pair["vh"])]
        for index, band in enumerate(bands):
            flat = band.astype(np.float64).ravel()
            sums[index] += flat.sum()
            sumsq[index] += np.square(flat).sum()
        count += int(bands[0].size)
    mean = sums / max(count, 1)
    variance = np.maximum(sumsq / max(count, 1) - np.square(mean), 1e-6)
    std = np.sqrt(variance)
    return {
        "vv_mean": float(mean[0]),
        "vv_std": float(std[0]),
        "vh_mean": float(mean[1]),
        "vh_std": float(std[1]),
        "chips_used": len(chosen),
        "pixels_used": int(count),
    }


def save_stats(stats: dict, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(stats, indent=2), encoding="utf-8")


def load_stats(path: Path) -> dict:
    return json.loads(Path(path).read_text(encoding="utf-8"))


def prepare_arrays(
    pair: dict,
    stats: dict,
    size: int,
    flood_values: list[int],
    nodata_values: list[int],
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Return image CHW float32, binary mask HW, valid mask HW."""
    vv = resize_image(read_band(pair["vv"]), size)
    vh = resize_image(read_band(pair["vh"]), size)
    raw_mask = resize_mask(read_mask(pair["mask"]), size)
    vv_n = (vv - stats["vv_mean"]) / stats["vv_std"]
    vh_n = (vh - stats["vh_mean"]) / stats["vh_std"]
    image = np.stack([vv_n, vh_n], axis=0).astype(np.float32)
    nodata = np.isin(raw_mask, np.array(nodata_values, dtype=raw_mask.dtype)) if nodata_values else np.zeros_like(raw_mask, dtype=bool)
    flood = np.isin(raw_mask, np.array(flood_values, dtype=raw_mask.dtype))
    valid = ~nodata
    mask = flood.astype(np.float32)
    mask[~valid] = 0
    return image, mask, valid.astype(np.float32)
