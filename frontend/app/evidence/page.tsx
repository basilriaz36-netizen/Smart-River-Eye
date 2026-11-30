import Link from "next/link";
import { MissionNav } from "@/components/mission-nav";
import { MissionFooter } from "@/components/mission-footer";
import { loadInitialLandingBundle } from "@/lib/static-bundle.server";

export default function EvidenceRoutePage() {
  const bundle = loadInitialLandingBundle();
  const o = bundle.metrics.overall;
  return (
    <div className="flex min-h-screen flex-col bg-void text-ink-primary">
      <MissionNav />
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-4 pt-24 pb-16 sm:px-6 lg:px-8">
        <div className="mc-panel rounded-2xl p-6 sm:p-10">
          <div className="font-mono text-xs text-water">MODEL EVALUATION · HELD-OUT RADAR PASSES</div>
          <h1 className="mt-3 font-heading text-3xl font-semibold tracking-tight sm:text-4xl">
            Segmentation Verification &amp; Audit Trail
          </h1>
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-hairline bg-void/60 p-4">
              <div className="font-mono text-[11px] text-ink-muted">IoU</div>
              <div className="mt-1 font-mono text-2xl font-semibold text-water">{(o.iou * 100).toFixed(1)}%</div>
            </div>
            <div className="rounded-xl border border-hairline bg-void/60 p-4">
              <div className="font-mono text-[11px] text-ink-muted">F1 SCORE</div>
              <div className="mt-1 font-mono text-2xl font-semibold text-ink-primary">{(o.f1 * 100).toFixed(1)}%</div>
            </div>
            <div className="rounded-xl border border-hairline bg-void/60 p-4">
              <div className="font-mono text-[11px] text-ink-muted">PRECISION</div>
              <div className="mt-1 font-mono text-2xl font-semibold text-ink-primary">{(o.precision * 100).toFixed(1)}%</div>
            </div>
            <div className="rounded-xl border border-hairline bg-void/60 p-4">
              <div className="font-mono text-[11px] text-ink-muted">RECALL</div>
              <div className="mt-1 font-mono text-2xl font-semibold text-ink-primary">{(o.recall * 100).toFixed(1)}%</div>
            </div>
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
