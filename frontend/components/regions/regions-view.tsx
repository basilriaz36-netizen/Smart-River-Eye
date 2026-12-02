"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { MissionNav } from "@/components/mission-nav";
import { MissionFooter } from "@/components/mission-footer";
import { useAppShell } from "@/components/providers";
import {
  type SceneItem,
  type SiteItem,
  type TimelineResponse,
  fetchAllSitesAndTimelines,
  patchSiteThresholds,
  resolveSceneAssetUrl,
  riskDisplayLabel,
  riskHex,
} from "@/lib/sre-api";
import { type InitialLiveBundle } from "@/lib/static-bundle.server";

function ExtentSparkline({ scenes }: { scenes: SceneItem[] }) {
  if (!scenes.length) {
    return <div className="h-10 w-full rounded bg-void/50" />;
  }
  const w = 180;
  const h = 42;
  const pad = 4;
  const vals = scenes.map((s) => (Number.isFinite(s.water_pct) ? s.water_pct : 0));
  const minV = Math.min(...vals);
  const maxV = Math.max(minV + 1, ...vals);

  const pts = vals.map((v, i) => {
    const x = vals.length === 1 ? w / 2 : pad + (i / (vals.length - 1)) * (w - pad * 2);
    const y = h - pad - ((v - minV) / (maxV - minV)) * (h - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const lineD = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p}`).join(" ");
  const areaD = `${lineD} L${(w - pad).toFixed(1)},${h - pad} L${pad},${h - pad} Z`;

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      role="img"
      aria-label={`Water extent sparkline across ${scenes.length} passes`}
      className="h-11 w-full overflow-visible"
    >
      <path d={areaD} fill="rgba(12, 97, 150, 0.14)" />
      <path
        d={lineD}
        fill="none"
        stroke="#0C6196"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function RegionsView({ initialBundle }: { initialBundle: InitialLiveBundle }) {
  const { forceStatic, connectionMode } = useAppShell();
  const [sites, setSites] = useState<SiteItem[]>(initialBundle.sites);
  const [timelines, setTimelines] = useState<Record<string, TimelineResponse>>(
    initialBundle.timelines,
  );
  const [mock, setMock] = useState<boolean>(initialBundle.mock);

  // Per-site inline threshold editor state
  const [editingSiteId, setEditingSiteId] = useState<string | null>(null);
  const [draftWatch, setDraftWatch] = useState<number>(30);
  const [draftWarning, setDraftWarning] = useState<number>(55);
  const [draftDanger, setDraftDanger] = useState<number>(75);
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchAllSitesAndTimelines()
      .then((res) => {
        if (!active) return;
        setSites(res.sites);
        setTimelines(res.timelines);
        setMock(res.mock);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [forceStatic]);

  // Put Demo river (redrivernorth) first so examiners spot it immediately
  const orderedSites = [...sites].sort((a, b) => {
    if (a.site_id === "redrivernorth") return -1;
    if (b.site_id === "redrivernorth") return 1;
    return a.site_id.localeCompare(b.site_id);
  });

  const openEditor = (s: SiteItem) => {
    setEditingSiteId(s.site_id);
    setDraftWatch(s.thresholds.watch);
    setDraftWarning(s.thresholds.warning);
    setDraftDanger(s.thresholds.danger);
    setEditError(null);
  };

  const saveThresholds = async (siteId: string) => {
    if (!(draftWatch < draftWarning && draftWarning < draftDanger)) {
      setEditError("Thresholds must strictly increase: Watch < Warning < Danger.");
      return;
    }
    try {
      setSaving(true);
      setEditError(null);
      const updated = await patchSiteThresholds(siteId, {
        watch: Number(draftWatch),
        warning: Number(draftWarning),
        danger: Number(draftDanger),
      });
      setSites((prev) => prev.map((s) => (s.site_id === siteId ? updated : s)));
      // Refresh timelines so per-scene risk levels reflect the saved DB thresholds
      fetchAllSitesAndTimelines()
        .then((res) => {
          setSites(res.sites);
          setTimelines(res.timelines);
        })
        .catch(() => undefined);
      setEditingSiteId(null);
      setSavedNotice(
        `Saved thresholds for ${updated.name} (Watch ${updated.thresholds.watch} / Warning ${updated.thresholds.warning} / Danger ${updated.thresholds.danger})`,
      );
      window.setTimeout(() => setSavedNotice(null), 5000);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : "Failed to save thresholds");
    } finally {
      setSaving(false);
    }
  };

  const staticNow = forceStatic || connectionMode === "static";

  return (
    <div className="flex min-h-screen flex-col bg-void text-ink-primary">
      <MissionNav />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pt-20 pb-14 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="flex items-center gap-2 font-mono text-xs tracking-[0.15em] text-water uppercase">
              <span>Monitored Flood Regions</span>
              {mock && (
                <span className="rounded border border-risk-watch/40 bg-risk-watch/10 px-1.5 py-0.5 text-[10px] text-risk-watch">
                  MOCK EXPORT
                </span>
              )}
            </div>
            <h1 className="mt-2 font-heading text-3xl font-bold tracking-tight sm:text-4xl">
              Five Radar Sites · {sites.reduce((sum, s) => sum + s.n_scenes, 0)} Archived Passes
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-ink-muted">
              Click any region card to open its full pass replay and storm simulator in{" "}
              <span className="font-mono text-water">/live</span>. Alert thresholds are editable
              password-free for the live demonstration and persist to SQLite immediately.
            </p>
          </div>
        </div>

        {savedNotice && (
          <div
            role="status"
            aria-live="polite"
            className="mb-6 rounded-xl border border-risk-low/45 bg-risk-low/12 px-4 py-2.5 font-mono text-xs text-risk-low"
          >
            ✓ {savedNotice}
          </div>
        )}

        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {orderedSites.map((s) => {
            const isDemoRiver = s.site_id === "redrivernorth";
            const scenes = timelines[s.site_id]?.scenes || [];
            const latest = s.latest_scene || scenes[scenes.length - 1] || null;
            const lv = latest?.risk_level || "normal";
            const lvLabel = riskDisplayLabel(lv);
            const lvColor = riskHex(lv);
            const isEditing = editingSiteId === s.site_id;

            const thumbUrl = latest
              ? resolveSceneAssetUrl(latest.preview_url, latest.preview, staticNow)
              : "";
            const maskUrl = latest
              ? resolveSceneAssetUrl(latest.mask_url, latest.mask, staticNow)
              : "";

            return (
              <article
                key={s.site_id}
                className="mc-panel flex flex-col justify-between overflow-hidden rounded-2xl transition-colors hover:border-black/20"
              >
                {/* Clickable main area opening /live?site=<site_id> */}
                <Link
                  href={`/live?site=${encodeURIComponent(s.site_id)}`}
                  className="group block p-4 pb-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-water"
                >
                  {/* Thumbnail with cyan AI water highlight */}
                  <div className="relative aspect-[16/9] w-full overflow-hidden rounded-xl border border-hairline bg-void">
                    {latest ? (
                      <>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={thumbUrl}
                          onError={(e) => {
                            const fallback = `/export/${latest.preview}`;
                            if (!e.currentTarget.src.endsWith(fallback)) {
                              e.currentTarget.src = fallback;
                            }
                          }}
                          alt={`${s.name} latest radar quick-look`}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover brightness-[0.82] contrast-[1.18] transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 isolate mix-blend-screen"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={maskUrl}
                            onError={(e) => {
                              const fallback = `/export/${latest.mask}`;
                              if (!e.currentTarget.src.endsWith(fallback)) {
                                e.currentTarget.src = fallback;
                              }
                            }}
                            alt=""
                            loading="lazy"
                            decoding="async"
                            className="h-full w-full object-cover"
                          />
                          <div className="absolute inset-0 bg-water mix-blend-multiply" />
                        </div>
                      </>
                    ) : (
                      <div className="flex h-full items-center justify-center font-mono text-xs text-ink-muted">
                        No preview
                      </div>
                    )}

                    {/* Role badge: Demo river / Region */}
                    <div className="absolute left-2.5 top-2.5 flex items-center gap-1.5">
                      <span
                        className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold backdrop-blur-md ${
                          isDemoRiver
                            ? "border-water/60 bg-void/85 text-water"
                            : "border-hairline bg-void/85 text-ink-muted"
                        }`}
                      >
                        {isDemoRiver ? "Demo river" : "Region"}
                      </span>
                    </div>

                    {/* Current risk badge */}
                    <div
                      className="absolute right-2.5 top-2.5 rounded-md border px-2 py-0.5 font-mono text-[10px] font-bold tabular-nums backdrop-blur-md"
                      style={{
                        color: lvColor,
                        borderColor: `${lvColor}66`,
                        backgroundColor: "rgba(255,255,255,0.92)",
                      }}
                    >
                      {latest ? `${Math.round(latest.risk_score)} ${lvLabel}` : lvLabel}
                    </div>
                  </div>

                  {/* Title + Country + Pass Count */}
                  <div className="mt-3.5 flex items-start justify-between gap-2">
                    <div>
                      <h2 className="font-heading text-lg font-semibold text-ink-primary group-hover:text-water transition-colors">
                        {s.name}
                      </h2>
                      <div className="mt-0.5 font-mono text-[11px] text-ink-muted">
                        {s.country} · {s.n_scenes} passes
                      </div>
                    </div>
                    <span className="rounded-lg border border-hairline bg-void/70 px-2 py-1 font-mono text-[11px] text-water group-hover:border-water/50">
                      Open /live →
                    </span>
                  </div>

                  {/* Extent sparkline + latest % */}
                  <div className="mt-3 rounded-xl border border-hairline bg-void/60 px-3 py-2">
                    <div className="mb-1 flex items-center justify-between font-mono text-[10px] text-ink-muted">
                      <span>WATER EXTENT SPARKLINE</span>
                      {latest && (
                        <span className="font-semibold tabular-nums text-water">
                          Latest {latest.water_pct.toFixed(1)}%
                        </span>
                      )}
                    </div>
                    <ExtentSparkline scenes={scenes} />
                  </div>
                </Link>

                {/* Password-free Thresholds Bar & Inline Editor */}
                <div className="border-t border-hairline bg-void/45 px-4 py-3">
                  {!isEditing ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                      <div className="flex flex-wrap items-center gap-1.5 tabular-nums text-ink-muted">
                        <span className="text-risk-watch">W:{s.thresholds.watch}</span>
                        <span>·</span>
                        <span className="text-risk-warning">WN:{s.thresholds.warning}</span>
                        <span>·</span>
                        <span className="text-risk-danger">D:{s.thresholds.danger}</span>
                        {s.thresholds.edited && (
                          <span className="rounded bg-water/15 px-1.5 py-0.5 text-[9px] text-water">
                            EDITED
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => openEditor(s)}
                        className="rounded-lg border border-hairline bg-surface px-2.5 py-1 text-[11px] text-ink-primary hover:border-water/50 hover:text-water focus-visible:outline focus-visible:outline-2 focus-visible:outline-water"
                      >
                        Edit thresholds
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2.5 font-mono text-xs">
                      <div className="flex items-center justify-between text-[11px] text-ink-muted">
                        <span>EDIT ALERT THRESHOLDS (0–100)</span>
                        <span>Demo: no password</span>
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <label className="space-y-1">
                          <span className="block text-[10px] text-risk-watch">Watch</span>
                          <input
                            type="number"
                            min={1}
                            max={98}
                            step={1}
                            value={draftWatch}
                            onChange={(e) => setDraftWatch(Number(e.target.value))}
                            aria-label={`${s.name} watch threshold`}
                            className="w-full rounded-lg border border-hairline bg-surface px-2 py-1.5 tabular-nums text-ink-primary focus:border-water focus:outline-none"
                          />
                        </label>
                        <label className="space-y-1">
                          <span className="block text-[10px] text-risk-warning">Warning</span>
                          <input
                            type="number"
                            min={2}
                            max={99}
                            step={1}
                            value={draftWarning}
                            onChange={(e) => setDraftWarning(Number(e.target.value))}
                            aria-label={`${s.name} warning threshold`}
                            className="w-full rounded-lg border border-hairline bg-surface px-2 py-1.5 tabular-nums text-ink-primary focus:border-water focus:outline-none"
                          />
                        </label>
                        <label className="space-y-1">
                          <span className="block text-[10px] text-risk-danger">Danger</span>
                          <input
                            type="number"
                            min={3}
                            max={100}
                            step={1}
                            value={draftDanger}
                            onChange={(e) => setDraftDanger(Number(e.target.value))}
                            aria-label={`${s.name} danger threshold`}
                            className="w-full rounded-lg border border-hairline bg-surface px-2 py-1.5 tabular-nums text-ink-primary focus:border-water focus:outline-none"
                          />
                        </label>
                      </div>

                      {editError && (
                        <p role="alert" className="text-[11px] text-risk-danger">
                          {editError}
                        </p>
                      )}

                      <div className="flex justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setEditingSiteId(null)}
                          className="rounded-lg border border-hairline bg-void px-3 py-1 text-[11px] text-ink-muted hover:text-ink-primary"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => saveThresholds(s.site_id)}
                          className="rounded-lg bg-water px-3 py-1 text-[11px] font-bold text-void hover:brightness-110 disabled:opacity-50"
                        >
                          {saving ? "Saving…" : "Save thresholds"}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </main>

      <MissionFooter mock={mock} />
    </div>
  );
}
