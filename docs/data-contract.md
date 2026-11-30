# Data contract

This file was written by `ml/audit_dataset.py` after reading the files on disk.
Later steps follow this contract. Where a step in the build plan assumed something else, this file wins.

Source: NASA Flood Extent Detection dataset, DOI 10.34911/rdnt.ebk43x (Gahlot et al. 2021).
The copy on disk is the ETCI 2021 tiled release: 256×256 PNG tiles cut from the labeled GeoTIFFs.
Radiant MLHub no longer serves that GeoTIFF bundle anonymously, so the tiles are the auditable artifact.
Bounding boxes below are not embedded in the PNGs. They are attached only when the folder region name matches Table 1 of Gahlot et al. 2021 (arXiv:2311.09276).

## 1. File structure

Matched chips: **15883**.
Layout:

```
ml/data/<split>/<region>_<YYYYMMDD>t<HHMMSS>/tiles/vv/<chip>_vv.png
ml/data/<split>/<region>_<YYYYMMDD>t<HHMMSS>/tiles/vh/<chip>_vh.png
ml/data/<split>/<region>_<YYYYMMDD>t<HHMMSS>/tiles/flood_label/<chip>.png
ml/data/<split>/<region>_<YYYYMMDD>t<HHMMSS>/tiles/water_body_label/<chip>.png
```

The flood and water-body masks drop the `_vv` / `_vh` polarization token from the chip filename.
A chip id is the `x-<col>_y-<row>` token. Example:

- VV: `F:\smartRiverEye\ml\data\train\bangladesh_20170314t115609\tiles\vv\bangladesh_20170314t115609_x-0_y-0_vv.png`
- VH: `F:\smartRiverEye\ml\data\train\bangladesh_20170314t115609\tiles\vh\bangladesh_20170314t115609_x-0_y-0_vh.png`
- flood mask: `F:\smartRiverEye\ml\data\train\bangladesh_20170314t115609\tiles\flood_label\bangladesh_20170314t115609_x-0_y-0.png`

`water_body_label` is permanent water from an auxiliary water-body raster. It is not the training target. The training target is `flood_label`.

## 2. Raster properties

Sampled 24 files (at least 20).
Typical size: **256×256**.

| File | Size | Bands | Dtype | CRS | Nodata |
| --- | --- | --- | --- | --- | --- |
| `nebraska_20171210t002119_x-14_y-34_vv.png` | 256×256 | 3 | uint8 | none — PNG/JPEG tiles do not embed a coordinate reference system | none embedded |
| `northal_20191121t234700_x-22_y-7_vv.png` | 256×256 | 3 | uint8 | none — PNG/JPEG tiles do not embed a coordinate reference system | none embedded |
| `nebraska_20170108t002112_x-18_y-40_vv.png` | 256×256 | 3 | uint8 | none — PNG/JPEG tiles do not embed a coordinate reference system | none embedded |
| `nebraska_20171222t002118_x-18_y-22_vv.png` | 256×256 | 3 | uint8 | none — PNG/JPEG tiles do not embed a coordinate reference system | none embedded |
| `northal_20190525t234653_x-5_y-38_vv.png` | 256×256 | 3 | uint8 | none — PNG/JPEG tiles do not embed a coordinate reference system | none embedded |
| `bangladesh_20170314t115609_x-25_y-9_vv.png` | 256×256 | 3 | uint8 | none — PNG/JPEG tiles do not embed a coordinate reference system | none embedded |
| `bangladesh_20170314t115609_x-33_y-8_vv.png` | 256×256 | 3 | uint8 | none — PNG/JPEG tiles do not embed a coordinate reference system | none embedded |
| `northal_20190630t234655_x-5_y-22_vv.png` | 256×256 | 3 | uint8 | none — PNG/JPEG tiles do not embed a coordinate reference system | none embedded |
| `northal_20190419t234652_x-5_y-26_vv.png` | 256×256 | 3 | uint8 | none — PNG/JPEG tiles do not embed a coordinate reference system | none embedded |
| `bangladesh_20170314t115609_x-41_y-11_vv.png` | 256×256 | 3 | uint8 | none — PNG/JPEG tiles do not embed a coordinate reference system | none embedded |
| `nebraska_20171210t002119_x-7_y-9_vv.png` | 256×256 | 3 | uint8 | none — PNG/JPEG tiles do not embed a coordinate reference system | none embedded |
| `northal_20190513t234653_x-23_y-16_vv.png` | 256×256 | 3 | uint8 | none — PNG/JPEG tiles do not embed a coordinate reference system | none embedded |
| `bangladesh_20170314t115609_x-29_y-33_vv.png` | 256×256 | 3 | uint8 | none — PNG/JPEG tiles do not embed a coordinate reference system | none embedded |
| `northal_20190910t234659_x-8_y-6_vv.png` | 256×256 | 3 | uint8 | none — PNG/JPEG tiles do not embed a coordinate reference system | none embedded |
| `northal_20190419t234652_x-16_y-28_vv.png` | 256×256 | 3 | uint8 | none — PNG/JPEG tiles do not embed a coordinate reference system | none embedded |
| `nebraska_20170402t002111_x-1_y-12_vv.png` | 256×256 | 3 | uint8 | none — PNG/JPEG tiles do not embed a coordinate reference system | none embedded |
| `bangladesh_20170314t115609_x-21_y-8_vv.png` | 256×256 | 3 | uint8 | none — PNG/JPEG tiles do not embed a coordinate reference system | none embedded |
| `bangladesh_20170314t115609_x-39_y-0_vv.png` | 256×256 | 3 | uint8 | none — PNG/JPEG tiles do not embed a coordinate reference system | none embedded |
| `northal_20190302t234651_x-0_y-28_vv.png` | 256×256 | 3 | uint8 | none — PNG/JPEG tiles do not embed a coordinate reference system | none embedded |
| `nebraska_20171222t002118_x-4_y-27_vv.png` | 256×256 | 3 | uint8 | none — PNG/JPEG tiles do not embed a coordinate reference system | none embedded |
| `nebraska_20171210t002119_x-14_y-34.png` | 256×256 | 3 | uint8 | none — PNG/JPEG tiles do not embed a coordinate reference system | none embedded |
| `northal_20191121t234700_x-22_y-7.png` | 256×256 | 3 | uint8 | none — PNG/JPEG tiles do not embed a coordinate reference system | none embedded |
| `nebraska_20170108t002112_x-18_y-40.png` | 256×256 | 3 | uint8 | none — PNG/JPEG tiles do not embed a coordinate reference system | none embedded |
| `nebraska_20171222t002118_x-18_y-22.png` | 256×256 | 3 | uint8 | none — PNG/JPEG tiles do not embed a coordinate reference system | none embedded |

VV and VH PNGs are mode RGB: three identical copies of an 8-bit grayscale amplitude image produced by the HyP3 contrast stretch. The mask PNG is a single-channel label.

## 3. Band identity

VV and VH are **separate files**, not bands inside one raster. Identity comes from the parent folder (`tiles/vv` versus `tiles/vh`) and from the `_vv` / `_vh` filename token. Nothing in this pipeline assumes that band 1 is VV.
Inside a single PNG the three RGB channels are duplicates. The loader keeps channel 0 of each file and stacks those two arrays as the network input.

## 4. Label format

Masks scanned: 15883.
Raw integer values and pixel counts: `{0: 1023347009, 255: 17561279}`.

The flood mask is **binary**. Non-flood is 0. Flood is [255]. There is no third no-data or cloud class in these tiles; cloudy and empty tiles were dropped when the dataset was built.

Those no-data pixels, if any, are excluded from the loss. Value 0 stays in the loss as the non-flood class.

## 5. Event and temporal structure

An **acquisition** is one folder: one region at one timestamp. An **event** is the geographic region, because every acquisition of that region shares a footprint. Splitting chips of the same region across train and test would leak the geography.

Regions (events): **3**. Acquisitions: **16**.

At least one event has more than one timestamp and the same chip coordinate (`x-_y-`) appears at more than one of those timestamps. That is a repeated view of the same location.

- `nebraska`: 5 timestamps, 1008 chip ids seen more than once. Example chip `x-0_y-0` at 2017-01-08T00:21:12Z, 2017-04-02T00:21:11Z, 2017-07-31T00:21:18Z, 2017-12-10T00:21:19Z.
- `northal`: 10 timestamps, 936 chip ids seen more than once. Example chip `x-0_y-0` at 2019-03-02T23:46:51Z, 2019-04-19T23:46:52Z, 2019-05-13T23:46:53Z, 2019-05-25T23:46:53Z.

HAS_REAL_TEMPORAL_SEQUENCES = true

## 6. Temporal metadata

Acquisition time is parsed from the folder name `<region>_<YYYYMMDD>t<HHMMSS>`. The PNG files themselves do not carry a datetime tag.

Earliest acquisition: **2017-01-08T00:21:12Z**.
Latest acquisition: **2019-11-21T23:47:00Z**.

## 7. Geographic metadata

Country is assigned from the published Table 1 footprint when the region name matches. Chip counts by country:

- Bangladesh: 2068 chips
- United States: 13815 chips

Bangladesh event `bangladesh` bounding box (west, south, east, north): **(90.54, 23.54, 93.74, 27.01)**. Centroid used for rainfall lookups: latitude 25.2750, longitude 92.1400.

Per-event summary:

| Event | Place | Chips | Acquisitions | Country | BBox (W,S,E,N) |
| --- | --- | --- | --- | --- | --- |
| bangladesh | Bangladesh | 2068 | 1 | Bangladesh | `[90.54, 23.54, 93.74, 27.01]` |
| nebraska | Red River North, USA | 5016 | 5 | United States | `[-100.03, 47.04, -96.08, 49.01]` |
| northal | North Alabama, USA | 8799 | 10 | United States | `[-88.31, 33.73, -85.19, 35.67]` |

## 8. Class balance

Aggregate flood-pixel share: **1.6871%** (17561279 flooded / 1040908288 labeled).

| Event | Flood pixels % |
| --- | --- |
| bangladesh | 2.755 |
| nebraska | 0.9984 |
| northal | 1.8288 |

The flood class is severely imbalanced (under 15% of labeled pixels). Step 4 must not use plain unweighted cross-entropy. Use Dice loss combined with a positive-weighted binary cross-entropy.

## Dataset completeness note

The audit that wrote this file used chips recovered from a partially corrupted Google Drive download of `train.zip` (local-header recovery). A fresh MD5-checked download (`1e95792fe0f6e3c9000abdeab2a8ab0f`) may still be finishing. Re-run `python ml/audit_dataset.py` after a clean extract if event counts change materially. The validation archive `val_with_ref_labels.zip` extracts to `ml/data/test/`.

## Machine-readable copy

The same findings are in `ml/data/audit_summary.json`, written by this script so training code reads the audit instead of a hard-coded guess.
