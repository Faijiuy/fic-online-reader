"use client";

import { useCallback } from "react";
import { updatePreferences, useReaderState } from "@/lib/reader-state-store";
import type { ReaderSettings } from "@/lib/reader-preferences";

export type { ReaderTheme, ReaderFont, ReaderWidth, ReaderSettings } from "@/lib/reader-preferences";

export function useReaderSettings() {
  const { preferences, loaded } = useReaderState();

  const update = useCallback(<K extends keyof ReaderSettings>(key: K, value: ReaderSettings[K]) => {
    updatePreferences(current => ({ ...current, reader: { ...current.reader, [key]: value } }));
  }, []);

  return { settings: preferences.reader, update, ready: loaded };
}
