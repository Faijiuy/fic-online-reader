import { readContentResource } from "@/lib/content-reader";
import { ProjectLibrary } from "@/components/project-library";
import { Badge } from "@/components/ui/badge";

type Project = { slug: string; title: string; description?: string; status?: string; disabled?: boolean; originalWorkAuthor?: string; originalWorkLink?: string; universe?: string[]; volumeCount?: number; chapterCount?: number };
export const dynamic = "force-dynamic";

export default async function ProjectsPage() {
  const raw = await readContentResource("content/library-projects.json");
  const data = raw ? JSON.parse(raw) as { projects: Project[] } : { projects: [] };
  const projects = data.projects ?? [];
  return <main className="collection-page">
    <div className="page-heading"><div><p className="section-eyebrow">THE COLLECTION</p><h1>Your library</h1><p>Browse the stories and universes gathered here. Find a familiar world or choose somewhere new to begin.</p></div>
      <Badge variant="secondary" className="collection-count">{String(projects.length).padStart(2, "0")} stories</Badge>
    </div>
    <ProjectLibrary projects={projects}/>
  </main>;
}
