"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

type Props = { slug: string; title: string; description?: string; status?: string };
export function ProjectCard({ slug, title, description, status }: Props) {
  const [expanded, setExpanded] = useState(false);
  const hasDescription = Boolean(description?.trim());
  return (
    <article className="rounded-2xl border border-white/10 bg-panel p-5 transition hover:border-accent sm:p-6">
      <Link href={"/projects/" + slug} className="block">
        <h2 className="font-display text-xl sm:text-2xl">{title}</h2>
      </Link>
      {hasDescription ? (
        <>
          <p className={`mt-3 whitespace-pre-line text-sm leading-6 text-zinc-400 ${expanded ? "" : "line-clamp-3"}`}>{description}</p>
          {description!.length > 180 && (
            <button type="button" onClick={() => setExpanded(v => !v)} aria-expanded={expanded} className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline">
              {expanded ? "Show less" : "Show more"} {expanded ? <ChevronUp size={14}/> : <ChevronDown size={14}/>}
            </button>
          )}
        </>
      ) : <p className="mt-3 text-sm text-zinc-500">No description added yet.</p>}
      {status && <p className="mt-5 text-xs text-zinc-500">{status}</p>}
      <Link href={"/projects/" + slug} className="mt-5 inline-flex text-sm font-medium text-accent hover:underline">Open project <span aria-hidden="true" className="ml-1">→</span></Link>
    </article>
  );
}
