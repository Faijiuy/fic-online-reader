import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { getVolume } from "@/lib/content-store";
import { slugOrThrow, uploadAccessDenied } from "@/lib/api-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(request: NextRequest, { params }: { params: { slug: string } }) {
  const denied = uploadAccessDenied(request);
  if (denied) return denied;
  try {
    const body = await request.json();
    const projectSlug = slugOrThrow(params.slug, "Project slug");
    const volumeSlug = slugOrThrow(body.volumeSlug, "Volume slug");
    const chapterSlug = slugOrThrow(body.chapterSlug, "Chapter slug");
    if (body.direction !== -1 && body.direction !== 1) throw new Error("Invalid chapter move direction.");
    const db = await getDatabase();
    const chapters = db.collection<any>("chapters");
    const project = await db.collection<any>("projects").findOne({ slug: projectSlug });
    if (!project) return NextResponse.json({ error: "Project not found." }, { status: 404 });
    const volume = await getVolume(db, project._id, volumeSlug);
    if (!volume) return NextResponse.json({ error: "Volume not found." }, { status: 404 });
    const ordered = await chapters.find({ volumeId: volume._id }).sort({ sortOrder: 1, _id: 1 }).toArray();
    const index = ordered.findIndex((item: any) => item.chapterSlug === chapterSlug);
    if (index < 0) return NextResponse.json({ error: "Chapter not found." }, { status: 404 });
    const targetIndex = index + body.direction;
    if (targetIndex < 0 || targetIndex >= ordered.length) return NextResponse.json({ error: "Chapter is already at that end of the list." }, { status: 400 });
    [ordered[index], ordered[targetIndex]] = [ordered[targetIndex], ordered[index]];
    await chapters.bulkWrite(ordered.map((item: any, order: number) => ({
      updateOne: { filter: { _id: item._id }, update: { $set: { sortOrder: order + 1, updatedAt: new Date() } } }
    })));
    return NextResponse.json({ message: "Chapter order saved." });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not change chapter order." }, { status: 400 });
  }
}
