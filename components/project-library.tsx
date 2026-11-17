"use client";

import { useMemo, useState } from "react";
import { Search, SlidersHorizontal } from "lucide-react";
import { ProjectCard } from "@/components/project-card";

type Project = { slug: string; title: string; description?: string; status?: string; universe?: string[] };
export function ProjectLibrary({ projects }: { projects: Project[] }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [sort, setSort] = useState("recent");
  const [universe, setUniverse] = useState("all");
  const universes = useMemo(() => Array.from(new Set(projects.flatMap(project => project.universe ?? []))).sort(), [projects]);
  const statuses = useMemo(() => Array.from(new Set(projects.map(project => project.status || "In collection"))).sort(), [projects]);
  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return projects.filter(project => {
      const matchesQuery = !term || [project.title, project.description, ...(project.universe ?? [])].join(" ").toLowerCase().includes(term);
      const matchesStatus = status === "all" || (project.status || "In collection") === status;
      const matchesUniverse = universe === "all" || (project.universe ?? []).includes(universe);
      return matchesQuery && matchesStatus && matchesUniverse;
    }).sort((a, b) => sort === "title" ? a.title.localeCompare(b.title) : sort === "status" ? (a.status || "").localeCompare(b.status || "") : 0);
  }, [projects, query, status, sort, universe]);

  return <>
    <div className="mt-9 grid gap-3 border-y border-[var(--app-border)] py-4 sm:grid-cols-[minmax(220px,1fr)_repeat(3,minmax(130px,170px))]">
      <label className="relative block">
        <span className="sr-only">Search projects</span>
        <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--app-muted)]"/>
        <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search your collection" className="min-h-11 w-full border border-[var(--app-border)] bg-panel pl-9 pr-3 text-sm outline-none focus:border-[var(--app-accent)]"/>
      </label>
      <label className="flex min-h-11 items-center gap-2 border border-[var(--app-border)] bg-panel px-3 text-xs text-[var(--app-muted)]">
        <SlidersHorizontal size={14}/><span className="sr-only">Filter by status</span>
        <select value={status} onChange={event => setStatus(event.target.value)} className="w-full bg-transparent text-[var(--app-fg)] outline-none"><option value="all">All statuses</option>{statuses.map(value => <option key={value} value={value}>{value}</option>)}</select>
      </label>
      <label className="flex min-h-11 items-center border border-[var(--app-border)] bg-panel px-3 text-xs text-[var(--app-muted)]">
        <span className="sr-only">Filter by universe</span>
        <select value={universe} onChange={event => setUniverse(event.target.value)} className="w-full bg-transparent text-[var(--app-fg)] outline-none"><option value="all">All universes</option>{universes.map(value => <option key={value} value={value}>{value}</option>)}</select>
      </label>
      <label className="flex min-h-11 items-center border border-[var(--app-border)] bg-panel px-3 text-xs text-[var(--app-muted)]">
        <span className="mr-2 shrink-0">Sort</span><select value={sort} onChange={event => setSort(event.target.value)} className="w-full bg-transparent text-[var(--app-fg)] outline-none"><option value="recent">Collection order</option><option value="title">Title A–Z</option><option value="status">Status</option></select>
      </label>
    </div>
    <div className="mt-5 flex items-center justify-between text-xs text-[var(--app-muted)]"><span>{filtered.length} {filtered.length === 1 ? "project" : "projects"}</span>{(query || status !== "all" || universe !== "all" || sort !== "recent") && <button type="button" onClick={() => { setQuery(""); setStatus("all"); setUniverse("all"); setSort("recent"); }} className="text-accent hover:underline">Clear filters</button>}</div>
    {filtered.length ? <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{filtered.map(project => <ProjectCard key={project.slug} {...project}/>)}</div> : <div className="mt-5 border border-dashed border-[var(--app-border)] px-5 py-14 text-center"><p className="font-editorial text-xl">No stories found</p><p className="mt-2 text-sm text-[var(--app-muted)]">Try another search or clear your filters.</p></div>}
  </>;
}
