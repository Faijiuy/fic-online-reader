"use client";

import { confirmDialog, promptDialog } from "@/lib/dialog";
import { useState } from "react";
import { Library, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useShelves } from "@/lib/shelves-store";

/** Story page: put the story on your own shelves, create, rename or delete shelves. */
export function ShelfButton({ slug }: { slug: string }) {
  const { shelves, create, toggle, rename, remove } = useShelves();
  const [name, setName] = useState("");
  const onShelves = shelves.filter(shelf => shelf.projectSlugs.includes(slug)).length;
  return <Popover>
    <PopoverTrigger asChild><Button type="button" variant="outline" className="h-11 gap-2"><Library size={16}/>{onShelves ? `On ${onShelves} ${onShelves === 1 ? "shelf" : "shelves"}` : "Add to shelf"}</Button></PopoverTrigger>
    <PopoverContent align="start" className="shelf-popover">
      <p className="shelf-popover-title">Your shelves</p>
      {shelves.length ? <ul>{shelves.map(shelf => <li key={shelf.id}>
        <label><Checkbox checked={shelf.projectSlugs.includes(slug)} onChange={() => void toggle(shelf.id, slug)}/><span>{shelf.name}</span><small>{shelf.projectSlugs.length}</small></label>
        <button type="button" aria-label={`Rename ${shelf.name}`} onClick={async () => { const next = await promptDialog({ title: "Rename shelf", label: "Shelf name", defaultValue: shelf.name, maxLength: 60, required: true, confirmLabel: "Rename" }); if (next?.trim()) void rename(shelf.id, next); }}><Pencil size={13}/></button>
        <button type="button" aria-label={`Delete ${shelf.name}`} onClick={async () => { if (await confirmDialog({ title: `Delete the shelf “${shelf.name}”?`, message: "The stories stay in your library.", confirmLabel: "Delete shelf", danger: true })) void remove(shelf.id); }}><Trash2 size={13}/></button>
      </li>)}</ul> : <p className="shelf-popover-empty">No shelves yet. Create one below.</p>}
      <form className="shelf-popover-new" onSubmit={event => { event.preventDefault(); if (name.trim()) { void create(name, slug); setName(""); } }}>
        <input value={name} onChange={event => setName(event.target.value)} maxLength={40} placeholder="New shelf, e.g. Re-read"/>
        <button type="submit" disabled={!name.trim()} aria-label="Create shelf"><Plus size={15}/></button>
      </form>
    </PopoverContent>
  </Popover>;
}
