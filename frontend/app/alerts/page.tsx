import Link from "next/link";
import { MissionNav } from "@/components/mission-nav";
import { MissionFooter } from "@/components/mission-footer";
import { loadInitialLandingBundle } from "@/lib/static-bundle.server";

export default function AlertsRoutePage() {
  const bundle = loadInitialLandingBundle();
  return (
    <div className="flex min-h-screen flex-col bg-void text-ink-primary">
      <MissionNav />
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-4 pt-24 pb-16 sm:px-6 lg:px-8">
        <div className="mc-panel rounded-2xl p-6 sm:p-10">
          <div className="font-mono text-xs text-water">WHATSAPP CLOUD API → CALLMEBOT → LOG PREVIEW</div>
          <h1 className="mt-3 font-heading text-3xl font-semibold tracking-tight sm:text-4xl">
            Bilingual Flood Alert Dispatch &amp; Delivery Log
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-ink-muted">
            English and Urdu alert dispatch with Pakistani E.164 phone normalisation, safety allowlist, cooldown control, and guaranteed on-screen preview fallback.
          </p>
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
