import type { Db, ObjectId } from "mongodb";
import { getDatabase } from "@/lib/mongodb";
import { attachVolumes } from "@/lib/content-store";
import { readingInfo } from "@/lib/reading-status";

// Volumes and chapters a reader can open (hidden ones are left out), per project. Two queries in total.
async function countVisibleContent(db: Db, projectIds: ObjectId[]) {
  const counts = new Map<string, { volumeCount: number; chapterCount: number }>();
  if (!projectIds.length) return counts;
  const volumes = await db.collection("volumes").find({ projectId: { $in: projectIds }, disabled: { $ne: true } }, { projection: { projectId: 1 } }).toArray();
  const projectOfVolume = new Map(volumes.map(volume => [String(volume._id), String(volume.projectId)]));
  for (const projectId of projectOfVolume.values()) {
    const entry = counts.get(projectId) ?? { volumeCount: 0, chapterCount: 0 };
    entry.volumeCount++;
    counts.set(projectId, entry);
  }
  if (!volumes.length) return counts;
  const chapterGroups = await db.collection("chapters").aggregate<{ _id: ObjectId; count: number }>([
    { $match: { volumeId: { $in: volumes.map(volume => volume._id) }, disabled: { $ne: true } } },
    { $group: { _id: "$volumeId", count: { $sum: 1 } } }
  ]).toArray();
  for (const group of chapterGroups) {
    const entry = counts.get(projectOfVolume.get(String(group._id)) ?? "");
    if (entry) entry.chapterCount += group.count;
  }
  return counts;
}

/**
 * Compatibility adapter for the existing page loaders.
 * Public library pages read their content from MongoDB through these virtual resource paths.
 */
export async function readContentResource(filePath: string): Promise<string | null> {
  const db = await getDatabase();

  if (filePath === "content/projects.json" || filePath === "content/library-projects.json") {
    const includeDisabled = filePath === "content/library-projects.json";
    const projects = await db.collection("projects").find(includeDisabled ? {} : { disabled: { $ne: true } }, { projection: { slug: 1, title: 1, description: 1, universe: 1, status: 1, aiGenerated: 1, originalWorkAuthor: 1, originalWorkLink: 1, originalWorkThroughChapter: 1, createdAt: 1, disabled: 1, coverVersion: 1, language: 1, linkedSlug: 1 } }).sort({ _id: 1 }).toArray();
    const counts = await countVisibleContent(db, projects.map(project => project._id));
    // Reading status and "new chapters" are extras: the library still loads if they cannot be worked out.
    const reading = await readingInfo(db, projects as any).catch(() => new Map());
    return JSON.stringify({ projects: projects.map(({ _id, ...project }) => ({ ...project, ...(counts.get(String(_id)) ?? { volumeCount: 0, chapterCount: 0 }), ...(reading.get(project.slug) ?? {}) })) });
  }

  const projectMatch = filePath.match(/^content\/projects\/([a-z0-9-]+)\/project\.json$/);
  if (projectMatch) {
    // Keep disabled volumes and chapters in the story outline so readers can
    // see the full structure. A disabled project itself remains unavailable.
    const record = await db.collection<any>("projects").findOne({ slug: projectMatch[1], disabled: { $ne: true } });
    if (!record) return null;
    const [project] = await attachVolumes(db, [record], true);
    return project ? JSON.stringify(project) : null;
  }

  const chapterMatch = filePath.match(/^content\/projects\/([a-z0-9-]+)\/volumes\/([a-z0-9-]+)\/chapters\/([a-z0-9-]+)\.md$/);
  if (chapterMatch) {
    const project = await db.collection("projects").findOne({ slug: chapterMatch[1] }, { projection: { _id: 1, disabled: 1 } });
    if (!project) return null;
    if (project.disabled) return null;
    const volume = await db.collection<any>("volumes").findOne({ projectId: project._id, slug: chapterMatch[2], disabled: { $ne: true } });
    if (!volume) return null;
    const chapter = await db.collection<{ markdown: string }>("chapters").findOne({ volumeId: volume._id, chapterSlug: chapterMatch[3], disabled: { $ne: true } }, { projection: { markdown: 1, _id: 0 } });
    return chapter?.markdown ?? null;
  }

  return null;
}
