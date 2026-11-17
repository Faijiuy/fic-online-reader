import Link from "next/link";
import { ArrowRight, BookOpen } from "lucide-react";
import { readGitHubTextFile } from "@/lib/github-content";
import { ProjectCard } from "@/components/project-card";

type Project = { slug: string; title: string; description?: string };
export const dynamic = "force-dynamic";

export default async function HomePage() {
  const raw = await readGitHubTextFile("content/projects.json");
  const data = raw ? JSON.parse(raw) as { projects: Project[] } : { projects: [] };
  const projects = data.projects ?? [];
  return <main>
    <section className="border-b border-white/10"><div className="mx-auto max-w-6xl px-5 py-20 sm:px-6 sm:py-28">
      <p className="text-xs uppercase tracking-[.25em] text-accent sm:tracking-[.3em]">Your personal fiction archive</p>
      <h1 className="mt-6 font-display text-4xl leading-tight sm:text-5xl md:text-7xl">Every world has a story.<br/><span className="text-accent">Keep yours here.</span></h1>
      <p className="mt-6 max-w-xl text-base leading-7 text-zinc-400 sm:mt-7 sm:text-lg sm:leading-8">A quiet, organized home for your fiction projects, volumes, and chapters.</p>
      <Link href="/projects" className="mt-8 inline-flex min-h-11 items-center gap-2 rounded-full bg-accent px-6 py-3 text-sm font-semibold text-ink sm:mt-10">Explore library <ArrowRight size={16}/></Link>
    </div></section>
    <section className="mx-auto max-w-6xl px-5 py-12 sm:px-6 sm:py-16">
      <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="font-display text-2xl sm:text-3xl">Fiction projects</h2><p className="mt-2 text-sm text-zinc-400">Your stories, all in one place.</p></div><Link href="/projects" className="text-sm text-accent hover:underline">View all →</Link></div>
      {projects.length===0?<div className="mt-7 rounded-2xl border border-dashed border-white/15 p-7 text-center sm:mt-8 sm:p-12"><BookOpen className="mx-auto mb-4 text-accent"/><h3 className="font-display text-xl sm:text-2xl">Your library is ready</h3><p className="mt-3 text-sm text-zinc-400">Approved projects will appear here when added.</p></div>:<div className="mt-7 grid gap-4 sm:mt-8 sm:gap-5 md:grid-cols-2 lg:grid-cols-3">{projects.map(p=><ProjectCard key={p.slug} {...p}/>)}</div>}
    </section>
  </main>;
}
