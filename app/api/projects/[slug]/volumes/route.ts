import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { requiredText, slugOrThrow, uploadAccessDenied } from "@/lib/api-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest, { params }: { params: { slug: string } }) {
  const denied = uploadAccessDenied(request);
  if (denied) return denied;
  try {
    const body = await request.json();
    const db = await getDatabase();
    const volumes = db.collection<any>("volumes");
    const projectSlug = slugOrThrow(params.slug, "Project slug");
    const slug = slugOrThrow(body.slug, "Volume slug");
    const title = requiredText(body.title, "volume title", 180);
    const project = await db.collection<any>("projects").findOne({ slug: projectSlug });
    if (!project) return NextResponse.json({ error: "Project not found." }, { status: 404 });
    if (await volumes.findOne({ projectId: project._id, slug })) return NextResponse.json({ error: "This volume already exists in the project." }, { status: 409 });
    const sortOrder = await volumes.countDocuments({ projectId: project._id }) + 1;
    await volumes.insertOne({ projectId: project._id, slug, title, description: "", sortOrder, createdAt: new Date(), updatedAt: new Date() });
    return NextResponse.json({ message: "Volume “" + title + "” added to " + project.title + "." }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not add volume." }, { status: 400 });
  }
}
