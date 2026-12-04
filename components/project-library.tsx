"use client";

import { useMemo, useState } from "react";
import { Search, SlidersHorizontal } from "lucide-react";
import { ProjectCard } from "@/components/project-card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PROJECT_STATUSES, normalizeProjectStatus } from "@/lib/project-status";

type Project = { slug: string; title: string; description?: string; status?: string; disabled?: boolean; originalWorkAuthor?: string; originalWorkLink?: string; originalWorkThroughChapter?: string; universe?: string[]; createdAt?: string | Date; volumeCount?: number; chapterCount?: number };
export function ProjectLibrary({ projects }: { projects: Project[] }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [sort, setSort] = useState("date");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");
  const [universe, setUniverse] = useState("all");
  const universes = useMemo(() => Array.from(new Set(projects.flatMap(project => project.universe ?? []))).sort(), [projects]);
  const statuses = useMemo(() => Array.from(new Set([...PROJECT_STATUSES, ...projects.map(project => normalizeProjectStatus(project.status)), ...(projects.some(project => project.disabled) ? ["Disabled"] : [])])).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" })), [projects]);
  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return projects.filter(project => {
      const matchesQuery = !term || [project.title, project.description, ...(project.universe ?? [])].join(" ").toLowerCase().includes(term);
      const projectStatus = project.disabled ? "Disabled" : normalizeProjectStatus(project.status);
      const matchesStatus = status === "all" || projectStatus === status;
      const matchesUniverse = universe === "all" || (project.universe ?? []).includes(universe);
      return matchesQuery && matchesStatus && matchesUniverse;
    }).sort((a, b) => {
      let comparison = 0;
      if (sort === "title") comparison = a.title.localeCompare(b.title, undefined, { sensitivity: "base" });
      else if (sort === "status") comparison = (a.disabled ? "Disabled" : normalizeProjectStatus(a.status)).localeCompare(b.disabled ? "Disabled" : normalizeProjectStatus(b.status), undefined, { sensitivity: "base" });
      else {
        const aTime = a.createdAt ? new Date(a.createdAt).getTime() : null;
        const bTime = b.createdAt ? new Date(b.createdAt).getTime() : null;
        if (aTime === null && bTime !== null) return 1;
        if (aTime !== null && bTime === null) return -1;
        comparison = (aTime ?? 0) - (bTime ?? 0);
      }
      if (comparison === 0) comparison = a.title.localeCompare(b.title, undefined, { sensitivity: "base" });
      return sortDirection === "asc" ? comparison : -comparison;
    });
  }, [projects, query, status, sort, sortDirection, universe]);

  return <>
    <Card className="project-library-filters mt-7 grid gap-3 p-4 sm:grid-cols-[minmax(220px,1fr)_repeat(4,minmax(120px,1fr))]">
      <label className="relative block">
        <span className="sr-only">Search projects</span>
        <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--app-muted)]"/>
        <Input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search your collection" className="h-11 border-[var(--app-border)] bg-panel pl-9"/>
      </label>
      <label className="flex min-h-11 items-center gap-2 border border-[var(--app-border)] bg-panel px-3 text-xs text-[var(--app-muted)]">
        <SlidersHorizontal size={14}/><span className="sr-only">Filter by status</span>
        <Select value={status} onChange={event => setStatus(event.target.value)} className="h-9 border-0 bg-transparent px-1 shadow-none"><option value="all">All statuses</option>{statuses.map(value => <option key={value} value={value}>{value}</option>)}</Select>
      </label>
      <label className="flex min-h-11 items-center border border-[var(--app-border)] bg-panel px-3 text-xs text-[var(--app-muted)]">
        <span className="sr-only">Filter by universe</span>
        <Select value={universe} onChange={event => setUniverse(event.target.value)} className="h-9 border-0 bg-transparent px-1 shadow-none"><option value="all">All universes</option>{universes.map(value => <option key={value} value={value}>{value}</option>)}</Select>
      </label>
      <label className="flex min-h-11 items-center border border-[var(--app-border)] bg-panel px-3 text-xs text-[var(--app-muted)]">
        <span className="mr-2 shrink-0">Sort</span><Select value={sort} onChange={event => setSort(event.target.value)} className="h-9 border-0 bg-transparent px-1 shadow-none"><option value="date">Date added</option><option value="title">Title</option><option value="status">Status</option></Select>
      </label>
      <label className="flex min-h-11 items-center border border-[var(--app-border)] bg-panel px-3 text-xs text-[var(--app-muted)]">
        <span className="mr-2 shrink-0">Order</span><Select aria-label="Sort direction" value={sortDirection} onChange={event => setSortDirection(event.target.value as "asc" | "desc")} className="h-9 border-0 bg-transparent px-1 shadow-none"><option value="asc">Ascending (A–Z / oldest)</option><option value="desc">Descending (Z–A / newest)</option></Select>
      </label>
    </Card>
    <div className="mt-5 flex items-center justify-between text-xs text-muted-foreground"><span>{filtered.length} {filtered.length === 1 ? "project" : "projects"}</span>{(query || status !== "all" || universe !== "all" || sort !== "date" || sortDirection !== "desc") && <Button type="button" variant="ghost" size="sm" onClick={() => { setQuery(""); setStatus("all"); setUniverse("all"); setSort("date"); setSortDirection("desc"); }} className="h-auto px-2 text-accent">Clear filters</Button>}</div>
    {filtered.length ? <div className="project-grid mt-5">{filtered.map(project => <ProjectCard key={project.slug} {...project} status={project.disabled ? "Disabled" : project.status}/>)}</div> : <Card className="mt-5 border-dashed"><div className="px-5 py-14 text-center"><p className="font-editorial text-xl">No stories found</p><p className="mt-2 text-sm text-muted-foreground">Try another search or clear your filters.</p></div></Card>}
  </>;
}
