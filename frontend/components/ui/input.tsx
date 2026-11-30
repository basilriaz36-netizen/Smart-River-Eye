import * as React from "react";
import { cn } from "@/lib/utils";

export function Input({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "w-full rounded-2xl border border-line bg-ink/60 px-3 py-2 text-sm text-foam outline-none placeholder:text-mist/70",
        className,
      )}
      {...props}
    />
  );
}
