import type { Db, ObjectId } from "mongodb";

// A chapter read at least this far counts as read (same threshold as Continue reading).
export const READ_PERCENT = 95;
export type ReadingStatus = "not-started" | "reading" | "finished";
export type ReadingInfo = { readingStatus: ReadingStatus; readChapters: number; newChapters: number };

/**
 * Per project, worked out from saved reading progress: whether you have started or finished it, how many chapters are
 * read, and how many chapters were added after you last read it ("2 new"). Hidden volumes and chapters do not count.
 */
export async function readingInfo(db: Db, projects: { _id: ObjectId; slug: string }[]): Promise<Map<string, ReadingInfo>> {
  const info = new Map<string, ReadingInfo>();
  if (!projects.length) return info;
  const slugOfProject = new Map(projects.map(project => [String(project._id), project.slug]));
  const volumes = await db.collection<any>("volumes").find({ projectId: { $in: projects.map(project => project._id) }, disabled: { $ne: true } }, { projection: { projectId: 1, slug: 1 } }).sort({ sortOrder: 1, _id: 1 }).toArray();
  const volumeById = new Map(volumes.map(volume => [String(volume._id), volume]));
  const chapters = volumes.length ? await db.collection<any>("chapters").find({ volumeId: { $in: volumes.map(volume => volume._id) }, disabled: { $ne: true } }, { projection: { volumeId: 1, chapterSlug: 1, createdAt: 1, sortOrder: 1 } }).sort({ sortOrder: 1, _id: 1 }).toArray() : [];
  const progress = await db.collection<any>("reader_state").find({ kind: "progress", chapterKey: { $regex: "^(" + projects.map(project => project.slug).join("|") + "):" } }, { projection: { chapterKey: 1, percent: 1, updatedAt: 1 } }).toArray();
  const progressByKey = new Map(progress.map(record => [String(record.chapterKey), record]));
  const lastRead = new Map<string, number>();
  for (const record of progress) {
    const slug = String(record.chapterKey).split(":")[0];
    if ((Number(record.percent) || 0) <= 0) continue;
    const time = record.updatedAt ? new Date(record.updatedAt).getTime() : 0;
    lastRead.set(slug, Math.max(lastRead.get(slug) ?? 0, time));
  }
  // Chapters per project in reading order (volume order, then chapter order).
  const volumeIndex = new Map(volumes.map((volume, index) => [String(volume._id), index]));
  const ordered = [...chapters].sort((a, b) => (volumeIndex.get(String(a.volumeId))! - volumeIndex.get(String(b.volumeId))!) || (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  const byProject = new Map<string, { key: string; created: number; percent: number }[]>();
  for (const chapter of ordered) {
    const volume = volumeById.get(String(chapter.volumeId));
    const slug = volume && slugOfProject.get(String(volume.projectId));
    if (!slug) continue;
    const key = `${slug}:${volume.slug}:${chapter.chapterSlug}`;
    const list = byProject.get(slug) ?? [];
    list.push({ key, created: chapter.createdAt ? new Date(chapter.createdAt).getTime() : 0, percent: Number(progressByKey.get(key)?.percent) || 0 });
    byProject.set(slug, list);
  }
  const totals = new Map<string, { total: number; read: number; fresh: number }>();
  for (const [slug, list] of byProject) {
    const read = list.filter(chapter => chapter.percent >= READ_PERCENT).length;
    // "New": added after you last read, and after the furthest chapter you have opened. If that chapter is itself newer
    // than your last read, the story was re-uploaded in bulk, so nothing is counted as new.
    let fresh = 0;
    const since = lastRead.get(slug);
    const furthest = list.reduce((last, chapter, index) => chapter.percent > 0 ? index : last, -1);
    if (since && furthest >= 0 && list[furthest].created <= since) fresh = list.slice(furthest + 1).filter(chapter => chapter.created > since).length;
    totals.set(slug, { total: list.length, read, fresh });
  }
  for (const project of projects) {
    const entry = totals.get(project.slug) ?? { total: 0, read: 0, fresh: 0 };
    const started = lastRead.has(project.slug);
    info.set(project.slug, {
      readingStatus: entry.total > 0 && entry.read === entry.total ? "finished" : started ? "reading" : "not-started",
      readChapters: entry.read,
      newChapters: entry.fresh
    });
  }
  return info;
}
