import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(request: NextRequest, { params }: { params: { slug: string } }) {
  const secret = process.env.UPLOAD_SECRET;
  const supplied = request.headers.get("x-upload-secret");
  if (!secret || !supplied || supplied.length !== secret.length || !Buffer.from(supplied).equals(Buffer.from(secret))) {
    return NextResponse.json({ error: "Upload access denied. Check the upload key configured for this site." }, { status: 401 });
  }

  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(params.slug) || params.slug.length > 70) {
    return NextResponse.json({ error: "Invalid project slug." }, { status: 400 });
  }
  try {
    const body = await request.json();
    if (body.status !== "Completed") return NextResponse.json({ error: "Choose a supported project status." }, { status: 400 });
    const result = await (await getDatabase()).collection("projects").updateOne(
      { slug: params.slug, disabled: { $ne: true } },
      { $set: { status: "Completed", updatedAt: new Date() } }
    );
    if (!result.matchedCount) return NextResponse.json({ error: "Project not found or is disabled." }, { status: 404 });
    return NextResponse.json({ message: "Project marked as completed." });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not update project status." }, { status: 500 });
  }
}
