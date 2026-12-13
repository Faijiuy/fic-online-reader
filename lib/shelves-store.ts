"use client";

import { useEffect, useSyncExternalStore } from "react";
import { toast } from "@/lib/toast";
import type { Shelf } from "@/lib/shelves";

// Shelves live in the database (/api/shelves); this caches them for the page, like favorites.
const EMPTY: Shelf[] = [];
let shelves: Shelf[] = EMPTY;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();
const set = (next: Shelf[]) => { shelves = next; listeners.forEach(listener => listener()); };

function load() {
  if (!loading) loading = fetch("/api/shelves", { cache: "no-store" }).then(async response => {
    if (!response.ok) throw new Error();
    set((await response.json()).shelves ?? []);
  }).catch(() => { loading = null; });
  return loading;
}

async function save(next: Shelf[], success?: string) {
  const previous = shelves;
  set(next);
  const response = await fetch("/api/shelves", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ shelves: next }) }).catch(() => null);
  if (!response?.ok) { set(previous); toast.error("Could not save shelves."); return; }
  set((await response.json()).shelves ?? next);
  if (success) toast.success(success);
}

export function useShelves() {
  const current = useSyncExternalStore(listener => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => shelves, () => EMPTY);
  useEffect(() => { void load(); }, []);
  return {
    shelves: current,
    create: (name: string, projectSlug?: string) => {
      const id = (name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24) || "shelf") + "-" + Date.now().toString(36);
      return save([...shelves, { id, name: name.trim().slice(0, 40), projectSlugs: projectSlug ? [projectSlug] : [] }], `Shelf “${name.trim()}” created.`);
    },
    toggle: (id: string, projectSlug: string) => save(shelves.map(shelf => shelf.id !== id ? shelf : { ...shelf, projectSlugs: shelf.projectSlugs.includes(projectSlug) ? shelf.projectSlugs.filter(slug => slug !== projectSlug) : [...shelf.projectSlugs, projectSlug] })),
    rename: (id: string, name: string) => save(shelves.map(shelf => shelf.id === id ? { ...shelf, name: name.trim().slice(0, 40) } : shelf), "Shelf renamed."),
    remove: (id: string) => save(shelves.filter(shelf => shelf.id !== id), "Shelf deleted. The stories on it are not affected.")
  };
}
