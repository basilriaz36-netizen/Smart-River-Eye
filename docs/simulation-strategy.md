# Simulation strategy

Smart River Eye treats physical cameras as a **deployment choice**, not a code dependency.

## Source-agnostic contract

Every scene enters the system through one route: `POST /ingest/scene`.

The API always receives:

- VV and VH rasters (or a future single-frame adapter that maps into that contract)
- `timestamp`
- `source_id`
- `source_type`: `replay` | `upload` | `stream` | `scenario` | reserved `camera`

The segmentation model, extent index, forecast, alerts, chatbot, and dashboard all consume `flood_extent_percentage`. They do not branch on hardware.

## Adapters in this version

| Adapter | Path / control | Purpose |
| --- | --- | --- |
| Holdout replay | `simulator/replay.py`, `/demo/replay/*` | Panel demo on sealed DEMO_HOLDOUT scenes |
| Scenario injector | `/demo/scenario` | Controlled calm / rising / rapid / link-down stories |
| Manual upload | `simulator/upload_adapter.py` | Ad-hoc chip testing |
| Live stream | `simulator/stream.py` | Phone or IP camera → frames posted as `source_type=stream` |

A Raspberry Pi or fixed riverside camera would be another adapter on the same contract. No backend rewrite is required.

## Why satellite radar for the trained model

Labeled data available for this capstone is Sentinel-1 SAR. Radar remains usable in cloud and darkness — the failure mode of optical cameras during the storms that matter. The live-stream adapter exists to prove the ingestion layer; the flood model itself is trained on SAR chips.

## Offline buffering

`simulator/buffer_client.py` retries failed POSTs and keeps a local JSONL buffer. That is the same reliability pattern a field device needs when connectivity drops.

## Honest demonstration rule

The public dashboard always shows the active `source_type`. Scenario rows are tagged `scenario` so synthetic demo control is never confused with replay or live capture.
