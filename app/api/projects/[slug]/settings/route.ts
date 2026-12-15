import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { getVolume } from "@/lib/content-store";
import { normalizeProjectStatus } from "@/lib/project-status";
import { normalizeThaiText } from "@/lib/docx-chapters";
import { parseCharacterLines } from "@/lib/glossary";
import { isLanguage } from "@/lib/linked-project";
import { optionalText } from "@/lib/api-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function slugIsValid(value: string) {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && value.length <= 70;
}

function requiredText(value: unknown, label: string, max: number) {
  if (typeof value !== "string" || !value.trim() || value.length > max) throw new Error(`Please provide a valid ${label}.`);
  return value.trim();
}

function optionalHttpUrl(value: unknown) {
  if (typeof value !== "string" || !value.trim()) return "";
  if (value.trim().length > 2048) throw new Error("The original work link is too long.");
  let url: URL;
  try { url = new URL(value.trim()); } catch { throw new Error("Enter a valid link to the original work."); }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("The original work link must start with http:// or https://.");
  return url.toString();
}

export async function PATCH(request: NextRequest, { params }: { params: { slug: string } }) {
  const secret = process.env.UPLOAD_SECRET;
  const supplied = request.headers.get("x-upload-secret");
  if (!secret || !supplied || supplied.length !== secret.length || !Buffer.from(supplied).equals(Buffer.from(secret))) {
    return NextResponse.json({ error: "Upload access denied. Check the upload key configured for this site." }, { status: 401 });
  }

  try {
    const projectSlug = params.slug;
    if (!slugIsValid(projectSlug)) return NextResponse.json({ error: "Invalid project slug." }, { status: 400 });
    const body = await request.json();
    const db = await getDatabase();
    const projects = db.collection<any>("projects");
    const volumes = db.collection<any>("volumes");
    const chapters = db.collection<any>("chapters");
    const project = await projects.findOne({ slug: projectSlug });
    if (!project) return NextResponse.json({ error: "Project not found." }, { status: 404 });

    const title = requiredText(body.title, "project title", 180);
    const description = optionalText(body.description, "project description", 2000); // may be empty
    const universe = typeof body.universe === "string" && body.universe.trim() ? body.universe.split(",").map((part: string) => part.trim()).filter(Boolean).slice(0, 10) : [];
    const status = normalizeProjectStatus(body.status);
    const creditOriginalWork = body.creditOriginalWork === "on" || body.creditOriginalWork === "true";
    const originalWorkAuthor = creditOriginalWork ? requiredText(body.originalWorkAuthor, "original work author", 180) : "";
    const originalWorkLink = originalWorkAuthor ? optionalHttpUrl(body.originalWorkLink) : "";
    const originalWorkThroughChapter = originalWorkAuthor && typeof body.originalWorkThroughChapter === "string" ? body.originalWorkThroughChapter.trim().slice(0, 180) : "";

    // Character names (one per line or comma-separated): the reader never breaks a line inside them.
    // Lines are "Name — note" (shown when the name is tapped in the reader) or comma-separated names.
    const characters = typeof body.characterNames === "string" ? parseCharacterLines(normalizeThaiText(body.characterNames)) : null;
    const characterNames = characters ? characters.map(entry => entry.name) : null;
    const characterNotes = characters ? characters.filter(entry => entry.note) : null;
    const aiGenerated = body.aiGenerated === "on" || body.aiGenerated === "true" || body.aiGenerated === true;

    project.title = title;
    project.description = description;
    project.universe = universe;
    if (status === "Disabled") project.disabled = true;
    else { project.status = status; project.disabled = false; }
    if (aiGenerated) project.aiGenerated = true;
    else delete project.aiGenerated;
    if (originalWorkAuthor) project.originalWorkAuthor = originalWorkAuthor;
    else delete project.originalWorkAuthor;
    if (originalWorkLink) project.originalWorkLink = originalWorkLink;
    else delete project.originalWorkLink;
    if (originalWorkThroughChapter) project.originalWorkThroughChapter = originalWorkThroughChapter;
    else delete project.originalWorkThroughChapter;
    if (characterNames !== null) { if (characterNames.length) project.characterNames = characterNames; else delete project.characterNames; }
    // Language of this project, and the same story in another language (linked both ways; "" unlinks).
    if (typeof body.language === "string") { if (isLanguage(body.language)) project.language = body.language; else delete project.language; }
    if (typeof body.linkedSlug === "string") {
      const linkedSlug = body.linkedSlug.trim();
      if (linkedSlug && (!slugIsValid(linkedSlug) || linkedSlug === projectSlug)) throw new Error("Choose a different project as the other language.");
      const target = linkedSlug ? await projects.findOne({ slug: linkedSlug }) : null;
      if (linkedSlug && !target) throw new Error("The linked project was not found.");
      if (project.linkedSlug && project.linkedSlug !== linkedSlug) await projects.updateOne({ slug: project.linkedSlug, linkedSlug: projectSlug }, { $unset: { linkedSlug: "" } });
      if (target) {
        // The other project leaves any previous link of its own.
        if (target.linkedSlug && target.linkedSlug !== projectSlug) await projects.updateOne({ slug: target.linkedSlug, linkedSlug: linkedSlug }, { $unset: { linkedSlug: "" } });
        await projects.updateOne({ _id: target._id }, { $set: { linkedSlug: projectSlug } });
        project.linkedSlug = linkedSlug;
      } else delete project.linkedSlug;
    }
    // Cover image: a resized JPEG/PNG/WebP data URL from the form, or "remove".
    if (body.coverImage === "remove") {
      await db.collection<any>("covers").deleteOne({ projectId: project._id });
      delete project.coverVersion;
    } else if (typeof body.coverImage === "string" && body.coverImage) {
      const match = body.coverImage.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/);
      if (!match) throw new Error("The cover must be a JPEG, PNG or WebP image.");
      const data = Buffer.from(match[2], "base64");
      if (data.length > 1_500_000) throw new Error("The cover image is too large (1.5 MB at most).");
      await db.collection<any>("covers").updateOne({ projectId: project._id }, { $set: { projectId: project._id, contentType: match[1], data, updatedAt: new Date() } }, { upsert: true });
      project.coverVersion = Date.now();
    }
    if (characterNotes !== null) { if (characterNotes.length) project.characterNotes = characterNotes; else delete project.characterNotes; }

    let volumeMessage = "";
    if (typeof body.volumeSlug === "string" && body.volumeSlug.trim()) {
      const volumeSlug = body.volumeSlug.trim();
      if (!slugIsValid(volumeSlug)) throw new Error("Volume slug must use lowercase letters, numbers, and hyphens only.");
      const volume = await getVolume(db, project._id, volumeSlug);
      if (!volume) throw new Error("Selected volume was not found.");
      const volumeTitle = requiredText(body.volumeTitle, "volume title", 180);
      const volumeDescription = typeof body.volumeDescription === "string" ? body.volumeDescription.trim().slice(0, 2000) : "";
      await volumes.updateOne({ _id: volume._id }, { $set: { title: volumeTitle, description: volumeDescription, updatedAt: new Date() } });
      volumeMessage = ` Volume “${volume.title}” updated.`;
    }

    let chapterMessage = "";
    if (typeof body.chapterSlug === "string" && body.chapterSlug.trim()) {
      const chapterVolumeSlug = typeof body.chapterVolumeSlug === "string" ? body.chapterVolumeSlug.trim() : "";
      const chapterSlug = body.chapterSlug.trim();
      if (!slugIsValid(chapterVolumeSlug)) throw new Error("Chapter volume slug must use lowercase letters, numbers, and hyphens only.");
      if (!slugIsValid(chapterSlug)) throw new Error("Chapter slug must use lowercase letters, numbers, and hyphens only.");
      const chapterTitle = requiredText(body.chapterTitle, "chapter title", 240);
      const chapterVolume = await getVolume(db, project._id, chapterVolumeSlug);
      if (!chapterVolume) return NextResponse.json({ error: "Selected chapter volume was not found." }, { status: 404 });
      const result = await chapters.updateOne({ volumeId: chapterVolume._id, chapterSlug }, { $set: { title: chapterTitle, updatedAt: new Date() } });
      if (!result.matchedCount) return NextResponse.json({ error: "Selected chapter was not found." }, { status: 404 });
      chapterMessage = " Chapter title updated.";
    }

    project.updatedAt = new Date();
    await projects.replaceOne({ slug: projectSlug }, project);
    return NextResponse.json({ message: "Project settings saved." + volumeMessage + chapterMessage });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not save project settings." }, { status: 400 });
  }
}
