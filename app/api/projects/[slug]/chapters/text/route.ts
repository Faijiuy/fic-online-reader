import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDatabase } from "@/lib/mongodb";
import { getVolume } from "@/lib/content-store";
import { slugOrThrow, uploadAccessDenied } from "@/lib/api-guard";
import { listVersions, saveVersions } from "@/lib/chapter-versions";
import { normalizeThaiText } from "@/lib/docx-chapters";
import { countWords } from "@/lib/word-count";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_MARKDOWN = 1_000_000;

async function findChapter(slug: string, volumeValue: unknown, chapterValue: unknown) {
  const db = await getDatabase();
  const project = await db.collection<any>("projects").findOne({ slug: slugOrThrow(slug, "Project slug") });
  if (!project) throw Object.assign(new Error("Project not found."), { status: 404 });
  const volume = await getVolume(db, project._id, slugOrThrow(volumeValue, "Volume slug"));
  if (!volume) throw Object.assign(new Error("Volume not found."), { status: 404 });
  const chapter = await db.collection<any>("chapters").findOne({ volumeId: volume._id, chapterSlug: slugOrThrow(chapterValue, "Chapter slug") });
  if (!chapter) throw Object.assign(new Error("Chapter not found."), { status: 404 });
  return { db, chapter };
}
const fail = (error: unknown) => NextResponse.json({ error: error instanceof Error ? error.message : "Request failed." }, { status: (error as { status?: number })?.status ?? 400 });

// GET ?volume=&chapter= → the chapter's text and its saved versions.
export async function GET(request: NextRequest, { params }: { params: { slug: string } }) {
  const denied = uploadAccessDenied(request);
  if (denied) return denied;
  try {
    const search = request.nextUrl.searchParams;
    const { db, chapter } = await findChapter(params.slug, search.get("volume"), search.get("chapter"));
    const versionId = search.get("version");
    if (versionId) {
      // One saved version's text (for preview before restoring).
      if (!ObjectId.isValid(versionId)) throw new Error("Version is invalid.");
      const version = await db.collection<any>("chapter_versions").findOne({ _id: new ObjectId(versionId), chapterId: chapter._id });
      if (!version) throw Object.assign(new Error("Version not found."), { status: 404 });
      return NextResponse.json({ title: version.title, markdown: version.markdown });
    }
    return NextResponse.json({ title: chapter.title, markdown: chapter.markdown ?? "", updatedAt: chapter.updatedAt, versions: await listVersions(db, chapter._id) });
  } catch (error) { return fail(error); }
}

// PUT { volumeSlug, chapterSlug, markdown } → save edited text (the previous text is kept as a version).
// POST { volumeSlug, chapterSlug, restoreVersionId } → bring back a saved version (the current text is kept too).
export async function PUT(request: NextRequest, { params }: { params: { slug: string } }) {
  const denied = uploadAccessDenied(request);
  if (denied) return denied;
  try {
    const body = await request.json();
    const { db, chapter } = await findChapter(params.slug, body.volumeSlug, body.chapterSlug);
    if (typeof body.markdown !== "string" || !body.markdown.trim() || body.markdown.length > MAX_MARKDOWN) throw new Error("The chapter text is empty or too long (1 MB at most).");
    const markdown = normalizeThaiText(body.markdown);
    if (markdown === chapter.markdown) return NextResponse.json({ message: "No changes to save." });
    await saveVersions(db, [chapter], "edited");
    await db.collection<any>("chapters").updateOne({ _id: chapter._id }, { $set: { markdown, wordCount: countWords(markdown), updatedAt: new Date() } });
    return NextResponse.json({ message: `“${chapter.title}” saved. The previous text is kept in its version history.`, versions: await listVersions(db, chapter._id) });
  } catch (error) { return fail(error); }
}

export async function POST(request: NextRequest, { params }: { params: { slug: string } }) {
  const denied = uploadAccessDenied(request);
  if (denied) return denied;
  try {
    const body = await request.json();
    const { db, chapter } = await findChapter(params.slug, body.volumeSlug, body.chapterSlug);
    if (typeof body.restoreVersionId !== "string" || !ObjectId.isValid(body.restoreVersionId)) throw new Error("Version is invalid.");
    const version = await db.collection<any>("chapter_versions").findOne({ _id: new ObjectId(body.restoreVersionId), chapterId: chapter._id });
    if (!version) throw Object.assign(new Error("Version not found."), { status: 404 });
    await saveVersions(db, [chapter], "before restore");
    await db.collection<any>("chapters").updateOne({ _id: chapter._id }, { $set: { title: version.title || chapter.title, markdown: version.markdown, wordCount: countWords(version.markdown), updatedAt: new Date() } });
    return NextResponse.json({ message: "Earlier version restored. The text it replaced is kept in the history.", markdown: version.markdown, title: version.title || chapter.title, versions: await listVersions(db, chapter._id) });
  } catch (error) { return fail(error); }
}

// DELETE { volumeSlug, chapterSlug, versionIds: string[] } or { …, all: true } → removes saved versions of this chapter
// from the database for good. The chapter's current text is not touched.
export async function DELETE(request: NextRequest, { params }: { params: { slug: string } }) {
  const denied = uploadAccessDenied(request);
  if (denied) return denied;
  try {
    const body = await request.json();
    const { db, chapter } = await findChapter(params.slug, body.volumeSlug, body.chapterSlug);
    let filter: Record<string, unknown>;
    if (body.all === true) filter = { chapterId: chapter._id };
    else {
      const ids = Array.isArray(body.versionIds) ? body.versionIds : [];
      if (!ids.length || ids.length > 100 || !ids.every((id: unknown) => typeof id === "string" && ObjectId.isValid(id))) throw new Error("Choose the versions to delete.");
      // chapterId in the filter: only this chapter's versions can be deleted through this chapter.
      filter = { chapterId: chapter._id, _id: { $in: ids.map((id: string) => new ObjectId(id)) } };
    }
    const { deletedCount } = await db.collection<any>("chapter_versions").deleteMany(filter);
    return NextResponse.json({ message: deletedCount === 1 ? "Version deleted." : `${deletedCount} versions deleted.`, deleted: deletedCount, versions: await listVersions(db, chapter._id) });
  } catch (error) { return fail(error); }
}
