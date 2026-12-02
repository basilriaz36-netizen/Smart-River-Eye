"use client";

import { useEffect, useState } from "react";
import { MapContainer, Rectangle, TileLayer } from "react-leaflet";

export interface ClientMapProps {
  bounds: [number, number, number, number]; // [west, south, east, north]
  centroid: [number, number]; // [lat, lon]
  label?: string;
}

export default function ClientMapInner({ bounds, centroid }: ClientMapProps) {
  const [tilesFailed, setTilesFailed] = useState(false);
  const [west, south, east, north] = bounds;

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch("https://a.basemaps.cartocdn.com/dark_all/0/0/0.png").then((r) => r.arrayBuffer()),
      fetch("https://a.basemaps.cartocdn.com/dark_all/1/0/0.png").then((r) => r.arrayBuffer()),
    ])
      .then(([b0, b1]) => {
        if (active && b0.byteLength > 0 && b0.byteLength === b1.byteLength) {
          setTilesFailed(true);
        }
      })
      .catch(() => {
        if (active) setTilesFailed(true);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="relative isolate z-10 h-full w-full overflow-hidden rounded-xl bg-void">
      {/* Offline fallback grid backdrop visible behind or instead of network tiles */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            "linear-gradient(rgba(46, 230, 214,0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(46, 230, 214,0.08) 1px, transparent 1px)",
          backgroundSize: "32px 32px",
        }}
      />
      <MapContainer
        center={centroid}
        zoom={8}
        scrollWheelZoom={false}
        className="h-full w-full !bg-transparent"
      >
        {!tilesFailed && (
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>'
            url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png"
            eventHandlers={{
              tileerror: () => setTilesFailed(true),
            }}
          />
        )}
        <Rectangle
          bounds={[
            [south, west],
            [north, east],
          ]}
          pathOptions={{
            color: "#2EE6D6",
            weight: 1.5,
            fillColor: "#2EE6D6",
            fillOpacity: 0.12,
          }}
        />
      </MapContainer>
      {tilesFailed && (
        <div className="pointer-events-none absolute bottom-2 left-2 z-[400] rounded border border-hairline bg-void/85 px-2 py-0.5 font-mono text-[10px] text-ink-muted">
          OFFLINE VECTOR GRID
        </div>
      )}
    </div>
  );
}
