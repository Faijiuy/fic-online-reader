import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { slugOrThrow, uploadAccessDenied } from "@/lib/api-guard";
import { applyReorder, ReorderError } from "@/lib/reorder";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Body: { order: string[] } with every volume slug in the new order (drag and drop),
// or { volumeSlug, direction: -1 | 1 } to move one volume by one place.
export async function PATCH(request: NextRequest, { params }: { params: { slug: string } }) {
  const denied = uploadAccessDenied(request);
  if (denied) return denied;
  try {
    const body = await request.json();
    const projectSlug = slugOrThrow(params.slug, "Project slug");
    const db = await getDatabase();
    const volumes = db.collection<any>("volumes");
    const project = await db.collection<any>("projects").findOne({ slug: projectSlug });
    if (!project) return NextResponse.json({ error: "Project not found." }, { status: 404 });
    // Includes hidden volumes so their position is kept when they are shown again.
    const current = await volumes.find({ projectId: project._id }).sort({ sortOrder: 1, _id: 1 }).toArray();
    const ordered = applyReorder(current, (item: any) => item.slug, { order: body.order, slug: body.volumeSlug, direction: body.direction }, "Volume");
    await volumes.bulkWrite(ordered.map((item: any, order: number) => ({
      updateOne: { filter: { _id: item._id }, update: { $set: { sortOrder: order + 1, updatedAt: new Date() } } }
    })));
    return NextResponse.json({ message: "Volume order saved." });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not change volume order." }, { status: error instanceof ReorderError ? error.status : 400 });
  }
}
