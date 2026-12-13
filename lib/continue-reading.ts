import type { Db } from "mongodb";

export type ContinueItem = {
  projectSlug: string; projectTitle: string; volumeTitle: string; chapterTitle: string;
  href: string; percent: number; next: boolean; updatedAt: string | null;
};

// A chapter read this far counts as finished, and the card points at the following chapter instead.
const FINISHED_PERCENT = 95;

/**
 * The stories most recently read, one card each: the last chapter opened and how far in, or the next chapter when that
 * one is finished. Stories that are finished, hidden or deleted are left out. Reading progress lives in reader_state
 * (_id "progress:project:volume:chapter").
 */
export async function getContinueReading(db: Db, limit = 4): Promise<ContinueItem[]> {
  const records = await db.collection<any>("reader_state")
    .find({ kind: "progress", percent: { $gt: 0 } }, { projection: { chapterKey: 1, percent: 1, updatedAt: 1 } })
    .sort({ updatedAt: -1 }).limit(300).toArray();
  const latestPerProject = new Map<string, any>();
  for (const record of records) {
    const projectSlug = String(record.chapterKey ?? "").split(":")[0];
    if (projectSlug && !latestPerProject.has(projectSlug)) latestPerProject.set(projectSlug, record);
  }

  const items: ContinueItem[] = [];
  for (const record of latestPerProject.values()) {
    if (items.length >= limit) break;
    const [projectSlug, volumeSlug, chapterSlug] = String(record.chapterKey).split(":");
    const project = await db.collection<any>("projects").findOne({ slug: projectSlug, disabled: { $ne: true } }, { projection: { title: 1 } });
    if (!project) continue;
    const volumes = await db.collection<any>("volumes").find({ projectId: project._id, disabled: { $ne: true } }, { projection: { slug: 1, title: 1, sortOrder: 1 } }).sort({ sortOrder: 1, _id: 1 }).toArray();
    const volumeIndex = volumes.findIndex(volume => volume.slug === volumeSlug);
    if (volumeIndex < 0) continue;
    const chaptersOf = (volumeId: unknown) => db.collection<any>("chapters").find({ volumeId, disabled: { $ne: true } }, { projection: { chapterSlug: 1, title: 1 } }).sort({ sortOrder: 1, _id: 1 }).toArray();
    const chapters = await chaptersOf(volumes[volumeIndex]._id);
    const chapterIndex = chapters.findIndex(chapter => chapter.chapterSlug === chapterSlug);
    if (chapterIndex < 0) continue;
    const percent = Math.min(100, Math.max(0, Number(record.percent) || 0));
    let volume = volumes[volumeIndex], chapter = chapters[chapterIndex], next = false;
    if (percent >= FINISHED_PERCENT) {
      // Finished: the next chapter in this volume, or the first chapter of the next volume that has one.
      let following = chapters[chapterIndex + 1];
      for (let v = volumeIndex + 1; !following && v < volumes.length; v++) { following = (await chaptersOf(volumes[v]._id))[0]; if (following) volume = volumes[v]; }
      if (!following) continue; // the whole story is read
      chapter = following; next = true;
    }
    items.push({
      projectSlug, projectTitle: project.title, volumeTitle: volume.title, chapterTitle: chapter.title,
      href: `/read/${projectSlug}/${volume.slug}/${chapter.chapterSlug}`,
      percent: next ? 0 : Math.round(percent), next,
      updatedAt: record.updatedAt ? new Date(record.updatedAt).toISOString() : null
    });
  }
  return items;
}
