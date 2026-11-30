"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { AlertBanner } from "@/components/alert-banner";
import { ChatWidget } from "@/components/chat-widget";
import { ExtentGauge } from "@/components/extent-gauge";
import { ForecastChart } from "@/components/forecast-chart";
import { HistoryChart } from "@/components/history-chart";
import { LiveTrackingPanel, useLiveTrail } from "@/components/live-tracking-panel";
import { OfflineBanner } from "@/components/offline-banner";
import { RainfallPanel } from "@/components/rainfall-panel";
import { RiskColorMap } from "@/components/risk-colormap";
import { SceneViewer } from "@/components/scene-viewer";
import {
  apiGet,
  DEFAULT_LAT,
  DEFAULT_LON,
  type AlertItem,
  type DemoStatus,
  type Forecast,
  type Rainfall,
  type Reading,
} from "@/lib/api";

export default function DashboardPage() {
  const [reading, setReading] = useState<Reading | null>(null);
  const [history, setHistory] = useState<Reading[]>([]);
  const [forecast, setForecast] = useState<Forecast | null>(null);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [rain, setRain] = useState<Rainfall | null>(null);
  const [demo, setDemo] = useState<DemoStatus | null>(null);
  const [linkDown, setLinkDown] = useState(false);
  const [shown, setShown] = useState<number | null>(null);
  const shownRef = useRef<number | null>(null);

  const live = Boolean(demo?.running && !demo?.paused);
  const pollMs = live ? 3_000 : 8_000;

  useEffect(() => {
    let stop = false;
    async function load() {
      try {
        const [latest, past, latestForecast, alertRows, rainfall, demoStatus] = await Promise.all([
          apiGet<Reading | null>("/readings/latest"),
          apiGet<Reading[]>("/readings/history"),
          apiGet<Forecast | null>("/forecast/latest"),
          apiGet<AlertItem[]>("/alerts/history"),
          apiGet<Rainfall>(`/rainfall/current?lat=${DEFAULT_LAT}&lon=${DEFAULT_LON}`),
          apiGet<DemoStatus>("/demo/status").catch(() => null),
        ]);
        if (stop) return;
        setReading(latest);
        setHistory(past);
        setForecast(latestForecast);
        setAlerts(alertRows);
        setRain(rainfall);
        setDemo(demoStatus);
        setLinkDown(demoStatus?.link === "down");
        if (latest) {
          localStorage.setItem("sre-last-reading-at", latest.timestamp);
        }
      } catch {
        if (!stop) setLinkDown(true);
      }
    }
    load();
    const timer = window.setInterval(load, pollMs);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, [pollMs]);

  useEffect(() => {
    const target = reading?.flood_extent_percentage;
    if (target === undefined || target === null) return;
    const from = shownRef.current ?? target;
    const start = performance.now();
    let frame = 0;
    const duration = live ? 2800 : 5000;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = from + (target - from) * eased;
      shownRef.current = next;
      setShown(next);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [reading?.flood_extent_percentage, reading?.id, live]);

  const open = alerts.find((item) => item.status === "open") ?? null;
  const extent = shown ?? reading?.flood_extent_percentage ?? 0;
  const upper = forecast?.upper_bound ?? extent;
  const liveTrail = useLiveTrail(extent, upper, 120);

  return (
    <main className="mx-auto flex min-h-screen max-w-6xl flex-col gap-4 px-4 py-5 pb-28">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.28em] text-tide">Smart River Eye</p>
          <h1 className="font-display text-3xl text-foam">Live early-warning desk</h1>
          <p className="mt-1 text-sm text-mist">
            Proactive flood extent from Sentinel-1 · forecasts before a late crest
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link className="rounded-full border border-line px-4 py-2 text-sm text-mist" href="/guide">
            Operator guide
          </Link>
          <Link className="rounded-full border border-line px-4 py-2 text-sm text-mist" href="/progress">
            40% progress
          </Link>
          <Link className="rounded-full border border-line px-4 py-2 text-sm text-mist" href="/admin/demo">
            Demonstration
          </Link>
        </div>
      </header>
      <OfflineBanner />
      <AlertBanner linkDown={linkDown && !open} message={open?.message ?? null} severity={open?.severity ?? null} />

      <LiveTrackingPanel
        extent={extent}
        upper={upper}
        history={history}
        forecast={forecast}
        rain={rain}
        source={reading?.source_type ?? null}
        live={live || Boolean(reading)}
        liveTrail={liveTrail}
      />

      <RiskColorMap extent={extent} upper={upper} pulse={live || extent > 5} />

      <div className="grid gap-4 lg:grid-cols-[1.3fr_0.9fr]">
        <SceneViewer reading={reading} />
        <div className="flex flex-col gap-4">
          <ExtentGauge source={reading?.source_type ?? null} upper={upper} value={shown} />
          <RainfallPanel rain={rain} />
        </div>
      </div>
      <ForecastChart forecast={forecast} history={history} liveExtent={extent} liveUpper={upper} />
      <HistoryChart readings={history} />
      <ChatWidget />
    </main>
  );
}
