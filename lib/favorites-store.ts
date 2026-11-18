"use client";

import { useEffect, useSyncExternalStore } from "react";

const FAVORITES_KEY = "fiction-library-favorites";
const FAVORITES_EVENT = "fiction-library-favorites-change";
let remoteInitialization: Promise<void> | null = null;
let persistenceQueue: Promise<void> = Promise.resolve();

function readFavorites(): string[] {
  try {
    const value = JSON.parse(window.localStorage.getItem(FAVORITES_KEY) ?? "[]");
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
  } catch { return []; }
}

function writeFavorites(favorites: string[]) {
  try {
    window.localStorage.setItem(FAVORITES_KEY, JSON.stringify([...new Set(favorites)]));
    window.dispatchEvent(new Event(FAVORITES_EVENT));
  } catch { /* Favorites still work for the current render if storage is unavailable. */ }
}

function initializeRemoteFavorites(): Promise<void> {
  if (!remoteInitialization) {
    remoteInitialization = fetch("/api/favorites", { cache: "no-store" }).then(async response => {
      if (!response.ok) throw new Error("Could not load favorites from the database.");
      const data = await response.json() as { favorites?: unknown };
      const remote = Array.isArray(data.favorites) ? data.favorites.filter((item): item is string => typeof item === "string") : [];
      const local = readFavorites();
      writeFavorites([...new Set([...remote, ...local])]);
      if (local.length) {
        const syncResponse = await fetch("/api/favorites", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "sync", favorites: local })
        });
        if (!syncResponse.ok) throw new Error("Could not sync local favorites.");
      }
    }).catch(() => { remoteInitialization = null; });
  }
  return remoteInitialization;
}

function getSnapshot() {
  return typeof window === "undefined" ? "[]" : window.localStorage.getItem(FAVORITES_KEY) ?? "[]";
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(FAVORITES_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(FAVORITES_EVENT, onChange);
  };
}

export function useFavorites() {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, () => "[]");
  let favorites: string[] = [];
  try {
    const parsed = JSON.parse(snapshot);
    if (Array.isArray(parsed)) favorites = parsed.filter((item): item is string => typeof item === "string");
  } catch { /* Ignore malformed browser storage. */ }
  const favoriteSet = new Set(favorites);

  useEffect(() => { void initializeRemoteFavorites(); }, []);

  function toggleFavorite(slug: string) {
    const current = new Set(readFavorites());
    const favorite = !current.has(slug);
    if (favorite) current.add(slug);
    else current.delete(slug);
    writeFavorites([...current]);

    persistenceQueue = persistenceQueue.then(async () => {
      await initializeRemoteFavorites();
      const latest = new Set(readFavorites());
      if (favorite) latest.add(slug);
      else latest.delete(slug);
      writeFavorites([...latest]);
      const response = await fetch("/api/favorites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug, favorite })
      });
      if (!response.ok) throw new Error("Could not save favorite.");
    }).catch(() => { /* Keep the local favorite if MongoDB is temporarily unavailable. */ });
  }

  return { favorites, hasFavorite: (slug: string) => favoriteSet.has(slug), toggleFavorite };
}
