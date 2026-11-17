import Link from "next/link";
import { readGitHubTextFile } from "@/lib/github-content";
type P = { slug: string; title: string; description: string; status?: string };
export const dynamic = "force-dynamic";
export default async function Projects() {
 const raw = await readGitHubTextFile("content/projects.json");
 const data = raw ? JSON.parse(raw) as { projects: P[] } : { projects: [] };
 const projects = data.projects;
 return <main className="mx-auto min-h-[65vh] max-w-6xl px-5 py-12 sm:px-6 sm:py-16">
  <p className="text-xs uppercase tracking-[.25em] text-accent">Browse collection</p>
  <h1 className="mt-3 font-display text-4xl sm:text-5xl">All projects</h1>
  <p className="mt-4 text-sm leading-6 text-zinc-400 sm:text-base">Stories are organized by project, volume, and chapter.</p>
  {projects.length?<div className="mt-8 grid gap-4 sm:mt-10 sm:gap-5 md:grid-cols-3">{projects.map(p=><Link key={p.slug} href={"/projects/"+p.slug} className="rounded-2xl border border-white/10 bg-panel p-5 hover:border-accent sm:p-6"><h2 className="font-display text-xl sm:text-2xl">{p.title}</h2><p className="mt-3 text-sm text-zinc-400">{p.description}</p><p className="mt-5 text-xs text-zinc-500">{p.status??"In collection"}</p></Link>)}</div>:<p className="mt-8 rounded-xl border border-dashed border-white/15 p-7 text-center text-sm text-zinc-400 sm:mt-10 sm:p-12">No projects have been added yet.</p>}
 </main>;
}
