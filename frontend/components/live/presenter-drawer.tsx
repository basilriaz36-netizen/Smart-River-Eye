"use client";

import { useMemo, useState } from "react";
import { type ReplaySpeed } from "@/components/live/timeline-chart-panel";
import { type SceneItem, riskDisplayLabel, riskHex } from "@/lib/sre-api";

export function PresenterDrawer({
  open,
  onClose,
  scenes,
  activeIdx,
  onJumpToPass,
  playing,
  speed,
  onTogglePlay,
  onChangeSpeed,
  onUnleashStorm,
  onResetAll,
  forceStatic,
  onToggleForceStatic,
  onSendTestWhatsApp,
  sendingTest,
}: {
  open: boolean;
  onClose: () => void;
  scenes: SceneItem[];
  activeIdx: number;
  onJumpToPass: (idx: number) => void;
  playing: boolean;
  speed: ReplaySpeed;
  onTogglePlay: () => void;
  onChangeSpeed: (s: ReplaySpeed) => void;
  onUnleashStorm: () => void;
  onResetAll: () => void;
  forceStatic: boolean;
  onToggleForceStatic: () => void;
  onSendTestWhatsApp: (phone: string, lang: "en" | "ur") => void;
  sendingTest: boolean;
}) {
  const [demoPhone, setDemoPhone] = useState("0300-1234567");
  const [demoLang, setDemoLang] = useState<"en" | "ur">("en");
  const [scriptOpen, setScriptOpen] = useState(true);

  // Identify the 3 starred passes: largest water area, biggest positive jump, highest risk
  const highlights = useMemo(() => {
    if (!scenes.length) return new Map<number, string[]>();
    let maxWaterIdx = 0;
    let maxRiskIdx = 0;
    let maxJumpIdx = -1;
    let maxJumpVal = -Infinity;

    scenes.forEach((sc, i) => {
      if (sc.water_pct > scenes[maxWaterIdx].water_pct) maxWaterIdx = i;
      if (sc.risk_score > scenes[maxRiskIdx].risk_score) maxRiskIdx = i;
      if (i > 0) {
        const jump = sc.water_pct - scenes[i - 1].water_pct;
        if (jump > maxJumpVal) {
          maxJumpVal = jump;
          maxJumpIdx = i;
        }
      }
    });

    const tags = new Map<number, string[]>();
    const add = (idx: number, label: string) => {
      if (idx < 0) return;
      const cur = tags.get(idx) || [];
      cur.push(label);
      tags.set(idx, cur);
    };
    add(maxWaterIdx, "Peak water");
    add(maxJumpIdx, "Biggest jump");
    add(maxRiskIdx, "Highest risk");
    return tags;
  }, [scenes]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-label="Presenter control drawer"
      className="fixed inset-y-0 right-0 z-50 flex w-[min(94vw,410px)] flex-col border-l border-hairline bg-[#080E16]/95 shadow-2xl backdrop-blur-xl"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-hairline px-5 py-4">
        <div className="flex items-center gap-2">
          <span className="rounded border border-water/45 bg-water/15 px-2 py-0.5 font-mono text-[11px] font-bold text-water">
            PRESENTER MODE (P)
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close presenter drawer"
          className="rounded-lg border border-hairline bg-void/80 px-2.5 py-1 font-mono text-xs text-ink-muted hover:text-ink-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-water"
        >
          ESC ✕
        </button>
      </div>

      {/* Scrollable controls */}
      <div className="flex-1 space-y-5 overflow-y-auto p-5 text-xs">
        {/* Quick transport & actions */}
        <section className="space-y-2.5">
          <div className="font-mono text-[10px] tracking-[0.14em] text-ink-muted uppercase">
            Quick Actions &amp; Speed
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onTogglePlay}
              className="rounded-lg bg-water px-3 py-1.5 font-mono text-xs font-bold text-void"
            >
              {playing ? "Pause" : "Play"}
            </button>
            {([1, 4, 16] as ReplaySpeed[]).map((sp) => (
              <button
                key={sp}
                type="button"
                onClick={() => onChangeSpeed(sp)}
                aria-pressed={speed === sp}
                className={`rounded-lg border px-2.5 py-1.5 font-mono text-xs ${
                  speed === sp
                    ? "border-water/60 bg-water/15 text-water"
                    : "border-hairline bg-void/70 text-ink-muted hover:text-ink-primary"
                }`}
              >
                {sp}x
              </button>
            ))}
            <button
              type="button"
              onClick={onUnleashStorm}
              className="rounded-lg bg-risk-warning px-3 py-1.5 font-mono text-xs font-bold text-void"
            >
              Unleash storm
            </button>
            <button
              type="button"
              onClick={onResetAll}
              className="rounded-lg border border-hairline bg-void/70 px-3 py-1.5 font-mono text-xs text-ink-muted hover:text-ink-primary"
            >
              Reset
            </button>
          </div>

          {/* Force static mode switch */}
          <div className="flex items-center justify-between rounded-xl border border-hairline bg-void/70 px-3.5 py-2.5">
            <div>
              <div className="font-medium text-ink-primary">Force static mode</div>
              <div className="font-mono text-[10px] text-ink-muted">
                Simulate offline backend using /public/export + risk.ts
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={forceStatic}
              onClick={onToggleForceStatic}
              className={`rounded-full px-3 py-1 font-mono text-[11px] font-semibold transition-colors ${
                forceStatic
                  ? "bg-risk-watch text-void"
                  : "border border-hairline bg-surface text-ink-muted hover:text-ink-primary"
              }`}
            >
              {forceStatic ? "STATIC ON" : "AUTO API"}
            </button>
          </div>
        </section>

        {/* Send test WhatsApp to demo number */}
        <section className="space-y-2 rounded-xl border border-hairline bg-void/70 p-3.5">
          <div className="font-mono text-[10px] tracking-[0.14em] text-water uppercase">
            Send Test WhatsApp to Demo Number
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={demoPhone}
              onChange={(e) => setDemoPhone(e.target.value)}
              aria-label="Demo recipient Pakistani phone number"
              placeholder="0300-1234567"
              className="flex-1 rounded-lg border border-hairline bg-surface px-2.5 py-1.5 font-mono text-xs text-ink-primary focus:border-water focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setDemoLang((l) => (l === "en" ? "ur" : "en"))}
              className="rounded-lg border border-hairline bg-surface px-2.5 py-1.5 font-mono text-[11px] text-ink-primary"
            >
              {demoLang.toUpperCase()}
            </button>
          </div>
          <button
            type="button"
            disabled={sendingTest || !demoPhone.trim()}
            onClick={() => onSendTestWhatsApp(demoPhone, demoLang)}
            className="w-full rounded-lg border border-water/50 bg-water/15 py-2 font-mono text-xs font-semibold text-water hover:bg-water/25 disabled:opacity-50"
          >
            {sendingTest ? "Dispatching test…" : "Send test WhatsApp to demo number"}
          </button>
        </section>

        {/* Jump-to-pass list with starred highlights */}
        <section className="space-y-2">
          <div className="font-mono text-[10px] tracking-[0.14em] text-ink-muted uppercase">
            Jump to Pass (★ Key Moments)
          </div>
          <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
            {scenes.map((sc, i) => {
              const starReasons = highlights.get(i);
              const active = i === activeIdx;
              const col = riskHex(sc.risk_level);
              return (
                <button
                  key={sc.scene_id}
                  type="button"
                  onClick={() => onJumpToPass(i)}
                  className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left font-mono transition-colors ${
                    active
                      ? "border-water/60 bg-water/12 text-ink-primary"
                      : "border-hairline bg-void/60 text-ink-muted hover:border-white/20 hover:text-ink-primary"
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-1.5 text-[11px]">
                      {starReasons && (
                        <span className="text-risk-watch" aria-label="Starred pass">
                          ★
                        </span>
                      )}
                      <span className="font-semibold text-ink-primary">
                        P{String(i + 1).padStart(2, "0")}
                      </span>
                      <span>{sc.acquired_at.slice(0, 10)}</span>
                    </div>
                    {starReasons && (
                      <div className="mt-0.5 text-[10px] text-risk-watch">
                        {starReasons.join(" · ")}
                      </div>
                    )}
                  </div>
                  <div className="text-right text-[11px] tabular-nums">
                    <div className="text-water">{sc.water_pct.toFixed(1)}%</div>
                    <div style={{ color: col }}>
                      {Math.round(sc.risk_score)} {riskDisplayLabel(sc.risk_level)}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Collapsible 5-step live defense script */}
        <section className="rounded-xl border border-hairline bg-void/70 p-3.5">
          <button
            type="button"
            onClick={() => setScriptOpen((v) => !v)}
            aria-expanded={scriptOpen}
            className="flex w-full items-center justify-between font-mono text-[11px] font-semibold text-ink-primary"
          >
            <span>5-STEP EXAMINATION DEMO SCRIPT</span>
            <span className="text-water">{scriptOpen ? "−" : "+"}</span>
          </button>
          {scriptOpen && (
            <ol className="mt-3 list-decimal space-y-2 pl-4 text-xs leading-relaxed text-ink-muted">
              <li>
                <strong className="text-ink-primary">Honest Baseline:</strong> Point to{" "}
                <span className="font-mono text-water">REPLAY</span> &amp;{" "}
                <span className="font-mono text-risk-low">Not seen in training</span> — real 2019
                Red River Sentinel-1 passes, measuring water extent % (never stage in metres).
              </li>
              <li>
                <strong className="text-ink-primary">Replay &amp; Cross-Fade:</strong> Press Play at{" "}
                <span className="font-mono">4x</span>; watch the 600 ms flood cross-fade and smooth
                frame-by-frame <span className="font-mono">risk.ts</span> interpolation.
              </li>
              <li>
                <strong className="text-ink-primary">Model vs Expert Label:</strong> Jump to a ★
                starred pass and toggle <span className="font-mono text-water">Compare</span> to
                swipe AI water against the expert label.
              </li>
              <li>
                <strong className="text-ink-primary">What-If Storm &amp; Alert:</strong> Click{" "}
                <span className="font-mono text-risk-warning">Unleash storm</span>; note every{" "}
                <span className="font-mono text-risk-warning">SIMULATED</span> badge and the
                automatic alert dispatch when risk crosses <span className="font-mono">WARNING</span>.
              </li>
              <li>
                <strong className="text-ink-primary">Zero-Fragility Proof:</strong> Toggle{" "}
                <span className="font-mono text-risk-watch">Force static mode</span> — replay,
                storm math, and on-screen WhatsApp previews keep running without the backend.
              </li>
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}
