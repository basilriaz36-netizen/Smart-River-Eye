"""Export the extent LSTM to ONNX with a fixed window length."""

from __future__ import annotations

import sys
from pathlib import Path

import torch

sys.path.insert(0, str(Path(__file__).resolve().parent))

from lstm_model import ExtentLSTM  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]


def main() -> None:
    ckpt = torch.load(ROOT / "ml" / "models" / "extent_lstm.pt", map_location="cpu", weights_only=False)
    model = ExtentLSTM()
    model.load_state_dict(ckpt["state_dict"])
    model.eval()
    window = int(ckpt.get("window", 4))
    dummy = torch.zeros(1, window, 4)
    destination = ROOT / "ml" / "models" / "extent_lstm.onnx"
    torch.onnx.export(
        model,
        dummy,
        destination,
        input_names=["sequence"],
        output_names=["extent_fraction"],
        opset_version=17,
        dynamo=False,
    )
    print(f"wrote {destination}")


if __name__ == "__main__":
    main()
