import Link from "next/link";
import { MissionNav } from "@/components/mission-nav";
import { MissionFooter } from "@/components/mission-footer";
import { loadInitialLandingBundle } from "@/lib/static-bundle.server";

export default function RegionsRoutePage() {
  const bundle = loadInitialLandingBundle();
  return (
    <div className="flex min-h-screen flex-col bg-void text-ink-primary">
      <MissionNav />
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-4 pt-24 pb-16 sm:px-6 lg:px-8">
        <div className="mc-panel rounded-2xl p-6 sm:p-10">
          <div className="font-mono text-xs text-water">MONITORED BASINS · SENTINEL-1 ARCHIVE</div>
          <h1 className="mt-3 font-heading text-3xl font-semibold tracking-tight sm:text-4xl">
            Five Flood Regions ({bundle.sites.reduce((acc, s) => acc + s.n_scenes, 0)} Passes)
          </h1>
          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {bundle.sites.map((s) => (
              <div key={s.site_id} className="rounded-xl border border-hairline bg-void/60 p-4">
                <div className="flex items-center justify-between font-mono text-[11px] text-ink-muted">
                  <span>{s.country.toUpperCase()}</span>
                  <span className="text-water">{s.n_scenes} PASSES</span>
                </div>
                <div className="mt-1 font-heading text-base font-medium text-ink-primary">{s.name}</div>
                {s.latest_scene && (
                  <div className="mt-2 font-mono text-xs text-ink-muted">
                    Latest water: <span className="text-ink-primary">{s.latest_scene.water_pct.toFixed(1)}%</span>
                  </div>
                )}
              </div>
            ))}
          </div>
          <div className="mt-6">
            <Link
              href="/"
              className="rounded-lg border border-hairline bg-void/80 px-4 py-2 text-xs font-medium text-ink-primary hover:border-water/50"
            >
              ← Back to Instrument Overview
            </Link>
          </div>
        </div>
      </main>
      <MissionFooter mock={bundle.mock} />
    </div>
  );
}
