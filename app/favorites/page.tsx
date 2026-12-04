import { readContentResource } from "@/lib/content-reader";
import { FavoriteProjectLibrary } from "@/components/favorite-project-library";

type Project = { slug: string; title: string; description?: string; status?: string; disabled?: boolean; originalWorkAuthor?: string; originalWorkLink?: string; originalWorkThroughChapter?: string; universe?: string[]; createdAt?: string | Date; volumeCount?: number; chapterCount?: number };
export const dynamic = "force-dynamic";

export default async function FavoritesPage() {
  const raw = await readContentResource("content/library-projects.json");
  const data = raw ? JSON.parse(raw) as { projects: Project[] } : { projects: [] };
  const projects = data.projects ?? [];
  return <main className="collection-page">
    <div className="page-heading"><div><p className="section-eyebrow">YOUR SHORTLIST</p><h1>Favorite stories</h1><p>Keep the stories you love close at hand.</p></div></div>
    <FavoriteProjectLibrary projects={projects}/>
  </main>;
}
