/**
 * In-browser flood segmentation (LightUNet v2, ONNX Runtime Web / WASM).
 * Images never leave the device. Preprocessing must match ml/scripts/train_lightunet.py:
 *   uint8 / 255 -> (x - mean) / std, channel 0 = VV, channel 1 = VH, VV == 0 is nodata.
 */

declare global {
  interface Window {
    ort?: any;
  }
}

export type InputKind = "sar_composite" | "sar_vv_only" | "sar_pair" | "optical";

export interface ModelMeta {
  threshold: number;
  norm: { vv_mean: number; vv_std: number; vh_mean: number; vh_std: number };
  test?: { iou: number; f1: number; precision: number; recall: number };
  val?: { iou: number; f1: number; precision: number; recall: number };
  train?: { iou: number; f1: number; precision: number; recall: number };
}

export interface AnalysisResult {
  kind: InputKind;
  method: "LightUNet v2 (AI)" | "Visible-band water index (heuristic, not AI)";
  width: number;
  height: number;
  waterPct: number;
  uncertainPct: number;
  confidence: number; // 0..1
  ood: boolean;
  oodReason?: string;
  nodataPct: number;
  ms: number;
  prob: Float32Array; // width*height, 0..1
  valid: Uint8Array;
  sourceRgba: Uint8ClampedArray;
}

const MAX_SIDE = 512;
let sessionPromise: Promise<any> | null = null;
let metaPromise: Promise<ModelMeta> | null = null;

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (window.ort) return resolve();
    const s = document.createElement("script");
    s.src = src;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("Could not load the AI runtime"));
    document.head.appendChild(s);
  });
}

export function getModelMeta(): Promise<ModelMeta> {
  if (!metaPromise) {
    metaPromise = fetch("/models/metrics_v2.json").then((r) => {
      if (!r.ok) throw new Error("Model metadata missing");
      return r.json();
    });
  }
  return metaPromise;
}

export function getSession(): Promise<any> {
  if (!sessionPromise) {
    sessionPromise = (async () => {
      await loadScript("/ort/ort.wasm.min.js");
      const ort = window.ort;
      ort.env.wasm.wasmPaths = "/ort/";
      ort.env.wasm.numThreads = 1;
      return ort.InferenceSession.create("/models/lightunet_v2.onnx", {
        executionProviders: ["wasm"],
        graphOptimizationLevel: "all",
      });
    })().catch((e) => {
      sessionPromise = null;
      throw e;
    });
  }
  return sessionPromise;
}

/** Decode any browser-readable image into RGBA, downscaled so the long side <= MAX_SIDE and dims % 8 == 0. */
export async function decodeImage(file: Blob | string, size?: { w: number; h: number }) {
  const img = new Image();
  img.decoding = "async";
  const url = typeof file === "string" ? file : URL.createObjectURL(file);
  img.src = url;
  try {
    await img.decode();
  } finally {
    if (typeof file !== "string") URL.revokeObjectURL(url);
  }
  const naturalW = img.naturalWidth;
  const naturalH = img.naturalHeight;
  let w = naturalW;
  let h = naturalH;
  if (!size) {
    const s = Math.min(1, MAX_SIDE / Math.max(w, h));
    w = Math.max(8, Math.round((w * s) / 8) * 8);
    h = Math.max(8, Math.round((h * s) / 8) * 8);
  } else {
    w = size.w;
    h = size.h;
  }
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(img, 0, 0, w, h);
  return { w, h, naturalW, naturalH, rgba: ctx.getImageData(0, 0, w, h).data };
}

export function detectKind(rgba: Uint8ClampedArray): InputKind {
  let gray = 0;
  let blueZero = 0;
  let n = 0;
  for (let i = 0; i < rgba.length; i += 16) {
    const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
    if (Math.abs(r - g) < 4 && Math.abs(g - b) < 4) gray++;
    if (b < 3) blueZero++;
    n++;
  }
  if (blueZero / n > 0.97 && gray / n < 0.9) return "sar_composite";
  if (gray / n > 0.97) return "sar_vv_only";
  return "optical";
}

function flip(src: Float32Array, w: number, h: number, ch: number, fx: boolean, fy: boolean) {
  const out = new Float32Array(src.length);
  for (let c = 0; c < ch; c++) {
    const o = c * w * h;
    for (let y = 0; y < h; y++) {
      const sy = fy ? h - 1 - y : y;
      for (let x = 0; x < w; x++) {
        const sx = fx ? w - 1 - x : x;
        out[o + y * w + x] = src[o + sy * w + sx];
      }
    }
  }
  return out;
}

const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));

/** Run the SAR model with 4-way flip test-time augmentation. */
export async function analyzeSar(
  vv: Uint8Array,
  vh: Uint8Array,
  w: number,
  h: number,
  kind: InputKind,
  sourceRgba: Uint8ClampedArray,
): Promise<AnalysisResult> {
  const t0 = performance.now();
  const [session, meta] = await Promise.all([getSession(), getModelMeta()]);
  const ort = window.ort;
  const { vv_mean, vv_std, vh_mean, vh_std } = meta.norm;
  const n = w * h;
  const input = new Float32Array(2 * n);
  const valid = new Uint8Array(n);
  let nodata = 0;
  let sumVV = 0;
  let sumVH = 0;
  for (let i = 0; i < n; i++) {
    const a = vv[i] / 255;
    const b = vh[i] / 255;
    input[i] = (a - vv_mean) / vv_std;
    input[n + i] = (b - vh_mean) / vh_std;
    valid[i] = vv[i] > 0 && vv[i] < 255 ? 1 : 0;
    if (!valid[i]) nodata++;
    else {
      sumVV += input[i];
      sumVH += input[n + i];
    }
  }
  const nv = Math.max(1, n - nodata);
  const zVV = sumVV / nv;
  const zVH = sumVH / nv;

  const variants: [boolean, boolean][] = [[false, false], [true, false], [false, true], [true, true]];
  const acc = new Float32Array(n);
  const votes = new Uint8Array(n);
  const thr = meta.threshold;
  for (const [fx, fy] of variants) {
    const x = fx || fy ? flip(input, w, h, 2, fx, fy) : input;
    const out = await session.run({ input: new ort.Tensor("float32", x, [1, 2, h, w]) });
    const logits = out.logits.data as Float32Array;
    const back = fx || fy ? flip(logits, w, h, 1, fx, fy) : logits;
    for (let i = 0; i < n; i++) {
      const p = sigmoid(back[i]);
      acc[i] += p / variants.length;
      if (p >= thr) votes[i]++;
    }
  }

  let water = 0, uncertain = 0, confSum = 0;
  for (let i = 0; i < n; i++) {
    if (!valid[i]) {
      acc[i] = 0;
      continue;
    }
    const p = acc[i];
    if (p >= thr) water++;
    if (votes[i] !== 0 && votes[i] !== variants.length) uncertain++;
    confSum += p >= thr ? (p - thr) / (1 - thr) : (thr - p) / thr;
  }

  let ood = false;
  let oodReason: string | undefined;
  if (Math.abs(zVV) > 2.2 || Math.abs(zVH) > 2.2) {
    ood = true;
    oodReason = "Brightness statistics are far from the Sentinel-1 training data. The image may not be calibrated SAR.";
  } else if (nodata / n > 0.4) {
    ood = true;
    oodReason = "More than 40% of the image is nodata (black or saturated white). Results cover only the valid area.";
  }

  return {
    kind,
    method: "LightUNet v2 (AI)",
    width: w,
    height: h,
    waterPct: (water / nv) * 100,
    uncertainPct: (uncertain / nv) * 100,
    confidence: Math.max(0, Math.min(1, confSum / nv)),
    ood,
    oodReason,
    nodataPct: (nodata / n) * 100,
    ms: performance.now() - t0,
    prob: acc,
    valid,
    sourceRgba,
  };
}

/** Optical / phone fallback: visible-band water index + Otsu threshold. Not the AI model. */
export function analyzeOptical(rgba: Uint8ClampedArray, w: number, h: number): AnalysisResult {
  const t0 = performance.now();
  const n = w * h;
  const idx = new Float32Array(n);
  const hist = new Uint32Array(256);
  for (let i = 0; i < n; i++) {
    const r = rgba[i * 4], g = rgba[i * 4 + 1], b = rgba[i * 4 + 2];
    // blue/green dominance over red, plus darkness (water absorbs visible light)
    const wi = (b + g * 0.5 - r * 1.5) / (r + g + b + 1);
    const dark = 1 - (r + g + b) / 765;
    const v = Math.max(0, Math.min(1, 0.5 + wi * 0.9 + (dark - 0.5) * 0.35));
    idx[i] = v;
    hist[Math.round(v * 255)]++;
  }
  // Otsu
  let sum = 0;
  for (let t = 0; t < 256; t++) sum += t * hist[t];
  let sumB = 0, wB = 0, best = 0, thr = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = n - wB;
    if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB, mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) ** 2;
    if (between > best) {
      best = between;
      thr = t;
    }
  }
  const tv = Math.max(thr / 255, 0.55);
  const prob = new Float32Array(n);
  const valid = new Uint8Array(n).fill(1);
  let water = 0, unc = 0;
  for (let i = 0; i < n; i++) {
    prob[i] = Math.max(0, Math.min(1, 0.5 + (idx[i] - tv) * 4));
    if (idx[i] >= tv) water++;
    if (Math.abs(idx[i] - tv) < 0.04) unc++;
  }
  return {
    kind: "optical",
    method: "Visible-band water index (heuristic, not AI)",
    width: w,
    height: h,
    waterPct: (water / n) * 100,
    uncertainPct: (unc / n) * 100,
    confidence: 0.5,
    ood: true,
    oodReason: "Optical/photo input. The AI model is trained on Sentinel-1 radar only, so this estimate comes from a colour heuristic.",
    nodataPct: 0,
    ms: performance.now() - t0,
    prob,
    valid,
    sourceRgba: rgba,
  };
}

export function channel(rgba: Uint8ClampedArray, c: 0 | 1 | 2): Uint8Array {
  const out = new Uint8Array(rgba.length / 4);
  for (let i = 0; i < out.length; i++) out[i] = rgba[i * 4 + c];
  return out;
}

/** Render source + cyan water overlay into a canvas. */
export function drawOverlay(canvas: HTMLCanvasElement, r: AnalysisResult, thr: number, opacity = 0.65) {
  canvas.width = r.width;
  canvas.height = r.height;
  const ctx = canvas.getContext("2d")!;
  const img = ctx.createImageData(r.width, r.height);
  const s = r.sourceRgba;
  const sar = r.kind !== "optical";
  for (let i = 0; i < r.width * r.height; i++) {
    let R = s[i * 4], G = s[i * 4 + 1], B = s[i * 4 + 2];
    if (sar) {
      R = G = B = s[i * 4]; // show VV as grayscale
    }
    const p = r.prob[i];
    if (r.valid[i] && p >= thr) {
      const a = opacity * Math.min(1, 0.55 + (p - thr) * 1.5);
      R = R * (1 - a) + 34 * a;
      G = G * (1 - a) + 211 * a;
      B = B * (1 - a) + 238 * a;
    } else if (r.valid[i] && p >= thr * 0.6) {
      const a = 0.25;
      R = R * (1 - a) + 250 * a;
      G = G * (1 - a) + 204 * a;
      B = B * (1 - a) + 21 * a;
    }
    img.data[i * 4] = R;
    img.data[i * 4 + 1] = G;
    img.data[i * 4 + 2] = B;
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}

/** Pixel IoU against a 0/255 label image of the same size. */
export function iouWithLabel(r: AnalysisResult, label: Uint8Array, thr: number) {
  let tp = 0, fp = 0, fn = 0;
  for (let i = 0; i < label.length; i++) {
    if (!r.valid[i]) continue;
    const p = r.prob[i] >= thr;
    const t = label[i] > 127;
    if (p && t) tp++;
    else if (p) fp++;
    else if (t) fn++;
  }
  return tp + fp + fn === 0 ? 1 : tp / (tp + fp + fn);
}
