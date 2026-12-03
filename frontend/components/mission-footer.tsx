"use client";

import { useAppShell } from "@/components/providers";
import { LiveLogo } from "@/components/ui/live-logo";

export function MissionFooter({ mock = false }: { mock?: boolean }) {
  const { connectionMode } = useAppShell();

  const statusLabel =
    connectionMode === "api"
      ? "API connected"
      : connectionMode === "static"
        ? "Static demo mode"
        : "Checking API…";

  const statusDotClass =
    connectionMode === "api"
      ? "bg-risk-low shadow-[0_0_8px_#16803D]"
      : "bg-risk-watch shadow-[0_0_8px_#A87800]";

  return (
    <footer className="border-t border-hairline bg-surface/60">
      <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-8 text-xs text-ink-muted sm:px-6 md:flex-row md:items-center md:justify-between lg:px-8">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <LiveLogo size={26} />
            <span className="font-heading text-sm font-semibold tracking-wide text-ink-primary">
              Smart River Eye
            </span>
            <span className="text-ink-muted/50">·</span>
            <span>Satellite SAR Flood Extent &amp; Early-Warning Instrument</span>
            {mock && (
              <span className="rounded border border-risk-watch/40 bg-risk-watch/10 px-1.5 py-0.5 font-mono text-[10px] font-medium text-risk-watch">
                MOCK EXPORT
              </span>
            )}
          </div>
          <p className="max-w-3xl leading-relaxed text-ink-muted">
            Dataset credit &amp; licence: Gahlot et al., 2021, &ldquo;Flood Extent Data for Machine
            Learning&rdquo;, Radiant MLHub, CC BY 4.0,{" "}
            <a
              href="https://doi.org/10.34911/rdnt.ebk43x"
              target="_blank"
              rel="noreferrer"
              className="underline decoration-white/25 underline-offset-2 hover:text-ink-primary"
            >
              doi:10.34911/rdnt.ebk43x
            </a>
            ; contains modified Copernicus Sentinel-1 data (2017–2019).
          </p>
          <p className="text-ink-muted">
            <a href="/system" className="underline decoration-white/25 underline-offset-2 hover:text-ink-primary">
              Source code &amp; database
            </a>
            {" · "}
            <a
              href="https://github.com/basilriaz36-netizen/Smart-River-Eye"
              target="_blank"
              rel="noreferrer"
              className="underline decoration-white/25 underline-offset-2 hover:text-ink-primary"
            >
              GitHub
            </a>
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-3">
          <div
            role="status"
            aria-live="polite"
            className="inline-flex items-center gap-2 rounded-full border border-hairline bg-void/80 px-3 py-1.5 font-mono text-[11px] text-ink-primary"
          >
            <span className={`h-2 w-2 rounded-full ${statusDotClass}`} aria-hidden="true" />
            <span>{statusLabel}</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
