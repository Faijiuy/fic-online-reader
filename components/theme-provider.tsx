"use client";

import { createContext, useContext, useEffect, useMemo } from "react";
import { updatePreferences, useReaderState } from "@/lib/reader-state-store";
import { accentVariables, textOnAccent } from "@/lib/accent-color";
import type { Accent, ThemeMode } from "@/lib/reader-preferences";

type ThemeContextValue = { mode: ThemeMode; accent: Accent; customAccent: string; setMode: (value: ThemeMode) => void; setAccent: (value: Accent) => void; setCustomAccent: (hex: string) => void };
const ThemeContext = createContext<ThemeContextValue | null>(null);

export function useAppearance() {
  const value = useContext(ThemeContext);
  if (!value) throw new Error("useAppearance must be used within ThemeProvider");
  return value;
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const { preferences } = useReaderState();
  const { mode, accent, customAccent } = preferences;

  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const resolved = mode === "system" ? (media.matches ? "dark" : "light") : mode;
      root.dataset.theme = resolved;
      root.dataset.accent = accent;
      // A custom color has no stylesheet rule, so set the theme variables directly.
      for (const name of ["--app-accent", "--primary", "--ring"]) root.style.removeProperty(name);
      if (accent === "custom") {
        const values = accentVariables(customAccent, resolved === "dark");
        root.style.setProperty("--app-accent", values.accent);
        root.style.setProperty("--primary", values.primary);
        root.style.setProperty("--ring", values.primary);
      }
      // Whatever the accent is (preset or custom, light or dark), text on it must stay readable.
      const probe = document.createElement("span");
      probe.style.color = "var(--app-accent)";
      document.body.appendChild(probe);
      const text = textOnAccent(getComputedStyle(probe).color);
      probe.remove();
      root.style.setProperty("--app-accent-contrast", text.css);
      root.style.setProperty("--primary-foreground", text.hsl);
    };
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [mode, accent, customAccent]);

  const value = useMemo(() => ({
    mode,
    accent,
    customAccent,
    setMode: (next: ThemeMode) => updatePreferences(current => ({ ...current, mode: next })),
    setAccent: (next: Accent) => updatePreferences(current => ({ ...current, accent: next })),
    setCustomAccent: (hex: string) => updatePreferences(current => ({ ...current, accent: "custom", customAccent: hex.toLowerCase() }))
  }), [mode, accent, customAccent]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
