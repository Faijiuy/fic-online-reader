import type { Config } from "tailwindcss";
const config: Config = {
 content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
 theme: { extend: { fontFamily: { display: ["var(--font-kanit)", "sans-serif"], reading: ["Georgia", "serif"] }, colors: { ink: "var(--app-ink)", panel: "var(--app-panel)", muted: "var(--app-muted)", accent: "var(--app-accent)" } } },
 plugins: []
};
export default config;
