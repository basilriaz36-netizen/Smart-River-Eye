import Link from "next/link";
import { MissionNav } from "@/components/mission-nav";
import { MissionFooter } from "@/components/mission-footer";
import { loadInitialLandingBundle } from "@/lib/static-bundle.server";

export default function LiveRoutePage() {
  const bundle = loadInitialLandingBundle();
  return (
    <div className="flex min-h-screen flex-col bg-void text-ink-primary">
      <MissionNav />
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-4 pt-24 pb-16 sm:px-6 lg:px-8">
        <div className="mc-panel rounded-2xl p-6 sm:p-10">
          <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-water">
            <span className="rounded border border-water/40 bg-water/10 px-2 py-0.5">REPLAY CONSOLE</span>
            <span className="text-ink-muted">· {bundle.sites.length} FLOOD REGIONS · 52 PASSES</span>
          </div>
          <h1 className="mt-4 font-heading text-3xl font-semibold tracking-tight sm:text-4xl">
            Historical Pass Replay &amp; What-If Storm Simulator
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-ink-muted">
            Time-compressed replay of Sentinel-1 radar flood masks across {bundle.sites.length} sites (2017–2019), paired with the contract §5.5 storm projection engine.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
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
