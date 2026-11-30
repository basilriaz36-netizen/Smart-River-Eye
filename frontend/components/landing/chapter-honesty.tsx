import { type MetricsData } from "@/lib/sre-api";

export function ChapterHonesty({
  metrics,
  siteCount,
  totalPasses,
  mock,
}: {
  metrics: MetricsData;
  siteCount: number;
  totalPasses: number;
  mock: boolean;
}) {
  const o = metrics.overall;

  return (
    <section
      id="chapter-honesty"
      aria-labelledby="heading-honesty"
      className="border-t border-hairline bg-void py-20 sm:py-28"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="mb-10 max-w-2xl">
          <div className="font-mono text-xs tracking-[0.16em] text-water uppercase">
            05 · Scientific Transparency
          </div>
          <h2
            id="heading-honesty"
            className="mt-2 font-heading text-3xl font-bold tracking-tight text-ink-primary sm:text-5xl"
          >
            What is real, what is simulated.
          </h2>
        </div>

        <div className="grid gap-5 md:grid-cols-3">
          {/* Card 1: REAL */}
          <article className="mc-panel flex flex-col justify-between rounded-2xl p-6">
            <div>
              <div className="inline-flex items-center gap-2 rounded border border-risk-low/40 bg-risk-low/10 px-2.5 py-1 font-mono text-xs font-semibold text-risk-low">
                REAL
              </div>
              <h3 className="mt-4 font-heading text-xl font-semibold text-ink-primary">
                Sentinel-1 Radar &amp; Reference Labels
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-ink-muted">
                {siteCount} flood regions ({totalPasses} satellite passes, ~12 days apart, 2017–2019) across the United States and Bangladesh, paired with expert-annotated flood masks from NASA / ETCI 2021. There is no live satellite feed.
              </p>
            </div>
            <div className="mt-6 border-t border-hairline pt-3 font-mono text-[11px] text-ink-muted">
              {mock
                ? "Current export: synthetic procedural preview (MOCK=true)"
                : "Current export: verified Sentinel-1 SAR passes"}
            </div>
          </article>

          {/* Card 2: MEASURED */}
          <article className="mc-panel flex flex-col justify-between rounded-2xl p-6">
            <div>
              <div className="inline-flex items-center gap-2 rounded border border-water/40 bg-water/10 px-2.5 py-1 font-mono text-xs font-semibold text-water">
                MEASURED
              </div>
              <h3 className="mt-4 font-heading text-xl font-semibold text-ink-primary">
                Held-Out Model Performance
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-ink-muted">
                Segmentation scores computed on radar passes held out from training, measuring water extent as percentage of valid land area (threshold {metrics.threshold.toFixed(2)}).
              </p>

              <dl className="mt-5 grid grid-cols-2 gap-2.5 font-mono">
                <div className="rounded-lg border border-hairline bg-void/70 p-2.5">
                  <dt className="text-[10px] text-ink-muted">IoU</dt>
                  <dd className="mt-0.5 text-lg font-bold tabular-nums text-water">
                    {(o.iou * 100).toFixed(1)}%
                  </dd>
                </div>
                <div className="rounded-lg border border-hairline bg-void/70 p-2.5">
                  <dt className="text-[10px] text-ink-muted">F1 SCORE</dt>
                  <dd className="mt-0.5 text-lg font-bold tabular-nums text-ink-primary">
                    {(o.f1 * 100).toFixed(1)}%
                  </dd>
                </div>
                <div className="rounded-lg border border-hairline bg-void/70 p-2.5">
                  <dt className="text-[10px] text-ink-muted">PRECISION</dt>
                  <dd className="mt-0.5 text-lg font-bold tabular-nums text-ink-primary">
                    {(o.precision * 100).toFixed(1)}%
                  </dd>
                </div>
                <div className="rounded-lg border border-hairline bg-void/70 p-2.5">
                  <dt className="text-[10px] text-ink-muted">RECALL</dt>
                  <dd className="mt-0.5 text-lg font-bold tabular-nums text-ink-primary">
                    {(o.recall * 100).toFixed(1)}%
                  </dd>
                </div>
              </dl>
            </div>
            <div className="mt-6 border-t border-hairline pt-3 font-mono text-[11px] text-ink-muted">
              Source: metrics.json ({metrics.model})
            </div>
          </article>

          {/* Card 3: SIMULATED */}
          <article className="mc-panel flex flex-col justify-between rounded-2xl p-6">
            <div>
              <div className="inline-flex items-center gap-2 rounded border border-risk-warning/40 bg-risk-warning/10 px-2.5 py-1 font-mono text-xs font-semibold text-risk-warning">
                SIMULATED
              </div>
              <h3 className="mt-4 font-heading text-xl font-semibold text-ink-primary">
                Replay Timing &amp; What-If Storms
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-ink-muted">
                &ldquo;Live tracking&rdquo; compresses 12-day historical passes into seconds (<strong className="text-water">REPLAY</strong> badge). Heavy-rain projections apply the §5.5 gain curve (<strong className="text-risk-warning">SIMULATED</strong> badge) and are never shown as real-time sensor readings.
              </p>
            </div>
            <div className="mt-6 border-t border-hairline pt-3 font-mono text-[11px] text-ink-muted">
              Verified against tests/risk_golden.json
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}
