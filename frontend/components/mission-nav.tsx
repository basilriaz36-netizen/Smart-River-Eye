"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAppShell } from "@/components/providers";
import { LiveLogo, LiveWordmark } from "@/components/ui/live-logo";

const NAV_LINKS = [
  { href: "/monitor", label: "Monitor" },
  { href: "/live", label: "Replay" },
  { href: "/simulate", label: "Simulate" },
  { href: "/analyze", label: "Analyze" },
  { href: "/regions", label: "Regions" },
  { href: "/alerts", label: "Alerts" },
  { href: "/evidence", label: "Evidence" },
  { href: "/about", label: "About" },
  { href: "/system", label: "Code & DB" },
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
          <LiveLogo size={36} />
          <span className="whitespace-nowrap font-heading text-xs font-semibold tracking-[0.12em] text-ink-primary uppercase sm:hidden">
            SRE
          </span>
          <LiveWordmark className="hidden whitespace-nowrap sm:flex" />
        </Link>

        <div className="-mr-2 flex min-w-0 items-center gap-0.5 overflow-x-auto pr-2 [scrollbar-width:none] sm:gap-1.5">
          {NAV_LINKS.map((item) => {
            const active = pathname === item.href || pathname?.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`shrink-0 rounded-md px-2 py-1.5 text-xs sm:px-2.5 sm:text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-water ${
                  active
                    ? "bg-water/12 text-water"
                    : "text-ink-muted hover:bg-black/[0.04] hover:text-ink-primary"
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
                : "border-hairline bg-surface/70 text-ink-muted hover:border-black/20 hover:text-ink-primary"
            }`}
          >
            <kbd className="font-mono text-[10px]">P</kbd>
          </button>
        </div>
      </nav>
    </header>
  );
}
