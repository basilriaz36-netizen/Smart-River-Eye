"""Reduce a flood mask to one percentage.

flood_extent_percentage = 100 * flooded valid pixels / valid pixels.
It is not a water level in meters.
"""

from __future__ import annotations

import numpy as np


def flood_extent_percentage(prediction, valid=None, threshold: float = 0.5) -> float:
    array = np.asarray(prediction)
    if array.dtype == np.bool_ or array.max() > 1.0:
        flooded = array.astype(bool)
    else:
        flooded = array >= threshold
    if valid is None:
        valid_mask = np.ones(flooded.shape, dtype=bool)
    else:
        valid_mask = np.asarray(valid).astype(bool)
    denominator = int(valid_mask.sum())
    if denominator == 0:
        return 0.0
    return float(flooded[valid_mask].sum() / denominator * 100.0)
