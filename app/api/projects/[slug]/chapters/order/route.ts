import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { getVolume } from "@/lib/content-store";
import { slugOrThrow, uploadAccessDenied } from "@/lib/api-guard";
import { applyReorder, ReorderError } from "@/lib/reorder";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Body: { volumeSlug, order: string[] } with every chapter slug of the volume in the new order (drag and drop),
// or { volumeSlug, chapterSlug, direction: -1 | 1 } to move one chapter by one place.
export async function PATCH(request: NextRequest, { params }: { params: { slug: string } }) {
  const denied = uploadAccessDenied(request);
  if (denied) return denied;
  try {
    const body = await request.json();
    const projectSlug = slugOrThrow(params.slug, "Project slug");
    const volumeSlug = slugOrThrow(body.volumeSlug, "Volume slug");
    const db = await getDatabase();
    const chapters = db.collection<any>("chapters");
    const project = await db.collection<any>("projects").findOne({ slug: projectSlug });
    if (!project) return NextResponse.json({ error: "Project not found." }, { status: 404 });
    const volume = await getVolume(db, project._id, volumeSlug);
    if (!volume) return NextResponse.json({ error: "Volume not found." }, { status: 404 });
    const current = await chapters.find({ volumeId: volume._id }, { projection: { chapterSlug: 1, sortOrder: 1 } }).sort({ sortOrder: 1, _id: 1 }).toArray();
    const ordered = applyReorder(current, (item: any) => item.chapterSlug, { order: body.order, slug: body.chapterSlug, direction: body.direction }, "Chapter");
    await chapters.bulkWrite(ordered.map((item: any, order: number) => ({
      updateOne: { filter: { _id: item._id }, update: { $set: { sortOrder: order + 1, updatedAt: new Date() } } }
    })));
    return NextResponse.json({ message: "Chapter order saved." });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not change chapter order." }, { status: error instanceof ReorderError ? error.status : 400 });
  }
}
