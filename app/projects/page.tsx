import { readGitHubTextFile } from "@/lib/github-content";
import { ProjectLibrary } from "@/components/project-library";

type Project = { slug: string; title: string; description?: string; status?: string; universe?: string[] };
export const dynamic = "force-dynamic";

export default async function ProjectsPage() {
  const raw = await readGitHubTextFile("content/projects.json");
  const data = raw ? JSON.parse(raw) as { projects: Project[] } : { projects: [] };
  const projects = data.projects ?? [];
  return <main className="mx-auto min-h-[65vh] max-w-6xl px-5 py-12 sm:px-8 sm:py-16">
    <p className="text-[10px] uppercase tracking-[.24em] text-accent">The collection</p>
    <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
      <div><h1 className="font-editorial text-4xl sm:text-5xl">Your library</h1><p className="mt-4 max-w-xl text-sm leading-7 text-[var(--app-muted)]">Browse the stories and universes gathered here. Find a familiar world or choose somewhere new to begin.</p></div>
      <span className="font-editorial text-3xl text-[var(--app-muted)]">{String(projects.length).padStart(2, "0")}</span>
    </div>
    <ProjectLibrary projects={projects}/>
  </main>;
}
