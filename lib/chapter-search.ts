import type { Db } from "mongodb";
import { stripInlineTags } from "@/lib/inline-formatting";
import { normalizeThaiText } from "@/lib/docx-chapters";

export type SearchHit = {
  href: string; projectTitle: string; volumeTitle: string; chapterTitle: string;
  /** Text around the first match, split so the match itself can be marked. */
  before: string; match: string; after: string;
  count: number;
};

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Markdown symbols are left out of excerpts so they read like the chapter.
const plain = (markdown: string) => stripInlineTags(markdown).replace(/^#{1,6}\s+/gm, "").replace(/[*_~`>|]/g, "").replace(/\s+/g, " ");

export const MIN_QUERY = 2;
export const MAX_RESULTS = 50;

/**
 * Chapters whose text or title contains `query` (case-insensitive; Thai is matched as written, no word splitting needed).
 * Hidden projects, volumes and chapters are left out.
 */
export async function searchChapters(db: Db, rawQuery: string): Promise<{ hits: SearchHit[]; more: boolean }> {
  const query = normalizeThaiText(rawQuery).trim().slice(0, 100);
  if (query.length < MIN_QUERY) return { hits: [], more: false };
  const pattern = new RegExp(escapeRegExp(query).replace(/\s+/g, "\\s+"), "i");
  const chapters = await db.collection<any>("chapters")
    .find({ disabled: { $ne: true }, $or: [{ markdown: { $regex: pattern } }, { title: { $regex: pattern } }] }, { projection: { volumeId: 1, chapterSlug: 1, title: 1, markdown: 1, sortOrder: 1 } })
    .limit(MAX_RESULTS * 3).toArray();
  if (!chapters.length) return { hits: [], more: false };
  const volumes = await db.collection<any>("volumes").find({ _id: { $in: [...new Set(chapters.map(chapter => chapter.volumeId))] }, disabled: { $ne: true } }, { projection: { projectId: 1, slug: 1, title: 1, sortOrder: 1 } }).toArray();
  const projects = await db.collection<any>("projects").find({ _id: { $in: [...new Set(volumes.map(volume => volume.projectId))] }, disabled: { $ne: true } }, { projection: { slug: 1, title: 1 } }).toArray();
  const volumeById = new Map(volumes.map(volume => [String(volume._id), volume]));
  const projectById = new Map(projects.map(project => [String(project._id), project]));

  const hits: (SearchHit & { order: [string, number, number] })[] = [];
  const global = new RegExp(pattern.source, "gi");
  for (const chapter of chapters) {
    const volume = volumeById.get(String(chapter.volumeId));
    const project = volume && projectById.get(String(volume.projectId));
    if (!volume || !project) continue;
    const text = plain(String(chapter.markdown ?? ""));
    const found = text.match(pattern);
    const index = found?.index ?? -1;
    hits.push({
      href: `/read/${project.slug}/${volume.slug}/${chapter.chapterSlug}`,
      projectTitle: project.title, volumeTitle: volume.title, chapterTitle: chapter.title,
      before: index < 0 ? "" : (index > 70 ? "…" : "") + text.slice(Math.max(0, index - 70), index),
      match: found ? found[0] : "",
      after: index < 0 ? text.slice(0, 140) + "…" : text.slice(index + found![0].length, index + found![0].length + 90) + "…",
      count: (text.match(global) ?? []).length,
      order: [project.title, volume.sortOrder ?? 0, chapter.sortOrder ?? 0]
    });
  }
  hits.sort((a, b) => a.order[0].localeCompare(b.order[0]) || a.order[1] - b.order[1] || a.order[2] - b.order[2]);
  return { hits: hits.slice(0, MAX_RESULTS).map(({ order, ...hit }) => hit), more: hits.length > MAX_RESULTS };
}
