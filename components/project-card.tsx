"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, ChevronDown, ChevronUp, Library } from "lucide-react";
import { Button } from "@/components/ui/button";

type Props = { slug: string; title: string; description?: string; status?: string; universe?: string[] };
export function ProjectCard({ slug, title, description, status, universe = [] }: Props) {
  const [expanded, setExpanded] = useState(false);
  const hasDescription = Boolean(description?.trim());
  const initials = title.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join("").toUpperCase();
  return (
    <article className="group flex h-full flex-col border border-[var(--app-border)] bg-panel transition-colors duration-200 hover:border-[var(--app-accent)]">
      <Link href={"/projects/" + slug} className="block" aria-label={"Open " + title}>
        <div className="relative flex aspect-[16/8] items-end overflow-hidden border-b border-[var(--app-border)] bg-[var(--app-soft)] px-6 py-5">
          <div aria-hidden="true" className="absolute -right-8 -top-16 h-52 w-52 rounded-full border border-[var(--app-accent)]/20"/>
          <div aria-hidden="true" className="absolute -right-1 top-5 h-36 w-36 rounded-full border border-[var(--app-accent)]/20"/>
          <div className="relative flex w-full items-end justify-between">
            <span className="font-editorial text-5xl text-accent/80">{initials || <Library size={38}/>}</span>
            <span className="text-[10px] uppercase tracking-[.22em] text-[var(--app-muted)]">Fiction collection</span>
          </div>
        </div>
      </Link>
      <div className="flex flex-1 flex-col p-5 sm:p-6">
        {universe.length > 0 && <p className="text-[10px] uppercase tracking-[.16em] text-accent">{universe.join(" · ")}</p>}
        <Link href={"/projects/" + slug} className="mt-2 inline-flex items-start justify-between gap-3">
          <h2 className="font-editorial text-2xl leading-tight group-hover:text-accent">{title}</h2>
          <ArrowUpRight size={17} className="mt-1 shrink-0 text-[var(--app-muted)] transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5"/>
        </Link>
        {hasDescription ? (
          <>
            <p className={`mt-3 whitespace-pre-line text-sm leading-6 text-[var(--app-muted)] ${expanded ? "" : "line-clamp-3"}`}>{description}</p>
            {description!.length > 180 && <Button type="button" variant="link" size="sm" onClick={() => setExpanded(v => !v)} aria-expanded={expanded} className="mt-2 h-auto w-fit justify-start p-0 text-xs text-accent">{expanded ? "Show less" : "Show more"} {expanded ? <ChevronUp size={13}/> : <ChevronDown size={13}/>}</Button>}
          </>
        ) : <p className="mt-3 text-sm text-[var(--app-muted)]">A new story waiting to be explored.</p>}
        <div className="mt-auto flex items-center justify-between gap-3 border-t border-[var(--app-border)] pt-4 mt-5">
          <span className="text-[11px] text-[var(--app-muted)]">{status || "In collection"}</span>
          <Link href={"/projects/" + slug} className="text-xs font-semibold text-accent">Explore story <span aria-hidden="true">→</span></Link>
        </div>
      </div>
    </article>
  );
}
