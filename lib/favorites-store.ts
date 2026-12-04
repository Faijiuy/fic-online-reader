"use client";

import { useEffect, useSyncExternalStore } from "react";
import { toast } from "@/lib/toast";

// The database (via /api/favorites) is the only source of truth. Favorites live
// in memory for the lifetime of the page and are reloaded from the API on load.
const EMPTY: string[] = [];
let favorites: string[] = EMPTY;
let pendingWrites = 0;
let remoteInitialization: Promise<void> | null = null;
let persistenceQueue: Promise<void> = Promise.resolve();
const listeners = new Set<() => void>();

function setFavorites(next: string[]) {
  favorites = [...new Set(next)];
  listeners.forEach(listener => listener());
}

function parseFavorites(data: { favorites?: unknown }): string[] {
  return Array.isArray(data.favorites) ? data.favorites.filter((item): item is string => typeof item === "string") : [];
}

function initializeRemoteFavorites(): Promise<void> {
  if (!remoteInitialization) {
    remoteInitialization = fetch("/api/favorites", { cache: "no-store" }).then(async response => {
      if (!response.ok) throw new Error("Could not load favorites from the database.");
      // Skip if a toggle is in flight; its response carries the newer list.
      if (pendingWrites === 0) setFavorites(parseFavorites(await response.json()));
    }).catch(() => { remoteInitialization = null; });
  }
  return remoteInitialization;
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  return () => { listeners.delete(onChange); };
}

export function useFavorites() {
  const current = useSyncExternalStore(subscribe, () => favorites, () => EMPTY);
  const favoriteSet = new Set(current);

  useEffect(() => { void initializeRemoteFavorites(); }, []);

  function toggleFavorite(slug: string) {
    const favorite = !favorites.includes(slug);
    setFavorites(favorite ? [...favorites, slug] : favorites.filter(item => item !== slug));

    pendingWrites++;
    persistenceQueue = persistenceQueue.then(async () => {
      await initializeRemoteFavorites();
      const response = await fetch("/api/favorites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug, favorite })
      });
      if (!response.ok) throw new Error("Could not save favorite.");
      toast.success(favorite ? "Added to favorites." : "Removed from favorites.");
      pendingWrites--;
      if (pendingWrites === 0) setFavorites(parseFavorites(await response.json()));
    }).catch(async () => {
      // Save failed: drop the optimistic change and show what the DB really has.
      toast.error(favorite ? "Could not add to favorites." : "Could not remove from favorites.");
      pendingWrites = Math.max(0, pendingWrites - 1);
      remoteInitialization = null;
      if (pendingWrites === 0) await initializeRemoteFavorites();
    });
  }

  return { favorites: current, hasFavorite: (slug: string) => favoriteSet.has(slug), toggleFavorite };
}
