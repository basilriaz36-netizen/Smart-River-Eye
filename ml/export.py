"""Export the trained U-Net to ONNX."""

from __future__ import annotations

import sys
from pathlib import Path

import torch

sys.path.insert(0, str(Path(__file__).resolve().parent))

from model import UNet  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]


def main() -> None:
    ckpt_path = ROOT / "ml" / "models" / "flood_unet.pt"
    ckpt = torch.load(ckpt_path, map_location="cpu", weights_only=False)
    model = UNet(in_channels=2, base=ckpt["base_channels"])
    model.load_state_dict(ckpt["state_dict"])
    model.eval()
    size = int(ckpt["size"])
    dummy = torch.zeros(1, 2, size, size)
    destination = ROOT / "ml" / "models" / "flood_unet.onnx"
    torch.onnx.export(
        model,
        dummy,
        destination,
        input_names=["vv_vh"],
        output_names=["logits"],
        opset_version=17,
        dynamo=False,
    )
    print(f"wrote {destination}")


if __name__ == "__main__":
    main()
