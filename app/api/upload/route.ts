import { inflateRawSync } from "node:zlib";
import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { countWords } from "@/lib/word-count";
import { saveVersions } from "@/lib/chapter-versions";
import { capitalize, dedicatedVolume, normalizeThaiText, paragraphsFromDocumentXml, type ParsedChapter, specialWord, splitDocxIntoChapters, splitDocxIntoVolumeGroups, volumeNumber } from "@/lib/docx-chapters";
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
function chapterNumber(chapter: { chapterSlug?: string; title?: string }): number | null {
  const match = (chapter.chapterSlug ?? "").match(/^chapter-(\d+)$/i)
    ?? (chapter.title ?? "").match(/^(?:chapter|ch|c)\.?[\s_-]*(\d+)\b/i);
  return match ? Number(match[1]) : null;
}
async function sortVolumeChapters(chapters: any, volumeId: unknown) {
  // Only the fields the ordering needs: loading every chapter's text just to re-sort is slow.
  const ordered = await chapters.find({ volumeId }, { projection: { chapterSlug: 1, title: 1, sortOrder: 1 } }).sort({ sortOrder: 1, _id: 1 }).toArray();
  ordered.sort((a: any, b: any) => {
    const aNumber = chapterNumber(a);
    const bNumber = chapterNumber(b);
    if (aNumber !== null && bNumber !== null && aNumber !== bNumber) return aNumber - bNumber;
    if (aNumber !== null && bNumber === null) return -1;
    if (aNumber === null && bNumber !== null) return 1;
    return (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || String(a._id).localeCompare(String(b._id));
  });
  // Only write chapters whose position actually changed.
  const changed = ordered.map((chapter: any, index: number) => ({ chapter, sortOrder: index + 1 })).filter(({ chapter, sortOrder }: any) => chapter.sortOrder !== sortOrder);
  if (changed.length) await chapters.bulkWrite(changed.map(({ chapter, sortOrder }: any) => ({
    updateOne: { filter: { _id: chapter._id }, update: { $set: { sortOrder, updatedAt: new Date() } } }
  })));
}
function extractDocxParagraphs(base64: string): string[] {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64) || base64.length > 2_800_000) throw new Error("The Word file is invalid or exceeds the 2 MB limit.");
  const zip = Buffer.from(base64, "base64");
  let eocd = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 65557); i--) {
    if (zip.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("This file is not a valid DOCX document.");
  const entries = zip.readUInt16LE(eocd + 10);
  let offset = zip.readUInt32LE(eocd + 16);
  let xml = "";
  for (let i = 0; i < entries; i++) {
    if (zip.readUInt32LE(offset) !== 0x02014b50) throw new Error("The Word file has an invalid ZIP structure.");
    const method = zip.readUInt16LE(offset + 10);
    const compressedSize = zip.readUInt32LE(offset + 20);
    const nameLength = zip.readUInt16LE(offset + 28);
    const extraLength = zip.readUInt16LE(offset + 30);
    const commentLength = zip.readUInt16LE(offset + 32);
    const localOffset = zip.readUInt32LE(offset + 42);
    const name = zip.toString("utf8", offset + 46, offset + 46 + nameLength);
    if (name === "word/document.xml") {
      const localNameLength = zip.readUInt16LE(localOffset + 26);
      const localExtraLength = zip.readUInt16LE(localOffset + 28);
      const start = localOffset + 30 + localNameLength + localExtraLength;
      const compressed = zip.subarray(start, start + compressedSize);
      const data = method === 0 ? compressed : method === 8 ? inflateRawSync(compressed, { maxOutputLength: 10_000_000 }) : null;
      if (!data) throw new Error("This DOCX compression format is not supported.");
      xml = data.toString("utf8");
      break;
    }
    offset += 46 + nameLength + extraLength + commentLength;
  }
  if (!xml) throw new Error("Could not find the document text inside this DOCX file.");
  return paragraphsFromDocumentXml(xml);
}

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
    const volumes = db.collection<any>("volumes");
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
      const projectSlug = slugOrThrow(body.projectSlug, "Project slug");
      const project = await projects.findOne({ slug: projectSlug });
      if (!project) return NextResponse.json({ error: "Project not found." }, { status: 404 });
      project.volumes = await Promise.all((await volumes.find({ projectId: project._id }).sort({ sortOrder: 1, _id: 1 }).toArray()).map(async (volume: any) => ({
        ...volume,
        chapters: await chapters.find({ volumeId: volume._id }, { projection: { chapterSlug: 1, title: 1, sortOrder: 1 } }).sort({ sortOrder: 1, _id: 1 }).toArray()
      })));
      const docxBase64 = requiredText(body.docxBase64, "Word document", 2_800_000);
      const paragraphs = extractDocxParagraphs(docxBase64);
      const plans: Array<{ volume: any; create: boolean; chapters: ParsedChapter[] }> = [];
      const fileName = typeof body.docxFileName === "string" ? body.docxFileName.slice(0, 240) : "";

      if (action === "upload-docx-batch") {
        const volumeSlug = slugOrThrow(body.volumeSlug, "Volume slug");
        const volume = project.volumes.find((item: any) => item.slug === volumeSlug);
        if (!volume) return NextResponse.json({ error: "Volume not found. Create the volume first." }, { status: 404 });
        plans.push({ volume, create: false, chapters: splitDocxIntoChapters(paragraphs, fileName) });
      } else {
        const selectedFallbackVolumeSlug = typeof body.volumeSlug === "string" && body.volumeSlug.trim() ? slugOrThrow(body.volumeSlug, "Fallback volume slug") : "";
        const filenameNumber = volumeNumber(fileName);
        let fallback = selectedFallbackVolumeSlug;
        if (filenameNumber !== null) {
          const existing = project.volumes.find((v: any) => volumeNumber(v.slug) === filenameNumber || volumeNumber(v.title) === filenameNumber);
          fallback = existing?.slug ?? "volume-" + filenameNumber;
        }
        // No "Volume N" in the filename, but it names a special section (COTN_Epilogue.docx):
        // reuse an existing volume whose slug or title starts with or contains that word.
        const filenameWord = filenameNumber === null ? specialWord(fileName) : null;
        if (filenameWord && !selectedFallbackVolumeSlug) {
          const matches = project.volumes.filter((v: any) => String(v.slug).toLowerCase().includes(filenameWord) || String(v.title).toLowerCase().includes(filenameWord));
          fallback = matches.length === 1 ? matches[0].slug : filenameWord;
        }
        const groups = splitDocxIntoVolumeGroups(paragraphs, fallback, fileName);
        const createMissing = body.createMissingVolumes === true;
        for (const group of groups) {
          let volume = group.volumeNumber === null
            ? project.volumes.find((v: any) => v.slug === fallback)
            : project.volumes.find((v: any) => volumeNumber(v.slug) === group.volumeNumber || volumeNumber(v.title) === group.volumeNumber);
          let create = false;
          if (!volume) {
            if (!createMissing) throw new Error("A detected volume does not exist. Enable creation of missing volumes or add it manually.");
            const number = group.volumeNumber ?? filenameNumber;
            if (number === null && !filenameWord) throw new Error("Select a fallback volume for chapters without a VOLUME heading.");
            const slug = number !== null ? "volume-" + number : filenameWord!;
            if (project.volumes.some((v: any) => v.slug === slug)) throw new Error("Volume slug conflict. No chapters were uploaded.");
            volume = { slug, title: number !== null ? group.volumeTitle || "Volume " + number : capitalize(filenameWord!), description: "", chapters: [] };
            create = true;
          }
          plans.push({ volume, create, chapters: group.chapters });
        }
        // A prologue / epilogue goes to the story's own Prologue / Epilogue volume when there is one (dedicatedVolume),
        // even if the DOCX has it under VOLUME I or the file name says V1.
        for (const plan of [...plans]) {
          for (const chapter of [...plan.chapters]) {
            const home = dedicatedVolume(chapter.slug, project.volumes);
            if (!home || home.slug === plan.volume.slug) continue;
            plan.chapters.splice(plan.chapters.indexOf(chapter), 1);
            let target = plans.find(other => other.volume.slug === home.slug);
            if (!target) plans.push(target = { volume: home, create: false, chapters: [] });
            target.chapters.push(chapter);
          }
        }
        for (let i = plans.length - 1; i >= 0; i--) if (!plans[i].chapters.length) plans.splice(i, 1);
      }

      const replaceExisting = body.replaceExisting === true || body.replaceExisting === "true";
      const replacements: any[] = [];
      const replacedTitles: string[] = [];
      const replacedChapters: any[] = [];
      const destinations = new Set<string>();
      // New chapters per plan; a volume to create has no _id until the checks below have all passed.
      const docs: Array<{ plan: (typeof plans)[number]; doc: any }> = [];
      for (const plan of plans) {
        if (destinations.has(plan.volume.slug)) throw new Error("Multiple groups resolve to the same volume.");
        destinations.add(plan.volume.slug);
        const existingCount = plan.create ? 0 : await chapters.countDocuments({ volumeId: plan.volume._id });
        let added = 0;
        for (const chapter of plan.chapters) {
          const slug = chapter.slug;
          const existing = !plan.create ? await chapters.findOne({ volumeId: plan.volume._id, chapterSlug: slug }, { projection: { _id: 1, title: 1, markdown: 1 } }) : null;
          if (existing) {
            if (!replaceExisting) throw new Error(chapter.displayTitle + " already exists in " + plan.volume.title + ". No chapters were uploaded. Tick “Replace chapters that already exist” to update it.");
            // Replace: new title and text; the slug, position, reading progress and bookmarks stay.
            replacements.push({ updateOne: { filter: { _id: existing._id }, update: { $set: { title: chapter.displayTitle, markdown: chapter.markdown, wordCount: wordCount(chapter.markdown), updatedAt: new Date() } } } });
            replacedTitles.push(chapter.displayTitle);
            replacedChapters.push(existing);
            continue;
          }
          const title = chapter.displayTitle;
          const sortOrder = existingCount + ++added;
          docs.push({ plan, doc: { chapterSlug: slug, title, markdown: chapter.markdown, wordCount: wordCount(chapter.markdown), sortOrder, published: true, tags: [], authorNotes: "", createdAt: new Date(), updatedAt: new Date() } });
        }
      }
      // Every check passed: only now create missing volumes, so a failed upload leaves no empty volume behind.
      for (const plan of plans) {
        if (plan.create) {
          const sortOrder = await volumes.countDocuments({ projectId: project._id }) + 1;
          const inserted = await volumes.insertOne({ projectId: project._id, slug: plan.volume.slug, title: plan.volume.title, description: plan.volume.description ?? "", sortOrder, createdAt: new Date(), updatedAt: new Date() });
          plan.volume._id = inserted.insertedId;
        }
      }
      const newChapters = docs.map(({ plan, doc }) => ({ ...doc, volumeId: plan.volume._id }));
      if (replacements.length) {
        await saveVersions(db, replacedChapters, "replaced by upload");
        await chapters.bulkWrite(replacements);
      }
      if (newChapters.length) {
        await chapters.insertMany(newChapters);
        for (const plan of new Set(docs.map(({ plan }) => plan))) await sortVolumeChapters(chapters, plan.volume._id);
      }
      return NextResponse.json({
        message: [newChapters.length || !replacements.length ? "Uploaded and published " + newChapters.length + " " + (newChapters.length === 1 ? "chapter" : "chapters") : "", replacements.length ? "Replaced " + replacements.length + " existing " + (replacements.length === 1 ? "chapter" : "chapters") + " with the new text" : ""].filter(Boolean).join(". ") + ".",
        chapters: newChapters.map(doc => ({ title: doc.title, slug: doc.chapterSlug })),
        replaced: replacedTitles,
        groups: plans.map(plan => ({ volume: plan.volume.title, chapters: plan.chapters.map(chapter => chapter.number ?? chapter.slug), created: plan.create }))
      });
    }

    return NextResponse.json({ error: "Unknown upload action." }, { status: 400 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Upload failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
