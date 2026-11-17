"use client";

import { useCallback, useEffect, useState } from "react";

export type ReaderTheme = "paper" | "sepia" | "night";
export type ReaderFont = "serif" | "sans";
export type ReaderWidth = "narrow" | "standard" | "wide";
export type ReaderSettings = { theme: ReaderTheme; font: ReaderFont; fontSize: number; width: ReaderWidth };
const DEFAULT_SETTINGS: ReaderSettings = { theme: "paper", font: "serif", fontSize: 19, width: "standard" };
const SETTINGS_KEY = "fic-reader-settings-v3";

export function useReaderSettings() {
  const [settings, setSettings] = useState<ReaderSettings>(DEFAULT_SETTINGS);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as Partial<ReaderSettings>;
        setSettings({
          theme: saved.theme === "sepia" || saved.theme === "night" ? saved.theme : "paper",
          font: saved.font === "sans" ? "sans" : "serif",
          fontSize: Math.min(24, Math.max(16, Number(saved.fontSize) || DEFAULT_SETTINGS.fontSize)),
          width: saved.width === "narrow" || saved.width === "wide" ? saved.width : "standard"
        });
      } else {
        const legacy = localStorage.getItem("fiction-reader-preferences-v2") || localStorage.getItem("fiction-reader-preferences");
        if (legacy) {
          const old = JSON.parse(legacy) as { theme?: string; font?: string; fontSize?: number };
          setSettings({
            ...DEFAULT_SETTINGS,
            theme: old.theme === "dark" ? "night" : old.theme === "light" ? "paper" : old.theme === "sepia" ? "sepia" : "paper",
            font: old.font === "Arial" || old.font === "system-ui" ? "sans" : "serif",
            fontSize: Math.min(24, Math.max(16, Number(old.fontSize) || DEFAULT_SETTINGS.fontSize))
          });
        }
      }
    } catch { /* Keep the server-safe defaults when storage is unavailable. */ }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch { /* Settings still work for this session. */ }
  }, [settings, ready]);

  const update = useCallback(<K extends keyof ReaderSettings>(key: K, value: ReaderSettings[K]) => {
    setSettings(current => ({ ...current, [key]: value }));
  }, []);

  return { settings, update, ready };
}
