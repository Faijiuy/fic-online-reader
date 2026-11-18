import { readContentResource } from "@/lib/content-reader";
import { ProjectLibrary } from "@/components/project-library";

type Project = { slug: string; title: string; description?: string; status?: string; universe?: string[] };
export const dynamic = "force-dynamic";

export default async function SearchPage() {
  const raw = await readContentResource("content/projects.json");
  const data = raw ? JSON.parse(raw) as { projects: Project[] } : { projects: [] };
  return <main className="collection-page search-page">
    <div className="page-heading"><div><p className="section-eyebrow">DISCOVER</p><h1>Find your next story</h1><p>Search titles, descriptions and story universes across your collection.</p></div></div>
    <ProjectLibrary projects={data.projects ?? []}/>
  </main>;
}
