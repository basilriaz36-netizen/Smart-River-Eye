# Simulator

Four ways into `POST /ingest/scene`:

| Script | source_type | What it sends |
| --- | --- | --- |
| `replay.py` | `replay` | DEMO_HOLDOUT chips, chronological |
| `scenario.py` / `/demo/scenario` | `scenario` | Synthetic extent series for the panel |
| `upload_adapter.py` | `upload` | One VV/VH pair you choose |
| `stream.py` | `stream` | Frames from a phone/IP HTTP snapshot URL |

Shared reliability: `buffer_client.py` retries and writes `offline_buffer.jsonl` when the API is unreachable.

`--speed` on the replay shortens the pause between real scenes. It does not invent images. The dashboard eases the gauge between those scenes because Sentinel-1 revisits in this dataset are days apart.

`connectivity_loss` marks the demonstration link down so the dashboard can show a loss-of-feed state.

## Ground camera

`source_type=camera` is reserved on the same route. A labeled riverside camera set is not part of this version. The live `stream` adapter proves the ingestion path with a phone; the trained flood model remains SAR-based.
