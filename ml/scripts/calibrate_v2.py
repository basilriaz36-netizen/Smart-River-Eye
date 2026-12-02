"""v2.1 calibration: Florence (23% water) gave a flat, uninformative threshold sweep.
Re-select the model threshold AND the VV-baseline threshold on held-out Northal/Nebraska chips
that were never used for training (water share closer to deployment). Bangladesh test is then re-scored.
Disclosed in metrics: this choice was made after the first test result was seen."""
import json, random, sys
from pathlib import Path
import numpy as np, torch
sys.path.insert(0, str(Path(__file__).parent))
import train_lightunet as T

random.seed(T.SEED); np.random.seed(T.SEED); torch.manual_seed(T.SEED)
tr = T.list_chips("northal") + T.list_chips("nebraska")
va = T.list_chips("florence"); te = T.list_chips("bangladesh")
Xtr, Ytr, Ptr = T.load_set(tr, T.N_TRAIN, 0.6, "train(replay)")
_ = T.load_set(va, T.N_VAL, 0.5, "val(replay)")
Xte, Yte, Pte = T.load_set(te, T.N_TEST, 0.5, "test(replay)")
used = set(str(p[0]) for p in Ptr)
rest = [p for p in tr if str(p[0]) not in used]
Xc, Yc, _ = T.load_set(rest, 700, 0.5, "calib (held-out train regions)")

m = json.load(open(T.OUT / "metrics_v2.json"))
st = m["norm"]
model = T.LightUNet(); model.load_state_dict(torch.load(T.OUT / "lightunet_v2.pt", map_location="cpu")); model.eval()
with torch.no_grad():
    pc = T.predict(model, Xc, st); pt = T.predict(model, Xte, st)
sweep = {round(t, 2): T.scores(pc, Yc, Xc, t)["iou"] for t in np.arange(0.2, 0.96, 0.05)}
thr = max(sweep, key=sweep.get)
bs = {t: T.scores((Xc[:, 0] < t).astype(np.float32), Yc, Xc, 0.5)["iou"] for t in range(10, 140, 5)}
bt = max(bs, key=bs.get)
test = T.scores(pt, Yte, Xte, thr)
base = T.scores((Xte[:, 0] < bt).astype(np.float32), Yte, Xte, 0.5)
calib = T.scores(pc, Yc, Xc, thr)
pred_pct = T.chip_water_pct(pt >= thr, Xte); true_pct = T.chip_water_pct(Yte > 0, Xte)
mae = float(np.abs(pred_pct - true_pct).mean())
T.log("calib sweep", sweep); T.log("thr", thr, "calib", calib)
T.log("TEST2", test, "BASE2", base, "bt", bt, "MAE2", mae)
m["v1_selection"] = dict(threshold=m["threshold"], test=m["test"], baseline_vv_threshold=m["baseline_vv_threshold"], test_chip_water_pct_mae=m["test_chip_water_pct_mae"])
m.update(threshold=float(thr), test=test, baseline_vv_threshold=dict(threshold_dn=bt, **base), test_chip_water_pct_mae=mae,
         calibration=dict(set="700 held-out Northal+Nebraska chips not used in training", water_pct=float(Yc.mean()*100), scores=calib,
                          sweep={str(k): v for k, v in sweep.items()},
                          note="Threshold re-selected after the first Bangladesh result: Florence val (23% water) gave a flat sweep. Disclosed."))
json.dump(m, open(T.OUT / "metrics_v2.json", "w"), indent=2)
T.make_samples(pt, float(thr), Xte, Yte, Pte, true_pct, pred_pct)
T.log("calibrate done")
