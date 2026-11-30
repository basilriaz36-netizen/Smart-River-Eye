"use client";

import dynamic from "next/dynamic";
import type { LiveMapProps } from "@/components/live/live-map-inner";

export const LiveMap = dynamic<LiveMapProps>(
  () => import("@/components/live/live-map-inner"),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[420px] w-full items-center justify-center rounded-2xl border border-hairline bg-void font-mono text-xs text-ink-muted sm:h-[520px] lg:h-full lg:min-h-[560px]">
        INITIALISING RADAR BASEMAP…
      </div>
    ),
  },
);
