"use client";

import { Fragment, useEffect, useState } from "react";
import { CircleMarker, MapContainer, TileLayer, Tooltip } from "react-leaflet";
import type { HydroSnapshot } from "@/lib/hydro";
import { STATIONS } from "@/lib/hydro";

export interface HeroMapProps {
  snaps: Record<string, HydroSnapshot>;
  active?: string;
}

const color = (s?: number) => (s === undefined ? "#9FB3C2" : s >= 75 ? "#EF4444" : s >= 55 ? "#F97316" : s >= 30 ? "#EAB308" : "#22C55E");
const LABELLED = new Set(["sukkur", "kotri", "attock", "mangla", "marala"]);

/** Non-interactive true-colour satellite view of the Indus basin with live station markers. */
export default function HeroMapInner({ snaps, active }: HeroMapProps) {
  const [view, setView] = useState<{ c: [number, number]; z: number } | null>(null);
  useEffect(() => {
    const w = window.innerWidth;
    // keep the basin in the right half on wide screens (headline sits on the left)
    setView(w >= 1024 ? { c: [29.6, 64.6], z: 6 } : w >= 640 ? { c: [29.8, 68.5], z: 5.5 } : { c: [29.4, 70.2], z: 5.25 });
  }, []);
  if (!view) return null;
  const pk = STATIONS.filter((s) => s.country === "Pakistan");
  return (
    <MapContainer
      center={view.c}
      zoom={view.z}
      zoomSnap={0.25}
      zoomControl={false}
      dragging={false}
      scrollWheelZoom={false}
      doubleClickZoom={false}
      touchZoom={false}
      boxZoom={false}
      keyboard={false}
      attributionControl={false}
      className="h-full w-full"
      style={{ background: "#06131D" }}
    >
      <TileLayer url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}" maxZoom={10} />
      <TileLayer url="https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}" maxZoom={10} opacity={0.55} />
      {pk.map((st) => {
        const s = snaps[st.id];
        const c = color(s?.score);
        const on = active === st.id;
        return (
          <Fragment key={st.id}>
            <CircleMarker center={[st.lat, st.lon]} radius={on ? 22 : 15} interactive={false} pathOptions={{ color: c, weight: 1.2, opacity: 0.9, fillOpacity: 0.08, className: "sre-pulse" }} />
            <CircleMarker center={[st.lat, st.lon]} radius={on ? 7 : 5} interactive={false} pathOptions={{ color: "#FFFFFF", weight: 2, fillColor: c, fillOpacity: 1 }}>
              {LABELLED.has(st.id) && (
                <Tooltip permanent direction="right" offset={[8, 0]} className="sre-hero-label">
                  <span className="font-semibold">{st.river}</span> · {st.name.split(" ")[0]}
                  {s && <span className="ml-1 opacity-80">{Math.round(s.today).toLocaleString()} m³/s</span>}
                </Tooltip>
              )}
            </CircleMarker>
          </Fragment>
        );
      })}
    </MapContainer>
  );
}
