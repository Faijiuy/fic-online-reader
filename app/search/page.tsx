import { readGitHubTextFile } from "@/lib/github-content";
import { ProjectLibrary } from "@/components/project-library";
import { Badge } from "@/components/ui/badge";

type Project = { slug: string; title: string; description?: string; status?: string; universe?: string[] };
export const dynamic = "force-dynamic";

export default async function SearchPage() {
  const raw = await readGitHubTextFile("content/projects.json");
  const data = raw ? JSON.parse(raw) as { projects: Project[] } : { projects: [] };
  return <main className="mx-auto min-h-[65vh] max-w-6xl px-5 py-12 sm:px-8 sm:py-16">
    <p className="text-[10px] uppercase tracking-[.24em] text-accent">Find your next chapter</p>
    <h1 className="mt-3 font-editorial text-4xl sm:text-5xl">Search the library</h1>
    <p className="mt-4 max-w-xl text-sm leading-7 text-muted-foreground">Search titles, descriptions and story universes across your collection.</p>
    <ProjectLibrary projects={data.projects ?? []}/>
  </main>;
}
