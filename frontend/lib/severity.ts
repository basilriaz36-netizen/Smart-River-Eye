/** Shared severity / risk bands for the live early-warning desk. */

export type Severity = "calm" | "watch" | "warning" | "severe";

export const BANDS: { id: Severity; min: number; label: string; hint: string }[] = [
  { id: "calm", min: 0, label: "Calm", hint: "Below watch threshold" },
  { id: "watch", min: 5, label: "Watch", hint: "Rising inundation — stay informed" },
  { id: "warning", min: 15, label: "Warning", hint: "Prepare to move from low ground" },
  { id: "severe", min: 30, label: "Severe", hint: "Follow NDMA / local authority guidance" },
];

export function severityFor(extent: number, upperBound = extent): Severity {
  const level = Math.max(extent, upperBound);
  if (level >= 30) return "severe";
  if (level >= 15) return "warning";
  if (level >= 5) return "watch";
  return "calm";
}

export function severityColors(severity: Severity): {
  fill: string;
  stroke: string;
  glow: string;
  text: string;
  map: string[];
} {
  switch (severity) {
    case "severe":
      return {
        fill: "rgba(255,107,90,0.22)",
        stroke: "#ff6b5a",
        glow: "rgba(255,107,90,0.45)",
        text: "#ffb4ab",
        map: ["#1a2a33", "#3d4a55", "#8a5a4a", "#ff6b5a", "#ffd0c8"],
      };
    case "warning":
      return {
        fill: "rgba(240,163,94,0.2)",
        stroke: "#f0a35e",
        glow: "rgba(240,163,94,0.4)",
        text: "#ffd2a8",
        map: ["#1a2a33", "#3a4f4a", "#7a6a40", "#f0a35e", "#ffe0b8"],
      };
    case "watch":
      return {
        fill: "rgba(126,224,198,0.16)",
        stroke: "#7ee0c6",
        glow: "rgba(126,224,198,0.35)",
        text: "#b8f0e0",
        map: ["#1a2a33", "#2a4a55", "#3a7a80", "#7ee0c6", "#d8fff4"],
      };
    default:
      return {
        fill: "rgba(126,224,198,0.08)",
        stroke: "#3d6a7a",
        glow: "rgba(126,224,198,0.15)",
        text: "#9eb4c2",
        map: ["#0d1c24", "#153040", "#1f4a55", "#2a6570", "#3d8a90"],
      };
  }
}
