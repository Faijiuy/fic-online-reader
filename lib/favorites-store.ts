"use client";

import { useSyncExternalStore } from "react";

const FAVORITES_KEY = "fiction-library-favorites";
const FAVORITES_EVENT = "fiction-library-favorites-change";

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

  function toggleFavorite(slug: string) {
    try {
      const current = new Set<string>(JSON.parse(window.localStorage.getItem(FAVORITES_KEY) ?? "[]"));
      if (current.has(slug)) current.delete(slug);
      else current.add(slug);
      window.localStorage.setItem(FAVORITES_KEY, JSON.stringify([...current]));
      window.dispatchEvent(new Event(FAVORITES_EVENT));
    } catch { /* Leave the page usable if storage is unavailable. */ }
  }

  return { favorites, hasFavorite: (slug: string) => favoriteSet.has(slug), toggleFavorite };
}
