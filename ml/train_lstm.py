"""Train the extent LSTM.

Read the branch recorded by build_timeseries.py (itself read from the data
contract) and do not relabel a constructed series as a hydrograph.
"""

from __future__ import annotations

import json
import math
import sys
from pathlib import Path

import numpy as np
import torch

sys.path.insert(0, str(Path(__file__).resolve().parent))

from lstm_model import ExtentLSTM  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
WINDOW = 4


def day_sin(timestamp: str) -> float:
    if not timestamp or len(timestamp) < 10:
        return 0.0
    month = int(timestamp[5:7])
    day = int(timestamp[8:10])
    doy = (month - 1) * 30 + day
    return math.sin(2 * math.pi * doy / 365.0)


def windows_from_points(points: list[dict]) -> list[tuple[np.ndarray, float]]:
    rows = []
    for index, point in enumerate(points):
        trailing = [points[max(0, index - 2)]["precip_mm"], points[max(0, index - 1)]["precip_mm"], point["precip_mm"]]
        rows.append(
            [
                point["extent_predicted"] / 100.0,
                point["precip_mm"] / 50.0,
                sum(trailing) / 150.0,
                day_sin(point["timestamp"]),
            ]
        )
    samples = []
    if len(rows) <= WINDOW:
        return samples
    matrix = np.asarray(rows, dtype=np.float32)
    targets = np.asarray([point["extent_predicted"] / 100.0 for point in points], dtype=np.float32)
    for start in range(0, len(rows) - WINDOW):
        samples.append((matrix[start : start + WINDOW], float(targets[start + WINDOW])))
    return samples


def main() -> None:
    payload = json.loads((ROOT / "ml" / "data" / "timeseries.json").read_text(encoding="utf-8"))
    samples = []
    for sequence in payload["sequences"]:
        samples.extend(windows_from_points(sequence["points"]))
    if len(samples) < 2:
        raise SystemExit(
            f"Not enough forecast windows ({len(samples)}). "
            "The architecture file is still valid; training needs longer sequences."
        )
    print(f"branch={payload['branch']} windows={len(samples)}")
    print(payload["reason"])
    rng = np.random.default_rng(4)
    order = rng.permutation(len(samples))
    cut = max(1, int(0.8 * len(samples)))
    train_idx = order[:cut]
    val_idx = order[cut:]
    if len(val_idx) == 0:
        val_idx = train_idx[:1]

    model = ExtentLSTM()
    optimizer = torch.optim.Adam(model.parameters(), lr=1e-3)
    loss_fn = torch.nn.MSELoss()
    best = float("inf")
    history = []
    destination = ROOT / "ml" / "models" / "extent_lstm.pt"

    def batch(indices):
        xs = torch.tensor(np.stack([samples[i][0] for i in indices]), dtype=torch.float32)
        ys = torch.tensor([samples[i][1] for i in indices], dtype=torch.float32)
        return xs, ys

    for epoch in range(1, 81):
        model.train()
        xs, ys = batch(train_idx)
        optimizer.zero_grad(set_to_none=True)
        pred = model(xs)
        loss = loss_fn(pred, ys)
        loss.backward()
        optimizer.step()
        model.eval()
        with torch.no_grad():
            vx, vy = batch(val_idx)
            # Dropout is part of the trained model; validation uses eval() so the point forecast is stable.
            vloss = float(loss_fn(model(vx), vy).item())
        history.append({"epoch": epoch, "train_loss": float(loss.item()), "val_loss": vloss})
        if vloss < best:
            best = vloss
            torch.save({"state_dict": model.state_dict(), "window": WINDOW, "branch": payload["branch"]}, destination)
        if epoch % 20 == 0:
            print(f"epoch {epoch} train {loss.item():.4f} val {vloss:.4f}")
    (ROOT / "ml" / "models" / "lstm_history.json").write_text(json.dumps(history, indent=2), encoding="utf-8")
    print(f"saved {destination}")


if __name__ == "__main__":
    main()
