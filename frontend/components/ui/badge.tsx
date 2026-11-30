import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Badge({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <span className={cn("rounded-full border border-line px-3 py-1 text-xs uppercase tracking-[0.16em] text-mist", className)}>
      {children}
    </span>
  );
}
