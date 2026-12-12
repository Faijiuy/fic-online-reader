"use client";

import { Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type Props = { query: string; onQueryChange: (value: string) => void; matches: number; className?: string; placeholder?: string; noun?: [string, string] };

/** Search box for the project → volume → chapter lists on the Manage page, with the match count under it. */
export function TreeSearch({ query, onQueryChange, matches, className, placeholder = "Search projects, volumes and chapters", noun = ["match", "matches"] }: Props) {
  return <>
    <div className="manage-search relative">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--app-muted)]" aria-hidden="true"/>
      <Input type="search" value={query} onChange={e => onQueryChange(e.target.value)} onKeyDown={e => { if (e.key === "Enter") e.preventDefault(); if (e.key === "Escape") onQueryChange(""); }} placeholder={placeholder} aria-label={placeholder} className={cn(className, "mt-0 pl-9 pr-9")}/>
      {query && <button type="button" onClick={() => onQueryChange("")} className="absolute right-2 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-md text-[var(--app-muted)] hover:text-[var(--app-fg)]" aria-label="Clear search"><X size={15}/></button>}
    </div>
    {query.trim() && <p className="-mt-1 text-xs text-[var(--app-muted)]" aria-live="polite">{matches ? `${matches} ${matches === 1 ? noun[0] : noun[1]}. Selections outside the results are kept.` : "No matches."}</p>}
  </>;
}
