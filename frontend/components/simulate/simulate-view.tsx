"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Volume2 } from "lucide-react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { MissionNav } from "@/components/mission-nav";
import { MissionFooter } from "@/components/mission-footer";
import { type RiskConfig, type RiskLevel, riskLevel, riskScore } from "@/lib/risk";

interface Tick {
  hour: number;
  rain: number; // mm/h this hour
  extent: number;
  forecast?: number;
  risk: number;
  stage: number;
}

const LEVEL_COLOR: Record<RiskLevel, string> = {
  normal: "#16803D",
  watch: "#A87800",
  warning: "#D6580C",
  danger: "#C41E1E",
};

const URDU_LEVEL: Record<RiskLevel, string> = {
  normal: "معمول",
  watch: "نگرانی",
  warning: "انتباہ",
  danger: "خطرہ",
};

const SCENARIOS = [
  { id: "calm", label: "Dry season", rain: 0, extent: 4 },
  { id: "monsoon", label: "Monsoon onset", rain: 6, extent: 7 },
  { id: "cloudburst", label: "Cloudburst", rain: 30, extent: 9 },
  { id: "recession", label: "Post-flood recession", rain: 0, extent: 32 },
];

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Spoken alert via the browser's Web Speech API (Urdu voice when the device has one). */
function speak(text: string, lang: "en" | "ur") {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return false;
  const synth = window.speechSynthesis;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const voices = synth.getVoices();
  const v = lang === "ur" ? voices.find((x) => x.lang.toLowerCase().startsWith("ur")) ?? voices.find((x) => x.lang.toLowerCase().startsWith("hi")) : voices.find((x) => x.lang.toLowerCase().startsWith("en"));
  if (lang === "ur" && !v) return false;
  if (v) u.voice = v;
  u.lang = lang === "ur" ? v?.lang ?? "ur-PK" : "en-US";
  u.rate = 0.95;
  synth.speak(u);
  return true;
}

export function SimulateView() {
  const [cfg, setCfg] = useState<RiskConfig | null>(null);
  const [site, setSite] = useState("redrivernorth");
  const [rain, setRain] = useState(12); // mm/h
  const [drain, setDrain] = useState(4); // % recession per 24h toward baseline
  const [extent, setExtent] = useState(6);
  const [running, setRunning] = useState(false);
  const [speed, setSpeed] = useState(2); // sim hours per second
  const [series, setSeries] = useState<Tick[]>([]);
  const [alerts, setAlerts] = useState<{ hour: number; level: RiskLevel }[]>([]);
  const [voiceOn, setVoiceOn] = useState(false);
  const [urduVoiceMissing, setUrduVoiceMissing] = useState(false);
  const state = useRef({ hour: 0, extent: 6, rainWindow: [] as number[], lastLevel: "normal" as RiskLevel });

  useEffect(() => {
    fetch("/export/risk_config.json").then((r) => r.json()).then(setCfg).catch(() => undefined);
  }, []);

  const siteCfg = useMemo(() => cfg?.sites?.[site] ?? { baseline_pct: 4, scale_pct: 16 }, [cfg, site]);

  const stageOf = useCallback(
    (e: number) => 1.2 + 6.3 * Math.sqrt(clamp(e / 100, 0, 1)),
    [],
  );

  // One simulated hour
  const step = useCallback(
    (rainNow: number) => {
      if (!cfg) return;
      const s = state.current;
      const gain = cfg.storm.gain_pct_per_mm;
      const prev = s.extent;
      const rise = gain * rainNow * (1 - prev / 100);
      const recede = (drain / 100 / 24) * Math.max(0, prev - siteCfg.baseline_pct);
      s.extent = clamp(prev + rise - recede, 0, cfg.storm.cap_pct);
      s.hour += 1;
      s.rainWindow.push(rainNow);
      if (s.rainWindow.length > 24) s.rainWindow.shift();
      const rain24 = s.rainWindow.reduce((a, b) => a + b, 0);
      const prev24 = series.length >= 24 ? series[series.length - 24].extent : series[0]?.extent ?? prev;
      const score = riskScore(s.extent, prev24, rain24, siteCfg, cfg);
      const lvl = riskLevel(score, cfg.levels);
      // 12-hour-ahead persistence-of-forcing forecast
      let f = s.extent;
      for (let k = 0; k < 12; k++) f = clamp(f + gain * rainNow * (1 - f / 100) - (drain / 100 / 24) * Math.max(0, f - siteCfg.baseline_pct), 0, cfg.storm.cap_pct);
      const tick: Tick = { hour: s.hour, rain: rainNow, extent: s.extent, forecast: f, risk: score, stage: stageOf(s.extent) };
      setSeries((cur) => [...cur.slice(-119), tick]);
      setExtent(s.extent);
      const order: RiskLevel[] = ["normal", "watch", "warning", "danger"];
      if (order.indexOf(lvl) > order.indexOf(s.lastLevel) && order.indexOf(lvl) >= 2) {
        setAlerts((a) => [{ hour: s.hour, level: lvl }, ...a].slice(0, 6));
        if (voiceOn) speak(`Smart River Eye ${lvl} alert at ${site}. Move to higher ground and follow official instructions.`, "en");
      }
      s.lastLevel = lvl;
    },
    [cfg, drain, siteCfg, stageOf, series, voiceOn, site],
  );

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => step(rain), 1000 / speed);
    return () => window.clearInterval(id);
  }, [running, speed, rain, step]);

  const reset = useCallback(
    (e: number, r: number) => {
      state.current = { hour: 0, extent: e, rainWindow: [], lastLevel: "normal" };
      setExtent(e);
      setRain(r);
      setSeries([]);
      setAlerts([]);
    },
    [],
  );

  const setManualExtent = (v: number) => {
    state.current.extent = v;
    setExtent(v);
  };

  const last = series[series.length - 1];
  const rain24 = state.current.rainWindow.reduce((a, b) => a + b, 0);
  const prevForRisk = series.length >= 24 ? series[series.length - 24].extent : series[0]?.extent ?? null;
  const score = cfg ? riskScore(extent, prevForRisk, rain24, siteCfg, cfg) : 0;
  const level: RiskLevel = cfg ? riskLevel(score, cfg.levels) : "normal";
  const stage = stageOf(extent);
  const dangerStage = cfg ? stageOf(siteCfg.baseline_pct + siteCfg.scale_pct * ((cfg.levels.danger / 100) / 0.6)) : 6;

  return (
    <div className="flex min-h-screen flex-col bg-void">
      <MissionNav />
      <main className="mx-auto w-full max-w-7xl flex-1 space-y-6 px-4 pt-20 pb-16 sm:px-6 lg:px-8">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-2">
            <p className="font-mono text-[11px] tracking-[0.2em] text-water uppercase">Flood simulator · manual control</p>
            <h1 className="font-heading text-3xl font-semibold text-ink-primary sm:text-4xl">Drive the river. Watch the risk engine react.</h1>
            <p className="max-w-3xl text-sm text-ink-muted">
              Set rainfall and drainage, or grab the water level directly. The production risk formula (§5.5, identical to
              the backend and checked against golden tests) re-scores every simulated hour and fires alert previews on
              escalation.
            </p>
          </div>
          <span className="rounded border border-risk-watch/40 bg-risk-watch/10 px-2 py-1 font-mono text-[11px] text-risk-watch">SIMULATED · NOT A REAL FORECAST</span>
        </header>

        <section className="grid gap-6 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
          <div className="space-y-5 glow-card p-5">
            <div className="flex flex-wrap gap-2">
              {SCENARIOS.map((s) => (
                <button key={s.id} type="button" onClick={() => reset(s.extent, s.rain)} className="rounded-full border border-hairline px-3 py-1 text-xs text-ink-primary hover:border-water/60">
                  {s.label}
                </button>
              ))}
            </div>
            <label className="block">
              <span className="mb-1 block font-mono text-[11px] tracking-wider text-ink-muted uppercase">Site calibration</span>
              <select value={site} onChange={(e) => setSite(e.target.value)} className="w-full rounded-lg border border-hairline bg-void px-3 py-2 text-sm text-ink-primary">
                {Object.keys(cfg?.sites ?? { redrivernorth: 1 }).map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </label>
            <Slider label="Water extent (manual)" unit="%" value={extent} min={0} max={95} step={0.5} onChange={setManualExtent} accent />
            <Slider label="Rain intensity" unit=" mm/h" value={rain} min={0} max={80} step={1} onChange={setRain} />
            <Slider label="Drainage / recession" unit=" %/day" value={drain} min={0} max={30} step={1} onChange={setDrain} />
            <Slider label="Simulation speed" unit=" h/s" value={speed} min={1} max={12} step={1} onChange={setSpeed} />
            <div className="flex gap-2">
              <button type="button" onClick={() => setRunning((r) => !r)} disabled={!cfg} className={`flex-1 rounded-lg px-4 py-2 text-sm font-semibold ${running ? "border border-risk-warning/60 text-risk-warning" : "bg-water text-void"}`}>
                {running ? "Pause" : "▶ Run simulation"}
              </button>
              <button type="button" onClick={() => step(rain)} disabled={!cfg || running} className="rounded-lg border border-hairline px-3 py-2 text-sm text-ink-primary disabled:opacity-40">
                +1 h
              </button>
              <button type="button" onClick={() => reset(siteCfg.baseline_pct, 0)} className="rounded-lg border border-hairline px-3 py-2 text-sm text-ink-muted">
                Reset
              </button>
            </div>
          </div>

          <div className="space-y-4">
            <div className="grid gap-4 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
              <RiverSection stage={stage} dangerStage={dangerStage} level={level} rain={rain} />
              <div className="grid grid-cols-2 gap-3">
                <Big label="Risk score" value={score.toFixed(0)} sub="/100" color={LEVEL_COLOR[level]} />
                <Big label="Alert level" value={level.toUpperCase()} color={LEVEL_COLOR[level]} />
                <Big label="Water extent" value={extent.toFixed(1)} sub="%" color="#0C6196" />
                <Big label="Gauge stage*" value={stage.toFixed(2)} sub=" m" color="#16222C" />
                <Big label="Rain (24 h)" value={rain24.toFixed(0)} sub=" mm" color="#16222C" />
                <Big label="+12 h forecast" value={(last?.forecast ?? extent).toFixed(1)} sub="%" color="#7C3AED" />
              </div>
            </div>

            <div className="glow-card p-4">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="font-heading text-sm font-semibold text-ink-primary">Live trajectory (simulated hours)</h2>
                <span className="font-mono text-[10px] text-ink-muted">T+{state.current.hour} h</span>
              </div>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={series} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
                    <CartesianGrid stroke="rgba(22,34,44,0.06)" vertical={false} />
                    <XAxis dataKey="hour" tick={{ fill: "#566470", fontSize: 10 }} />
                    <YAxis yAxisId="l" domain={[0, 100]} tick={{ fill: "#566470", fontSize: 10 }} />
                    <YAxis yAxisId="r" orientation="right" domain={[0, 80]} hide />
                    <Tooltip contentStyle={{ background: "#FFFFFF", border: "1px solid rgba(22,34,44,0.1)", fontSize: 12 }} formatter={(v: number) => v.toFixed(1)} />
                    {cfg && (
                      <>
                        <ReferenceLine yAxisId="l" y={cfg.levels.watch} stroke="#A87800" strokeDasharray="3 3" />
                        <ReferenceLine yAxisId="l" y={cfg.levels.warning} stroke="#D6580C" strokeDasharray="3 3" />
                        <ReferenceLine yAxisId="l" y={cfg.levels.danger} stroke="#C41E1E" strokeDasharray="3 3" />
                      </>
                    )}
                    <Area yAxisId="r" type="step" dataKey="rain" name="rain mm/h" fill="rgba(37,99,235,0.18)" stroke="rgba(37,99,235,0.5)" isAnimationActive={false} />
                    <Line yAxisId="l" type="monotone" dataKey="extent" name="extent %" stroke="#0C6196" strokeWidth={2} dot={false} isAnimationActive={false} />
                    <Line yAxisId="l" type="monotone" dataKey="forecast" name="+12h forecast %" stroke="#7C3AED" strokeDasharray="4 3" dot={false} isAnimationActive={false} />
                    <Line yAxisId="l" type="monotone" dataKey="risk" name="risk" stroke="#D6580C" strokeWidth={2} dot={false} isAnimationActive={false} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
              <p className="mt-1 font-mono text-[10px] text-ink-muted">
                cyan = extent · orange = risk · violet = +12 h forecast · blue = rain · dashed = watch/warning/danger. *Stage comes from an illustrative
                extent→stage rating curve. SAR measures extent, not height.
              </p>
            </div>

            <div className="glow-card p-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-heading text-sm font-semibold text-ink-primary">Alert previews (WhatsApp · EN / اردو) · preview only, nothing is sent</h2>
                <label className="flex items-center gap-2 text-xs text-ink-muted">
                  <input type="checkbox" checked={voiceOn} onChange={(e) => setVoiceOn(e.target.checked)} /> <Volume2 size={14} strokeWidth={1.8} className="inline text-water" aria-hidden="true" /> Speak new alerts aloud
                </label>
              </div>
              {urduVoiceMissing && <p className="mb-2 text-xs text-risk-watch">This device has no Urdu text-to-speech voice installed. The English voice still works (Android and Windows can add an Urdu voice in system settings).</p>}
              {alerts.length === 0 ? (
                <p className="text-sm text-ink-muted">No escalations yet. Push rain above ~30 mm/h to trigger a warning.</p>
              ) : (
                <ul className="space-y-2">
                  {alerts.map((a, i) => (
                    <li key={i} className="rounded-lg border px-3 py-2 text-sm" style={{ borderColor: `${LEVEL_COLOR[a.level]}66`, background: `${LEVEL_COLOR[a.level]}12` }}>
                      <p className="text-ink-primary">
                        ⚠ Smart River Eye: <b style={{ color: LEVEL_COLOR[a.level] }}>{a.level.toUpperCase()}</b> at {site} (T+{a.hour} h).
                        Move valuables and livestock to higher ground and follow NDMA/PDMA instructions.
                      </p>
                      <p dir="rtl" className="mt-1 font-urdu text-base leading-loose text-ink-primary">
                        سمارٹ ریور آئی: {site} میں سیلاب کا {URDU_LEVEL[a.level]}۔ قیمتی سامان اور مویشی اونچی جگہ منتقل کریں اور این ڈی ایم اے کی ہدایات پر عمل کریں۔
                      </p>
                      <div className="mt-1 flex gap-2">
                        <button type="button" onClick={() => speak(`Smart River Eye ${a.level} alert at ${site}. Move valuables and livestock to higher ground and follow N D M A instructions.`, "en")} className="rounded border border-hairline px-2 py-0.5 text-[11px] text-ink-primary hover:border-water/60"><Volume2 size={12} strokeWidth={1.8} className="mr-1 inline" aria-hidden="true" />English</button>
                        <button type="button" onClick={() => { if (!speak(`سمارٹ ریور آئی: سیلاب کا ${URDU_LEVEL[a.level]}۔ قیمتی سامان اور مویشی اونچی جگہ منتقل کریں۔`, "ur")) setUrduVoiceMissing(true); }} className="rounded border border-hairline px-2 py-0.5 font-urdu text-[11px] text-ink-primary hover:border-water/60"><Volume2 size={12} strokeWidth={1.8} className="mr-1 inline" aria-hidden="true" />اردو</button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      </main>
      <MissionFooter mock={false} />
    </div>
  );
}

function Slider({ label, unit, value, min, max, step, onChange, accent }: { label: string; unit: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; accent?: boolean }) {
  return (
    <label className="block">
      <span className="mb-1 flex justify-between font-mono text-[11px] tracking-wider text-ink-muted uppercase">
        {label}
        <span className={accent ? "text-water" : "text-ink-primary"}>
          {value.toFixed(step < 1 ? 1 : 0)}
          {unit}
        </span>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-teal-300" />
    </label>
  );
}

function Big({ label, value, sub, color }: { label: string; value: string; sub?: string; color: string }) {
  return (
    <div className="rounded-xl border border-hairline bg-surface/80 px-3 py-2.5">
      <p className="font-mono text-[10px] tracking-wider text-ink-muted uppercase">{label}</p>
      <p className="font-heading text-2xl font-semibold transition-colors" style={{ color }}>
        {value}
        {sub && <span className="text-sm text-ink-muted">{sub}</span>}
      </p>
    </div>
  );
}

/** Animated river cross-section: channel, floodplain, houses, gauge pole. */
function RiverSection({ stage, dangerStage, level, rain }: { stage: number; dangerStage: number; level: RiskLevel; rain: number }) {
  const W = 360, H = 220, maxStage = 8;
  const yOf = (m: number) => H - 20 - (m / maxStage) * (H - 50);
  const wy = yOf(stage);
  const drops = Math.min(40, Math.round(rain / 2));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full rounded-2xl border border-hairline bg-gradient-to-b from-[#DCEAF4] to-void" role="img" aria-label={`River stage ${stage.toFixed(2)} metres`}>
      <defs>
        <linearGradient id="wfill" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#0C6196" stopOpacity="0.75" />
          <stop offset="1" stopColor="#0E7490" stopOpacity="0.9" />
        </linearGradient>
      </defs>
      {Array.from({ length: drops }).map((_, i) => (
        <line key={i} x1={(i * 53) % W} y1={(i * 37) % 60} x2={((i * 53) % W) - 3} y2={((i * 37) % 60) + 8} stroke="#2563EB" strokeOpacity="0.6" strokeWidth="1">
          <animate attributeName="y1" from={-10} to={H} dur={`${0.6 + (i % 5) * 0.1}s`} repeatCount="indefinite" />
          <animate attributeName="y2" from={-2} to={H + 8} dur={`${0.6 + (i % 5) * 0.1}s`} repeatCount="indefinite" />
        </line>
      ))}
      <Ground yOf={yOf} H={H} W={W} wy={wy} />
      {/* houses on floodplain */}
      {[30, 320].map((x) => (
        <g key={x} transform={`translate(${x - 10}, ${yOf(x < 100 ? 5.1 : 5.7) - 16})`}>
          <rect width="20" height="14" y="2" fill="#16222C" opacity="0.85" />
          <path d="M-2 3 L10 -6 L22 3 Z" fill="#D6580C" />
        </g>
      ))}
      {/* gauge pole */}
      <g transform="translate(180,0)">
        <line x1="0" y1={yOf(0)} x2="0" y2={yOf(maxStage)} stroke="#16222C" strokeOpacity="0.5" />
        {Array.from({ length: maxStage + 1 }).map((_, m) => (
          <g key={m}>
            <line x1="-4" x2="4" y1={yOf(m)} y2={yOf(m)} stroke="#16222C" strokeOpacity="0.6" />
            <text x="7" y={yOf(m) + 3} fontSize="8" fill="#566470" fontFamily="monospace">{m}m</text>
          </g>
        ))}
      </g>
      <line x1="0" x2={W} y1={yOf(dangerStage)} y2={yOf(dangerStage)} stroke="#C41E1E" strokeDasharray="5 4" />
      <text x="6" y={yOf(dangerStage) - 4} fontSize="9" fill="#C41E1E" fontFamily="monospace">DANGER MARK</text>
      <text x={W - 6} y="16" fontSize="10" textAnchor="end" fill={LEVEL_COLOR[level]} fontFamily="monospace">{level.toUpperCase()} · {stage.toFixed(2)} m</text>
    </svg>
  );
}

function Ground({ yOf, H, W, wy }: { yOf: (m: number) => number; H: number; W: number; wy: number }) {
  const pts: [number, number][] = [[0, 5.2], [60, 5], [110, 3.2], [140, 0.4], [220, 0.4], [250, 3.4], [300, 5.6], [W, 5.8]];
  const d = `M0 ${H} ` + pts.map(([x, m]) => `L${x} ${yOf(m)}`).join(" ") + ` L${W} ${H} Z`;
  return (
    <g>
      <path d={d} fill="#2A2118" stroke="#6B4F33" strokeWidth="1.5" />
      <clipPath id="belowWater">
        <rect x="0" y={wy} width={W} height={H - wy} />
      </clipPath>
      {/* water = area above the terrain profile, clipped to below the water line */}
      <path
        d={`M0 0 L0 ${yOf(5.2)} ` + pts.map(([x, m]) => `L${x} ${yOf(m)}`).join(" ") + ` L${W} 0 Z`}
        fill="url(#wfill)"
        clipPath="url(#belowWater)"
        
      />
    </g>
  );
}
