"use client";

import { createContext, useContext, useEffect, useMemo } from "react";
import { updatePreferences, useReaderState } from "@/lib/reader-state-store";
import type { Accent, ThemeMode } from "@/lib/reader-preferences";

type ThemeContextValue = { mode: ThemeMode; accent: Accent; setMode: (value: ThemeMode) => void; setAccent: (value: Accent) => void };
const ThemeContext = createContext<ThemeContextValue | null>(null);

export function useAppearance() {
  const value = useContext(ThemeContext);
  if (!value) throw new Error("useAppearance must be used within ThemeProvider");
  return value;
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const { preferences } = useReaderState();
  const { mode, accent } = preferences;

  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const resolved = mode === "system" ? (media.matches ? "dark" : "light") : mode;
      root.dataset.theme = resolved;
      root.dataset.accent = accent;
    };
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [mode, accent]);

  const value = useMemo(() => ({
    mode,
    accent,
    setMode: (next: ThemeMode) => updatePreferences(current => ({ ...current, mode: next })),
    setAccent: (next: Accent) => updatePreferences(current => ({ ...current, accent: next }))
  }), [mode, accent]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
