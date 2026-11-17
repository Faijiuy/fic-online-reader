"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";

type ThemeMode = "light" | "dark" | "system";
type Accent = "gold" | "rose" | "blue" | "emerald" | "violet";
type ThemeContextValue = { mode: ThemeMode; accent: Accent; setMode: (v: ThemeMode) => void; setAccent: (v: Accent) => void };
const ThemeContext = createContext<ThemeContextValue | null>(null);

export function useAppearance() {
  const value = useContext(ThemeContext);
  if (!value) throw new Error("useAppearance must be used within ThemeProvider");
  return value;
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [mode, setMode] = useState<ThemeMode>("dark");
  const [accent, setAccent] = useState<Accent>("gold");

  useEffect(() => {
    const savedMode = localStorage.getItem("fic-reader-theme") as ThemeMode | null;
    const savedAccent = localStorage.getItem("fic-reader-accent") as Accent | null;
    if (savedMode === "light" || savedMode === "dark" || savedMode === "system") setMode(savedMode);
    if (savedAccent && ["gold", "rose", "blue", "emerald", "violet"].includes(savedAccent)) setAccent(savedAccent);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      const resolved = mode === "system" ? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : mode;
      root.dataset.theme = resolved;
      root.dataset.accent = accent;
    };
    apply();
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    media.addEventListener("change", apply);
    localStorage.setItem("fic-reader-theme", mode);
    localStorage.setItem("fic-reader-accent", accent);
    return () => media.removeEventListener("change", apply);
  }, [mode, accent]);

  const value = useMemo(() => ({ mode, accent, setMode, setAccent }), [mode, accent]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
