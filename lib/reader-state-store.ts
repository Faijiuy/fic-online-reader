"use client";

import { useEffect, useSyncExternalStore } from "react";
import { DEFAULT_PREFERENCES, sanitizePreferences, type Preferences } from "@/lib/reader-preferences";

// Appearance, reader settings, bookmarks and reading progress. The database
// (via /api/reader-state) is the only persistent store; this module just caches
// it in memory for the lifetime of the page.
export type ChapterProgress = { position: number; percent: number; bookmark: boolean; updatedAt?: number };
export type ReaderState = { loaded: boolean; preferences: Preferences; progress: Record<string, ChapterProgress> };

const INITIAL: ReaderState = { loaded: false, preferences: DEFAULT_PREFERENCES, progress: {} };
const EMPTY_PROGRESS: ChapterProgress = { position: 0, percent: 0, bookmark: false };
let state: ReaderState = INITIAL;
let loading: Promise<void> | null = null;
let preferencesDirty = false;
let saveTimer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function setState(next: ReaderState) {
  state = next;
  listeners.forEach(listener => listener());
}

function send(body: Record<string, unknown>, keepalive = false) {
  return fetch("/api/reader-state", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    keepalive
  }).catch(() => { /* Keep the in-memory value if the database is temporarily unavailable. */ });
}

function load(): Promise<void> {
  if (!loading) {
    loading = fetch("/api/reader-state", { cache: "no-store" }).then(async response => {
      if (!response.ok) throw new Error("Could not load reader state.");
      const data = await response.json() as { preferences?: unknown; progress?: Record<string, ChapterProgress> };
      setState({
        loaded: true,
        // Anything the user changed while loading is newer than the database copy.
        preferences: preferencesDirty ? state.preferences : sanitizePreferences(data.preferences),
        progress: { ...(data.progress ?? {}), ...state.progress }
      });
    }).catch(() => { loading = null; });
  }
  return loading;
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  return () => { listeners.delete(onChange); };
}

export function useReaderState(): ReaderState {
  const current = useSyncExternalStore(subscribe, () => state, () => INITIAL);
  useEffect(() => { void load(); }, []);
  return current;
}

export function chapterProgressOf(progress: ReaderState["progress"], chapterKey: string): ChapterProgress {
  return progress[chapterKey] ?? EMPTY_PROGRESS;
}

export function updatePreferences(update: (current: Preferences) => Preferences) {
  preferencesDirty = true;
  setState({ ...state, preferences: update(state.preferences) });
  // Debounce so dragging the font-size slider is one write, not dozens.
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { void send({ type: "preferences", value: state.preferences }); }, 400);
}

export function saveChapterProgress(chapterKey: string, position: number, percent: number) {
  const previous = chapterProgressOf(state.progress, chapterKey);
  setState({ ...state, progress: { ...state.progress, [chapterKey]: { ...previous, position, percent, updatedAt: Date.now() } } });
  void send({ type: "progress", chapterKey, position, percent }, true);
}

export function setChapterBookmark(chapterKey: string, bookmark: boolean) {
  const previous = chapterProgressOf(state.progress, chapterKey);
  setState({ ...state, progress: { ...state.progress, [chapterKey]: { ...previous, bookmark } } });
  void send({ type: "bookmark", chapterKey, bookmark });
}
