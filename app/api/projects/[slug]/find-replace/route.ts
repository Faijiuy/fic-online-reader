import { createHash } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDatabase } from "@/lib/mongodb";
import { slugOrThrow, uploadAccessDenied } from "@/lib/api-guard";
import { findInText, replaceInText } from "@/lib/text-find";
import { saveVersions } from "@/lib/chapter-versions";
import { normalizeThaiText } from "@/lib/docx-chapters";
import { countWords } from "@/lib/word-count";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CONTEXT = 45; // characters of text shown on each side of a match in the preview
// Identifies a chapter's exact text, so a selection made in the preview is only applied to the same text.
const stampOf = (text: string) => createHash("sha1").update(text).digest("hex").slice(0, 16);
async function paragraphAround(slug: string, request: { chapterId?: unknown; index?: unknown; length?: unknown }) {
  if (typeof request.chapterId !== "string" || !ObjectId.isValid(request.chapterId) || !Number.isInteger(request.index) || !Number.isInteger(request.length)) throw new Error("Match is invalid.");
  const db = await getDatabase();
  const project = await db.collection<any>("projects").findOne({ slug: slugOrThrow(slug, "Project slug") }, { projection: { _id: 1 } });
  if (!project) throw new Error("Project not found.");
  const volumeIds = (await db.collection<any>("volumes").find({ projectId: project._id }, { projection: { _id: 1 } }).toArray()).map(volume => volume._id);
  const chapter = await db.collection<any>("chapters").findOne({ _id: new ObjectId(request.chapterId), volumeId: { $in: volumeIds } }, { projection: { markdown: 1 } });
  if (!chapter) throw new Error("Chapter not found.");
  const text: string = chapter.markdown;
  const index = request.index as number, end = index + (request.length as number);
  if (index < 0 || end > text.length) throw new Error("The chapter changed since the preview. Find matches again.");
  // A paragraph is the text between blank lines; very long ones are cut to about 1,200 characters around the match.
  let start = text.lastIndexOf("\n\n", index); start = start < 0 ? 0 : start + 2;
  let stop = text.indexOf("\n\n", end); if (stop < 0) stop = text.length;
  const from = Math.max(start, index - 600), to = Math.min(stop, end + 600);
  return { before: (from > start ? "…" : "") + text.slice(from, index), text: text.slice(index, end), after: text.slice(end, to) + (to < stop ? "…" : "") };
}
const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * POST { find, replace, matchCase?, apply? } — find text in every chapter of a story.
 * Without `apply`: a preview (chapters, match counts, a sample). With `apply: true`: replaces it everywhere and keeps
 * each changed chapter's previous text in its version history. Chapter text only; titles are left alone.
 */
export async function POST(request: NextRequest, { params }: { params: { slug: string } }) {
  const denied = uploadAccessDenied(request);
  if (denied) return denied;
  try {
    const body = await request.json();
    // { paragraph: { chapterId, index, length } } → the whole paragraph around one match (expanded in the preview).
    if (body.paragraph && typeof body.paragraph === "object") return NextResponse.json(await paragraphAround(params.slug, body.paragraph));
    const find = typeof body.find === "string" ? normalizeThaiText(body.find) : "";
    const replace = typeof body.replace === "string" ? normalizeThaiText(body.replace) : "";
    if (!find.trim() || find.length > 200 || replace.length > 200) throw new Error("Enter the text to find (up to 200 characters).");
    const db = await getDatabase();
    const project = await db.collection<any>("projects").findOne({ slug: slugOrThrow(params.slug, "Project slug") });
    if (!project) return NextResponse.json({ error: "Project not found." }, { status: 404 });
    const volumes = await db.collection<any>("volumes").find({ projectId: project._id }, { projection: { title: 1, slug: 1, sortOrder: 1 } }).sort({ sortOrder: 1, _id: 1 }).toArray();
    // wholeWord (default on): Thai words found with the Thai word dictionary, so "เขา" does not match inside "ภูเขา"
    // (see lib/text-find.ts). A match that would split a letter from its tone mark / vowel is never replaced.
    const options = { matchCase: body.matchCase === true, wholeWord: body.wholeWord !== false };
    const chapters = await db.collection<any>("chapters").find({ volumeId: { $in: volumes.map(volume => volume._id) }, markdown: { $regex: new RegExp(escapeRegExp(find), body.matchCase === true ? "" : "i") } }).toArray();
    const order = new Map(volumes.map((volume, index) => [String(volume._id), index]));
    chapters.sort((a, b) => (order.get(String(a.volumeId))! - order.get(String(b.volumeId))!) || (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
    const volumeTitle = new Map(volumes.map(volume => [String(volume._id), volume.title]));
    const volumeSlug = new Map(volumes.map(volume => [String(volume._id), volume.slug as string]));
    const skipped = { insideWord: 0, splitsLetter: 0 };
    const found = chapters.map(chapter => {
      const result = findInText(chapter.markdown as string, find, options);
      skipped.insideWord += result.skipped.insideWord; skipped.splitsLetter += result.skipped.splitsLetter;
      return { chapter, matches: result.matches };
    }).filter(entry => entry.matches.length > 0);
    const total = found.reduce((sum, entry) => sum + entry.matches.length, 0);

    // Preview: every match with the text around it, so each one can be ticked or left out. `stamp` identifies the
    // chapter's text at this moment; applying refuses a chapter whose text has changed since.
    if (body.apply !== true) {
      const context = (text: string, from: number, to: number) => text.slice(from, to).replace(/\s+/g, " ");
      const result = found.map(({ chapter, matches }) => {
        const text: string = chapter.markdown;
        return {
          chapterId: String(chapter._id), stamp: stampOf(text),
          chapterTitle: chapter.title, volumeTitle: volumeTitle.get(String(chapter.volumeId)), volumeSlug: volumeSlug.get(String(chapter.volumeId)), chapterSlug: chapter.chapterSlug,
          count: matches.length,
          matches: matches.map(match => ({
            index: match.index,
            before: (match.index > CONTEXT ? "…" : "") + context(text, Math.max(0, match.index - CONTEXT), match.index),
            text: text.slice(match.index, match.index + match.length),
            after: context(text, match.index + match.length, match.index + match.length + CONTEXT) + (match.index + match.length + CONTEXT < text.length ? "…" : "")
          }))
        };
      });
      return NextResponse.json({ total, chapters: result, skipped });
    }

    // Apply: { selections: [{ chapterId, stamp, indexes }] } replaces only the chosen matches.
    const selections: { chapterId: string; stamp: string; indexes: number[] }[] = Array.isArray(body.selections) ? body.selections : [];
    const chosen = new Map(selections.filter(item => item && typeof item.chapterId === "string" && Array.isArray(item.indexes)).map(item => [item.chapterId, item]));
    const changedSince: string[] = [];
    const updates: { chapter: any; markdown: string; count: number }[] = [];
    for (const { chapter, matches } of found) {
      const selection = chosen.get(String(chapter._id));
      if (!selection || !selection.indexes.length) continue;
      if (selection.stamp !== stampOf(chapter.markdown)) { changedSince.push(chapter.title); continue; }
      const wanted = new Set(selection.indexes);
      const accepted = matches.filter(match => wanted.has(match.index));
      if (accepted.length) updates.push({ chapter, markdown: replaceInText(chapter.markdown as string, accepted, replace), count: accepted.length });
    }
    if (!updates.length) return NextResponse.json({ message: changedSince.length ? "Nothing replaced: the chapters changed since the preview. Find matches again." : "Nothing to replace.", total: 0, changedSince });
    await saveVersions(db, updates.map(update => update.chapter), "find & replace");
    const now = new Date();
    await db.collection<any>("chapters").bulkWrite(updates.map(({ chapter, markdown }) => ({ updateOne: { filter: { _id: chapter._id }, update: { $set: { markdown, wordCount: countWords(markdown), updatedAt: now } } } })));
    const replaced = updates.reduce((sum, update) => sum + update.count, 0);
    const note = changedSince.length ? ` ${changedSince.length} ${changedSince.length === 1 ? "chapter was" : "chapters were"} skipped because ${changedSince.length === 1 ? "it" : "they"} changed since the preview: ${changedSince.slice(0, 3).join(", ")}${changedSince.length > 3 ? "…" : ""}.` : "";
    return NextResponse.json({ message: `Replaced ${replaced} ${replaced === 1 ? "match" : "matches"} in ${updates.length} ${updates.length === 1 ? "chapter" : "chapters"}. Each chapter’s previous text is kept in its version history.${note}`, total: replaced, changedSince });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Find & replace failed." }, { status: 400 });
  }
}
