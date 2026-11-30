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
        // Mission-control instrument panel palette
        void: "#05080D",
        surface: "#0B121B",
        hairline: "rgba(255, 255, 255, 0.08)",
        "ink-primary": "#E6EDF5",
        "ink-muted": "#8A99AD",
        water: "#22D3EE",
        risk: {
          low: "#34D399",
          normal: "#34D399",
          watch: "#FACC15",
          warning: "#FB923C",
          danger: "#EF4444",
        },
        // Legacy aliases kept so pre-existing routes (/dashboard, /admin/demo) keep working
        ink: "#05080D",
        panel: "#0B121B",
        line: "rgba(255, 255, 255, 0.08)",
        mist: "#8A99AD",
        foam: "#E6EDF5",
        tide: "#22D3EE",
        amber: "#FB923C",
        flare: "#EF4444",
      },
      fontFamily: {
        heading: ["var(--font-heading)", "sans-serif"],
        display: ["var(--font-heading)", "sans-serif"],
        sans: ["var(--font-sans)", "sans-serif"],
        mono: ["var(--font-mono)", "monospace"],
        urdu: ["var(--font-urdu)", "serif"],
      },
      boxShadow: {
        "water-glow": "0 0 24px rgba(34, 211, 238, 0.35)",
        "panel-inset": "inset 0 1px 0 0 rgba(255, 255, 255, 0.06)",
      },
    },
  },
  plugins: [],
};

export default config;
