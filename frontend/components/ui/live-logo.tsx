"use client";

import { useId } from "react";

/**
 * Smart River Eye mark: a navy badge holding a clean eye outline.
 * The iris is a river gauge: a calm water surface flows and slowly rises and falls
 * against staff-gauge ticks, so the logo quietly "measures" the river.
 * Respects prefers-reduced-motion.
 */
export function LiveLogo({ size = 32, className = "" }: { size?: number; className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={`sre-logo shrink-0 ${className}`}
      role="img"
      aria-label="Smart River Eye logo"
    >
      <defs>
        <clipPath id={`iris-${id}`}>
          <circle cx="32" cy="32" r="10.5" />
        </clipPath>
        <linearGradient id={`water-${id}`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#4FB3E0" />
          <stop offset="1" stopColor="#1C6E9E" />
        </linearGradient>
      </defs>

      {/* badge */}
      <rect x="1" y="1" width="62" height="62" rx="16" fill="#10293B" />
      <rect x="1" y="1" width="62" height="62" rx="16" fill="none" stroke="#FFFFFF" strokeOpacity="0.08" />

      {/* eye outline */}
      <path
        d="M8 32 C18 16.5 46 16.5 56 32 C46 47.5 18 47.5 8 32 Z"
        fill="none"
        stroke="#E9EEF2"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />

      {/* iris = river gauge */}
      <circle cx="32" cy="32" r="10.5" fill="#0B1F2D" />
      <g clipPath={`url(#iris-${id})`}>
        <g className="sre-tide">
          <g className="sre-wave">
            <path
              d="M12 32 q2.5 -1.6 5 0 t5 0 t5 0 t5 0 t5 0 t5 0 t5 0 t5 0 t5 0 V46 H12 Z"
              fill={`url(#water-${id})`}
            />
          </g>
        </g>
        {/* staff-gauge ticks */}
        <g stroke="#E9EEF2" strokeWidth="1.1" strokeLinecap="round" opacity="0.85">
          <line x1="24.5" y1="26" x2="28.5" y2="26" />
          <line x1="24.5" y1="30" x2="27" y2="30" />
          <line x1="24.5" y1="34" x2="28.5" y2="34" />
          <line x1="24.5" y1="38" x2="27" y2="38" />
        </g>
      </g>
      <circle cx="32" cy="32" r="10.5" fill="none" stroke="#E9EEF2" strokeWidth="1.8" />
      <circle cx="36.2" cy="27.6" r="1.5" fill="#FFFFFF" opacity="0.9" />
    </svg>
  );
}

/** Two-line wordmark: name plus a short purpose line. */
export function LiveWordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`flex flex-col leading-none ${className}`}>
      <span className="font-heading text-[15px] font-semibold tracking-[0.04em] text-ink-primary">
        Smart River <span className="text-water">Eye</span>
      </span>
      <span className="mt-1 font-mono text-[9.5px] tracking-[0.18em] text-ink-muted uppercase">
        Flood early warning · Pakistan
      </span>
    </span>
  );
}
