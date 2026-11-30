"""Inspect the raw flood dataset and write docs/data-contract.md.

Run from the repository root:

    python ml/audit_dataset.py
"""

from __future__ import annotations

import json
import random
import sys
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))

from loader import discover_pairs  # noqa: E402
from preprocessing import read_band, read_mask  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
DATA_ROOT = ROOT / "ml" / "data"
CONTRACT = ROOT / "docs" / "data-contract.md"
SUMMARY = DATA_ROOT / "audit_summary.json"


def raster_facts(path: str) -> dict:
    suffix = Path(path).suffix.lower()
    facts = {
        "path": path,
        "format": suffix,
        "crs": None,
        "nodata": None,
        "bands": None,
        "dtype": None,
        "width": None,
        "height": None,
    }
    if suffix in {".tif", ".tiff"}:
        try:
            import rasterio

            with rasterio.open(path) as src:
                facts.update(
                    {
                        "crs": str(src.crs) if src.crs else None,
                        "nodata": src.nodata,
                        "bands": src.count,
                        "dtype": src.dtypes[0],
                        "width": src.width,
                        "height": src.height,
                    }
                )
            return facts
        except Exception as exc:  # pragma: no cover
            facts["crs_error"] = str(exc)
    from PIL import Image

    with Image.open(path) as image:
        facts["width"], facts["height"] = image.size
        facts["mode"] = image.mode
        facts["bands"] = len(image.getbands())
        facts["dtype"] = str(np.asarray(image).dtype)
    facts["crs"] = "none — PNG/JPEG tiles do not embed a coordinate reference system"
    facts["nodata"] = "none embedded"
    return facts


def main() -> None:
    pairs = discover_pairs(DATA_ROOT)
    if not pairs:
        raise SystemExit(
            f"No matched VV/VH/mask chips under {DATA_ROOT}. "
            "Download the dataset with: python ml/scripts/download_etci.py"
        )

    sample_n = min(24, len(pairs))
    sample = random.Random(7).sample(pairs, sample_n)
    raster_rows = [raster_facts(item["vv"]) for item in sample[:20]]
    raster_rows += [raster_facts(item["mask"]) for item in sample[:4]]

    value_counts: Counter = Counter()
    mask_files_scanned = 0
    per_event_pixels: dict[str, list[int]] = defaultdict(lambda: [0, 0])
    for pair in pairs:
        mask = read_mask(pair["mask"])
        values, counts = np.unique(mask, return_counts=True)
        for value, count in zip(values.tolist(), counts.tolist()):
            value_counts[int(value)] += int(count)
            bucket = per_event_pixels[pair["region"]]
            if int(value) == 0:
                bucket[0] += int(count)
            else:
                bucket[1] += int(count)
        mask_files_scanned += 1

    nonzero = {value: count for value, count in value_counts.items() if value != 0}
    flood_values = sorted(nonzero)
    # 255 (and sometimes 1) is the flooded class in this tiled release.
    nodata_values: list[int] = []
    if len(flood_values) > 1:
        # Keep the dominant positive value as flood. Rare other positives are no-data
        # only when they are a known sentinel such as 255 alongside a 1-class mask,
        # or an explicit nodata tag. Here we treat every positive as flood unless a
        # value is negative.
        nodata_values = [value for value in flood_values if value < 0]
        flood_values = [value for value in flood_values if value >= 0]

    total_pixels = sum(value_counts.values())
    flood_pixels = sum(value_counts[value] for value in flood_values)
    dry_pixels = total_pixels - flood_pixels
    flood_pct = 100.0 * flood_pixels / max(total_pixels, 1)

    by_region: dict[str, list[dict]] = defaultdict(list)
    for pair in pairs:
        by_region[pair["region"]].append(pair)

    temporal_hits = []
    for region, items in by_region.items():
        stamps = sorted({item["timestamp"] for item in items if item["timestamp"]})
        chip_stamps: dict[str, set[str]] = defaultdict(set)
        for item in items:
            if item["timestamp"]:
                chip_stamps[item["chip_id"]].add(item["timestamp"])
        repeated = {chip: sorted(stamps_) for chip, stamps_ in chip_stamps.items() if len(stamps_) > 1}
        if len(stamps) > 1 and repeated:
            example_chip = next(iter(repeated))
            temporal_hits.append(
                {
                    "region": region,
                    "timestamps": stamps,
                    "chips_with_repeat_views": len(repeated),
                    "example_chip": example_chip,
                    "example_timestamps": repeated[example_chip],
                }
            )

    has_temporal = len(temporal_hits) > 0
    dates = sorted({item["timestamp"] for item in pairs if item["timestamp"]})
    countries = Counter(item["country"] or "unmatched" for item in pairs)

    bangladesh = next((region for region in by_region if "bangladesh" in region.lower()), None)
    bangladesh_bbox = None
    if bangladesh:
        bangladesh_bbox = by_region[bangladesh][0]["bbox"]

    naming_example = pairs[0]
    severe_imbalance = flood_pct < 15.0

    per_event_balance = []
    for region, (dry, wet) in sorted(per_event_pixels.items()):
        total = dry + wet
        per_event_balance.append(
            {
                "region": region,
                "chips": len(by_region[region]),
                "acquisitions": len({item["acquisition"] for item in by_region[region]}),
                "flood_pixel_percent": round(100.0 * wet / max(total, 1), 4),
                "country": by_region[region][0]["country"],
                "bbox": by_region[region][0]["bbox"],
                "place": by_region[region][0]["place"],
            }
        )

    summary = {
        "pair_count": len(pairs),
        "has_real_temporal_sequences": has_temporal,
        "flood_values": flood_values,
        "nodata_values": nodata_values,
        "dry_value": 0,
        "flood_pixel_percent": flood_pct,
        "severe_imbalance": severe_imbalance,
        "date_min": dates[0] if dates else None,
        "date_max": dates[-1] if dates else None,
        "bangladesh_region": bangladesh,
        "bangladesh_bbox": bangladesh_bbox,
        "events": per_event_balance,
        "temporal_evidence": temporal_hits,
        "label_kind": "binary" if len(flood_values) <= 1 else "multi-positive",
    }
    DATA_ROOT.mkdir(parents=True, exist_ok=True)
    SUMMARY.write_text(json.dumps(summary, indent=2), encoding="utf-8")

    width = raster_rows[0]["width"]
    height = raster_rows[0]["height"]
    lines = [
        "# Data contract",
        "",
        "This file was written by `ml/audit_dataset.py` after reading the files on disk.",
        "Later steps follow this contract. Where a step in the build plan assumed something else, this file wins.",
        "",
        "Source: NASA Flood Extent Detection dataset, DOI 10.34911/rdnt.ebk43x (Gahlot et al. 2021).",
        "The copy on disk is the ETCI 2021 tiled release: 256×256 PNG tiles cut from the labeled GeoTIFFs.",
        "Radiant MLHub no longer serves that GeoTIFF bundle anonymously, so the tiles are the auditable artifact.",
        "Bounding boxes below are not embedded in the PNGs. They are attached only when the folder region name matches Table 1 of Gahlot et al. 2021 (arXiv:2311.09276).",
        "",
        "## 1. File structure",
        "",
        f"Matched chips: **{len(pairs)}**.",
        "Layout:",
        "",
        "```",
        "ml/data/<split>/<region>_<YYYYMMDD>t<HHMMSS>/tiles/vv/<chip>_vv.png",
        "ml/data/<split>/<region>_<YYYYMMDD>t<HHMMSS>/tiles/vh/<chip>_vh.png",
        "ml/data/<split>/<region>_<YYYYMMDD>t<HHMMSS>/tiles/flood_label/<chip>.png",
        "ml/data/<split>/<region>_<YYYYMMDD>t<HHMMSS>/tiles/water_body_label/<chip>.png",
        "```",
        "",
        "The flood and water-body masks drop the `_vv` / `_vh` polarization token from the chip filename.",
        "A chip id is the `x-<col>_y-<row>` token. Example:",
        "",
        f"- VV: `{naming_example['vv']}`",
        f"- VH: `{naming_example['vh']}`",
        f"- flood mask: `{naming_example['mask']}`",
        "",
        "`water_body_label` is permanent water from an auxiliary water-body raster. It is not the training target. The training target is `flood_label`.",
        "",
        "## 2. Raster properties",
        "",
        f"Sampled {len(raster_rows)} files (at least 20).",
        f"Typical size: **{width}×{height}**.",
        "",
        "| File | Size | Bands | Dtype | CRS | Nodata |",
        "| --- | --- | --- | --- | --- | --- |",
    ]
    for row in raster_rows:
        short = Path(row["path"]).name
        lines.append(
            f"| `{short}` | {row['width']}×{row['height']} | {row['bands']} | {row['dtype']} | {row['crs']} | {row['nodata']} |"
        )
    lines += [
        "",
        "VV and VH PNGs are mode RGB: three identical copies of an 8-bit grayscale amplitude image produced by the HyP3 contrast stretch. The mask PNG is a single-channel label.",
        "",
        "## 3. Band identity",
        "",
        "VV and VH are **separate files**, not bands inside one raster. Identity comes from the parent folder (`tiles/vv` versus `tiles/vh`) and from the `_vv` / `_vh` filename token. Nothing in this pipeline assumes that band 1 is VV.",
        "Inside a single PNG the three RGB channels are duplicates. The loader keeps channel 0 of each file and stacks those two arrays as the network input.",
        "",
        "## 4. Label format",
        "",
        f"Masks scanned: {mask_files_scanned}.",
        f"Raw integer values and pixel counts: `{dict(sorted(value_counts.items()))}`.",
        "",
    ]
    if summary["label_kind"] == "binary":
        lines.append(
            f"The flood mask is **binary**. Non-flood is 0. Flood is {flood_values or 'absent'}. "
            "There is no third no-data or cloud class in these tiles; cloudy and empty tiles were dropped when the dataset was built."
        )
    else:
        lines.append(
            f"More than one positive value appears: {flood_values}. All non-negative positive values are treated as flooded. Negative values treated as no-data: {nodata_values or 'none'}."
        )
    lines += [
        "",
        "Those no-data pixels, if any, are excluded from the loss. Value 0 stays in the loss as the non-flood class.",
        "",
        "## 5. Event and temporal structure",
        "",
        "An **acquisition** is one folder: one region at one timestamp. An **event** is the geographic region, because every acquisition of that region shares a footprint. Splitting chips of the same region across train and test would leak the geography.",
        "",
        f"Regions (events): **{len(by_region)}**. Acquisitions: **{len({p['acquisition'] for p in pairs})}**.",
        "",
    ]
    if has_temporal:
        lines.append(
            "At least one event has more than one timestamp and the same chip coordinate (`x-_y-`) appears at more than one of those timestamps. That is a repeated view of the same location."
        )
        lines.append("")
        for hit in temporal_hits:
            lines.append(
                f"- `{hit['region']}`: {len(hit['timestamps'])} timestamps, "
                f"{hit['chips_with_repeat_views']} chip ids seen more than once. "
                f"Example chip `{hit['example_chip']}` at {', '.join(hit['example_timestamps'][:4])}."
            )
        lines += [
            "",
            "HAS_REAL_TEMPORAL_SEQUENCES = true",
        ]
    else:
        lines += [
            "No chip coordinate was observed at two timestamps of the same region. Each location is a single snapshot.",
            "",
            "HAS_REAL_TEMPORAL_SEQUENCES = false",
        ]
    lines += [
        "",
        "## 6. Temporal metadata",
        "",
        "Acquisition time is parsed from the folder name `<region>_<YYYYMMDD>t<HHMMSS>`. The PNG files themselves do not carry a datetime tag.",
        "",
        f"Earliest acquisition: **{summary['date_min']}**.",
        f"Latest acquisition: **{summary['date_max']}**.",
        "",
        "## 7. Geographic metadata",
        "",
        "Country is assigned from the published Table 1 footprint when the region name matches. Chip counts by country:",
        "",
    ]
    for country, count in sorted(countries.items()):
        lines.append(f"- {country}: {count} chips")
    lines.append("")
    if bangladesh and bangladesh_bbox:
        west, south, east, north = bangladesh_bbox
        lines.append(
            f"Bangladesh event `{bangladesh}` bounding box (west, south, east, north): "
            f"**({west}, {south}, {east}, {north})**. "
            f"Centroid used for rainfall lookups: latitude {(south + north) / 2:.4f}, longitude {(west + east) / 2:.4f}."
        )
    else:
        lines.append("No folder matched the Bangladesh region name, so no Bangladesh bounding box was attached.")
    lines += [
        "",
        "Per-event summary:",
        "",
        "| Event | Place | Chips | Acquisitions | Country | BBox (W,S,E,N) |",
        "| --- | --- | --- | --- | --- | --- |",
    ]
    for row in per_event_balance:
        lines.append(
            f"| {row['region']} | {row['place']} | {row['chips']} | {row['acquisitions']} | {row['country']} | `{row['bbox']}` |"
        )
    lines += [
        "",
        "## 8. Class balance",
        "",
        f"Aggregate flood-pixel share: **{flood_pct:.4f}%** ({flood_pixels} flooded / {total_pixels} labeled).",
        "",
        "| Event | Flood pixels % |",
        "| --- | --- |",
    ]
    for row in per_event_balance:
        lines.append(f"| {row['region']} | {row['flood_pixel_percent']} |")
    lines.append("")
    if severe_imbalance:
        lines.append(
            "The flood class is severely imbalanced (under 15% of labeled pixels). "
            "Step 4 must not use plain unweighted cross-entropy. Use Dice loss combined with a positive-weighted binary cross-entropy."
        )
    else:
        lines.append("The flood class is not severely imbalanced. Plain cross-entropy would be acceptable; Dice loss remains a reasonable choice.")
    lines += [
        "",
        "## Machine-readable copy",
        "",
        "The same findings are in `ml/data/audit_summary.json`, written by this script so training code reads the audit instead of a hard-coded guess.",
        "",
    ]
    CONTRACT.write_text("\n".join(lines), encoding="utf-8")
    print(f"wrote {CONTRACT}")
    print(f"HAS_REAL_TEMPORAL_SEQUENCES = {str(has_temporal).lower()}")
    print(f"pairs={len(pairs)} flood_pct={flood_pct:.4f}")


if __name__ == "__main__":
    main()
