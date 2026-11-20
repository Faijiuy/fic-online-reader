import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Dedicated, key-less endpoint for the "Mark as complete" button.
// It can do exactly one thing: set status to "Completed" on an enabled project.
// Any other status change still goes through the keyed /status and /settings routes.
export async function POST(_request: NextRequest, { params }: { params: { slug: string } }) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(params.slug) || params.slug.length > 70) {
    return NextResponse.json({ error: "Invalid project slug." }, { status: 400 });
  }
  try {
    const result = await (await getDatabase()).collection("projects").updateOne(
      { slug: params.slug, disabled: { $ne: true } },
      { $set: { status: "Completed", updatedAt: new Date() } }
    );
    if (!result.matchedCount) return NextResponse.json({ error: "Project not found or is disabled." }, { status: 404 });
    return NextResponse.json({ message: "Project marked as completed." });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not mark project as completed." }, { status: 500 });
  }
}
