import { getDatabase } from "@/lib/mongodb";

type Project = {
  slug: string;
  title: string;
  description?: string;
  universe?: string[];
  status?: string;
  volumes?: Array<{
    slug: string;
    title: string;
    description?: string;
    chapters?: Array<{ slug: string; title: string; wordCount?: number; published?: boolean; authorNotes?: string; tags?: string[] }>;
  }>;
};

/**
 * Compatibility adapter for the existing page loaders.
 * Content is now read from MongoDB; GitHub is used only by the one-time migration.
 */
export async function readGitHubTextFile(filePath: string): Promise<string | null> {
  const db = await getDatabase();

  if (filePath === "content/projects.json") {
    const projects = await db.collection<Project>("projects")
      .find({}, { projection: { slug: 1, title: 1, description: 1, universe: 1, status: 1, _id: 0 } })
      .sort({ _id: 1 })
      .toArray();
    return JSON.stringify({ projects });
  }

  const projectMatch = filePath.match(/^content\/projects\/([a-z0-9-]+)\/project\.json$/);
  if (projectMatch) {
    const project = await db.collection<Project>("projects").findOne({ slug: projectMatch[1] }, { projection: { _id: 0 } });
    return project ? JSON.stringify(project) : null;
  }

  const chapterMatch = filePath.match(/^content\/projects\/([a-z0-9-]+)\/volumes\/([a-z0-9-]+)\/chapters\/([a-z0-9-]+)\.md$/);
  if (chapterMatch) {
    const chapter = await db.collection<{ markdown: string }>("chapters").findOne({
      projectSlug: chapterMatch[1],
      volumeSlug: chapterMatch[2],
      chapterSlug: chapterMatch[3]
    }, { projection: { markdown: 1, _id: 0 } });
    return chapter?.markdown ?? null;
  }

  return null;
}
