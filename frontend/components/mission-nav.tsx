"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAppShell } from "@/components/providers";

const NAV_LINKS = [
  { href: "/live", label: "Live" },
  { href: "/regions", label: "Regions" },
  { href: "/alerts", label: "Alerts" },
  { href: "/evidence", label: "Evidence" },
];

export function MissionNav() {
  const pathname = usePathname();
  const { presenterOpen, togglePresenter } = useAppShell();

  return (
    <header className="fixed inset-x-0 top-0 z-40 border-b border-hairline bg-void/75 backdrop-blur-md">
      <nav
        aria-label="Primary navigation"
        className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8"
      >
        <Link
          href="/"
          className="group flex shrink-0 items-center gap-2 rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-water"
        >
          <span
            aria-hidden="true"
            className="relative flex h-2.5 w-2.5 items-center justify-center"
          >
            <span className="absolute inline-flex h-full w-full rounded-full bg-water/40" />
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-water shadow-[0_0_8px_#22D3EE]" />
          </span>
          <span className="whitespace-nowrap font-heading text-xs font-semibold tracking-[0.12em] text-ink-primary uppercase sm:hidden">
            SRE
          </span>
          <span className="hidden whitespace-nowrap font-heading text-sm font-semibold tracking-[0.12em] text-ink-primary uppercase sm:inline">
            Smart River Eye
          </span>
        </Link>

        <div className="flex items-center gap-1 sm:gap-2">
          {NAV_LINKS.map((item) => {
            const active = pathname === item.href || pathname?.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`rounded-md px-2.5 py-1.5 text-xs sm:text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-water ${
                  active
                    ? "bg-water/12 text-water"
                    : "text-ink-muted hover:bg-white/[0.04] hover:text-ink-primary"
                }`}
              >
                {item.label}
              </Link>
            );
          })}

          <button
            type="button"
            onClick={togglePresenter}
            title="Toggle Presenter Mode (Shortcut: P)"
            aria-label="Toggle presenter mode (keyboard shortcut P)"
            aria-pressed={presenterOpen}
            className={`ml-1.5 inline-flex h-6 items-center gap-1 rounded border px-1.5 font-mono text-[11px] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-water ${
              presenterOpen
                ? "border-water/60 bg-water/15 text-water"
                : "border-hairline bg-surface/70 text-ink-muted hover:border-white/20 hover:text-ink-primary"
            }`}
          >
            <kbd className="font-mono text-[10px]">P</kbd>
          </button>
        </div>
      </nav>
    </header>
  );
}
