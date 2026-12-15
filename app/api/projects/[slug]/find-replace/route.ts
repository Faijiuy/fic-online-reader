import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { slugOrThrow, uploadAccessDenied } from "@/lib/api-guard";
import { findInText, replaceInText } from "@/lib/text-find";
import { saveVersions } from "@/lib/chapter-versions";
import { normalizeThaiText } from "@/lib/docx-chapters";
import { countWords } from "@/lib/word-count";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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
    const skipped = { insideWord: 0, splitsLetter: 0 };
    const matches = chapters.map(chapter => {
      const text: string = chapter.markdown;
      const found = findInText(text, find, options);
      skipped.insideWord += found.skipped.insideWord; skipped.splitsLetter += found.skipped.splitsLetter;
      const first = found.matches[0]?.index ?? -1;
      return { chapter, found: found.matches, count: found.matches.length, sample: first < 0 ? "" : (first > 50 ? "…" : "") + text.slice(Math.max(0, first - 50), first + find.length + 50).replace(/\s+/g, " ") + "…" };
    }).filter(match => match.count > 0);
    const total = matches.reduce((sum, match) => sum + match.count, 0);
    const volumeSlug = new Map(volumes.map(volume => [String(volume._id), volume.slug as string]));
    // volumeSlug / chapterSlug: the preview can open the chapter in Edit text at the matches.
    const summary = matches.map(({ chapter, count, sample }) => ({ chapterTitle: chapter.title, volumeTitle: volumeTitle.get(String(chapter.volumeId)), volumeSlug: volumeSlug.get(String(chapter.volumeId)), chapterSlug: chapter.chapterSlug, count, sample }));
    if (body.apply !== true) return NextResponse.json({ total, chapters: summary, skipped });
    if (!matches.length) return NextResponse.json({ message: "Nothing to replace.", total: 0, chapters: [] });
    await saveVersions(db, matches.map(match => match.chapter), "find & replace");
    const now = new Date();
    await db.collection<any>("chapters").bulkWrite(matches.map(({ chapter, found }) => {
      const markdown = replaceInText(chapter.markdown as string, found, replace);
      return { updateOne: { filter: { _id: chapter._id }, update: { $set: { markdown, wordCount: countWords(markdown), updatedAt: now } } } };
    }));
    return NextResponse.json({ message: `Replaced ${total} ${total === 1 ? "match" : "matches"} in ${matches.length} ${matches.length === 1 ? "chapter" : "chapters"}. Each chapter’s previous text is kept in its version history.`, total, chapters: summary });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Find & replace failed." }, { status: 400 });
  }
}
