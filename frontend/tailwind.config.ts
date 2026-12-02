import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // Theme tokens are CSS variables: light "field operations" theme by default,
        // `.theme-dark` islands (satellite/radar views) flip them to a dark palette.
        void: "rgb(var(--c-void) / <alpha-value>)",
        surface: "rgb(var(--c-surface) / <alpha-value>)",
        hairline: "rgb(var(--c-line) / 0.13)",
        "ink-primary": "rgb(var(--c-ink) / <alpha-value>)",
        "ink-muted": "rgb(var(--c-muted) / <alpha-value>)",
        water: "rgb(var(--c-water) / <alpha-value>)",
        azure: "rgb(var(--c-azure) / <alpha-value>)",
        dusk: "rgb(var(--c-dusk) / <alpha-value>)",
        risk: {
          low: "rgb(var(--c-ok) / <alpha-value>)",
          normal: "rgb(var(--c-ok) / <alpha-value>)",
          watch: "rgb(var(--c-watch) / <alpha-value>)",
          warning: "rgb(var(--c-warn) / <alpha-value>)",
          danger: "rgb(var(--c-danger) / <alpha-value>)",
        },
        // Legacy aliases kept so pre-existing routes (/dashboard, /admin/demo) keep working
        ink: "rgb(var(--c-void) / <alpha-value>)",
        panel: "rgb(var(--c-surface) / <alpha-value>)",
        line: "rgb(var(--c-line) / 0.13)",
        mist: "rgb(var(--c-muted) / <alpha-value>)",
        foam: "rgb(var(--c-ink) / <alpha-value>)",
        tide: "rgb(var(--c-water) / <alpha-value>)",
        amber: "rgb(var(--c-warn) / <alpha-value>)",
        flare: "rgb(var(--c-danger) / <alpha-value>)",
      },
      fontFamily: {
        heading: ["var(--font-heading)", "sans-serif"],
        display: ["var(--font-heading)", "sans-serif"],
        sans: ["var(--font-sans)", "sans-serif"],
        mono: ["var(--font-mono)", "monospace"],
        urdu: ["var(--font-urdu)", "serif"],
      },
      keyframes: {
        "fade-up": { "0%": { opacity: "0", transform: "translateY(12px)" }, "100%": { opacity: "1", transform: "translateY(0)" } },
        ticker: { "0%": { transform: "translateX(0)" }, "100%": { transform: "translateX(-50%)" } },
      },
      animation: {
        "fade-up": "fade-up 0.6s cubic-bezier(0.22,1,0.36,1) both",
        ticker: "ticker 60s linear infinite",
      },
      boxShadow: {
        "water-glow": "0 6px 20px rgb(var(--c-water) / 0.28)",
        "panel-inset": "inset 0 1px 0 0 rgba(255, 255, 255, 0.06)",
      },
    },
  },
  plugins: [],
};

export default config;
