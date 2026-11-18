import { getDatabase } from "@/lib/mongodb";
import { getProjectWithVolumes, getProjectsWithVolumes, getVolume } from "@/lib/content-store";

/**
 * Compatibility adapter for the existing page loaders.
 * Public library pages read their content from MongoDB through these virtual resource paths.
 */
export async function readContentResource(filePath: string): Promise<string | null> {
  const db = await getDatabase();

  if (filePath === "content/projects.json") {
    const projects = await db.collection("projects").find({}, { projection: { slug: 1, title: 1, _id: 0 } }).sort({ _id: 1 }).toArray();
    return JSON.stringify({ projects });
  }

  const projectMatch = filePath.match(/^content\/projects\/([a-z0-9-]+)\/project\.json$/);
  if (projectMatch) {
    const project = await getProjectWithVolumes(db, projectMatch[1]);
    return project ? JSON.stringify(project) : null;
  }

  const chapterMatch = filePath.match(/^content\/projects\/([a-z0-9-]+)\/volumes\/([a-z0-9-]+)\/chapters\/([a-z0-9-]+)\.md$/);
  if (chapterMatch) {
    const project = await db.collection("projects").findOne({ slug: chapterMatch[1] });
    if (!project) return null;
    const volume = await getVolume(db, project._id, chapterMatch[2]);
    if (!volume) return null;
    const chapter = await db.collection<{ markdown: string }>("chapters").findOne({ volumeId: volume._id, chapterSlug: chapterMatch[3] }, { projection: { markdown: 1, _id: 0 } });
    return chapter?.markdown ?? null;
  }

  return null;
}
