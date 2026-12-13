import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { validSlug } from "@/lib/api-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// A story's cover image (collection "covers": { projectId, contentType, data, updatedAt }).
// The URL carries ?v=<coverVersion>, so a cover can be cached for a long time and a new upload gets a new URL.
export async function GET(_request: NextRequest, { params }: { params: { slug: string } }) {
  if (!validSlug(params.slug)) return new NextResponse(null, { status: 404 });
  try {
    const db = await getDatabase();
    const project = await db.collection<any>("projects").findOne({ slug: params.slug, disabled: { $ne: true } }, { projection: { _id: 1 } });
    const cover = project && await db.collection<any>("covers").findOne({ projectId: project._id });
    if (!cover) return new NextResponse(null, { status: 404 });
    const bytes = Buffer.from(cover.data.buffer ?? cover.data);
    return new NextResponse(bytes, { headers: { "Content-Type": cover.contentType, "Cache-Control": "public, max-age=31536000, immutable" } });
  } catch {
    return new NextResponse(null, { status: 503 });
  }
}
