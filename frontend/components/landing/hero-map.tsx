"use client";

import dynamic from "next/dynamic";
import type { HeroMapProps } from "@/components/landing/hero-map-inner";

export const HeroMap = dynamic<HeroMapProps>(() => import("@/components/landing/hero-map-inner"), {
  ssr: false,
  loading: () => <div className="h-full w-full bg-[#06131D]" />,
});
