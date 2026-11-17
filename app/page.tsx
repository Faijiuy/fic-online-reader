import Link from "next/link";
import { ArrowRight, BookOpen, Sparkles } from "lucide-react";
import { readGitHubTextFile } from "@/lib/github-content";
import { ProjectCard } from "@/components/project-card";

type Project = { slug: string; title: string; description?: string; status?: string; universe?: string[] };
export const dynamic = "force-dynamic";

export default async function HomePage() {
  const raw = await readGitHubTextFile("content/projects.json");
  const data = raw ? JSON.parse(raw) as { projects: Project[] } : { projects: [] };
  const projects = data.projects ?? [];
  return <main>
    <section className="relative overflow-hidden border-b border-[var(--app-border)]">
      <div aria-hidden="true" className="pointer-events-none absolute -right-36 top-[-180px] h-[520px] w-[520px] rounded-full border border-[var(--app-accent)]/15"/>
      <div aria-hidden="true" className="pointer-events-none absolute -right-16 top-[-100px] h-[360px] w-[360px] rounded-full border border-[var(--app-accent)]/15"/>
      <div className="relative mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-28 lg:py-32">
        <p className="flex items-center gap-2 text-[10px] uppercase tracking-[.25em] text-accent"><Sparkles size={13}/> A personal fiction collection</p>
        <h1 className="mt-7 max-w-4xl font-editorial text-5xl leading-[1.08] sm:text-6xl lg:text-7xl">A library of <span className="text-accent italic">worlds</span>,<br/>made to be returned to.</h1>
        <p className="mt-7 max-w-xl text-sm leading-7 text-[var(--app-muted)] sm:text-base sm:leading-8">A considered home for long-form stories, expansive universes, and the chapters that bring them to life.</p>
        <div className="mt-9 flex flex-wrap items-center gap-5">
          <Link href="/projects" className="inline-flex min-h-12 items-center gap-3 bg-[var(--app-accent)] px-5 text-xs font-semibold uppercase tracking-[.12em] text-white transition-opacity hover:opacity-90">Enter the library <ArrowRight size={15}/></Link>
          <span className="text-xs text-[var(--app-muted)]">{projects.length} {projects.length === 1 ? "project" : "projects"} in your collection</span>
        </div>
      </div>
    </section>
    <section className="mx-auto max-w-6xl px-5 py-14 sm:px-8 sm:py-20">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div><p className="text-[10px] uppercase tracking-[.22em] text-accent">The collection</p><h2 className="mt-3 font-editorial text-3xl sm:text-4xl">Stories to step into</h2><p className="mt-3 text-sm text-[var(--app-muted)]">Your projects, gathered in one place.</p></div>
        <Link href="/projects" className="inline-flex items-center gap-2 pb-1 text-xs font-semibold text-accent hover:underline">Browse all <ArrowRight size={14}/></Link>
      </div>
      {projects.length === 0 ? <div className="border border-dashed border-[var(--app-border)] px-6 py-14 text-center"><BookOpen className="mx-auto text-accent" size={25}/><h3 className="mt-4 font-editorial text-2xl">Your library is ready</h3><p className="mt-2 text-sm text-[var(--app-muted)]">Approved projects will appear here when added.</p></div> : <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{projects.slice(0, 3).map(project => <ProjectCard key={project.slug} {...project}/>)}</div>}
    </section>
  </main>;
}
