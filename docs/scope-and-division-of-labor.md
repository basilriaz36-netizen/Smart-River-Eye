# Scope and division of labor

Smart River Eye is a two-person final-year capstone: a flood early-warning system that segments flood extent from satellite radar and forecasts the near-term extent trend.

## What this system is

The sensor is **satellite synthetic aperture radar**, not a river gauge and not a field camera. Imagery is Sentinel-1 VV and VH polarization from the NASA Flood Extent Detection dataset (DOI `10.34911/rdnt.ebk43x`, Gahlot et al. 2021; the public tiled release used here is the ETCI 2021 benchmark derived from those GeoTIFFs). A segmentation model turns each scene into a flood probability map. That map is reduced to one number, `flood_extent_percentage`: the share of valid pixels classified as flooded. Alerts, charts, and the chatbot all speak in that percentage. It is not a water level in meters.

The ingestion route `POST /ingest/scene` is source-agnostic (`replay`, `upload`, and a reserved future `camera` value). A ground camera would be a later adapter on the same contract. It is not part of this version, because no labeled camera dataset is available. That is future work, not a missing piece of the current design.

This system is a complementary layer. It does not replace the Federal Flood Commission, the Flood Forecasting Division, or the National Disaster Management Authority.

## Who owns what

| Area | Path | Owner |
| --- | --- | --- |
| Dataset audit, segmentation, forecasting, backtest | `/ml` | Member A |
| API, database, alerting, scheduler | `/backend` | Member B |
| Dashboard, demo controls, chatbot widget, PWA | `/frontend` | Member B |
| Scene replay, scenario injector, upload adapter | `/simulator` | Member B |

Owner tags are for the viva and the written report. The repository contains both halves.

## Explicit non-goals for this version

- No physical field hardware, cameras, or river-gauge telemetry.
- No international SMS provider. Dispatch goes through a configurable local Pakistani bulk messaging gateway, with email and Web Push as secondary channels.
- No claim of a validated continuous hydrograph unless `docs/data-contract.md` records `HAS_REAL_TEMPORAL_SEQUENCES = true` and the forecasting section of `docs/results.md` says the real-sequence branch was trained. Read those two files before describing the forecast in a defense.
