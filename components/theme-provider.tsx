"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";

type ThemeMode = "light" | "dark" | "system";
type Accent = "gold" | "rose" | "blue" | "emerald" | "violet" | "coral" | "tangerine" | "teal" | "indigo" | "magenta" | "sky" | "cobalt" | "yellow" | "orange" | "lime" | "forest";
type ThemeContextValue = { mode: ThemeMode; accent: Accent; setMode: (value: ThemeMode) => void; setAccent: (value: Accent) => void };
const ThemeContext = createContext<ThemeContextValue | null>(null);

export function useAppearance() {
  const value = useContext(ThemeContext);
  if (!value) throw new Error("useAppearance must be used within ThemeProvider");
  return value;
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [mode, setMode] = useState<ThemeMode>("dark");
  const [accent, setAccent] = useState<Accent>("gold");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const savedMode = localStorage.getItem("fic-reader-theme") as ThemeMode | null;
      const savedAccent = localStorage.getItem("fic-reader-accent") as Accent | null;
      if (savedMode === "light" || savedMode === "dark" || savedMode === "system") setMode(savedMode);
      if (savedAccent && ["gold", "rose", "blue", "emerald", "violet", "coral", "tangerine", "teal", "indigo", "magenta", "sky", "cobalt", "yellow", "orange", "lime", "forest"].includes(savedAccent)) setAccent(savedAccent);
    } catch { /* Use defaults when browser storage is unavailable. */ }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    const root = document.documentElement;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const resolved = mode === "system" ? (media.matches ? "dark" : "light") : mode;
      root.dataset.theme = resolved;
      root.dataset.accent = accent;
    };
    apply();
    media.addEventListener("change", apply);
    try {
      localStorage.setItem("fic-reader-theme", mode);
      localStorage.setItem("fic-reader-accent", accent);
    } catch { /* Appearance remains active for this session. */ }
    return () => media.removeEventListener("change", apply);
  }, [mode, accent, ready]);

  const value = useMemo(() => ({ mode, accent, setMode, setAccent }), [mode, accent]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
