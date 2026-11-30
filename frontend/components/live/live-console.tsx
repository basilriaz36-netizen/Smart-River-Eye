"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useReducedMotion } from "framer-motion";
import { MissionNav } from "@/components/mission-nav";
import { MissionFooter } from "@/components/mission-footer";
import { useAppShell } from "@/components/providers";
import { LiveMap } from "@/components/live/live-map";
import { RiskNeedleGauge } from "@/components/live/risk-needle-gauge";
import { KeyFiguresPanel } from "@/components/live/key-figures-panel";
import { StormSimulatorPanel } from "@/components/live/storm-panel";
import {
  type ReplaySpeed,
  TimelineAndFeedSection,
} from "@/components/live/timeline-chart-panel";
import { PresenterDrawer } from "@/components/live/presenter-drawer";
import {
  type RiskConfig,
  type RiskLevel,
  type SiteRiskCfg,
  type StormStep,
  riskLevel,
  riskScore,
} from "@/lib/risk";
import {
  type SiteAlertRecord,
  type SiteItem,
  type TimelineResponse,
  dispatchSiteAlert,
  fetchRiskConfig,
  fetchSiteAlerts,
  fetchSiteTimeline,
  fetchSites,
  preloadSceneImages,
  runStormSimulation,
  sendTestWhatsApp,
} from "@/lib/sre-api";
import { type InitialLiveBundle } from "@/lib/static-bundle.server";

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function LiveConsole({
  initialBundle,
  initialSiteId = "redrivernorth",
}: {
  initialBundle: InitialLiveBundle;
  initialSiteId?: string;
}) {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const {
    connectionMode,
    presenterOpen,
    setPresenterOpen,
    togglePresenter,
    setHasCustomPresenterDrawer,
    forceStatic,
    setForceStatic,
  } = useAppShell();

  // Register our rich PresenterDrawer so hotkey P opens it instead of the landing mini-HUD
  useEffect(() => {
    setHasCustomPresenterDrawer(true);
    return () => setHasCustomPresenterDrawer(false);
  }, [setHasCustomPresenterDrawer]);

  const validInitialSite = initialBundle.timelines[initialSiteId]
    ? initialSiteId
    : "redrivernorth";

  const [sites, setSites] = useState<SiteItem[]>(initialBundle.sites);
  const [mockFlag, setMockFlag] = useState<boolean>(initialBundle.mock);
  const [riskCfg, setRiskCfg] = useState<RiskConfig>(initialBundle.riskConfig);
  const [siteId, setSiteId] = useState<string>(validInitialSite);
  const [timeline, setTimeline] = useState<TimelineResponse>(
    initialBundle.timelines[validInitialSite] || Object.values(initialBundle.timelines)[0],
  );
  const [loadingSite, setLoadingSite] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Replay & tween state
  const [activeIdx, setActiveIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<ReplaySpeed>(1);
  const [tweenState, setTweenState] = useState<{
    interpolated: boolean;
    waterPct: number;
    rainMm: number;
    score: number;
    level: RiskLevel;
  } | null>(null);

  // Map overlay toggles
  const [showRadar, setShowRadar] = useState(true);
  const [showWater, setShowWater] = useState(true);
  const [showLabel, setShowLabel] = useState(false);
  const [compareMode, setCompareMode] = useState(false);

  // Storm simulation state
  const [rainMmPerDay, setRainMmPerDay] = useState(120);
  const [durationHours, setDurationHours] = useState(48);
  const [stormSteps, setStormSteps] = useState<StormStep[]>([]);
  const [stormStepIdx, setStormStepIdx] = useState(-1);
  const [stormRunning, setStormRunning] = useState(false);
  const [stormError, setStormError] = useState<string | null>(null);
  const stormTimerRef = useRef<number | null>(null);
  const stormAlertFiredRef = useRef(false);

  // Live alert feed + toast notification
  const [alerts, setAlerts] = useState<SiteAlertRecord[]>([]);
  const [alertsLoading, setAlertsLoading] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);
  const [toast, setToast] = useState<{
    id: number;
    title: string;
    detail: string;
    simulated: boolean;
  } | null>(null);

  const showToast = useCallback((title: string, detail: string, simulated: boolean) => {
    const id = Date.now();
    setToast({ id, title, detail, simulated });
    window.setTimeout(() => {
      setToast((cur) => (cur?.id === id ? null : cur));
    }, 6500);
  }, []);

  // Sync sites, timeline, risk config, and alerts when siteId or forceStatic changes
  useEffect(() => {
    let active = true;
    setLoadingSite(true);
    setLoadError(null);
    setAlertsLoading(true);

    // Immediately show static cached timeline for zero-latency switching
    if (initialBundle.timelines[siteId]) {
      setTimeline(initialBundle.timelines[siteId]);
    }

    Promise.all([
      fetchSites(),
      fetchSiteTimeline(siteId),
      fetchRiskConfig(),
      fetchSiteAlerts(siteId),
    ])
      .then(([sitesRes, tlRes, rcRes, alertsRes]) => {
        if (!active) return;
        setSites(sitesRes.sites);
        setMockFlag(sitesRes.mock);
        setTimeline(tlRes);
        setRiskCfg(rcRes);
        setAlerts(alertsRes);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : "Failed to load site timeline");
      })
      .finally(() => {
        if (!active) return;
        setLoadingSite(false);
        setAlertsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [siteId, forceStatic, initialBundle.timelines]);

  const scenes = timeline.scenes;
  const activeScene = scenes[activeIdx] || scenes[0] || null;
  const prevScene = activeIdx > 0 ? scenes[activeIdx - 1] || null : null;

  // Preload next 2 passes whenever activeIdx or scenes change
  useEffect(() => {
    if (!scenes.length) return;
    preloadSceneImages(scenes[activeIdx]);
    preloadSceneImages(scenes[(activeIdx + 1) % scenes.length]);
    preloadSceneImages(scenes[(activeIdx + 2) % scenes.length]);
  }, [activeIdx, scenes]);

  const stopStormTimer = useCallback(() => {
    if (stormTimerRef.current !== null) {
      window.clearInterval(stormTimerRef.current);
      stormTimerRef.current = null;
    }
    setStormRunning(false);
  }, []);

  const clearStorm = useCallback(() => {
    stopStormTimer();
    setStormSteps([]);
    setStormStepIdx(-1);
    setStormError(null);
    stormAlertFiredRef.current = false;
  }, [stopStormTimer]);

  useEffect(() => {
    return () => stopStormTimer();
  }, [stopStormTimer]);

  // 60fps Client-Side Replay Engine (1x = 4000ms per pass; tweens extent & recomputes risk via risk.ts)
  useEffect(() => {
    if (!playing || stormSteps.length > 0 || scenes.length <= 1) {
      setTweenState(null);
      return;
    }

    const passDurationMs = 4000 / speed;
    let startTs = performance.now();
    let rafId = 0;

    const siteCfg: SiteRiskCfg = {
      baseline_pct: timeline.site.risk_params.baseline_pct,
      scale_pct: timeline.site.risk_params.scale_pct,
    };
    const calcCfg: RiskConfig = {
      ...riskCfg,
      weights: timeline.site.risk_params.weights,
      trend_scale_pct: timeline.site.risk_params.trend_scale_pct,
      rain_scale_mm: timeline.site.risk_params.rain_scale_mm,
      levels: timeline.site.thresholds,
    };

    const tick = (now: number) => {
      const elapsed = now - startTs;
      if (elapsed >= passDurationMs) {
        setTweenState(null);
        setActiveIdx((cur) => (cur + 1) % scenes.length);
        return;
      }

      const nextIdx = (activeIdx + 1) % scenes.length;
      const scA = scenes[activeIdx];
      const scB = scenes[nextIdx];

      // Only interpolate forward in time (do not tween backwards when wrapping last -> first)
      if (!prefersReducedMotion && scA && scB && nextIdx > activeIdx) {
        const rawT = Math.min(1, Math.max(0, elapsed / passDurationMs));
        const eased = easeInOutCubic(rawT);
        const waterPct = scA.water_pct + (scB.water_pct - scA.water_pct) * eased;
        const rainMm = scA.rain_mm_7d + (scB.rain_mm_7d - scA.rain_mm_7d) * eased;
        const prevAnchor = activeIdx > 0 ? scenes[activeIdx - 1].water_pct : scA.water_pct;
        const interpPrev = prevAnchor + (scA.water_pct - prevAnchor) * eased;
        const score = riskScore(
          waterPct,
          activeIdx === 0 && rawT < 0.03 ? null : interpPrev,
          rainMm,
          siteCfg,
          calcCfg,
        );
        const lv = riskLevel(score, timeline.site.thresholds);
        setTweenState({
          interpolated: rawT > 0.04 && rawT < 0.96,
          waterPct,
          rainMm,
          score,
          level: lv,
        });
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [playing, speed, activeIdx, scenes, stormSteps.length, timeline.site, riskCfg, prefersReducedMotion]);

  // Select site cleanly
  const handleSelectSite = useCallback(
    (nextSite: string) => {
      clearStorm();
      setPlaying(false);
      setTweenState(null);
      setActiveIdx(0);
      setSiteId(nextSite);
    },
    [clearStorm],
  );

  // Select pass cleanly
  const handleSelectPass = useCallback(
    (idx: number) => {
      clearStorm();
      setPlaying(false);
      setTweenState(null);
      const bounded = Math.min(Math.max(0, idx), Math.max(0, scenes.length - 1));
      setActiveIdx(bounded);
    },
    [clearStorm, scenes.length],
  );

  const handleStepBack = useCallback(() => {
    if (!scenes.length) return;
    handleSelectPass((activeIdx - 1 + scenes.length) % scenes.length);
  }, [activeIdx, handleSelectPass, scenes.length]);

  const handleStepForward = useCallback(() => {
    if (!scenes.length) return;
    handleSelectPass((activeIdx + 1) % scenes.length);
  }, [activeIdx, handleSelectPass, scenes.length]);

  // Keyboard shortcuts (ArrowLeft / ArrowRight step passes when outside form inputs)
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      const tag = t?.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA" || t?.isContentEditable) {
        return;
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        handleStepBack();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        handleStepForward();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handleStepBack, handleStepForward]);

  // Trigger simulated alert when storm reaches WARNING or DANGER
  const triggerStormWarningAlert = useCallback(
    async (step: StormStep) => {
      if (!activeScene) return;
      try {
        const created = await dispatchSiteAlert({
          site_id: timeline.site.site_id,
          scene_id: activeScene.scene_id,
          simulated: true,
          force: true,
          override_risk_score: step.risk_score,
          override_extent_pct: step.extent_pct,
          site_name: timeline.site.name,
        });
        setAlerts((prev) => [created, ...prev.filter((a) => a.id !== created.id)]);
        showToast(
          `SIMULATED ${step.risk_level.toUpperCase()} ALERT DISPATCHED`,
          `${timeline.site.name} · Score ${Math.round(step.risk_score)}/100 · Water ${step.extent_pct.toFixed(1)}%`,
          true,
        );
      } catch {
        // Never break demo on dispatch failure
      }
    },
    [activeScene, showToast, timeline.site.name, timeline.site.site_id],
  );

  // Unleash What-If Storm (~350ms per step)
  const handleUnleashStorm = useCallback(async () => {
    if (!activeScene) return;
    stopStormTimer();
    setPlaying(false);
    setTweenState(null);
    setStormError(null);
    stormAlertFiredRef.current = false;

    const rainPerHour = Number((rainMmPerDay / 24).toFixed(4));
    const stepHours = durationHours <= 18 ? 1 : durationHours <= 36 ? 2 : 3;

    try {
      setStormRunning(true);
      const simRes = await runStormSimulation({
        site_id: timeline.site.site_id,
        rain_mm_per_hour: rainPerHour,
        hours: durationHours,
        step_hours: stepHours,
        from_scene_id: activeScene.scene_id,
      });

      const steps = simRes.steps;
      if (!steps.length) {
        setStormRunning(false);
        return;
      }

      setStormSteps(steps);
      setStormStepIdx(0);

      // Check step 0 immediately for WARNING/DANGER threshold crossing
      if (
        !stormAlertFiredRef.current &&
        (steps[0].risk_level === "warning" || steps[0].risk_level === "danger")
      ) {
        stormAlertFiredRef.current = true;
        triggerStormWarningAlert(steps[0]);
      }

      if (steps.length === 1) {
        setStormRunning(false);
        return;
      }

      let cursor = 0;
      stormTimerRef.current = window.setInterval(() => {
        cursor += 1;
        if (cursor >= steps.length) {
          stopStormTimer();
          return;
        }
        const st = steps[cursor];
        setStormStepIdx(cursor);
        if (
          !stormAlertFiredRef.current &&
          (st.risk_level === "warning" || st.risk_level === "danger")
        ) {
          stormAlertFiredRef.current = true;
          triggerStormWarningAlert(st);
        }
        if (cursor >= steps.length - 1) {
          stopStormTimer();
        }
      }, 350);
    } catch (err) {
      setStormRunning(false);
      setStormError(err instanceof Error ? err.message : "Storm simulation failed");
    }
  }, [
    activeScene,
    durationHours,
    rainMmPerDay,
    stopStormTimer,
    timeline.site.site_id,
    triggerStormWarningAlert,
  ]);

  const handleResetAll = useCallback(() => {
    clearStorm();
    setPlaying(false);
    setTweenState(null);
    setActiveIdx(0);
    setSpeed(1);
    setCompareMode(false);
  }, [clearStorm]);

  const handleSendTestWhatsApp = useCallback(
    async (phone: string, lang: "en" | "ur") => {
      try {
        setSendingTest(true);
        const rec = await sendTestWhatsApp({
          phone,
          name: "Presenter",
          language: lang,
          site_id: timeline.site.site_id,
        });
        setAlerts((prev) => [rec, ...prev.filter((a) => a.id !== rec.id)]);
        showToast(
          "TEST WHATSAPP PROCESSED",
          `Target ${rec.normalized_phone || phone} · Logged to Live Alert Feed`,
          true,
        );
      } catch (err) {
        showToast(
          "TEST WHATSAPP VALIDATION ERROR",
          err instanceof Error ? err.message : "Invalid phone number",
          true,
        );
      } finally {
        setSendingTest(false);
      }
    },
    [showToast, timeline.site.site_id],
  );

  // Derived active display numbers (guaranteed finite, never NaN)
  const activeStormStep =
    stormSteps.length > 0 && stormStepIdx >= 0
      ? stormSteps[Math.min(stormStepIdx, stormSteps.length - 1)]
      : null;

  const stormActive = activeStormStep !== null;

  const displayWaterPct = useMemo(() => {
    if (activeStormStep) return activeStormStep.extent_pct;
    if (tweenState) return tweenState.waterPct;
    return activeScene?.water_pct ?? 0;
  }, [activeStormStep, tweenState, activeScene]);

  const displayRainMm = useMemo(() => {
    if (activeStormStep) return (activeScene?.rain_mm_7d ?? 0) + activeStormStep.rain_cum_mm;
    if (tweenState) return tweenState.rainMm;
    return activeScene?.rain_mm_7d ?? 0;
  }, [activeStormStep, activeScene, tweenState]);

  const displayScore = useMemo(() => {
    if (activeStormStep) return activeStormStep.risk_score;
    if (tweenState) return tweenState.score;
    return activeScene?.risk_score ?? 0;
  }, [activeStormStep, tweenState, activeScene]);

  const displayLevel: RiskLevel = useMemo(() => {
    if (activeStormStep) return activeStormStep.risk_level;
    if (tweenState) return tweenState.level;
    return activeScene?.risk_level ?? "normal";
  }, [activeStormStep, tweenState, activeScene]);

  const stormAddedExtentPct =
    activeStormStep && activeScene
      ? Math.max(0, activeStormStep.extent_pct - activeScene.water_pct)
      : 0;

  return (
    <div className="flex min-h-screen flex-col bg-void text-ink-primary">
      <MissionNav />

      {/* Toast alert notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed right-4 top-16 z-50 w-[min(92vw,390px)] rounded-xl border border-risk-warning/60 bg-[#101824]/95 p-3.5 shadow-2xl backdrop-blur-md"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2 font-mono text-[11px] font-bold text-risk-warning">
                <span className="rounded bg-risk-warning/20 px-1.5 py-0.5 text-[10px]">
                  {toast.simulated ? "SIMULATED" : "REPLAY"}
                </span>
                <span>{toast.title}</span>
              </div>
              <p className="mt-1 font-mono text-xs text-ink-primary">{toast.detail}</p>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Dismiss alert notification"
              className="font-mono text-xs text-ink-muted hover:text-ink-primary"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      <main className="mx-auto w-full max-w-[1440px] flex-1 space-y-4 px-3 pt-16 pb-10 sm:px-6 lg:px-8">
        {/* Top instrument control bar */}
        <div className="mc-panel mt-2 flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
          <div className="flex flex-wrap items-center gap-3">
            {/* Site selector */}
            <div className="flex items-center gap-2">
              <label
                htmlFor="live-site-select"
                className="font-mono text-[11px] text-ink-muted uppercase"
              >
                Site
              </label>
              <select
                id="live-site-select"
                value={siteId}
                onChange={(e) => handleSelectSite(e.target.value)}
                className="rounded-lg border border-hairline bg-void px-3 py-1.5 font-heading text-xs font-semibold text-ink-primary focus:border-water focus:outline-none"
              >
                {sites.map((s) => (
                  <option key={s.site_id} value={s.site_id}>
                    {s.name} ({s.n_scenes} passes)
                  </option>
                ))}
              </select>
            </div>

            {/* Honest source mode badge */}
            {stormActive ? (
              <span className="inline-flex items-center gap-1.5 rounded-md border border-risk-warning/55 bg-risk-warning/15 px-2.5 py-1 font-mono text-[11px] font-bold text-risk-warning">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-risk-warning" />
                <span>SIMULATED · WHAT-IF STORM (+{activeStormStep?.hour}h)</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-md border border-water/45 bg-water/12 px-2.5 py-1 font-mono text-[11px] font-semibold text-water">
                <span className="h-1.5 w-1.5 rounded-full bg-water" />
                <span>REPLAY OF ARCHIVED PASSES</span>
              </span>
            )}

            {mockFlag && (
              <span className="rounded border border-risk-watch/40 bg-risk-watch/10 px-2 py-0.5 font-mono text-[10px] text-risk-watch">
                MOCK DATA
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 font-mono text-xs">
            {/* Pass date */}
            <div className="rounded-lg border border-hairline bg-void/70 px-2.5 py-1 tabular-nums text-ink-primary">
              {activeScene
                ? `PASS ${String(activeIdx + 1).padStart(2, "0")}/${String(scenes.length).padStart(2, "0")} · ${activeScene.acquired_at.replace("T", " ").slice(0, 16)} UTC`
                : "NO PASS"}
            </div>

            {/* Connection status */}
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-void/70 px-2.5 py-1 text-[11px] text-ink-muted">
              <span
                className={`h-2 w-2 rounded-full ${
                  connectionMode === "api" ? "bg-risk-low" : "bg-risk-watch"
                }`}
              />
              <span>{connectionMode === "api" ? "API connected" : "Static demo mode"}</span>
            </div>

            {/* Presenter button (hotkey P) */}
            <button
              type="button"
              onClick={togglePresenter}
              aria-expanded={presenterOpen}
              className="inline-flex items-center gap-1.5 rounded-lg border border-water/45 bg-water/12 px-3 py-1 text-[11px] font-semibold text-water hover:bg-water/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-water"
            >
              <span>Presenter</span>
              <kbd className="rounded bg-void/80 px-1 py-0.5 text-[10px]">P</kbd>
            </button>
          </div>
        </div>

        {/* Loading / error banner */}
        {loadError && (
          <div
            role="alert"
            className="rounded-xl border border-risk-warning/40 bg-risk-warning/10 px-4 py-2.5 font-mono text-xs text-risk-warning"
          >
            API notice: {loadError} — running seamlessly on static export fallback.
          </div>
        )}

        {/* Main 12-column instrument grid: Map (8 cols) + Right Telemetry/Storm stack (4 cols) */}
        <div className="grid gap-4 lg:grid-cols-12 lg:items-stretch">
          <div className="lg:col-span-8">
            <LiveMap
              site={timeline.site}
              scene={activeScene}
              forceStatic={forceStatic || connectionMode === "static"}
              showRadar={showRadar}
              showWater={showWater}
              showLabel={showLabel}
              compareMode={compareMode}
              onToggleRadar={() => setShowRadar((v) => !v)}
              onToggleWater={() => {
                if (compareMode) setCompareMode(false);
                setShowWater((v) => !v);
              }}
              onToggleLabel={() => {
                if (compareMode) setCompareMode(false);
                setShowLabel((v) => !v);
              }}
              onToggleCompare={() => setCompareMode((v) => !v)}
              stormActive={stormActive}
              stormAddedExtentPct={stormAddedExtentPct}
              reducedMotion={prefersReducedMotion}
            />
          </div>

          <div className="flex flex-col gap-4 lg:col-span-4">
            <RiskNeedleGauge
              score={displayScore}
              level={displayLevel}
              simulated={stormActive}
              interpolated={Boolean(tweenState?.interpolated)}
              reducedMotion={prefersReducedMotion}
            />

            <KeyFiguresPanel
              scene={activeScene}
              prevScene={prevScene}
              displayWaterPct={displayWaterPct}
              displayRainMm={displayRainMm}
              simulated={stormActive}
              stormCumRainMm={activeStormStep?.rain_cum_mm ?? 0}
            />

            <StormSimulatorPanel
              rainMmPerDay={rainMmPerDay}
              durationHours={durationHours}
              onChangeRainMmPerDay={setRainMmPerDay}
              onChangeDurationHours={setDurationHours}
              onUnleash={handleUnleashStorm}
              onClearStorm={clearStorm}
              stormRunning={stormRunning}
              stormActive={stormActive}
              currentStepIdx={Math.max(0, stormStepIdx)}
              totalSteps={stormSteps.length}
              errorText={stormError}
            />
          </div>
        </div>

        {/* Bottom Scrubber + Recharts Panel + Live Alert Feed */}
        {loadingSite && scenes.length === 0 ? (
          <div className="mc-panel rounded-2xl p-8 text-center font-mono text-xs text-ink-muted">
            Loading site timeline…
          </div>
        ) : (
          <TimelineAndFeedSection
            scenes={scenes}
            activeIdx={activeIdx}
            playing={playing}
            speed={speed}
            onTogglePlay={() => {
              if (stormActive) clearStorm();
              setPlaying((p) => !p);
            }}
            onStepBack={handleStepBack}
            onStepForward={handleStepForward}
            onSelectPass={handleSelectPass}
            onChangeSpeed={setSpeed}
            stormSteps={stormSteps}
            stormStepIdx={stormStepIdx}
            alerts={alerts}
            alertsLoading={alertsLoading}
          />
        )}
      </main>

      <PresenterDrawer
        open={presenterOpen}
        onClose={() => setPresenterOpen(false)}
        scenes={scenes}
        activeIdx={activeIdx}
        onJumpToPass={(idx) => {
          handleSelectPass(idx);
        }}
        playing={playing}
        speed={speed}
        onTogglePlay={() => {
          if (stormActive) clearStorm();
          setPlaying((p) => !p);
        }}
        onChangeSpeed={setSpeed}
        onUnleashStorm={handleUnleashStorm}
        onResetAll={handleResetAll}
        forceStatic={forceStatic}
        onToggleForceStatic={() => setForceStatic(!forceStatic)}
        onSendTestWhatsApp={handleSendTestWhatsApp}
        sendingTest={sendingTest}
      />

      <MissionFooter mock={mockFlag} />
    </div>
  );
}
