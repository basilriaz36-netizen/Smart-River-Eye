import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#07141c",
        panel: "#0e2230",
        line: "#1d3a4a",
        mist: "#9eb4c2",
        foam: "#e7f3f1",
        tide: "#7ee0c6",
        amber: "#f0a35e",
        flare: "#ff6b5a",
      },
      fontFamily: {
        display: ["var(--font-fraunces)", "serif"],
        sans: ["var(--font-outfit)", "sans-serif"],
      },
    },
  },
  plugins: [],
};

export default config;
