import type { Db } from "mongodb";
import { countWords } from "@/lib/word-count";

// Earlier versions of a chapter's text, saved before every change (replace on upload, edit, find & replace, restore).
// Collection chapter_versions: { chapterId, title, markdown, wordCount, reason, savedAt }.
export const MAX_VERSIONS = 20;
export type VersionReason = "replaced by upload" | "edited" | "find & replace" | "before restore";

export async function saveVersions(db: Db, chapters: { _id: unknown; title?: string; markdown?: string }[], reason: VersionReason) {
  const withText = chapters.filter(chapter => typeof chapter.markdown === "string");
  if (!withText.length) return;
  const versions = db.collection<any>("chapter_versions");
  const savedAt = new Date();
  await versions.insertMany(withText.map(chapter => ({ chapterId: chapter._id, title: chapter.title ?? "", markdown: chapter.markdown, wordCount: countWords(chapter.markdown!), reason, savedAt })));
  // Keep only the newest MAX_VERSIONS per chapter.
  for (const chapter of withText) {
    const old = await versions.find({ chapterId: chapter._id }, { projection: { _id: 1 } }).sort({ savedAt: -1, _id: -1 }).skip(MAX_VERSIONS).toArray();
    if (old.length) await versions.deleteMany({ _id: { $in: old.map(version => version._id) } });
  }
}

export async function listVersions(db: Db, chapterId: unknown) {
  const versions = await db.collection<any>("chapter_versions").find({ chapterId }, { projection: { markdown: 0 } }).sort({ savedAt: -1, _id: -1 }).toArray();
  return versions.map(version => ({ id: String(version._id), title: version.title, wordCount: version.wordCount ?? 0, reason: version.reason, savedAt: version.savedAt }));
}
