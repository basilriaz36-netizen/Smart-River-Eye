"use client";

import dynamic from "next/dynamic";
import type { RiskMapProps } from "@/components/monitor/risk-map-inner";

export const RiskMap = dynamic<RiskMapProps>(() => import("@/components/monitor/risk-map-inner"), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse rounded-xl bg-white/[0.03]" />,
});
