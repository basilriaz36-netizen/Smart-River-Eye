"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MissionNav } from "@/components/mission-nav";
import { MissionFooter } from "@/components/mission-footer";
import {
  type AnalysisResult,
  type InputKind,
  type ModelMeta,
  analyzeOptical,
  analyzeSar,
  channel,
  decodeImage,
  detectKind,
  drawOverlay,
  getModelMeta,
  getSession,
  iouWithLabel,
} from "@/lib/flood-ai";
import { type RiskConfig, type RiskLevel, riskLevel, riskScore } from "@/lib/risk";

interface Sample {
  id: string;
  source: string;
  region: string;
  true_water_pct: number;
  files: { sar: string; vv: string; vh: string; label: string };
  site_id?: string;
  date?: string;
  split?: string;
  category?: "high" | "slight" | "none";
  true_risk_score?: number;
  true_risk_level?: RiskLevel;
  previous_sample?: string | null;
  next_sample?: string | null;
  previous_true_pct?: number | null;
  days_since_previous?: number | null;
  pair_role?: "before" | "after" | null;
  offline_pred_water_pct?: number;
}

type Cat = "all" | "high" | "slight" | "none" | "pairs";
const CAT_LABEL: Record<Exclude<Cat, "all">, string> = {
  high: "High risk",
  slight: "Slight risk",
  none: "No risk",
  pairs: "12-day pairs",
};
const CAT_STYLE: Record<"high" | "slight" | "none", string> = {
  high: "bg-risk-danger text-white",
  slight: "bg-risk-watch text-[#1b1400]",
  none: "bg-risk-normal text-white",
};

type Mode = "auto" | "sar_composite" | "sar_vv_only" | "sar_pair" | "optical";

const MODE_LABEL: Record<Mode, string> = {
  auto: "Auto-detect",
  sar_composite: "SAR composite (R=VV, G=VH)",
  sar_vv_only: "SAR single band (VV)",
  sar_pair: "SAR pair (separate VV + VH files)",
  optical: "Optical / phone photo",
};

const LEVEL_STYLE: Record<RiskLevel, string> = {
  normal: "text-risk-normal border-risk-normal/40 bg-risk-normal/10",
  watch: "text-risk-watch border-risk-watch/40 bg-risk-watch/10",
  warning: "text-risk-warning border-risk-warning/40 bg-risk-warning/10",
  danger: "text-risk-danger border-risk-danger/40 bg-risk-danger/10",
};

const GENERIC_SITE = { baseline_pct: 5, scale_pct: 15 };

interface HistoryItem {
  at: string;
  name: string;
  waterPct: number;
  risk: number;
  level: RiskLevel;
  method: string;
}

function fmt(n: number, d = 1) {
  return Number.isFinite(n) ? n.toFixed(d) : "–";
}

export function AnalyzeView() {
  const [meta, setMeta] = useState<ModelMeta | null>(null);
  const [cfg, setCfg] = useState<RiskConfig | null>(null);
  const [samples, setSamples] = useState<Sample[]>([]);
  const [modelState, setModelState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [mode, setMode] = useState<Mode>("auto");
  const [site, setSite] = useState<string>("generic");
  const [rain, setRain] = useState(40);
  const [prevPct, setPrevPct] = useState<string>("");
  const [pixelM, setPixelM] = useState(10);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [resultName, setResultName] = useState("");
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [truth, setTruth] = useState<{ pct: number; iou: number } | null>(null);
  const [opacity, setOpacity] = useState(0.65);
  const [showSource, setShowSource] = useState(false);
  const [bench, setBench] = useState<
    { id: string; truePct: number; predPct: number; iou: number }[] | null
  >(null);
  const [benchRunning, setBenchRunning] = useState(false);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [cat, setCat] = useState<Cat>("all");
  const [active, setActive] = useState<Sample | null>(null);
  const [drag, setDrag] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const vvRef = useRef<File | null>(null);
  const vhRef = useRef<File | null>(null);

  useEffect(() => {
    getModelMeta().then(setMeta).catch(() => setError("Model metadata could not be loaded."));
    fetch("/export/risk_config.json").then((r) => r.json()).then(setCfg).catch(() => undefined);
    fetch("/samples/manifest.json")
      .then((r) => r.json())
      .then((m) => setSamples(m.samples ?? []))
      .catch(() => undefined);
    try {
      const h = localStorage.getItem("sre_analyses");
      if (h) setHistory(JSON.parse(h));
    } catch {
      /* storage unavailable */
    }
    setModelState("loading");
    getSession()
      .then(() => setModelState("ready"))
      .catch(() => setModelState("error"));
  }, []);

  const thr = meta?.threshold ?? 0.5;

  useEffect(() => {
    if (result && canvasRef.current) {
      if (showSource) {
        drawOverlay(canvasRef.current, { ...result, prob: new Float32Array(result.prob.length) }, 2, 0);
      } else drawOverlay(canvasRef.current, result, thr, opacity);
    }
  }, [result, thr, opacity, showSource]);

  const siteCfg = useMemo(() => {
    if (!cfg || site === "generic") return GENERIC_SITE;
    return cfg.sites?.[site] ?? GENERIC_SITE;
  }, [cfg, site]);

  const risk = useMemo(() => {
    if (!result || !cfg) return null;
    const prev = prevPct.trim() === "" ? null : Number(prevPct);
    const score = riskScore(result.waterPct, Number.isFinite(prev as number) ? prev : null, rain, siteCfg, cfg);
    return { score, level: riskLevel(score, cfg.levels) };
  }, [result, cfg, rain, prevPct, siteCfg]);

  const saveHistory = useCallback((item: HistoryItem) => {
    setHistory((h) => {
      const next = [item, ...h].slice(0, 12);
      try {
        localStorage.setItem("sre_analyses", JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  const runOnRgba = useCallback(
    async (decoded: { w: number; h: number; rgba: Uint8ClampedArray }, chosen: Mode): Promise<AnalysisResult> => {
      const kind: InputKind = chosen === "auto" ? detectKind(decoded.rgba) : (chosen as InputKind);
      if (kind === "optical") return analyzeOptical(decoded.rgba, decoded.w, decoded.h);
      const vv = channel(decoded.rgba, 0);
      const vh = kind === "sar_composite" ? channel(decoded.rgba, 1) : vv;
      return analyzeSar(vv, vh, decoded.w, decoded.h, kind, decoded.rgba);
    },
    [],
  );

  const finish = useCallback(
    (r: AnalysisResult, name: string) => {
      setResult(r);
      setResultName(name);
      if (cfg) {
        const s = riskScore(r.waterPct, null, rain, siteCfg, cfg);
        saveHistory({
          at: new Date().toLocaleTimeString(),
          name,
          waterPct: r.waterPct,
          risk: s,
          level: riskLevel(s, cfg.levels),
          method: r.method,
        });
      }
    },
    [cfg, rain, siteCfg, saveHistory],
  );

  const analyzeFile = useCallback(
    async (file: File) => {
      setError(null);
      setTruth(null);
      if (file.size > 15 * 1024 * 1024) {
        setError("File is larger than 15 MB. Please export a smaller PNG/JPG.");
        return;
      }
      if (/\.tiff?$/i.test(file.name)) {
        setError("GeoTIFF can't be decoded in the browser. Export the VV/VH bands as 8-bit PNG (e.g. from SNAP or QGIS) and upload that instead.");
        return;
      }
      setBusy(true);
      try {
        const d = await decodeImage(file);
        setNatural({ w: d.naturalW, h: d.naturalH });
        const r = await runOnRgba(d, mode === "sar_pair" ? "auto" : mode);
        finish(r, file.name);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not analyse this image.");
      } finally {
        setBusy(false);
      }
    },
    [mode, runOnRgba, finish],
  );

  const analyzePair = useCallback(async () => {
    if (!vvRef.current || !vhRef.current) {
      setError("Choose both a VV file and a VH file.");
      return;
    }
    setError(null);
    setTruth(null);
    setBusy(true);
    try {
      const a = await decodeImage(vvRef.current);
      const b = await decodeImage(vhRef.current, { w: a.w, h: a.h });
      setNatural({ w: a.naturalW, h: a.naturalH });
      const vv = channel(a.rgba, 0);
      const vh = channel(b.rgba, 0);
      const r = await analyzeSar(vv, vh, a.w, a.h, "sar_pair", a.rgba);
      finish(r, `${vvRef.current.name} + ${vhRef.current.name}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not analyse these images.");
    } finally {
      setBusy(false);
    }
  }, [finish]);

  const analyzeSample = useCallback(
    async (s: Sample) => {
      setError(null);
      setBusy(true);
      try {
        const d = await decodeImage(`/samples/${s.files.sar}`);
        setNatural({ w: d.naturalW, h: d.naturalH });
        const r = await runOnRgba(d, "sar_composite");
        const lab = await decodeImage(`/samples/${s.files.label}`, { w: d.w, h: d.h });
        setTruth({ pct: s.true_water_pct, iou: iouWithLabel(r, channel(lab.rgba, 0), thr) });
        const sid = s.site_id || "bangladesh";
        setSite(sid);
        setPrevPct(s.previous_true_pct != null ? String(s.previous_true_pct) : "");
        setRain(0);
        setActive(s);
        finish(r, `${s.id} (${sid === "florence" ? `Florence ${s.date ?? ""}` : "held-out Bangladesh"})`);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Sample failed.");
      } finally {
        setBusy(false);
      }
    },
    [runOnRgba, finish, thr],
  );

  const runBenchmark = useCallback(async () => {
    setBenchRunning(true);
    setBench([]);
    const rows: { id: string; truePct: number; predPct: number; iou: number }[] = [];
    for (const s of samples) {
      try {
        const d = await decodeImage(`/samples/${s.files.sar}`);
        const r = await runOnRgba(d, "sar_composite");
        const lab = await decodeImage(`/samples/${s.files.label}`, { w: d.w, h: d.h });
        rows.push({ id: s.id, truePct: s.true_water_pct, predPct: r.waterPct, iou: iouWithLabel(r, channel(lab.rgba, 0), thr) });
        setBench([...rows]);
      } catch {
        /* skip */
      }
    }
    setBenchRunning(false);
  }, [samples, runOnRgba, thr]);

  const byId = useMemo(() => Object.fromEntries(samples.map((x) => [x.id, x])), [samples]);
  const counts = useMemo(
    () => ({
      all: samples.length,
      high: samples.filter((x) => x.category === "high").length,
      slight: samples.filter((x) => x.category === "slight").length,
      none: samples.filter((x) => x.category === "none").length,
      pairs: samples.filter((x) => x.pair_role).length,
    }),
    [samples],
  );
  const shown = useMemo(
    () => (cat === "all" ? samples : cat === "pairs" ? samples.filter((x) => x.pair_role) : samples.filter((x) => x.category === cat)),
    [samples, cat],
  );
  const pair = useMemo(() => {
    if (!active?.pair_role) return null;
    const before = active.pair_role === "before" ? active : byId[active.previous_sample ?? ""];
    const after = active.pair_role === "after" ? active : byId[active.next_sample ?? ""];
    return before && after ? { before, after } : null;
  }, [active, byId]);

  const benchStats = useMemo(() => {
    if (!bench || bench.length === 0) return null;
    const mae = bench.reduce((a, r) => a + Math.abs(r.predPct - r.truePct), 0) / bench.length;
    const within5 = bench.filter((r) => Math.abs(r.predPct - r.truePct) <= 5).length;
    const n = bench.length;
    const mt = bench.reduce((a, r) => a + r.truePct, 0) / n;
    const mp = bench.reduce((a, r) => a + r.predPct, 0) / n;
    let cov = 0, vt = 0, vp = 0;
    for (const r of bench) {
      cov += (r.truePct - mt) * (r.predPct - mp);
      vt += (r.truePct - mt) ** 2;
      vp += (r.predPct - mp) ** 2;
    }
    const corr = vt && vp ? cov / Math.sqrt(vt * vp) : 0;
    return { mae, within5, n, corr };
  }, [bench]);

  const areaKm2 = result && natural ? (result.waterPct / 100) * natural.w * natural.h * pixelM * pixelM / 1e6 : 0;
  const excess = result ? result.waterPct - siteCfg.baseline_pct : 0;
  const stage =
    excess <= 0 ? "Within normal channel extent" : excess < siteCfg.scale_pct * 0.33 ? "Bank-full / minor overflow" : excess < siteCfg.scale_pct * 0.75 ? "Floodplain inundation" : "Severe overland flooding";

  return (
    <div className="flex min-h-screen flex-col bg-void">
      <MissionNav />
      <main className="mx-auto w-full max-w-7xl flex-1 space-y-8 px-4 pt-20 pb-16 sm:px-6 lg:px-8">
        <header className="space-y-3">
          <p className="font-mono text-[11px] tracking-[0.2em] text-water uppercase">Hydrometric image analysis</p>
          <h1 className="font-heading text-3xl font-semibold text-ink-primary sm:text-4xl">
            Upload a satellite image. Get water extent and flood risk in seconds.
          </h1>
          <p className="max-w-3xl text-sm text-ink-muted">
            The LightUNet v2 segmentation model runs <b className="text-ink-primary">inside your browser</b> (ONNX Runtime
            WebAssembly). Your image is never uploaded to a server. It is trained on Sentinel-1 radar (VV/VH). Photos and
            optical images are handled by a clearly labelled colour heuristic instead.
          </p>
          <div className="flex flex-wrap gap-2 font-mono text-[11px]">
            <span className={`rounded border px-2 py-1 ${modelState === "ready" ? "border-risk-normal/40 text-risk-normal" : modelState === "error" ? "border-risk-danger/40 text-risk-danger" : "border-hairline text-ink-muted"}`}>
              MODEL {modelState === "ready" ? "READY" : modelState === "error" ? "FAILED TO LOAD" : "LOADING…"}
            </span>
            {meta && (
              <>
                <span className="rounded border border-hairline px-2 py-1 text-ink-muted">threshold {thr} (chosen on validation)</span>
                <span className="rounded border border-hairline px-2 py-1 text-ink-muted">
                  zero-shot test IoU {fmt((meta.test?.iou ?? 0) * 100)}%
                </span>
              </>
            )}
            <span className="rounded border border-water/30 px-2 py-1 text-water">PRIVATE · ON-DEVICE</span>
          </div>
        </header>

        <section className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
          {/* ---------------- input panel */}
          <div className="space-y-5 glow-card p-5">
            <div>
              <label className="mb-1.5 block font-mono text-[11px] tracking-wider text-ink-muted uppercase">Input type</label>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as Mode)}
                className="w-full rounded-lg border border-hairline bg-void px-3 py-2 text-sm text-ink-primary"
              >
                {(Object.keys(MODE_LABEL) as Mode[]).map((m) => (
                  <option key={m} value={m}>
                    {MODE_LABEL[m]}
                  </option>
                ))}
              </select>
            </div>

            {mode === "sar_pair" ? (
              <div className="space-y-3">
                <label className="block text-sm text-ink-muted">
                  VV band (PNG/JPG)
                  <input type="file" accept="image/*" onChange={(e) => (vvRef.current = e.target.files?.[0] ?? null)} className="mt-1 block w-full text-xs text-ink-muted file:mr-3 file:rounded file:border-0 file:bg-water/15 file:px-3 file:py-1.5 file:text-water" />
                </label>
                <label className="block text-sm text-ink-muted">
                  VH band (PNG/JPG)
                  <input type="file" accept="image/*" onChange={(e) => (vhRef.current = e.target.files?.[0] ?? null)} className="mt-1 block w-full text-xs text-ink-muted file:mr-3 file:rounded file:border-0 file:bg-water/15 file:px-3 file:py-1.5 file:text-water" />
                </label>
                <button type="button" disabled={busy} onClick={analyzePair} className="w-full rounded-lg bg-water px-4 py-2 text-sm font-semibold text-void disabled:opacity-50">
                  {busy ? "Analysing…" : "Analyse pair"}
                </button>
              </div>
            ) : (
              <label
                onDragOver={(e) => {
                  e.preventDefault();
                  setDrag(true);
                }}
                onDragLeave={() => setDrag(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDrag(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f) analyzeFile(f);
                }}
                className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-10 text-center transition-colors ${drag ? "border-water bg-water/10" : "border-hairline hover:border-water/50"}`}
              >
                <span className="font-heading text-base text-ink-primary">{busy ? "Analysing…" : "Drop an image here or click to choose"}</span>
                <span className="mt-1 text-xs text-ink-muted">PNG / JPG / WebP, up to 15 MB. Large images are downscaled to 512 px.</span>
                <input type="file" accept="image/*,.tif,.tiff" className="hidden" disabled={busy} onChange={(e) => e.target.files?.[0] && analyzeFile(e.target.files[0])} />
              </label>
            )}

            <div className="grid grid-cols-2 gap-3">
              <label className="col-span-2 block">
                <span className="mb-1 block font-mono text-[11px] tracking-wider text-ink-muted uppercase">Region calibration</span>
                <select value={site} onChange={(e) => setSite(e.target.value)} className="w-full rounded-lg border border-hairline bg-void px-3 py-2 text-sm text-ink-primary">
                  <option value="generic">Generic river (baseline 5%, scale 15%)</option>
                  {cfg &&
                    Object.keys(cfg.sites ?? {}).map((s) => (
                      <option key={s} value={s}>
                        {s} (baseline {fmt(cfg.sites![s].baseline_pct)}%)
                      </option>
                    ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block font-mono text-[11px] tracking-wider text-ink-muted uppercase">Rain 24 h: {rain} mm</span>
                <input type="range" min={0} max={200} value={rain} onChange={(e) => setRain(Number(e.target.value))} className="w-full accent-teal-300" />
              </label>
              <label className="block">
                <span className="mb-1 block font-mono text-[11px] tracking-wider text-ink-muted uppercase">Previous water %</span>
                <input value={prevPct} onChange={(e) => setPrevPct(e.target.value)} placeholder="optional" inputMode="decimal" className="w-full rounded-lg border border-hairline bg-void px-3 py-1.5 text-sm text-ink-primary" />
              </label>
              <label className="col-span-2 block">
                <span className="mb-1 block font-mono text-[11px] tracking-wider text-ink-muted uppercase">Ground pixel size (original image): {pixelM} m</span>
                <input type="range" min={1} max={60} value={pixelM} onChange={(e) => setPixelM(Number(e.target.value))} className="w-full accent-teal-300" />
              </label>
            </div>
            {error && <p className="rounded-lg border border-risk-danger/40 bg-risk-danger/10 px-3 py-2 text-sm text-risk-danger">{error}</p>}
          </div>

          {/* ---------------- result panel */}
          <div className="space-y-4 glow-card p-5">
            {!result ? (
              <div className="flex h-full min-h-[320px] flex-col items-center justify-center gap-2 text-center text-ink-muted">
                <div className="h-16 w-16 animate-pulse rounded-full border border-water/40" />
                <p className="text-sm">Upload an image or pick one of the {samples.length || 50} test samples below.</p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-mono text-[11px] text-ink-muted">{resultName}</p>
                    <p className={`font-mono text-[11px] ${result.method.includes("AI") && !result.method.includes("not") ? "text-water" : "text-risk-watch"}`}>{result.method}</p>
                  </div>
                  <div className="flex items-center gap-3 text-xs text-ink-muted">
                    <label className="flex items-center gap-1">
                      <input type="checkbox" checked={showSource} onChange={(e) => setShowSource(e.target.checked)} /> source only
                    </label>
                    <input type="range" min={0.1} max={1} step={0.05} value={opacity} onChange={(e) => setOpacity(Number(e.target.value))} className="w-24 accent-teal-300" aria-label="Overlay opacity" />
                  </div>
                </div>
                <div className="overflow-hidden rounded-xl border border-hairline bg-black">
                  <canvas ref={canvasRef} className="mx-auto block max-h-[440px] w-full object-contain [image-rendering:pixelated]" />
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <Stat label="Water extent" value={`${fmt(result.waterPct)}%`} accent />
                  <Stat label="Flood risk" value={risk ? `${fmt(risk.score, 0)}/100` : "–"} />
                  <Stat label="Confidence" value={`${fmt(result.confidence * 100, 0)}%`} />
                  <Stat label="Uncertain px" value={`${fmt(result.uncertainPct)}%`} />
                </div>
                {risk && (
                  <div className={`rounded-xl border px-4 py-3 ${LEVEL_STYLE[risk.level]}`}>
                    <p className="font-heading text-lg font-semibold uppercase">{risk.level}</p>
                    <p className="text-sm opacity-90">
                      {stage}. Extent is {excess >= 0 ? "+" : ""}
                      {fmt(excess)} pp vs. the regional baseline ({fmt(siteCfg.baseline_pct)}%). Estimated inundated area ≈{" "}
                      <b>{fmt(areaKm2, 2)} km²</b> at {pixelM} m pixels.
                    </p>
                  </div>
                )}
                {truth && (
                  <div className="grid grid-cols-3 gap-3 rounded-xl border border-water/30 bg-water/5 p-3 text-center">
                    <Stat label="Ground truth" value={`${fmt(truth.pct)}%`} />
                    <Stat label="Abs. error" value={`${fmt(Math.abs(result.waterPct - truth.pct))} pp`} />
                    <Stat label="Pixel IoU" value={`${fmt(truth.iou * 100)}%`} />
                  </div>
                )}
                {result.ood && <p className="rounded-lg border border-risk-watch/40 bg-risk-watch/10 px-3 py-2 text-xs text-risk-watch">⚠ {result.oodReason}</p>}
                <p className="font-mono text-[10px] text-ink-muted">
                  {result.width}×{result.height}px analysed · {result.kind} · nodata {fmt(result.nodataPct)}% · {fmt(result.ms, 0)} ms ·
                  4-way flip test-time augmentation · risk = 100·(0.60·extent + 0.25·trend + 0.15·rain)
                </p>
              </>
            )}
          </div>
        </section>

        {/* ---------------- samples */}
        <section className="space-y-4 glow-card p-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-heading text-xl font-semibold text-ink-primary">{samples.length || 50} test images, sorted by flood risk</h2>
              <p className="max-w-3xl text-sm text-ink-muted">
                Real Sentinel-1 radar chips with expert water labels (ETCI 2021). <b>#01–20</b>: Bangladesh, never seen in training.{" "}
                <b>#21–50</b>: Hurricane Florence, USA, a validation region never used to train weights, including before/after
                pairs taken <b>12 days apart</b> where the flood risk climbed to WARNING. The colour tag is the risk computed from the
                expert label with our published formula; clicking a tile runs the model and fills in the region and previous-pass water.
              </p>
            </div>
            <div className="flex gap-2">
              <a href="/samples/smart_river_eye_samples.zip" download className="rounded-lg border border-hairline px-3 py-2 text-sm text-ink-primary hover:border-water/50">
                Download all {samples.length || 50} (.zip)
              </a>
              <button type="button" onClick={runBenchmark} disabled={benchRunning || modelState !== "ready"} className="rounded-lg bg-water px-3 py-2 text-sm font-semibold text-void disabled:opacity-50">
                {benchRunning ? `Running ${bench?.length ?? 0}/${samples.length}…` : "Run live benchmark"}
              </button>
            </div>
          </div>
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter samples by risk">
            {(["all", "high", "slight", "none", "pairs"] as Cat[]).map((c) => (
              <button
                key={c}
                type="button"
                role="tab"
                aria-selected={cat === c}
                onClick={() => setCat(c)}
                className={`rounded-full border px-3 py-1 text-xs ${cat === c ? "border-water bg-water/10 font-semibold text-ink-primary" : "border-hairline text-ink-muted hover:text-ink-primary"}`}
              >
                {c === "all" ? "All" : CAT_LABEL[c]} <span className="font-mono">({counts[c]})</span>
              </button>
            ))}
          </div>

          {active && (
            <div className="rounded-xl border border-hairline bg-black/[0.02] p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <b className="font-mono">{active.id.replace("sample_", "#")}</b>
                <span className="text-ink-muted">{active.region}{active.date ? ` · ${active.date}` : ""}</span>
                {active.category && (
                  <span className={`rounded px-1.5 py-0.5 font-mono text-[10px] uppercase ${CAT_STYLE[active.category]}`}>{CAT_LABEL[active.category]}</span>
                )}
                {active.true_risk_score != null && (
                  <span className="text-ink-muted">
                    Expert-label risk <b className="text-ink-primary">{fmt(active.true_risk_score, 0)}</b> ({active.true_risk_level})
                  </span>
                )}
              </div>
              {pair && (
                <div className="mt-3 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                  {[pair.before, null, pair.after].map((x, i) =>
                    x ? (
                      <button key={x.id} type="button" onClick={() => analyzeSample(x)} disabled={busy} className={`flex items-center gap-2 rounded-lg border p-2 text-left ${active.id === x.id ? "border-water" : "border-hairline"}`}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={`/samples/${x.files.vv}`} alt={x.id} className="h-14 w-14 rounded object-cover" />
                        <span className="text-xs leading-snug">
                          <b>{i === 0 ? "Before" : "After"}</b> · {x.date}
                          <br />
                          Water {fmt(x.true_water_pct)}% · risk {fmt(x.true_risk_score ?? 0, 0)} ({x.true_risk_level})
                        </span>
                      </button>
                    ) : (
                      <span key="arrow" className="text-center font-mono text-xs text-ink-muted">
                        12 days →
                        <br />
                        {pair.before.true_risk_level !== pair.after.true_risk_level ? (
                          <b className="text-risk-danger">escalated</b>
                        ) : (
                          <b>+{fmt(pair.after.true_water_pct - pair.before.true_water_pct)} pp</b>
                        )}
                      </span>
                    ),
                  )}
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-4 gap-2 sm:grid-cols-5 lg:grid-cols-10">
            {shown.map((s) => (
              <button key={s.id} type="button" onClick={() => analyzeSample(s)} disabled={busy} className={`group relative overflow-hidden rounded-lg border text-left hover:border-water/60 ${active?.id === s.id ? "border-water ring-1 ring-water" : "border-hairline"}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/samples/${s.files.vv}`} alt={s.id} className="aspect-square w-full object-cover opacity-80 group-hover:opacity-100" loading="lazy" />
                {s.category && (
                  <span className={`absolute top-1 left-1 rounded px-1 font-mono text-[9px] uppercase ${CAT_STYLE[s.category]}`}>
                    {s.category === "none" ? "no risk" : s.category}
                  </span>
                )}
                {s.pair_role && (
                  <span className="absolute top-1 right-1 rounded bg-black/70 px-1 font-mono text-[9px] text-white">
                    {s.pair_role === "before" ? "D0" : "D+12"}
                  </span>
                )}
                <div className="px-1.5 py-1 font-mono text-[10px] text-ink-muted">
                  {s.id.replace("sample_", "#")} · {fmt(s.true_water_pct, 0)}%
                </div>
              </button>
            ))}
          </div>
          {bench && bench.length > 0 && (
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <BenchScatter rows={bench} />
              {benchStats && (
                <div className="grid grid-cols-2 content-start gap-3">
                  <Stat label="Images" value={`${benchStats.n}/${samples.length}`} />
                  <Stat label="Mean abs. error" value={`${fmt(benchStats.mae)} pp`} accent />
                  <Stat label="Within ±5 pp" value={`${benchStats.within5}/${benchStats.n}`} />
                  <Stat label="Correlation r" value={fmt(benchStats.corr, 3)} />
                  <p className="col-span-2 text-xs text-ink-muted">
                    Computed live in this browser against the expert labels. Points on the diagonal are perfect predictions.
                  </p>
                  <p className="mt-2 rounded-lg border border-risk-watch/40 bg-risk-watch/5 px-3 py-2 text-xs leading-relaxed text-ink-primary">
                    <b>Read this honestly:</b> Bangladesh (#01–20) is a hard, unseen country. In most of these chips the pixels labelled
                    &ldquo;water&rdquo; are nearly as bright on radar as dry land (mean VV ≈ 95–130 vs ≈ 140 for land; open water is ≈ 30).
                    They mark flooded paddy and vegetation, which a radar-darkness model trained on US rivers does not see. Where the
                    water is open and dark (e.g. sample #06), the model matches the label almost exactly (16.6 % vs 16.5 %).
                    Fixing this needs South-Asian training chips. That is our next step, not a hidden failure.
                  </p>
                </div>
              )}
            </div>
          )}
        </section>

        {history.length > 0 && (
          <section className="glow-card p-5">
            <h2 className="mb-3 font-heading text-lg font-semibold text-ink-primary">Recent analyses (this device)</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="font-mono text-[11px] text-ink-muted uppercase">
                  <tr>
                    <th className="py-1 pr-4">Time</th>
                    <th className="pr-4">Image</th>
                    <th className="pr-4">Water</th>
                    <th className="pr-4">Risk</th>
                    <th>Method</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((h, i) => (
                    <tr key={i} className="border-t border-hairline text-ink-primary">
                      <td className="py-1.5 pr-4 font-mono text-xs">{h.at}</td>
                      <td className="max-w-[16rem] truncate pr-4">{h.name}</td>
                      <td className="pr-4">{fmt(h.waterPct)}%</td>
                      <td className="pr-4">
                        <span className={`rounded border px-1.5 py-0.5 text-xs ${LEVEL_STYLE[h.level]}`}>
                          {fmt(h.risk, 0)} {h.level}
                        </span>
                      </td>
                      <td className="text-xs text-ink-muted">{h.method}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>
      <MissionFooter mock={false} />
    </div>
  );
}

function Stat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="rounded-lg border border-hairline bg-void/60 px-3 py-2">
      <p className="font-mono text-[10px] tracking-wider text-ink-muted uppercase">{label}</p>
      <p className={`font-heading text-xl font-semibold ${accent ? "text-water" : "text-ink-primary"}`}>{value}</p>
    </div>
  );
}

function BenchScatter({ rows }: { rows: { id: string; truePct: number; predPct: number }[] }) {
  const S = 260, P = 32;
  const max = Math.max(20, ...rows.map((r) => Math.max(r.truePct, r.predPct))) * 1.05;
  const x = (v: number) => P + (v / max) * (S - P - 8);
  const y = (v: number) => S - P - (v / max) * (S - P - 8);
  const ticks = [0, max / 2, max].map((t) => Math.round(t));
  return (
    <svg viewBox={`0 0 ${S} ${S}`} className="w-full max-w-md rounded-xl border border-hairline bg-void/60" role="img" aria-label="Predicted versus true water percentage">
      <line x1={x(0)} y1={y(0)} x2={x(max)} y2={y(max)} stroke="rgba(22,34,44,0.25)" strokeDasharray="4 4" />
      <line x1={x(0)} y1={y(0)} x2={x(max)} y2={y(0)} stroke="rgba(22,34,44,0.15)" />
      <line x1={x(0)} y1={y(0)} x2={x(0)} y2={y(max)} stroke="rgba(22,34,44,0.15)" />
      {ticks.map((t) => (
        <g key={t} fontSize="8" fill="#566470" fontFamily="monospace">
          <text x={x(t)} y={S - P + 12} textAnchor="middle">{t}</text>
          <text x={P - 4} y={y(t) + 3} textAnchor="end">{t}</text>
        </g>
      ))}
      <text x={S / 2} y={S - 4} fontSize="9" fill="#566470" textAnchor="middle">true water %</text>
      <text x={10} y={S / 2} fontSize="9" fill="#566470" textAnchor="middle" transform={`rotate(-90 10 ${S / 2})`}>predicted %</text>
      {rows.map((r) => (
        <circle key={r.id} cx={x(r.truePct)} cy={y(r.predPct)} r={4} fill="#0C6196" fillOpacity={0.85} stroke="#FFFFFF">
          <title>{`${r.id}: true ${r.truePct.toFixed(1)}%, predicted ${r.predPct.toFixed(1)}%`}</title>
        </circle>
      ))}
    </svg>
  );
}
