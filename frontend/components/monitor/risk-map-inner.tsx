"use client";

import { Fragment } from "react";
import { CircleMarker, MapContainer, TileLayer, Tooltip } from "react-leaflet";
import type { Station } from "@/lib/hydro";

export interface RiskMapProps {
  stations: Station[];
  scores: Record<string, number | undefined>;
  selected: string;
  onSelect: (id: string) => void;
  info?: Record<string, string | undefined>;
}

const color = (s?: number) => (s === undefined ? "#566470" : s >= 75 ? "#C41E1E" : s >= 55 ? "#D6580C" : s >= 30 ? "#A87800" : "#16803D");
const label = (s?: number) => (s === undefined ? "loading" : s >= 75 ? "DANGER" : s >= 55 ? "WARNING" : s >= 30 ? "WATCH" : "NORMAL");

export default function RiskMapInner({ stations, scores, selected, onSelect, info = {} }: RiskMapProps) {
  const pk = stations.filter((s) => s.country === "Pakistan" || s.id === "custom");
  return (
    <MapContainer
      center={[30.2, 70.5]}
      zoom={5}
      scrollWheelZoom={false}
      className="h-full w-full rounded-xl"
      style={{ background: "#0B1F2D" }}
      attributionControl
    >
      <TileLayer
        url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
        maxZoom={12}
        attribution="Imagery © Esri, Maxar, Earthstar Geographics"
      />
      <TileLayer url="https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}" maxZoom={12} opacity={0.85} />
      {pk.map((st) => {
        const s = scores[st.id];
        const c = color(s);
        const r = 8 + (s ?? 0) / 8;
        return (
          <Fragment key={st.id}>
            {s !== undefined && (
              <CircleMarker center={[st.lat, st.lon]} radius={r + (s >= 30 ? 12 : 7)} interactive={false} pathOptions={{ color: s >= 30 ? c : "#FFFFFF", weight: 1.2, opacity: 0.8, fillOpacity: 0.06, className: "sre-pulse" }} />
            )}
            <CircleMarker
              center={[st.lat, st.lon]}
              radius={r}
              eventHandlers={{ click: () => onSelect(st.id) }}
              pathOptions={{ color: "#FFFFFF", weight: selected === st.id ? 3.5 : 2, fillColor: c, fillOpacity: 0.95 }}
            >
              <Tooltip direction="top" offset={[0, -6]} opacity={0.95}>
                <b>{st.river}</b> @ {st.name}
                <br />
                Risk {s === undefined ? "…" : s.toFixed(0)} · {label(s)}
                {info[st.id] && (
                  <>
                    <br />
                    {info[st.id]}
                  </>
                )}
              </Tooltip>
            </CircleMarker>
          </Fragment>
        );
      })}
    </MapContainer>
  );
}
