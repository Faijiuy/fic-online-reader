import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { getVolume } from "@/lib/content-store";
import { requiredText, slugOrThrow, uploadAccessDenied } from "@/lib/api-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Bulk delete of projects, volumes and chapters. Body: { targets: [...] }
export async function DELETE(request: NextRequest) {
  const denied = uploadAccessDenied(request);
  if (denied) return denied;
  try {
    const body = await request.json();
    const db = await getDatabase();
    const projects = db.collection<any>("projects");
    const volumes = db.collection<any>("volumes");
    const chapters = db.collection<any>("chapters");
    const targets = body.targets;
    if (!Array.isArray(targets) || targets.length < 1 || targets.length > 100) return NextResponse.json({ error: "Select between 1 and 100 items to delete." }, { status: 400 });
    const selected: any[] = [];
    for (const raw of targets) {
      if (!raw || typeof raw !== "object") throw new Error("Invalid deletion target.");
      const kind = requiredText(raw.kind, "delete target", 20);
      if (!["project", "volume", "chapter"].includes(kind)) throw new Error("Choose a valid delete target.");
      const projectSlug = slugOrThrow(raw.projectSlug, "Project slug");
      const project = await projects.findOne({ slug: projectSlug });
      if (!project) throw new Error("Project not found.");
      const confirmTitle = requiredText(raw.confirmTitle, "confirmation title", kind === "chapter" ? 240 : 180);
      if (kind === "project") {
        if (confirmTitle !== project.title) throw new Error("Confirmation text does not match the project title.");
        selected.push({ kind, projectSlug });
        continue;
      }
      const volumeSlug = slugOrThrow(raw.volumeSlug, "Volume slug");
      const volume = await getVolume(db, project._id, volumeSlug);
      if (!volume) throw new Error("Volume not found.");
      if (kind === "volume") {
        if (confirmTitle !== volume.title) throw new Error("Confirmation text does not match the volume title.");
        selected.push({ kind, projectSlug, volumeSlug });
        continue;
      }
      const chapter = await chapters.findOne({ volumeId: volume._id, chapterSlug: slugOrThrow(raw.chapterSlug, "Chapter slug") });
      if (!chapter || confirmTitle !== chapter.title) throw new Error("Chapter not found or confirmation text does not match.");
      selected.push({ kind, projectSlug, volumeSlug, chapterId: chapter._id });
    }
    for (const target of selected) {
      const project = await projects.findOne({ slug: target.projectSlug });
      if (!project) continue;
      if (target.kind === "project") {
        const projectVolumes = await volumes.find({ projectId: project._id }, { projection: { _id: 1 } }).toArray();
        await chapters.deleteMany({ volumeId: { $in: projectVolumes.map((volume: any) => volume._id) } });
        await volumes.deleteMany({ projectId: project._id });
        await projects.deleteOne({ slug: target.projectSlug });
      } else {
        const volume = await getVolume(db, project._id, target.volumeSlug);
        if (!volume) continue;
        if (target.kind === "volume") { await chapters.deleteMany({ volumeId: volume._id }); await volumes.deleteOne({ _id: volume._id }); }
        else await chapters.deleteOne({ _id: target.chapterId, volumeId: volume._id });
      }
    }
    return NextResponse.json({ message: "Successfully deleted " + selected.length + " selected item(s) from MongoDB.", deletedCount: selected.length });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not delete content." }, { status: 400 });
  }
}
