import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDatabase } from "@/lib/mongodb";
import { slugOrThrow, uploadAccessDenied } from "@/lib/api-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Manage → Versions: the saved versions (chapter_versions) of every chapter in one story, and deleting them in bulk.
const fail = (error: unknown) => NextResponse.json({ error: error instanceof Error ? error.message : "Request failed." }, { status: (error as { status?: number })?.status ?? 400 });

async function storyChapters(slug: string) {
  const db = await getDatabase();
  const project = await db.collection<any>("projects").findOne({ slug: slugOrThrow(slug, "Project slug") }, { projection: { _id: 1 } });
  if (!project) throw Object.assign(new Error("Project not found."), { status: 404 });
  const volumes = await db.collection<any>("volumes").find({ projectId: project._id }, { projection: { slug: 1, title: 1 } }).sort({ sortOrder: 1, _id: 1 }).toArray();
  const chapters = volumes.length ? await db.collection<any>("chapters").find({ volumeId: { $in: volumes.map(volume => volume._id) } }, { projection: { volumeId: 1, chapterSlug: 1, title: 1 } }).sort({ sortOrder: 1, _id: 1 }).toArray() : [];
  return { db, volumes, chapters };
}

// GET → [{ slug, title, chapters: [{ slug, title, versions: [{ id, reason, wordCount, savedAt }] }] }], only chapters that have versions.
export async function GET(request: NextRequest, { params }: { params: { slug: string } }) {
  const denied = uploadAccessDenied(request);
  if (denied) return denied;
  try {
    const { db, volumes, chapters } = await storyChapters(params.slug);
    const versions = chapters.length ? await db.collection<any>("chapter_versions")
      .find({ chapterId: { $in: chapters.map(chapter => chapter._id) } }, { projection: { markdown: 0 } }).sort({ savedAt: -1, _id: -1 }).toArray() : [];
    const byChapter = new Map<string, any[]>();
    for (const version of versions) {
      const key = String(version.chapterId);
      byChapter.set(key, [...(byChapter.get(key) ?? []), { id: String(version._id), reason: version.reason, wordCount: version.wordCount ?? 0, savedAt: version.savedAt }]);
    }
    const tree = volumes.map(volume => ({
      slug: volume.slug, title: volume.title,
      chapters: chapters.filter(chapter => String(chapter.volumeId) === String(volume._id) && byChapter.has(String(chapter._id)))
        .map(chapter => ({ slug: chapter.chapterSlug, title: chapter.title, versions: byChapter.get(String(chapter._id))! }))
    })).filter(volume => volume.chapters.length);
    return NextResponse.json({ volumes: tree, total: versions.length });
  } catch (error) { return fail(error); }
}

// DELETE { versionIds: string[] } → removes those versions from the database for good (only versions of this story's
// chapters). The chapters' current text is not touched.
export async function DELETE(request: NextRequest, { params }: { params: { slug: string } }) {
  const denied = uploadAccessDenied(request);
  if (denied) return denied;
  try {
    const body = await request.json();
    const ids = Array.isArray(body.versionIds) ? body.versionIds : [];
    if (!ids.length || ids.length > 5000 || !ids.every((id: unknown) => typeof id === "string" && ObjectId.isValid(id))) throw new Error("Choose the versions to delete.");
    const { db, chapters } = await storyChapters(params.slug);
    const { deletedCount } = await db.collection<any>("chapter_versions").deleteMany({ _id: { $in: ids.map((id: string) => new ObjectId(id)) }, chapterId: { $in: chapters.map(chapter => chapter._id) } });
    return NextResponse.json({ deleted: deletedCount, message: deletedCount === 1 ? "1 version deleted." : `${deletedCount} versions deleted.` });
  } catch (error) { return fail(error); }
}
