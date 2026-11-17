import type { Config } from "tailwindcss";
const config: Config = { content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"], theme: { extend: { fontFamily: { display: ["Georgia", "serif"], reading: ["Georgia", "serif"] }, colors: { ink: "#111114", panel: "#19191f", muted: "#a1a1aa", accent: "#d6b887" } } }, plugins: [] };
export default config;
