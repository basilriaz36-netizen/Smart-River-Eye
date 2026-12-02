"use client";

export function StormSimulatorPanel({
  rainMmPerDay,
  durationHours,
  onChangeRainMmPerDay,
  onChangeDurationHours,
  onUnleash,
  onClearStorm,
  stormRunning,
  stormActive,
  currentStepIdx,
  totalSteps,
  errorText,
}: {
  rainMmPerDay: number;
  durationHours: number;
  onChangeRainMmPerDay: (v: number) => void;
  onChangeDurationHours: (v: number) => void;
  onUnleash: () => void;
  onClearStorm: () => void;
  stormRunning: boolean;
  stormActive: boolean;
  currentStepIdx: number;
  totalSteps: number;
  errorText: string | null;
}) {
  return (
    <div className="mc-panel space-y-3.5 rounded-2xl p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2 border-b border-hairline pb-2.5">
        <span className="font-mono text-[11px] tracking-[0.14em] text-ink-primary uppercase">
          What-If Storm Simulator
        </span>
        <span className="rounded border border-risk-warning/50 bg-risk-warning/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-risk-warning">
          SIMULATED
        </span>
      </div>

      <div>
        <div className="flex items-center justify-between text-xs">
          <label htmlFor="live-storm-rain" className="text-ink-muted">
            Rainfall intensity
          </label>
          <span className="font-mono font-semibold tabular-nums text-ink-primary">
            {rainMmPerDay} mm/day
          </span>
        </div>
        <input
          id="live-storm-rain"
          type="range"
          min={0}
          max={150}
          step={5}
          value={rainMmPerDay}
          onChange={(e) => onChangeRainMmPerDay(Number(e.target.value))}
          className="mc-slider mt-2 w-full"
        />
      </div>

      <div>
        <div className="flex items-center justify-between text-xs">
          <label htmlFor="live-storm-hours" className="text-ink-muted">
            Storm duration
          </label>
          <span className="font-mono font-semibold tabular-nums text-ink-primary">
            {durationHours} hours
          </span>
        </div>
        <input
          id="live-storm-hours"
          type="range"
          min={6}
          max={72}
          step={6}
          value={durationHours}
          onChange={(e) => onChangeDurationHours(Number(e.target.value))}
          className="mc-slider mt-2 w-full"
        />
      </div>

      {errorText && (
        <div
          role="alert"
          className="rounded-lg border border-risk-danger/40 bg-risk-danger/10 px-3 py-2 font-mono text-[11px] text-risk-danger"
        >
          {errorText}
        </div>
      )}

      <div className="flex items-center gap-2 pt-1">
        <button
          type="button"
          onClick={onUnleash}
          disabled={stormRunning}
          className="flex-1 rounded-xl bg-risk-warning px-4 py-2.5 font-heading text-xs font-bold tracking-wide text-void shadow-[0_0_20px_rgba(251,146,60,0.35)] transition-transform hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-risk-warning disabled:opacity-60 active:scale-[0.99]"
        >
          {stormRunning
            ? `Simulating step ${currentStepIdx + 1}/${Math.max(1, totalSteps)}…`
            : "Unleash storm"}
        </button>

        {stormActive && (
          <button
            type="button"
            onClick={onClearStorm}
            className="rounded-xl border border-hairline bg-void/80 px-3 py-2.5 font-mono text-[11px] text-ink-muted hover:border-black/25 hover:text-ink-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-water"
          >
            Reset
          </button>
        )}
      </div>
    </div>
  );
}
