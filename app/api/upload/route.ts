import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { countWords } from "@/lib/word-count";
import { saveVersions } from "@/lib/chapter-versions";
import { normalizeThaiText } from "@/lib/docx-chapters";
import { importDocx, sortVolumeChapters } from "@/lib/docx-import";
import { getProjectWithVolumes, getProjectsWithVolumes, getVolume } from "@/lib/content-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function validSlug(value: unknown): value is string {
  return typeof value === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && value.length <= 70;
}
function slugOrThrow(value: unknown, label: string) {
  if (!validSlug(value)) throw new Error(label + " must use lowercase letters, numbers, and hyphens only.");
  return value;
}
function requiredText(value: unknown, label: string, max = 3000): string {
  if (typeof value !== "string" || !value.trim() || value.length > max) throw new Error("Please provide a valid " + label + ".");
  return value.trim();
}
const wordCount = countWords;

export async function GET() {
  try {
    const db = await getDatabase();
    const projects = await getProjectsWithVolumes(db, true);
    return NextResponse.json({ projects }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not load projects.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const configuredSecret = process.env.UPLOAD_SECRET;
    const suppliedSecret = request.headers.get("x-upload-secret");
    if (!configuredSecret || !suppliedSecret || suppliedSecret.length !== configuredSecret.length ||
        !Buffer.from(suppliedSecret).equals(Buffer.from(configuredSecret))) {
      return NextResponse.json({ error: "Upload access denied. Check the upload key configured for this site." }, { status: 401 });
    }

    const body = await request.json();
    const action = requiredText(body.action, "action", 40);
    const db = await getDatabase();
    const projects = db.collection<any>("projects");
    const chapters = db.collection<any>("chapters");

    if (action === "upload-chapter") {
      const projectSlug = slugOrThrow(body.projectSlug, "Project slug");
      const volumeSlug = slugOrThrow(body.volumeSlug, "Volume slug");
      const slug = slugOrThrow(body.slug, "Chapter slug");
      const title = requiredText(body.title, "chapter title", 240);
      if (typeof body.markdown !== "string" || !body.markdown.trim() || body.markdown.length > 1_000_000) throw new Error("Please provide valid chapter Markdown.");
      const project = await projects.findOne({ slug: projectSlug });
      if (!project) return NextResponse.json({ error: "Project not found." }, { status: 404 });
      const volume = await getVolume(db, project._id, volumeSlug);
      if (!volume) return NextResponse.json({ error: "Volume not found. Create the volume first." }, { status: 404 });
      const markdown = normalizeThaiText(body.markdown as string);
      const count = wordCount(markdown);
      const existing = await chapters.findOne({ volumeId: volume._id, chapterSlug: slug }, { projection: { _id: 1, title: 1, markdown: 1 } });
      if (existing) {
        if (body.replaceExisting !== true && body.replaceExisting !== "true") return NextResponse.json({ error: "A chapter with this slug already exists in this volume. Tick “Replace chapters that already exist” to update it." }, { status: 409 });
        // Replace: new title and text; the slug, position, reading progress and bookmarks stay.
        await saveVersions(db, [existing], "replaced by upload");
        await chapters.updateOne({ _id: existing._id }, { $set: { title, markdown, wordCount: count, updatedAt: new Date() } });
        return NextResponse.json({ message: "Chapter “" + title + "” replaced with the new text.", wordCount: count });
      }
      const sortOrder = await chapters.countDocuments({ volumeId: volume._id }) + 1;
      await chapters.insertOne({ volumeId: volume._id, chapterSlug: slug, title, markdown, wordCount: count, sortOrder, published: true, tags: [], authorNotes: "", createdAt: new Date(), updatedAt: new Date() });
      await sortVolumeChapters(chapters, volume._id);
      return NextResponse.json({ message: "Chapter “" + title + "” uploaded and published.", wordCount: count });
    }

    // Local MCP publisher: validate and publish a 1–3 chapter Markdown batch.
    if (action === "upload-chapter-batch") {
      const projectSlug = slugOrThrow(body.projectSlug, "Project slug");
      const volumeSlug = slugOrThrow(body.volumeSlug, "Volume slug");
      if (!Array.isArray(body.chapters) || body.chapters.length < 1 || body.chapters.length > 3) {
        return NextResponse.json({ error: "Publish between 1 and 3 chapters per batch." }, { status: 400 });
      }

      const project = await projects.findOne({ slug: projectSlug });
      if (!project) return NextResponse.json({ error: "Project not found." }, { status: 404 });
      const volume = await getVolume(db, project._id, volumeSlug);
      if (!volume) return NextResponse.json({ error: "Volume not found. Create the volume first." }, { status: 404 });

      const requestedSlugs = new Set<string>();
      const batchId = randomUUID();
      const docs: any[] = [];
      const chapterMetadata: any[] = [];

      for (const raw of body.chapters) {
        if (!raw || typeof raw !== "object") throw new Error("Invalid chapter in publishing batch.");
        const slug = slugOrThrow(raw.slug, "Chapter slug");
        if (requestedSlugs.has(slug)) throw new Error("Duplicate chapter slugs were supplied in this batch.");
        requestedSlugs.add(slug);
        const title = requiredText(raw.title, "chapter title", 240);
        if (typeof raw.markdown !== "string" || !raw.markdown.trim() || raw.markdown.length > 1_000_000) {
          throw new Error("Please provide valid chapter Markdown (maximum 1 MB per chapter).");
        }
        if (await chapters.findOne({ volumeId: volume._id, chapterSlug: slug })) {
          return NextResponse.json({ error: "Chapter slug already exists: " + slug + ". No chapters were published." }, { status: 409 });
        }
        const markdown = normalizeThaiText(raw.markdown);
        const count = wordCount(markdown);
        const sortOrder = await chapters.countDocuments({ volumeId: volume._id }) + chapterMetadata.length + 1;
        docs.push({
          volumeId: volume._id, chapterSlug: slug, title, markdown,
          wordCount: count, sortOrder, published: true, tags: [], authorNotes: "",
          batchId, createdAt: new Date(), updatedAt: new Date()
        });
        chapterMetadata.push({ slug, title, wordCount: count, sortOrder, published: true });
      }

      try { await chapters.insertMany(docs, { ordered: true }); }
      catch (error) { await chapters.deleteMany({ batchId }); throw error; }
      await sortVolumeChapters(chapters, volume._id);

      return NextResponse.json({
        message: "Published " + docs.length + " chapter(s) to MongoDB.",
        chapters: docs.map(doc => ({ slug: doc.chapterSlug, title: doc.title, wordCount: doc.wordCount })),
        projectSlug, volumeSlug
      });
    }

    if (action === "upload-docx-batch" || action === "upload-docx-smart") {
      // Same import as the internal API: lib/docx-import.ts.
      const result = await importDocx(db, action, body);
      return NextResponse.json(result.json, { status: result.status });
    }

    return NextResponse.json({ error: "Unknown upload action." }, { status: 400 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Upload failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
