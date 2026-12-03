import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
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
    if (body.direction !== -1 && body.direction !== 1) throw new Error("Invalid volume move direction.");
    const db = await getDatabase();
    const volumes = db.collection<any>("volumes");
    const project = await db.collection<any>("projects").findOne({ slug: projectSlug });
    if (!project) return NextResponse.json({ error: "Project not found." }, { status: 404 });
    // Includes hidden volumes so their position is kept when they are shown again.
    const ordered = await volumes.find({ projectId: project._id }).sort({ sortOrder: 1, _id: 1 }).toArray();
    const index = ordered.findIndex((item: any) => item.slug === volumeSlug);
    if (index < 0) return NextResponse.json({ error: "Volume not found." }, { status: 404 });
    const targetIndex = index + body.direction;
    if (targetIndex < 0 || targetIndex >= ordered.length) return NextResponse.json({ error: "Volume is already at that end of the list." }, { status: 400 });
    [ordered[index], ordered[targetIndex]] = [ordered[targetIndex], ordered[index]];
    await volumes.bulkWrite(ordered.map((item: any, order: number) => ({
      updateOne: { filter: { _id: item._id }, update: { $set: { sortOrder: order + 1, updatedAt: new Date() } } }
    })));
    return NextResponse.json({ message: "Volume order saved." });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not change volume order." }, { status: 400 });
  }
}
