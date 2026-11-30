# Results

Scores below were written by the training and evaluation scripts. They are this run's numbers, not hand-filled targets.

## Segmentation

The model is a compact U-Net trained from scratch on two-channel VV/VH tiles. The test chips come from events that were held out of training. See `ml/data/splits.json`.

- Flood-class Intersection over Union: **0.0071**
- Flood-class F1: **0.0135**
- Test chips scored: **120**
- Qualitative plates: `ml/models/eval_plots/pred_vs_truth.png`

### Published Sen1Floods11 comparison

Sen1Floods11 (Bonafilia et al., CVPR Workshops 2020, DOI-linked dataset family NASA released with IBM/Cloud to Street) is the citable flood-segmentation anchor for Sentinel-1. It is not the same chip set as the ETCI tiles this model was scored on, so the table is a baseline, not a head-to-head.

Figures below are copied from the quantitative comparison table in Yadav, Nascetti, and Ban, "Deep attentive fusion network for flood detection on uni-temporal Sentinel-1 data," Frontiers in Remote Sensing, 14 December 2022. That table reports earlier Sen1Floods11 Sentinel-1 results alongside their own model:

| Method | Input | IoU | F1 |
| --- | --- | --- | --- |
| FCNN (Bonafilia et al., 2020) | Sentinel-1 | 0.493 | 0.660 |
| U-Net (Konapala, Kumar, and Ahmad, 2021) | Sentinel-1 | 0.450 | 0.620 |
| Attentive U-Net (Yadav et al., 2022) | Sentinel-1 VV, VH, and VV/VH | 0.672 | 0.802 |

A same-archive comparison on the ETCI tiles themselves, for a harder three-class task (background, permanent water, flood-on-land), is in the 2026 architecture study arXiv:2606.16302, Table 1. Flood-on-land IoU there is 0.248 (F1 0.398) for a ResNet-34 U-Net and 0.313 (F1 0.477) for SegFormer-b2. Those models saw far more tiles and a different label definition than this capstone run.

## Forecasting

Branch taken: **real_temporal**.
Why: HAS_REAL_TEMPORAL_SEQUENCES = true in docs/data-contract.md, so each event keeps its own dated sequence.

HAS_REAL_TEMPORAL_SEQUENCES was true, so each geographic event kept its own dated extent series. The series are still sparse satellite revisits, not an hourly river gauge.

- RMSE, horizon 1 (next step, extent percentage): **7.0008** over 14 windows
- RMSE, horizon 2 (prediction fed back one step): **6.8131** over 12 windows
- Plot: `ml/models/lstm_plots/forecast_vs_actual.png`
- Confidence band: 10th to 90th percentile of Monte Carlo dropout samples

## Backtest on DEMO_HOLDOUT

The holdout event was excluded from segmentation training and from LSTM training.
Each acquisition contributes up to 8 chips. Segmentation scores are the mean over those chips.
The naive baseline raises an alarm when the previous extent is at least 5%.
The model baseline raises an alarm when the one-step forecast is at least 5%.
A false alarm is an alarm on a step whose actual extent stays under 5%.

- Holdout event: `bangladesh`
- Segmentation IoU (flood class): **0.0000** over 16 chips
- Segmentation F1 (flood class): **0.0000**
- Forecast RMSE (extent percentage, horizon 1): **None**
- False-alarm rate, forecast rule: **None**
- False-alarm rate, naive previous-extent rule: **None**
