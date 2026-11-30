"""Load the ONNX segmentation model once and build an overlay preview."""

from __future__ import annotations

import io
import json
from pathlib import Path

import numpy as np
from PIL import Image

from config import settings


class FloodModel:
    def __init__(self) -> None:
        import onnxruntime as ort

        self.size = 128
        self.stats = {"vv_mean": 0.0, "vv_std": 1.0, "vh_mean": 0.0, "vh_std": 1.0}
        stats_path = Path(settings.norm_stats_path)
        if stats_path.exists():
            self.stats = json.loads(stats_path.read_text(encoding="utf-8"))
        self.session = ort.InferenceSession(settings.model_path, providers=["CPUExecutionProvider"])
        self.input_name = self.session.get_inputs()[0].name
        shape = self.session.get_inputs()[0].shape
        if isinstance(shape[-1], int):
            self.size = int(shape[-1])

    def _band(self, raw: bytes) -> np.ndarray:
        with Image.open(io.BytesIO(raw)) as image:
            array = np.asarray(image)
        if array.ndim == 3:
            array = array[:, :, 0]
        array = array.astype(np.float32)
        image = Image.fromarray(array, mode="F").resize((self.size, self.size), Image.BILINEAR)
        return np.asarray(image, dtype=np.float32)

    def predict(self, vv_bytes: bytes, vh_bytes: bytes) -> dict:
        vv = self._band(vv_bytes)
        vh = self._band(vh_bytes)
        vv_n = (vv - self.stats["vv_mean"]) / self.stats["vv_std"]
        vh_n = (vh - self.stats["vh_mean"]) / self.stats["vh_std"]
        tensor = np.stack([vv_n, vh_n], axis=0)[None].astype(np.float32)
        logits = self.session.run(None, {self.input_name: tensor})[0]
        prob = 1.0 / (1.0 + np.exp(-logits[0, 0]))
        valid = np.ones_like(prob, dtype=bool)
        extent = float((prob >= 0.5).sum() / max(valid.sum(), 1) * 100.0)
        preview = render_overlay(vv, prob)
        vv_png = render_grayscale(vv)
        return {"extent": extent, "preview_png": preview, "vv_png": vv_png, "probability": prob}


def render_grayscale(vv: np.ndarray) -> bytes:
    gray = vv.astype(np.float32)
    gray = (gray - gray.min()) / max(float(gray.max() - gray.min()), 1e-6)
    gray_u8 = (gray * 255).astype(np.uint8)
    image = Image.fromarray(gray_u8, mode="L")
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    return buffer.getvalue()


def render_overlay(vv: np.ndarray, probability: np.ndarray) -> bytes:
    """VV grayscale under an amber flood heatmap. Alpha follows probability."""
    gray = vv.astype(np.float32)
    gray = (gray - gray.min()) / max(float(gray.max() - gray.min()), 1e-6)
    gray_u8 = (gray * 255).astype(np.uint8)
    base = np.stack([gray_u8, gray_u8, gray_u8], axis=-1).astype(np.float32)
    prob = np.clip(probability, 0, 1)[..., None]
    heat = np.zeros_like(base)
    heat[..., 0] = 255
    heat[..., 1] = 140
    heat[..., 2] = 40
    mixed = base * (1 - prob * 0.72) + heat * (prob * 0.72)
    image = Image.fromarray(mixed.astype(np.uint8), mode="RGB")
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    return buffer.getvalue()


def load_flood_model() -> FloodModel | None:
    if not Path(settings.model_path).exists():
        return None
    try:
        return FloodModel()
    except Exception as exc:
        print(f"segmentation model failed to load: {exc}")
        return None
