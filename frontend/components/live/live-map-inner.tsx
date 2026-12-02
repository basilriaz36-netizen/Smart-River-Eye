"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import L, { type LatLngBoundsExpression } from "leaflet";
import { MapContainer, Rectangle, TileLayer, useMap } from "react-leaflet";
import { type SceneItem, type SiteItem, resolveSceneAssetUrl } from "@/lib/sre-api";

export interface LiveMapProps {
  site: SiteItem;
  scene: SceneItem | null;
  forceStatic: boolean;
  showRadar: boolean;
  showWater: boolean;
  showLabel: boolean;
  compareMode: boolean;
  onToggleRadar: () => void;
  onToggleWater: () => void;
  onToggleLabel: () => void;
  onToggleCompare: () => void;
  stormActive: boolean;
  stormAddedExtentPct: number;
  reducedMotion: boolean;
}

/** Fit map to scene bounds whenever site changes and keep Leaflet sized accurately. */
function BoundsController({
  siteId,
  bounds,
  onRectScreenChange,
}: {
  siteId: string;
  bounds: [[number, number], [number, number]];
  onRectScreenChange: (rect: { left: number; right: number; top: number; bottom: number }) => void;
}) {
  const map = useMap();

  const emitRect = useCallback(() => {
    const sw = map.latLngToContainerPoint(bounds[0]);
    const ne = map.latLngToContainerPoint(bounds[1]);
    onRectScreenChange({
      left: Math.min(sw.x, ne.x),
      right: Math.max(sw.x, ne.x),
      top: Math.min(sw.y, ne.y),
      bottom: Math.max(sw.y, ne.y),
    });
  }, [map, bounds, onRectScreenChange]);

  useEffect(() => {
    map.fitBounds(bounds, { padding: [22, 22], animate: false });
    emitRect();
  }, [map, siteId, bounds, emitRect]);

  useEffect(() => {
    map.on("move zoom resize viewreset", emitRect);
    const container = map.getContainer();
    const ro = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
      emitRect();
    });
    ro.observe(container);
    return () => {
      map.off("move zoom resize viewreset", emitRect);
      ro.disconnect();
    };
  }, [map, emitRect]);

  return null;
}

/**
 * Double-buffered Leaflet L.imageOverlay with 600ms cross-fade, pre-decode
 * before swap (zero blank frames), static fallback on network error, CSS filter,
 * and optional clip-path for Compare Swipe.
 */
function CrossFadeOverlay({
  siteId,
  primaryUrl,
  fallbackUrl,
  bounds,
  visible,
  opacity,
  zIndex,
  opaqueBase = false,
  cssFilter,
  clipPath,
  fadeMs,
}: {
  siteId: string;
  primaryUrl: string;
  fallbackUrl: string;
  bounds: [[number, number], [number, number]];
  visible: boolean;
  opacity: number;
  zIndex: number;
  opaqueBase?: boolean;
  cssFilter?: string;
  clipPath?: string;
  fadeMs: number;
}) {
  const map = useMap();
  const activeOverlayRef = useRef<L.ImageOverlay | null>(null);
  const activeUrlRef = useRef<string>("");
  const activeSiteRef = useRef<string>("");
  const fadingOverlaysRef = useRef<Set<L.ImageOverlay>>(new Set());
  const stylePropsRef = useRef({ visible, opacity, cssFilter, clipPath, fadeMs });
  stylePropsRef.current = { visible, opacity, cssFilter, clipPath, fadeMs };

  const applyElementStyles = useCallback((ov: L.ImageOverlay, targetOp: number) => {
    const el = ov.getElement();
    if (!el) return;
    const { cssFilter: flt, clipPath: clip, fadeMs: ms } = stylePropsRef.current;
    el.style.transition = ms > 0 ? `opacity ${ms}ms ease-in-out` : "none";
    el.style.filter = flt || "none";
    el.style.clipPath = clip || "none";
    el.style.pointerEvents = "none";
    ov.setOpacity(targetOp);
  }, []);

  // Swap image with zero-gap 600ms cross-dissolve when URL or site changes
  useEffect(() => {
    let cancelled = false;

    async function loadAndCrossFade() {
      if (!primaryUrl) return;
      const sameSite = activeSiteRef.current === siteId;
      if (sameSite && activeUrlRef.current === primaryUrl && activeOverlayRef.current) {
        return;
      }

      // Pre-decode candidate image; fall back to /export/... if API static fetch fails
      let chosenUrl = primaryUrl;
      const probe = new window.Image();
      probe.decoding = "async";
      const ok = await new Promise<boolean>((resolve) => {
        probe.onload = () => resolve(true);
        probe.onerror = () => resolve(false);
        probe.src = primaryUrl;
      });
      if (!ok && fallbackUrl && fallbackUrl !== primaryUrl) {
        chosenUrl = fallbackUrl;
      }
      if (cancelled) return;

      const { visible: isVis, opacity: op, fadeMs: ms } = stylePropsRef.current;
      const nextOverlay = L.imageOverlay(chosenUrl, bounds, {
        opacity: 0,
        interactive: false,
        zIndex: zIndex + 1,
      }).addTo(map);

      const prevOverlay = activeOverlayRef.current;
      if (prevOverlay) {
        prevOverlay.setZIndex(zIndex);
      }
      activeOverlayRef.current = nextOverlay;
      activeUrlRef.current = primaryUrl;
      activeSiteRef.current = siteId;

      const nextEl = nextOverlay.getElement();
      if (nextEl) {
        nextEl.style.filter = stylePropsRef.current.cssFilter || "none";
        nextEl.style.clipPath = stylePropsRef.current.clipPath || "none";
        nextEl.style.pointerEvents = "none";
        nextEl.style.transition = "none";
        nextOverlay.setOpacity(0);
        // Force synchronous layout flush so opacity:0 is committed before transition starts
        void nextEl.offsetHeight;
      }

      if (!sameSite || ms === 0 || !prevOverlay) {
        nextOverlay.setZIndex(zIndex);
        applyElementStyles(nextOverlay, isVis ? op : 0);
        if (prevOverlay) {
          prevOverlay.remove();
        }
        return;
      }

      // Smooth 600ms cross-fade:
      // - For opaque radar base, keep prevOverlay solid underneath while nextOverlay fades 0 -> op on top (zero dip!)
      // - For alpha water/label masks, cross-fade nextOverlay 0 -> op while prevOverlay fades op -> 0
      fadingOverlaysRef.current.add(prevOverlay);
      applyElementStyles(nextOverlay, isVis ? op : 0);
      if (!opaqueBase) {
        const prevEl = prevOverlay.getElement();
        if (prevEl) {
          prevEl.style.transition = `opacity ${ms}ms ease-in-out`;
          void prevEl.offsetHeight;
        }
        prevOverlay.setOpacity(0);
      }

      window.setTimeout(() => {
        fadingOverlaysRef.current.delete(prevOverlay);
        prevOverlay.remove();
        if (activeOverlayRef.current === nextOverlay) {
          nextOverlay.setZIndex(zIndex);
        }
      }, ms + 60);
    }

    loadAndCrossFade();
    return () => {
      cancelled = true;
    };
  }, [map, siteId, primaryUrl, fallbackUrl, bounds, zIndex, opaqueBase, applyElementStyles]);

  // Live update visibility, opacity, storm dilate filter, and Compare clipPath in place
  useEffect(() => {
    const ov = activeOverlayRef.current;
    if (!ov) return;
    applyElementStyles(ov, visible ? opacity : 0);
  }, [visible, opacity, cssFilter, clipPath, fadeMs, applyElementStyles]);

  // Cleanup all overlays on unmount
  useEffect(() => {
    const fadingSet = fadingOverlaysRef.current;
    return () => {
      if (activeOverlayRef.current) {
        activeOverlayRef.current.remove();
        activeOverlayRef.current = null;
      }
      fadingSet.forEach((o) => o.remove());
      fadingSet.clear();
    };
  }, []);

  return null;
}

export default function LiveMapInner({
  site,
  scene,
  forceStatic,
  showRadar,
  showWater,
  showLabel,
  compareMode,
  onToggleRadar,
  onToggleWater,
  onToggleLabel,
  onToggleCompare,
  stormActive,
  stormAddedExtentPct,
  reducedMotion,
}: LiveMapProps) {
  const [tileErrors, setTileErrors] = useState(0);
  const [cartoWatermarked, setCartoWatermarked] = useState(false);
  const [swipePct, setSwipePct] = useState(50);

  // Detect if CARTO is returning its static "API KEY REQUIRED" placeholder PNG (identical bytes for 0/0/0 and 1/0/0)
  useEffect(() => {
    if (forceStatic) return;
    let active = true;
    Promise.all([
      fetch("https://a.basemaps.cartocdn.com/dark_all/0/0/0.png").then((r) => r.arrayBuffer()),
      fetch("https://a.basemaps.cartocdn.com/dark_all/1/0/0.png").then((r) => r.arrayBuffer()),
    ])
      .then(([b0, b1]) => {
        if (active && b0.byteLength > 0 && b0.byteLength === b1.byteLength) {
          setCartoWatermarked(true);
        }
      })
      .catch(() => {
        if (active) setCartoWatermarked(true);
      });
    return () => {
      active = false;
    };
  }, [forceStatic]);
  const [sceneRect, setSceneRect] = useState<{
    left: number;
    right: number;
    top: number;
    bottom: number;
  } | null>(null);
  const mapWrapRef = useRef<HTMLDivElement | null>(null);
  const draggingSwipeRef = useRef(false);

  const boundsTuple = useMemo<[[number, number], [number, number]]>(() => {
    const [west, south, east, north] = site.bounds;
    return [
      [south, west],
      [north, east],
    ];
  }, [site.bounds]);

  const fadeMs = reducedMotion ? 0 : 600;
  const offlineTiles = forceStatic || cartoWatermarked || tileErrors >= 4;

  // Scale SVG feMorphology dilate radius cleanly from simulated storm extent gain
  const dilateRadius = useMemo(() => {
    if (!stormActive || !Number.isFinite(stormAddedExtentPct) || stormAddedExtentPct <= 0) {
      return 0;
    }
    return Math.min(7.5, Math.max(0.4, (stormAddedExtentPct / 12) * 4.2));
  }, [stormActive, stormAddedExtentPct]);

  const previewUrl = scene
    ? resolveSceneAssetUrl(scene.preview_url, scene.preview, forceStatic)
    : "";
  const previewFallback = scene ? `/export/${scene.preview}` : "";
  const maskUrl = scene
    ? resolveSceneAssetUrl(scene.mask_url, scene.mask, forceStatic)
    : "";
  const maskFallback = scene ? `/export/${scene.mask}` : "";
  const labelUrl = scene
    ? resolveSceneAssetUrl(scene.label_url, scene.label, forceStatic)
    : "";
  const labelFallback = scene ? `/export/${scene.label}` : "";

  const effectiveWaterVisible = compareMode ? true : showWater;
  const effectiveLabelVisible = compareMode ? true : showLabel;
  const waterClip = compareMode ? `inset(0 ${(100 - swipePct).toFixed(2)}% 0 0)` : "none";
  const labelClip = compareMode ? `inset(0 0 0 ${swipePct.toFixed(2)}%)` : "none";

  const updateSwipeFromClientX = useCallback(
    (clientX: number) => {
      const wrap = mapWrapRef.current;
      if (!wrap) return;
      const wrapBox = wrap.getBoundingClientRect();
      const relX = clientX - wrapBox.left;
      if (sceneRect && sceneRect.right - sceneRect.left > 24) {
        const pct = ((relX - sceneRect.left) / (sceneRect.right - sceneRect.left)) * 100;
        setSwipePct(Math.min(96, Math.max(4, pct)));
      } else if (wrapBox.width > 0) {
        setSwipePct(Math.min(96, Math.max(4, (relX / wrapBox.width) * 100)));
      }
    },
    [sceneRect],
  );

  // Compute screen x position of the Compare divider aligned to the scene bounds
  const dividerScreenX = useMemo(() => {
    if (!sceneRect || sceneRect.right <= sceneRect.left) return null;
    return sceneRect.left + (swipePct / 100) * (sceneRect.right - sceneRect.left);
  }, [sceneRect, swipePct]);

  return (
    <div
      ref={mapWrapRef}
      className="relative isolate z-10 h-[420px] w-full overflow-hidden rounded-2xl border border-hairline bg-void sm:h-[520px] lg:h-full lg:min-h-[560px]"
    >
      {/* Hidden SVG filters: convert 0/255 mask & label PNGs to true-alpha cyan/amber + optional storm swell */}
      <svg width="0" height="0" className="pointer-events-none absolute" aria-hidden="true">
        <defs>
          <filter id="sre-water-cyan" colorInterpolationFilters="sRGB">
            <feColorMatrix
              type="matrix"
              values="
                0.133 0     0     0 0
                0     0.827 0     0 0
                0     0     0.933 0 0
                0.90  0     0     0 0"
              result="cyanMask"
            />
            <feDropShadow
              dx="0"
              dy="0"
              stdDeviation="1.6"
              floodColor="#2EE6D6"
              floodOpacity="0.65"
            />
          </filter>

          <filter id="sre-water-storm" colorInterpolationFilters="sRGB">
            {/* Despeckle isolated 1px SAR noise first so only the river & pools swell */}
            <feMorphology
              in="SourceGraphic"
              operator="erode"
              radius="1"
              result="despeckled"
            />
            <feMorphology
              in="despeckled"
              operator="dilate"
              radius={(1 + dilateRadius).toFixed(2)}
              result="swollen"
            />
            <feGaussianBlur in="swollen" stdDeviation="1.2" result="smoothSwollen" />
            <feColorMatrix
              in="smoothSwollen"
              type="matrix"
              values="
                0.160 0     0     0 0
                0.040 0.860 0     0 0
                0.050 0     0.980 0 0
                0.94  0     0     0 0"
            />
            <feDropShadow
              dx="0"
              dy="0"
              stdDeviation="3.2"
              floodColor="#2EE6D6"
              floodOpacity="0.9"
            />
          </filter>

          <filter id="sre-expert-amber" colorInterpolationFilters="sRGB">
            <feColorMatrix
              type="matrix"
              values="
                0.984 0     0     0 0
                0     0.680 0     0 0
                0     0     0.180 0 0
                0.86  0     0     0 0"
            />
            <feDropShadow
              dx="0"
              dy="0"
              stdDeviation="1.2"
              floodColor="#FACC15"
              floodOpacity="0.45"
            />
          </filter>
        </defs>
      </svg>

      {/* Plain dark background + faint coordinate grid (visible immediately & if CartoDB tiles fail) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[#04101C]"
        style={{
          backgroundImage:
            "linear-gradient(rgba(255,255,255,0.045) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.045) 1px, transparent 1px)",
          backgroundSize: "40px 40px",
        }}
      />

      <MapContainer
        center={site.centroid}
        zoom={8}
        zoomControl={true}
        scrollWheelZoom={true}
        className="h-full w-full !bg-transparent"
      >
        {!offlineTiles && (
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>'
            url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png"
            eventHandlers={{
              tileerror: () => setTileErrors((n) => n + 1),
            }}
          />
        )}

        <BoundsController
          siteId={site.site_id}
          bounds={boundsTuple}
          onRectScreenChange={setSceneRect}
        />

        {/* Scene footprint hairline frame */}
        <Rectangle
          bounds={boundsTuple as LatLngBoundsExpression}
          pathOptions={{
            color: stormActive ? "#FB923C" : "#2EE6D6",
            weight: 1.25,
            opacity: 0.45,
            fillOpacity: 0,
            dashArray: "5 4",
          }}
        />

        {scene && (
          <>
            {/* 1. Radar preview (opacity 0.9, solid underneath during 600ms cross-fade) */}
            <CrossFadeOverlay
              siteId={site.site_id}
              primaryUrl={previewUrl}
              fallbackUrl={previewFallback}
              bounds={boundsTuple}
              visible={showRadar}
              opacity={0.9}
              zIndex={210}
              opaqueBase={true}
              fadeMs={fadeMs}
            />

            {/* 2. AI water mask (cyan, additive glow; swells via feMorphology during storm) */}
            <CrossFadeOverlay
              siteId={site.site_id}
              primaryUrl={maskUrl}
              fallbackUrl={maskFallback}
              bounds={boundsTuple}
              visible={effectiveWaterVisible}
              opacity={1}
              zIndex={220}
              cssFilter={stormActive ? "url(#sre-water-storm)" : "url(#sre-water-cyan)"}
              clipPath={waterClip}
              fadeMs={fadeMs}
            />

            {/* 3. Expert reference label (amber) */}
            <CrossFadeOverlay
              siteId={site.site_id}
              primaryUrl={labelUrl}
              fallbackUrl={labelFallback}
              bounds={boundsTuple}
              visible={effectiveLabelVisible}
              opacity={1}
              zIndex={230}
              cssFilter="url(#sre-expert-amber)"
              clipPath={labelClip}
              fadeMs={fadeMs}
            />
          </>
        )}
      </MapContainer>

      {/* Top-right layer & Compare controls */}
      <div className="absolute right-3 top-3 z-[450] flex flex-wrap items-center gap-1.5 rounded-xl mc-panel p-1.5 shadow-lg">
        <button
          type="button"
          onClick={onToggleRadar}
          aria-pressed={showRadar}
          className={`rounded-lg px-2.5 py-1 font-mono text-[11px] font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-water ${
            showRadar
              ? "bg-white/12 text-ink-primary"
              : "text-ink-muted hover:text-ink-primary"
          }`}
        >
          Radar
        </button>
        <button
          type="button"
          onClick={onToggleWater}
          aria-pressed={effectiveWaterVisible}
          className={`rounded-lg px-2.5 py-1 font-mono text-[11px] font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-water ${
            effectiveWaterVisible
              ? "bg-water/20 text-water border border-water/40"
              : "text-ink-muted hover:text-ink-primary"
          }`}
        >
          AI water
        </button>
        <button
          type="button"
          onClick={onToggleLabel}
          aria-pressed={effectiveLabelVisible}
          className={`rounded-lg px-2.5 py-1 font-mono text-[11px] font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-water ${
            effectiveLabelVisible
              ? "bg-risk-watch/20 text-risk-watch border border-risk-watch/40"
              : "text-ink-muted hover:text-ink-primary"
          }`}
        >
          Expert label
        </button>
        <span className="h-4 w-px bg-white/10" aria-hidden="true" />
        <button
          type="button"
          onClick={onToggleCompare}
          aria-pressed={compareMode}
          className={`rounded-lg px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-water ${
            compareMode
              ? "bg-water text-void"
              : "border border-hairline bg-void/60 text-ink-muted hover:text-ink-primary"
          }`}
        >
          Compare
        </button>
      </div>

      {/* Illustrative storm swell badge when storm simulation is running */}
      {stormActive && (
        <div className="pointer-events-none absolute left-14 top-3 z-[450] flex items-center gap-2 rounded-lg border border-risk-warning/50 bg-void/90 px-2.5 py-1 font-mono text-[11px] text-risk-warning shadow-lg backdrop-blur-md">
          <span className="h-2 w-2 animate-pulse rounded-full bg-risk-warning" />
          <span>SIMULATED · ILLUSTRATIVE MASK SWELL (+{stormAddedExtentPct.toFixed(1)}%)</span>
        </div>
      )}

      {/* Offline basemap notice */}
      {offlineTiles && (
        <div className="pointer-events-none absolute bottom-3 left-3 z-[450] rounded border border-hairline bg-void/85 px-2 py-1 font-mono text-[10px] text-ink-muted">
          DARK GRID FALLBACK BASEMAP
        </div>
      )}

      {/* Compare mode interactive swipe handle + accessible range control */}
      {compareMode && (
        <>
          {dividerScreenX !== null && sceneRect && (
            <div
              onPointerDown={(e) => {
                draggingSwipeRef.current = true;
                (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => {
                if (draggingSwipeRef.current) updateSwipeFromClientX(e.clientX);
              }}
              onPointerUp={() => {
                draggingSwipeRef.current = false;
              }}
              onPointerCancel={() => {
                draggingSwipeRef.current = false;
              }}
              style={{
                left: `${dividerScreenX}px`,
                top: `${Math.max(0, sceneRect.top)}px`,
                height: `${Math.max(40, sceneRect.bottom - sceneRect.top)}px`,
              }}
              className="absolute z-[440] w-6 -translate-x-1/2 cursor-ew-resize touch-none select-none"
              aria-hidden="true"
            >
              <div className="mx-auto h-full w-0.5 bg-white shadow-[0_0_10px_rgba(46, 230, 214,0.9)]" />
              <div className="absolute left-1/2 top-1/2 flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-water bg-void/95 font-mono text-[11px] text-water shadow-water-glow">
                ↔
              </div>
            </div>
          )}

          <div className="absolute bottom-8 left-1/2 z-[450] flex w-[min(88%,360px)] -translate-x-1/2 items-center gap-2.5 rounded-xl mc-panel px-3 py-2 shadow-xl">
            <span className="font-mono text-[10px] font-semibold text-water whitespace-nowrap">
              AI WATER
            </span>
            <input
              type="range"
              min={4}
              max={96}
              value={Math.round(swipePct)}
              onChange={(e) => setSwipePct(Number(e.target.value))}
              aria-label="Swipe between AI water mask and expert reference label"
              className="mc-slider flex-1"
            />
            <span className="font-mono text-[10px] font-semibold text-risk-watch whitespace-nowrap">
              EXPERT LABEL
            </span>
          </div>
        </>
      )}

      {/* Empty scene state */}
      {!scene && (
        <div className="absolute inset-0 z-[430] flex items-center justify-center bg-void/80 font-mono text-xs text-ink-muted">
          No radar passes available for this site.
        </div>
      )}
    </div>
  );
}
