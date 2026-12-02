"""Retrain LightUNet on the local ETCI-2021 Sentinel-1 chips (CPU friendly).

Protocol A (spatial transfer, no region crosses splits):
  train = northal + nebraska   (USA)
  val   = florence             (USA, threshold + early stopping chosen here only)
  test  = bangladesh           (South Asia, zero-shot, touched once at the end)

Target = flood_label OR water_body_label (all surface water visible to SAR).
Invalid pixels (VV == 0 nodata, or 255 saturated / outside swath) are excluded from loss and metrics.

Outputs (ml/models/v2/):
  lightunet_v2.pt, lightunet_v2.onnx, metrics_v2.json, history_v2.json
and the 20-image held-out sample pack in frontend/public/samples/.
"""
from __future__ import annotations

import json
import random
import time
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "ml" / "data"
OUT = ROOT / "ml" / "models" / ("v2_smoke" if __import__("os").environ.get("SMOKE") == "1" else "v2")
SAMPLES = (OUT / "samples") if "smoke" in OUT.name else ROOT / "frontend" / "public" / "samples"
OUT.mkdir(parents=True, exist_ok=True)

SEED = 42
import os
SMOKE = os.environ.get("SMOKE") == "1"
N_TRAIN = 64 if SMOKE else 2400
N_VAL = 48 if SMOKE else 500
N_TEST = 200 if SMOKE else 1400
MAX_EPOCHS = 1 if SMOKE else 9
PATIENCE = 3
BATCH = 16
torch.set_num_threads(4)
random.seed(SEED)
np.random.seed(SEED)
torch.manual_seed(SEED)


def log(*a):
    print(time.strftime("%H:%M:%S"), *a, flush=True)


# ---------------------------------------------------------------- data
def list_chips(region_prefix: str) -> list[tuple[Path, Path, Path, Path]]:
    out = []
    for split in ("train", "test"):
        for reg in sorted((DATA / split).glob(f"{region_prefix}_*")):
            t = reg / "tiles"
            for vv in sorted((t / "vv").glob("*_vv.png")):
                stem = vv.name[: -len("_vv.png")]
                vh = t / "vh" / f"{stem}_vh.png"
                fl = t / "flood_label" / f"{stem}.png"
                wb = t / "water_body_label" / f"{stem}.png"
                if vh.exists() and fl.exists() and wb.exists():
                    out.append((vv, vh, fl, wb))
    return out


def read_chip(paths):
    vv, vh, fl, wb = paths
    a = np.asarray(Image.open(vv))
    b = np.asarray(Image.open(vh))
    a = a[..., 0] if a.ndim == 3 else a
    b = b[..., 0] if b.ndim == 3 else b
    f = np.asarray(Image.open(fl))
    w = np.asarray(Image.open(wb))
    f = f[..., 0] if f.ndim == 3 else f
    w = w[..., 0] if w.ndim == 3 else w
    y = ((f > 0) | (w > 0)).astype(np.uint8)
    return a.astype(np.uint8), b.astype(np.uint8), y


def load_set(chips, n, water_rich_share=0.6, name=""):
    """Balanced selection: ~60% chips with >=1% water, rest random. Drops >40% nodata."""
    random.shuffle(chips)
    rich, poor = [], []
    want_rich = int(n * water_rich_share)
    for p in chips:
        if len(rich) >= want_rich and len(poor) >= n - want_rich:
            break
        try:
            a, b, y = read_chip(p)
        except Exception:
            continue
        valid = (a > 0) & (a < 255) & (b < 255)
        if valid.mean() < 0.6:
            continue
        wf = y[valid].mean() if valid.any() else 0
        item = (a, b, y, p)
        if wf >= 0.01 and len(rich) < want_rich:
            rich.append(item)
        elif wf < 0.01 and len(poor) < n - want_rich:
            poor.append(item)
    items = rich + poor
    random.shuffle(items)
    X = np.stack([np.stack([i[0], i[1]]) for i in items])  # N,2,H,W uint8
    Y = np.stack([i[2] for i in items])
    log(f"{name}: {len(items)} chips ({len(rich)} water-rich), water px {Y.mean()*100:.2f}%")
    return X, Y, [i[3] for i in items]


# ---------------------------------------------------------------- model
def block(i, o, drop=0.0):
    layers = [
        nn.Conv2d(i, o, 3, padding=1, bias=False), nn.BatchNorm2d(o), nn.ReLU(inplace=True),
        nn.Conv2d(o, o, 3, padding=1, bias=False), nn.BatchNorm2d(o), nn.ReLU(inplace=True),
    ]
    if drop:
        layers.append(nn.Dropout2d(drop))
    return nn.Sequential(*layers)


class LightUNet(nn.Module):
    def __init__(self, ch=(16, 32, 64, 128)):
        super().__init__()
        self.e1, self.e2, self.e3 = block(2, ch[0]), block(ch[0], ch[1]), block(ch[1], ch[2])
        self.b = block(ch[2], ch[3], drop=0.15)
        self.u3 = nn.ConvTranspose2d(ch[3], ch[2], 2, 2)
        self.d3 = block(ch[2] * 2, ch[2])
        self.u2 = nn.ConvTranspose2d(ch[2], ch[1], 2, 2)
        self.d2 = block(ch[1] * 2, ch[1])
        self.u1 = nn.ConvTranspose2d(ch[1], ch[0], 2, 2)
        self.d1 = block(ch[0] * 2, ch[0])
        self.head = nn.Conv2d(ch[0], 1, 1)

    def forward(self, x):
        e1 = self.e1(x)
        e2 = self.e2(F.max_pool2d(e1, 2))
        e3 = self.e3(F.max_pool2d(e2, 2))
        b = self.b(F.max_pool2d(e3, 2))
        d3 = self.d3(torch.cat([self.u3(b), e3], 1))
        d2 = self.d2(torch.cat([self.u2(d3), e2], 1))
        d1 = self.d1(torch.cat([self.u1(d2), e1], 1))
        return self.head(d1)


# ---------------------------------------------------------------- helpers
def normalise(xb: torch.Tensor, st) -> torch.Tensor:
    x = xb.float() / 255.0
    x[:, 0] = (x[:, 0] - st["vv_mean"]) / st["vv_std"]
    x[:, 1] = (x[:, 1] - st["vh_mean"]) / st["vh_std"]
    return x


def augment(x: torch.Tensor, y: torch.Tensor, v: torch.Tensor, st):
    if random.random() < 0.5:
        x, y, v = x.flip(-1), y.flip(-1), v.flip(-1)
    if random.random() < 0.5:
        x, y, v = x.flip(-2), y.flip(-2), v.flip(-2)
    k = random.randint(0, 3)
    if k:
        x, y, v = (torch.rot90(t, k, (-2, -1)) for t in (x, y, v))
    # speckle-like multiplicative noise in normalised space
    x = x + 0.08 * torch.randn_like(x)
    # VV-only robustness: sometimes replace VH by VV (so single-band uploads still work)
    if random.random() < 0.15:
        x = x.clone()
        x[:, 1] = x[:, 0]
    return x, y, v


def loss_fn(logits, y, valid, pos_weight=4.0):
    bce = F.binary_cross_entropy_with_logits(
        logits, y, reduction="none", pos_weight=torch.tensor(pos_weight)
    )
    bce = (bce * valid).sum() / valid.sum().clamp(min=1)
    p = torch.sigmoid(logits) * valid
    inter = (p * y).sum()
    dice = 1 - (2 * inter + 1) / (p.sum() + (y * valid).sum() + 1)
    return 0.5 * bce + 0.5 * dice


@torch.no_grad()
def predict(model, X, st, bs=32):
    model.eval()
    out = []
    for i in range(0, len(X), bs):
        xb = normalise(torch.from_numpy(X[i : i + bs]), st)
        out.append(torch.sigmoid(model(xb))[:, 0].numpy().astype(np.float16))
    return np.concatenate(out)


def scores(prob, Y, X, thr):
    valid = (X[:, 0] > 0) & (X[:, 0] < 255)
    p = (prob >= thr) & valid
    t = (Y > 0) & valid
    tp = float((p & t).sum()); fp = float((p & ~t).sum()); fn = float((~p & t).sum())
    iou = tp / max(tp + fp + fn, 1)
    prec = tp / max(tp + fp, 1); rec = tp / max(tp + fn, 1)
    f1 = 2 * prec * rec / max(prec + rec, 1e-9)
    return dict(iou=iou, f1=f1, precision=prec, recall=rec)


def chip_water_pct(mask, X):
    valid = (X[:, 0] > 0) & (X[:, 0] < 255)
    return (mask & valid).sum((1, 2)) / np.maximum(valid.sum((1, 2)), 1) * 100


# ---------------------------------------------------------------- main
def main():
    t0 = time.time()
    tr_chips = list_chips("northal") + list_chips("nebraska")
    va_chips = list_chips("florence")
    te_chips = list_chips("bangladesh")
    log("chips available", len(tr_chips), len(va_chips), len(te_chips))

    Xtr, Ytr, _ = load_set(tr_chips, N_TRAIN, 0.6, "train")
    Xva, Yva, _ = load_set(va_chips, N_VAL, 0.5, "val")
    Xte, Yte, Pte = load_set(te_chips, N_TEST, 0.5, "test")

    valid = (Xtr[:, 0] > 0) & (Xtr[:, 0] < 255)
    st = {
        "vv_mean": float(Xtr[:, 0][valid].mean() / 255), "vv_std": float(Xtr[:, 0][valid].std() / 255),
        "vh_mean": float(Xtr[:, 1][valid].mean() / 255), "vh_std": float(Xtr[:, 1][valid].std() / 255),
        "input_scale": "uint8 PNG / 255, then (x-mean)/std; channel 0 = VV, 1 = VH",
    }
    log("norm stats", st)

    model = LightUNet()
    n_params = sum(p.numel() for p in model.parameters())
    log("params", n_params)
    opt = torch.optim.AdamW(model.parameters(), lr=2e-3, weight_decay=1e-4)
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, T_max=MAX_EPOCHS)

    hist, best, best_ep, bad = [], -1.0, -1, 0
    if os.environ.get("FINALIZE_ONLY") == "1":
        hist = json.load(open(OUT / "history_v2.json"))
        best_ep = max(hist, key=lambda h: h["val_iou"])["epoch"]
    for ep in (range(1, MAX_EPOCHS + 1) if os.environ.get("FINALIZE_ONLY") != "1" else []):
        model.train()
        idx = np.random.permutation(len(Xtr))
        tl, nb = 0.0, 0
        for i in range(0, len(idx), BATCH):
            b = idx[i : i + BATCH]
            # random 128px crop (CPU budget); model is fully convolutional so inference runs at 256+
            r0, c0 = np.random.randint(0, 129, 2)
            xb = torch.from_numpy(Xtr[b][:, :, r0:r0 + 128, c0:c0 + 128].copy())
            v = ((xb[:, :1] > 0) & (xb[:, :1] < 255)).float()
            x = normalise(xb, st)
            y = torch.from_numpy(Ytr[b][:, None, r0:r0 + 128, c0:c0 + 128].astype(np.float32))
            x, y, v = augment(x, y, v, st)
            loss = loss_fn(model(x), y, v)
            opt.zero_grad(); loss.backward(); opt.step()
            tl += loss.item(); nb += 1
        sched.step()
        pv = predict(model, Xva, st)
        # val loss (no aug)
        with torch.no_grad():
            vl = []
            for i in range(0, len(Xva), 64):
                xb = torch.from_numpy(Xva[i : i + 64]); v = ((xb[:, :1] > 0) & (xb[:, :1] < 255)).float()
                vl.append(loss_fn(torch.logit(torch.from_numpy(pv[i:i+64].astype(np.float32))[:, None].clamp(1e-5, 1-1e-5)),
                                  torch.from_numpy(Yva[i:i+64][:, None].astype(np.float32)), v).item())
        s = scores(pv, Yva, Xva, 0.5)
        hist.append(dict(epoch=ep, train_loss=tl / nb, val_loss=float(np.mean(vl)), val_iou=s["iou"], val_f1=s["f1"]))
        log(f"ep {ep} train {tl/nb:.4f} val {np.mean(vl):.4f} valIoU {s['iou']:.4f} F1 {s['f1']:.4f} ({(time.time()-t0)/60:.1f} min)")
        if s["iou"] > best:
            best, best_ep, bad = s["iou"], ep, 0
            torch.save(model.state_dict(), OUT / "lightunet_v2.pt")
        else:
            bad += 1
            if bad >= PATIENCE:
                log("early stop"); break
        json.dump(hist, open(OUT / "history_v2.json", "w"), indent=2)

    model.load_state_dict(torch.load(OUT / "lightunet_v2.pt"))
    pv = predict(model, Xva, st)
    thrs = np.round(np.arange(0.2, 0.86, 0.05), 2)
    sweep = {float(t): scores(pv, Yva, Xva, t)["iou"] for t in thrs}
    thr = max(sweep, key=sweep.get)
    log("threshold (val)", thr, sweep[thr])

    pt = predict(model, Xte, st)
    test = scores(pt, Yte, Xte, thr)
    val = scores(pv, Yva, Xva, thr)
    tr_sub = np.random.choice(len(Xtr), min(600, len(Xtr)), replace=False)
    train = scores(predict(model, Xtr[tr_sub], st), Ytr[tr_sub], Xtr[tr_sub], thr)

    # baselines on test: all-dry, and Otsu-style VV threshold tuned on val
    best_b, best_bt = -1, 0
    for t in range(10, 140, 5):
        sb = scores((Xva[:, 0] < t).astype(np.float32), Yva, Xva, 0.5)["iou"]
        if sb > best_b:
            best_b, best_bt = sb, t
    vv_base = scores((Xte[:, 0] < best_bt).astype(np.float32), Yte, Xte, 0.5)

    pred_pct = chip_water_pct(pt >= thr, Xte)
    true_pct = chip_water_pct(Yte > 0, Xte)
    mae_pct = float(np.abs(pred_pct - true_pct).mean())

    metrics = dict(
        model="LightUNet v2 (16-32-64-128, 2-ch VV/VH)", params=int(n_params),
        protocol="A: train northal+nebraska (USA), val florence (USA), test bangladesh (zero-shot)",
        target="flood_label OR water_body_label", threshold=thr, best_epoch=best_ep,
        train=train, val=val, test=test,
        baseline_all_dry=dict(iou=0.0, f1=0.0),
        baseline_vv_threshold=dict(threshold_dn=best_bt, **vv_base),
        test_chip_water_pct_mae=mae_pct, n_train=len(Xtr), n_val=len(Xva), n_test=len(Xte),
        threshold_sweep_val=sweep, norm=st, minutes=(time.time() - t0) / 60,
    )
    json.dump(metrics, open(OUT / "metrics_v2.json", "w"), indent=2)
    log("TEST", test, "VV baseline", vv_base, "chip water% MAE", mae_pct)

    # ONNX export, dynamic H/W (must be multiple of 8)
    model.eval()
    dummy = torch.randn(1, 2, 256, 256)
    torch.onnx.export(model, dummy, OUT / "lightunet_v2.onnx", input_names=["input"], output_names=["logits"],
                      dynamic_axes={"input": {0: "n", 2: "h", 3: "w"}, "logits": {0: "n", 2: "h", 3: "w"}},
                      opset_version=17, dynamo=False)
    import onnxruntime as ort
    sess = ort.InferenceSession(str(OUT / "lightunet_v2.onnx"))
    xt = normalise(torch.from_numpy(Xte[:4]), st)
    diff = np.abs(sess.run(None, {"input": xt.numpy()})[0] - model(xt).detach().numpy()).max()
    log("onnx max diff", diff)
    metrics["onnx_max_abs_diff"] = float(diff)
    json.dump(metrics, open(OUT / "metrics_v2.json", "w"), indent=2)

    make_samples(pt, thr, Xte, Yte, Pte, true_pct, pred_pct)
    log("done in", (time.time() - t0) / 60, "min")


def make_samples(pt, thr, Xte, Yte, Pte, true_pct, pred_pct):
    SAMPLES.mkdir(parents=True, exist_ok=True)
    # 20 chips spread across true water% quantiles (held-out Bangladesh, never trained on)
    order = np.argsort(true_pct)
    targets = np.concatenate([[0.0, 0.5], np.linspace(1, 90, 18)])
    chosen = []
    for tq in targets:
        cand = [i for i in order if i not in chosen and ((Xte[i, 0] > 0) & (Xte[i, 0] < 255)).mean() > 0.95]
        i = min(cand, key=lambda j: abs(true_pct[j] - tq))
        chosen.append(i)
    chosen = sorted(chosen, key=lambda j: true_pct[j])
    manifest = []
    for k, i in enumerate(chosen, 1):
        sid = f"sample_{k:02d}"
        vv, vh = Xte[i, 0], Xte[i, 1]
        Image.fromarray(vv).save(SAMPLES / f"{sid}_vv.png")
        Image.fromarray(vh).save(SAMPLES / f"{sid}_vh.png")
        comp = np.stack([vv, vh, np.zeros_like(vv)], -1)  # R=VV, G=VH, B=0 -> auto-detected as SAR composite
        Image.fromarray(comp).save(SAMPLES / f"{sid}_sar.png")
        Image.fromarray((Yte[i] * 255).astype(np.uint8)).save(SAMPLES / f"{sid}_label.png")
        manifest.append(dict(id=sid, source=Pte[i][0].name.replace("_vv.png", ""), region="Bangladesh (held-out)",
                             true_water_pct=round(float(true_pct[i]), 2),
                             offline_pred_water_pct=round(float(pred_pct[i]), 2),
                             files=dict(sar=f"{sid}_sar.png", vv=f"{sid}_vv.png", vh=f"{sid}_vh.png", label=f"{sid}_label.png")))
    json.dump(dict(note="20 held-out Sentinel-1 chips (ETCI 2021, Bangladesh). Never used in training or threshold selection.",
                   threshold=thr, samples=manifest), open(SAMPLES / "manifest.json", "w"), indent=2)
    import zipfile
    with zipfile.ZipFile(SAMPLES / "smart_river_eye_samples.zip", "w", zipfile.ZIP_DEFLATED) as z:
        for f in SAMPLES.glob("sample_*"):
            z.write(f, f.name)
        z.write(SAMPLES / "manifest.json", "manifest.json")
    log("samples written", len(manifest))


if __name__ == "__main__":
    main()
