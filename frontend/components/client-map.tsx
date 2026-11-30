"use client";

import dynamic from "next/dynamic";
import type { ClientMapProps } from "@/components/client-map-inner";

export const ClientMap = dynamic<ClientMapProps>(
  () => import("@/components/client-map-inner"),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center rounded-xl border border-hairline bg-void font-mono text-xs text-ink-muted">
        LOADING RADAR FOOTPRINT…
      </div>
    ),
  },
);
