"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import Link from "next/link";
import { MotionConfig } from "framer-motion";
import {
  type DataConnectionMode,
  getConnectionMode,
  isForceStaticMode,
  probeApiConnection,
  setForceStaticOverride,
  subscribeConnectionMode,
} from "@/lib/sre-api";

interface AppShellContextValue {
  connectionMode: DataConnectionMode;
  presenterOpen: boolean;
  setPresenterOpen: (open: boolean) => void;
  togglePresenter: () => void;
  hasCustomPresenterDrawer: boolean;
  setHasCustomPresenterDrawer: (v: boolean) => void;
  forceStatic: boolean;
  setForceStatic: (enabled: boolean) => void;
}

const AppShellContext = createContext<AppShellContextValue>({
  connectionMode: "checking",
  presenterOpen: false,
  setPresenterOpen: () => undefined,
  togglePresenter: () => undefined,
  hasCustomPresenterDrawer: false,
  setHasCustomPresenterDrawer: () => undefined,
  forceStatic: false,
  setForceStatic: () => undefined,
});

export function useAppShell(): AppShellContextValue {
  return useContext(AppShellContext);
}

export function AppProviders({ children }: { children: ReactNode }) {
  const [connectionMode, setConnectionMode] = useState<DataConnectionMode>("checking");
  const [presenterOpen, setPresenterOpen] = useState(false);
  const [hasCustomPresenterDrawer, setHasCustomPresenterDrawer] = useState(false);
  const [forceStatic, setForceStaticState] = useState<boolean>(() => isForceStaticMode());

  const togglePresenter = useCallback(() => {
    setPresenterOpen((prev) => !prev);
  }, []);

  const setForceStatic = useCallback((enabled: boolean) => {
    setForceStaticState(enabled);
    setForceStaticOverride(enabled);
  }, []);

  useEffect(() => {
    setConnectionMode(getConnectionMode());
    const unsub = subscribeConnectionMode(setConnectionMode);
    probeApiConnection().catch(() => undefined);
    return unsub;
  }, []);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) {
        return;
      }
      if (e.key === "p" || e.key === "P") {
        e.preventDefault();
        setPresenterOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setPresenterOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const value = useMemo(
    () => ({
      connectionMode,
      presenterOpen,
      setPresenterOpen,
      togglePresenter,
      hasCustomPresenterDrawer,
      setHasCustomPresenterDrawer,
      forceStatic,
      setForceStatic,
    }),
    [connectionMode, presenterOpen, togglePresenter, hasCustomPresenterDrawer, forceStatic, setForceStatic],
  );

  return (
    <MotionConfig reducedMotion="user">
      <AppShellContext.Provider value={value}>
        {children}
        {presenterOpen && !hasCustomPresenterDrawer && (
          <div
            role="dialog"
            aria-modal="false"
            aria-label="Presenter mode cue sheet"
            className="fixed bottom-4 right-4 z-50 w-[min(92vw,380px)] rounded-xl mc-panel p-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-hairline pb-2.5">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-5 items-center rounded bg-water/15 px-1.5 font-mono text-[11px] font-semibold tracking-wider text-water">
                  PRESENTER HUD
                </span>
                <span className="font-mono text-[11px] text-ink-muted">
                  {connectionMode === "api" ? "API LIVE" : "STATIC FALLBACK"}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setPresenterOpen(false)}
                className="rounded px-1.5 py-0.5 font-mono text-xs text-ink-muted hover:bg-white/5 hover:text-ink-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-water"
                aria-label="Close presenter mode"
              >
                ESC
              </button>
            </div>
            <p className="mt-2.5 text-xs leading-relaxed text-ink-muted">
              Honesty check: Sentinel-1 passes are historical{" "}
              <strong className="text-ink-primary">REPLAY</strong> (2017–2019). Storm steps carry{" "}
              <strong className="text-risk-warning">SIMULATED</strong>. Water is measured as{" "}
              <strong className="text-water">% of valid land area</strong>, never river stage in metres.
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2 font-mono text-xs">
              <Link
                href="/live"
                onClick={() => setPresenterOpen(false)}
                className="rounded border border-hairline bg-void/70 px-2.5 py-1.5 text-ink-primary hover:border-water/50 hover:text-water"
              >
                01 → /live
              </Link>
              <Link
                href="/regions"
                onClick={() => setPresenterOpen(false)}
                className="rounded border border-hairline bg-void/70 px-2.5 py-1.5 text-ink-primary hover:border-water/50 hover:text-water"
              >
                02 → /regions
              </Link>
              <Link
                href="/alerts"
                onClick={() => setPresenterOpen(false)}
                className="rounded border border-hairline bg-void/70 px-2.5 py-1.5 text-ink-primary hover:border-water/50 hover:text-water"
              >
                03 → /alerts
              </Link>
              <Link
                href="/evidence"
                onClick={() => setPresenterOpen(false)}
                className="rounded border border-hairline bg-void/70 px-2.5 py-1.5 text-ink-primary hover:border-water/50 hover:text-water"
              >
                04 → /evidence
              </Link>
            </div>
          </div>
        )}
      </AppShellContext.Provider>
    </MotionConfig>
  );
}
