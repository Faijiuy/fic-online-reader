import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { getVolume } from "@/lib/content-store";
import { requiredText, slugOrThrow, uploadAccessDenied } from "@/lib/api-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(request: NextRequest) {
  const denied = uploadAccessDenied(request);
  if (denied) return denied;
  try {
    const body = await request.json();
    const db = await getDatabase();
    const projects = db.collection<any>("projects");
    const volumes = db.collection<any>("volumes");
    const chapters = db.collection<any>("chapters");
    let targets = body.targets;
    if (typeof targets === "string") {
      try { targets = JSON.parse(targets); } catch { throw new Error("Invalid visibility selection."); }
    }
    if (!Array.isArray(targets) || targets.length < 1 || targets.length > 100) return NextResponse.json({ error: "Select between 1 and 100 items." }, { status: 400 });
    if (typeof body.disabled !== "boolean" && body.disabled !== "true" && body.disabled !== "false") throw new Error("Choose whether to hide or show the selected content.");
    const disabled = body.disabled === true || body.disabled === "true";
    const selected: any[] = [];
    for (const raw of targets) {
      if (!raw || typeof raw !== "object") throw new Error("Invalid visibility target.");
      const kind = requiredText(raw.kind, "visibility target", 20);
      if (!["project", "volume", "chapter"].includes(kind)) throw new Error("Choose a valid visibility target.");
      const projectSlug = slugOrThrow(raw.projectSlug, "Project slug");
      const project = await projects.findOne({ slug: projectSlug });
      if (!project) throw new Error("Project not found.");
      if (kind === "project") { selected.push({ kind, project }); continue; }
      const volume = await getVolume(db, project._id, slugOrThrow(raw.volumeSlug, "Volume slug"));
      if (!volume) throw new Error("Volume not found.");
      if (kind === "volume") { selected.push({ kind, volume }); continue; }
      const chapter = await chapters.findOne({ volumeId: volume._id, chapterSlug: slugOrThrow(raw.chapterSlug, "Chapter slug") });
      if (!chapter) throw new Error("Chapter not found.");
      selected.push({ kind, chapter });
    }
    const now = new Date();
    for (const target of selected) {
      if (target.kind === "project") await projects.updateOne({ _id: target.project._id }, { $set: { disabled, updatedAt: now } });
      else if (target.kind === "volume") await volumes.updateOne({ _id: target.volume._id }, { $set: { disabled, updatedAt: now } });
      else await chapters.updateOne({ _id: target.chapter._id }, { $set: { disabled, updatedAt: now } });
    }
    return NextResponse.json({ message: `${disabled ? "Disabled" : "Enabled"} ${selected.length} selected item(s).`, updatedCount: selected.length });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not update visibility." }, { status: 400 });
  }
}
