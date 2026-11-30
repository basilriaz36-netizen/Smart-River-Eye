"""RMSE by horizon and a forecast-versus-actual plot with a confidence band.

Horizon 1 is the next acquisition. Horizon 2 feeds the horizon-1 prediction
back in as the latest extent (rainfall is held at the last observed value).
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import torch

sys.path.insert(0, str(Path(__file__).resolve().parent))

from lstm_model import ExtentLSTM  # noqa: E402
from train_lstm import windows_from_points  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]


def mc_predict(model: ExtentLSTM, window: np.ndarray, draws: int = 40) -> np.ndarray:
    model.train()  # keep dropout active
    x = torch.tensor(window, dtype=torch.float32).unsqueeze(0)
    samples = []
    with torch.no_grad():
        for _ in range(draws):
            samples.append(float(model(x).item()) * 100.0)
    model.eval()
    return np.asarray(samples)


def main() -> None:
    payload = json.loads((ROOT / "ml" / "data" / "timeseries.json").read_text(encoding="utf-8"))
    ckpt = torch.load(ROOT / "ml" / "models" / "extent_lstm.pt", map_location="cpu", weights_only=False)
    model = ExtentLSTM()
    model.load_state_dict(ckpt["state_dict"])

    errors = {1: [], 2: []}
    plot_actual = []
    plot_mean = []
    plot_low = []
    plot_high = []
    for sequence in payload["sequences"]:
        points = sequence["points"]
        samples = windows_from_points(points)
        for step, (window, target) in enumerate(samples):
            draws = mc_predict(model, window)
            mean = float(draws.mean())
            errors[1].append((mean - target * 100.0) ** 2)
            plot_actual.append(target * 100.0)
            plot_mean.append(mean)
            plot_low.append(float(np.percentile(draws, 10)))
            plot_high.append(float(np.percentile(draws, 90)))
            # Horizon 2: roll the mean prediction into the window. Rainfall stays put.
            if step + 1 < len(samples):
                nxt = samples[step + 1][0].copy()
                nxt[-1, 0] = mean / 100.0
                horizon2 = float(mc_predict(model, nxt, draws=20).mean())
                truth2 = samples[step + 1][1] * 100.0
                errors[2].append((horizon2 - truth2) ** 2)

    metrics = {
        "branch": payload["branch"],
        "reason": payload["reason"],
        "rmse_horizon_1": float(np.sqrt(np.mean(errors[1]))) if errors[1] else None,
        "rmse_horizon_2": float(np.sqrt(np.mean(errors[2]))) if errors[2] else None,
        "n_horizon_1": len(errors[1]),
        "n_horizon_2": len(errors[2]),
    }
    (ROOT / "ml" / "models" / "lstm_metrics.json").write_text(json.dumps(metrics, indent=2), encoding="utf-8")
    print(json.dumps(metrics, indent=2))

    plot_dir = ROOT / "ml" / "models" / "lstm_plots"
    plot_dir.mkdir(parents=True, exist_ok=True)
    if plot_actual:
        xs = np.arange(len(plot_actual))
        fig, ax = plt.subplots(figsize=(9, 4))
        ax.fill_between(xs, plot_low, plot_high, color="#3ddcff", alpha=0.25, label="10–90% band")
        ax.plot(xs, plot_actual, color="#10222e", label="Actual extent %")
        ax.plot(xs, plot_mean, color="#0b7a8a", label="Forecast mean")
        ax.set_xlabel("Window index")
        ax.set_ylabel("Flood extent %")
        ax.set_title(f"Extent forecast ({payload['branch']})")
        ax.legend(frameon=False)
        fig.tight_layout()
        fig.savefig(plot_dir / "forecast_vs_actual.png", dpi=120)
        plt.close(fig)

    write_forecast_section(metrics, payload)


def write_forecast_section(metrics: dict, payload: dict) -> None:
    path = ROOT / "docs" / "results.md"
    existing = path.read_text(encoding="utf-8") if path.exists() else "# Results\n\n"
    marker = "## Forecasting"
    backtest = "## Backtest on DEMO_HOLDOUT"
    head = existing
    tail = ""
    if marker in existing:
        head = existing[: existing.index(marker)].rstrip() + "\n\n"
    if backtest in existing:
        tail = "\n" + existing[existing.index(backtest) :]
        if marker in existing and existing.index(backtest) > existing.index(marker):
            head = existing[: existing.index(marker)].rstrip() + "\n\n"

    h1 = metrics["rmse_horizon_1"]
    h2 = metrics["rmse_horizon_2"]
    h1_text = "n/a" if h1 is None else f"{h1:.4f}"
    h2_text = "n/a" if h2 is None else f"{h2:.4f}"
    if payload["branch"] == "constructed":
        limitation = (
            "This is a proof-of-concept demonstration of the forecasting architecture on a "
            "constructed sequence, not a validated continuous hydrograph forecast. "
            "Each point is one flood event's extent at a single satellite timestamp, ordered by date "
            "and paired with historical rainfall at that event's location. "
            "Production deployment would need continuous satellite tasking or ground-sensor telemetry "
            "before this forecast could be treated as a hydrograph."
        )
    else:
        limitation = (
            "HAS_REAL_TEMPORAL_SEQUENCES was true, so each geographic event kept its own dated "
            "extent series. The series are still sparse satellite revisits, not an hourly river gauge."
        )
    section = f"""## Forecasting

Branch taken: **{payload['branch']}**.
Why: {payload['reason']}

{limitation}

- RMSE, horizon 1 (next step, extent percentage): **{h1_text}** over {metrics['n_horizon_1']} windows
- RMSE, horizon 2 (prediction fed back one step): **{h2_text}** over {metrics['n_horizon_2']} windows
- Plot: `ml/models/lstm_plots/forecast_vs_actual.png`
- Confidence band: 10th to 90th percentile of Monte Carlo dropout samples
"""
    path.write_text(head + section.rstrip() + "\n" + tail, encoding="utf-8")
    print(f"wrote forecasting section of {path}")


if __name__ == "__main__":
    main()
