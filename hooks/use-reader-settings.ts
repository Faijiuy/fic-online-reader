"use client";

import { useCallback, useEffect, useState } from "react";

export type ReaderTheme = "auto" | "paper" | "sepia" | "night";
export type ReaderFont = "serif" | "sans";
export type ReaderWidth = "narrow" | "standard" | "wide";
export type ReaderSettings = { theme: ReaderTheme; font: ReaderFont; fontSize: number; lineHeight: number; paragraphSpace: number; width: ReaderWidth };
const DEFAULT_SETTINGS: ReaderSettings = { theme: "auto", font: "serif", fontSize: 20, lineHeight: 1.85, paragraphSpace: 1.5, width: "standard" };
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
          theme: saved.theme === "sepia" || saved.theme === "night" ? saved.theme : "auto",
          font: saved.font === "sans" ? "sans" : "serif",
          fontSize: Math.min(28, Math.max(16, Number(saved.fontSize) || DEFAULT_SETTINGS.fontSize)),
          lineHeight: [1.55, 1.7, 1.85, 2, 2.1].includes(Number(saved.lineHeight)) ? Number(saved.lineHeight) : DEFAULT_SETTINGS.lineHeight,
          paragraphSpace: [1, 1.25, 1.45, 1.7, 2].includes(Number(saved.paragraphSpace)) ? Number(saved.paragraphSpace) : DEFAULT_SETTINGS.paragraphSpace,
          width: saved.width === "narrow" || saved.width === "wide" ? saved.width : "standard"
        });
      } else {
        const legacy = localStorage.getItem("fiction-reader-preferences-v2") || localStorage.getItem("fiction-reader-preferences");
        if (legacy) {
          const old = JSON.parse(legacy) as { theme?: string; font?: string; fontSize?: number; lineHeight?: number; paragraphSpace?: number };
          setSettings({
            ...DEFAULT_SETTINGS,
            theme: old.theme === "dark" ? "night" : old.theme === "sepia" ? "sepia" : "auto",
            font: old.font === "Arial" || old.font === "system-ui" ? "sans" : "serif",
            fontSize: Math.min(28, Math.max(16, Number(old.fontSize) || DEFAULT_SETTINGS.fontSize)),
            lineHeight: [1.55, 1.7, 1.85, 2, 2.1].includes(Number(old.lineHeight)) ? Number(old.lineHeight) : DEFAULT_SETTINGS.lineHeight,
            paragraphSpace: [1, 1.25, 1.45, 1.7, 2].includes(Number(old.paragraphSpace)) ? Number(old.paragraphSpace) : DEFAULT_SETTINGS.paragraphSpace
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
