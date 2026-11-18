import { inflateRawSync } from "node:zlib";
import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { getProjectWithVolumes, getProjectsWithVolumes, getVolume } from "@/lib/content-store";
import { normalizeProjectStatus } from "@/lib/project-status";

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
function optionalHttpUrl(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) return "";
  const input = value.trim();
  if (input.length > 2048) throw new Error("The original work link is too long.");
  let url: URL;
  try { url = new URL(input); } catch { throw new Error("Enter a valid link to the original work."); }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("The original work link must start with http:// or https://.");
  return url.toString();
}
function wordCount(value: string) {
  return value.trim().split(/\s+/).filter(Boolean).length;
}
function chapterNumber(chapter: { chapterSlug?: string; title?: string }): number | null {
  const match = (chapter.chapterSlug ?? "").match(/^chapter-(\d+)$/i)
    ?? (chapter.title ?? "").match(/^chapter\s+(\d+)\b/i);
  return match ? Number(match[1]) : null;
}
async function sortVolumeChapters(chapters: any, volumeId: unknown) {
  const ordered = await chapters.find({ volumeId }).sort({ sortOrder: 1, _id: 1 }).toArray();
  ordered.sort((a: any, b: any) => {
    const aNumber = chapterNumber(a);
    const bNumber = chapterNumber(b);
    if (aNumber !== null && bNumber !== null && aNumber !== bNumber) return aNumber - bNumber;
    if (aNumber !== null && bNumber === null) return -1;
    if (aNumber === null && bNumber !== null) return 1;
    return (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || String(a._id).localeCompare(String(b._id));
  });
  if (ordered.length) await chapters.bulkWrite(ordered.map((chapter: any, index: number) => ({
    updateOne: { filter: { _id: chapter._id }, update: { $set: { sortOrder: index + 1, updatedAt: new Date() } } }
  })));
}
function decodeXml(value: string): string {
  return value.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&amp;/g, "&");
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
  return [...xml.matchAll(/<w:p(?:\s[^>]*)?>([\s\S]*?)<\/w:p>/g)].map(match => {
    const paragraph = match[1].replace(/<w:tab\s*\/>/g, "\t").replace(/<w:br(?:\s[^>]*)?\/>/g, "\n");
    return [...paragraph.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)].map(part => decodeXml(part[1])).join("").trim();
  });
}
function standaloneTitle(value: string) {
  const text = value.trim();
  if (!text || text.length > 180 || /[.!?]$/.test(text) || /^(?:CHAPTER|VOLUME)\s+\d+/i.test(text)) return false;
  const letters = text.match(/[\p{L}]/gu) ?? [];
  return letters.length > 0 && letters.filter(letter => letter === letter.toLocaleUpperCase()).length / letters.length >= 0.85;
}
function splitDocxIntoChapters(paragraphs: string[]) {
  const chapters: { number: number; title: string; markdown: string }[] = [];
  let current: { number: number; title: string; paragraphs: string[] } | null = null;
  const finish = () => {
    if (!current) return;
    chapters.push({ number: current.number, title: current.title, markdown: "# Chapter " + current.number + (current.title ? " — " + current.title : "") + "\n\n" + current.paragraphs.join("\n\n") + "\n" });
    current = null;
  };
  for (let i = 0; i < paragraphs.length; i++) {
    const match = paragraphs[i].match(/^\s*CHAPTER\s+(\d+)\s*(?:[—–-]\s*(.*))?\s*$/i);
    if (match) {
      finish();
      let title = (match[2] || "").trim();
      if (!title && paragraphs[i + 1] && standaloneTitle(paragraphs[i + 1])) title = paragraphs[++i].trim();
      current = { number: Number(match[1]), title, paragraphs: [] };
    } else if (current && paragraphs[i]) current.paragraphs.push(paragraphs[i]);
  }
  finish();
  if (!chapters.length) throw new Error("No chapter headings were detected. Expected CHAPTER 1 — TITLE headings.");
  if (new Set(chapters.map(chapter => chapter.number)).size !== chapters.length) throw new Error("Duplicate chapter numbers were detected.");
  return chapters;
}
function volumeNumber(value: string): number | null {
  const match = value.match(/(?:^|[^a-z0-9])volume[\s._-]*([0-9]+|[ivxlcdm]+)(?=$|[^a-z0-9])/i)
    || value.match(/(?:^|[^a-z0-9])v[\s._-]*([0-9]+|[ivxlcdm]+)(?=$|[^a-z0-9])/i);
  if (!match) return null;
  const token = match[1].toUpperCase();
  if (/^\d+$/.test(token)) return Number(token);
  const values: Record<string, number> = { I:1,V:5,X:10,L:50,C:100,D:500,M:1000 };
  let total = 0;
  for (let i = 0; i < token.length; i++) total += (values[token[i+1]] ?? 0) > values[token[i]] ? -values[token[i]] : values[token[i]];
  return total || null;
}
function splitDocxIntoVolumeGroups(paragraphs: string[], fallbackVolumeSlug: string) {
  type Chapter = { number: number; title: string; markdown: string };
  type Group = { volumeTitle: string; volumeNumber: number | null; chapters: Chapter[] };
  const groups: Group[] = [];
  let active: Group = { volumeTitle: "", volumeNumber: null, chapters: [] };
  let current: { number: number; title: string; paragraphs: string[] } | null = null;
  const finishChapter = () => {
    if (!current) return;
    active.chapters.push({ number: current.number, title: current.title, markdown: "# Chapter " + current.number + (current.title ? " — " + current.title : "") + "\n\n" + current.paragraphs.join("\n\n") + "\n" });
    current = null;
  };
  const finishGroup = () => { finishChapter(); if (active.chapters.length) groups.push(active); };
  for (let i = 0; i < paragraphs.length; i++) {
    const paragraph = paragraphs[i];
    const vh = paragraph.match(/^\s*VOLUME\s+([0-9]+|[IVXLCDM]+)\s*(?:[—–:-]\s*(.*))?\s*$/i);
    if (vh) {
      finishGroup();
      const token = vh[1].toUpperCase();
      const number = volumeNumber("Volume " + token);
      active = { volumeTitle: "Volume " + token + (vh[2] ? " — " + vh[2].trim() : ""), volumeNumber: number, chapters: [] };
      continue;
    }
    const h = paragraph.match(/^\s*CHAPTER\s+(\d+)\s*(?:[—–-]\s*(.*))?\s*$/i);
    if (h) {
      finishChapter();
      let title = (h[2] || "").trim();
      if (!title && paragraphs[i + 1] && standaloneTitle(paragraphs[i + 1])) title = paragraphs[++i].trim();
      current = { number: Number(h[1]), title, paragraphs: [] };
    } else if (current && paragraph) current.paragraphs.push(paragraph);
  }
  finishGroup();
  if (!groups.length) throw new Error("No chapter headings were detected.");
  if (groups.some(group => new Set(group.chapters.map(chapter => chapter.number)).size !== group.chapters.length)) throw new Error("Duplicate chapter numbers were detected within a volume.");
  if (groups.some(group => !group.volumeTitle)) {
    if (groups.length > 1) throw new Error("Some chapters appear before the first VOLUME heading.");
    groups[0].volumeTitle = fallbackVolumeSlug;
  }
  return groups;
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

    if (action === "mark-project-complete") {
      const projectSlug = slugOrThrow(body.projectSlug, "Project slug");
      const result = await projects.updateOne({ slug: projectSlug, disabled: { $ne: true } }, { $set: { status: "Completed", updatedAt: new Date() } });
      if (!result.matchedCount) return NextResponse.json({ error: "Project not found or is disabled." }, { status: 404 });
      return NextResponse.json({ message: "Project marked as completed." });
    }

    if (action === "move-chapter") {
      const projectSlug = slugOrThrow(body.projectSlug, "Project slug");
      const volumeSlug = slugOrThrow(body.volumeSlug, "Volume slug");
      const chapterSlug = slugOrThrow(body.chapterSlug, "Chapter slug");
      if (body.direction !== -1 && body.direction !== 1) throw new Error("Invalid chapter move direction.");
      const project = await projects.findOne({ slug: projectSlug });
      if (!project) return NextResponse.json({ error: "Project not found." }, { status: 404 });
      const volume = await getVolume(db, project._id, volumeSlug);
      if (!volume) return NextResponse.json({ error: "Volume not found." }, { status: 404 });
      const ordered = await chapters.find({ volumeId: volume._id }).sort({ sortOrder: 1, _id: 1 }).toArray();
      const index = ordered.findIndex((item: any) => item.chapterSlug === chapterSlug);
      const targetIndex = index + body.direction;
      if (index < 0) return NextResponse.json({ error: "Chapter not found." }, { status: 404 });
      if (targetIndex < 0 || targetIndex >= ordered.length) return NextResponse.json({ error: "Chapter is already at that end of the list." }, { status: 400 });
      [ordered[index], ordered[targetIndex]] = [ordered[targetIndex], ordered[index]];
      if (ordered.length) await chapters.bulkWrite(ordered.map((item: any, order: number) => ({
        updateOne: {
          filter: { _id: item._id },
          update: { $set: { sortOrder: order + 1, updatedAt: new Date() } }
        }
      })));
      return NextResponse.json({ message: "Chapter order saved." });
    }

    if (action === "create-project") {
      const slug = slugOrThrow(body.slug, "Project slug");
      const title = requiredText(body.title, "project title", 180);
      const description = requiredText(body.description, "project description", 2000);
      const universe = typeof body.universe === "string" && body.universe.trim() ? body.universe.split(",").map((part: string) => part.trim()).filter(Boolean).slice(0, 10) : [];
      const originalWorkAuthor = typeof body.originalWorkAuthor === "string" ? body.originalWorkAuthor.trim().slice(0, 180) : "";
      const originalWorkLink = originalWorkAuthor ? optionalHttpUrl(body.originalWorkLink) : "";
      const originalWorkThroughChapter = originalWorkAuthor && typeof body.originalWorkThroughChapter === "string" ? body.originalWorkThroughChapter.trim().slice(0, 180) : "";
      if (await projects.findOne({ slug })) return NextResponse.json({ error: "A project with this slug already exists." }, { status: 409 });
      const requestedStatus = normalizeProjectStatus(body.status);
      const disabled = requestedStatus === "Disabled";
      const status = disabled ? "To read" : requestedStatus;
      await projects.insertOne({ slug, title, description, universe, status, disabled, ...(originalWorkAuthor ? { originalWorkAuthor } : {}), ...(originalWorkLink ? { originalWorkLink } : {}), ...(originalWorkThroughChapter ? { originalWorkThroughChapter } : {}), volumes: [], createdAt: new Date(), updatedAt: new Date() });
      return NextResponse.json({ message: "Project “" + title + "” created." });
    }

    if (action === "update-project-settings") {
      const projectSlug = slugOrThrow(body.projectSlug, "Project slug");
      const project = await projects.findOne({ slug: projectSlug });
      if (!project) return NextResponse.json({ error: "Project not found." }, { status: 404 });
      const title = requiredText(body.title, "project title", 180);
      const description = requiredText(body.description, "project description", 2000);
      const universe = typeof body.universe === "string" && body.universe.trim() ? body.universe.split(",").map((part: string) => part.trim()).filter(Boolean).slice(0, 10) : [];
      const status = normalizeProjectStatus(body.status);
      const creditOriginalWork = body.creditOriginalWork === "on" || body.creditOriginalWork === "true";
      const originalWorkAuthor = creditOriginalWork ? requiredText(body.originalWorkAuthor, "original work author", 180) : "";
      const originalWorkLink = originalWorkAuthor ? optionalHttpUrl(body.originalWorkLink) : "";
      const originalWorkThroughChapter = originalWorkAuthor && typeof body.originalWorkThroughChapter === "string" ? body.originalWorkThroughChapter.trim().slice(0, 180) : "";
      project.title = title; project.description = description; project.universe = universe;
      if (status === "Disabled") project.disabled = true;
      else { project.status = status; project.disabled = false; }
      if (originalWorkAuthor) project.originalWorkAuthor = originalWorkAuthor;
      else delete project.originalWorkAuthor;
      if (originalWorkLink) project.originalWorkLink = originalWorkLink;
      else delete project.originalWorkLink;
      if (originalWorkThroughChapter) project.originalWorkThroughChapter = originalWorkThroughChapter;
      else delete project.originalWorkThroughChapter;
      let volumeMessage = "";
      if (typeof body.volumeSlug === "string" && body.volumeSlug.trim()) {
        const volumeSlug = slugOrThrow(body.volumeSlug, "Volume slug");
        const volume = await getVolume(db, project._id, volumeSlug);
        if (!volume) throw new Error("Selected volume was not found.");
        const volumeTitle = requiredText(body.volumeTitle, "volume title", 180);
        const volumeDescription = typeof body.volumeDescription === "string" ? body.volumeDescription.trim().slice(0, 2000) : "";
        await volumes.updateOne({ _id: volume._id }, { $set: { title: volumeTitle, description: volumeDescription, updatedAt: new Date() } });
        volumeMessage = " Volume “" + volume.title + "” updated.";
      }
      let chapterMessage = "";
      if (typeof body.chapterSlug === "string" && body.chapterSlug.trim()) {
        const chapterVolumeSlug = slugOrThrow(body.chapterVolumeSlug, "Chapter volume slug");
        const chapterSlug = slugOrThrow(body.chapterSlug, "Chapter slug");
        const chapterTitle = requiredText(body.chapterTitle, "chapter title", 240);
        const chapterVolume = await getVolume(db, project._id, chapterVolumeSlug);
        if (!chapterVolume) throw new Error("Selected chapter volume was not found.");
        const result = await chapters.updateOne(
          { volumeId: chapterVolume._id, chapterSlug },
          { $set: { title: chapterTitle, updatedAt: new Date() } }
        );
        if (!result.matchedCount) return NextResponse.json({ error: "Selected chapter was not found." }, { status: 404 });
        chapterMessage = " Chapter title updated.";
      }
      project.updatedAt = new Date();
      await projects.replaceOne({ slug: projectSlug }, project);
      return NextResponse.json({ message: "Project settings saved." + volumeMessage + chapterMessage });
    }

    if (action === "add-volume") {
      const projectSlug = slugOrThrow(body.projectSlug, "Project slug");
      const slug = slugOrThrow(body.slug, "Volume slug");
      const title = requiredText(body.title, "volume title", 180);
      const project = await projects.findOne({ slug: projectSlug });
      if (!project) return NextResponse.json({ error: "Project not found." }, { status: 404 });
      if (await volumes.findOne({ projectId: project._id, slug })) return NextResponse.json({ error: "This volume already exists in the project." }, { status: 409 });
      const sortOrder = await volumes.countDocuments({ projectId: project._id }) + 1;
      await volumes.insertOne({ projectId: project._id, slug, title, description: "", sortOrder, createdAt: new Date(), updatedAt: new Date() });
      return NextResponse.json({ message: "Volume “" + title + "” added to " + project.title + "." });
    }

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
      if (await chapters.findOne({ volumeId: volume._id, chapterSlug: slug })) {
        return NextResponse.json({ error: "A chapter with this slug already exists in this volume." }, { status: 409 });
      }
      const markdown = body.markdown as string;
      const count = wordCount(markdown);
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
        const count = wordCount(raw.markdown);
        const sortOrder = await chapters.countDocuments({ volumeId: volume._id }) + chapterMetadata.length + 1;
        docs.push({
          volumeId: volume._id, chapterSlug: slug, title, markdown: raw.markdown,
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
        chapters: await chapters.find({ volumeId: volume._id }).sort({ sortOrder: 1, _id: 1 }).toArray()
      })));
      const docxBase64 = requiredText(body.docxBase64, "Word document", 2_800_000);
      const paragraphs = extractDocxParagraphs(docxBase64);
      const plans: Array<{ volume: any; create: boolean; chapters: Array<{ number: number; title: string; markdown: string }> }> = [];

      if (action === "upload-docx-batch") {
        const volumeSlug = slugOrThrow(body.volumeSlug, "Volume slug");
        const volume = project.volumes.find((item: any) => item.slug === volumeSlug);
        if (!volume) return NextResponse.json({ error: "Volume not found. Create the volume first." }, { status: 404 });
        plans.push({ volume, create: false, chapters: splitDocxIntoChapters(paragraphs) });
      } else {
        const selectedFallbackVolumeSlug = typeof body.volumeSlug === "string" && body.volumeSlug.trim() ? slugOrThrow(body.volumeSlug, "Fallback volume slug") : "";
        const fileName = typeof body.docxFileName === "string" ? body.docxFileName.slice(0, 240) : "";
        const filenameNumber = volumeNumber(fileName);
        let fallback = selectedFallbackVolumeSlug;
        if (filenameNumber !== null) {
          const existing = project.volumes.find((v: any) => volumeNumber(v.slug) === filenameNumber || volumeNumber(v.title) === filenameNumber);
          fallback = existing?.slug ?? "volume-" + filenameNumber;
        }
        const groups = splitDocxIntoVolumeGroups(paragraphs, fallback);
        const createMissing = body.createMissingVolumes === true;
        for (const group of groups) {
          let volume = group.volumeNumber === null
            ? project.volumes.find((v: any) => v.slug === fallback)
            : project.volumes.find((v: any) => volumeNumber(v.slug) === group.volumeNumber || volumeNumber(v.title) === group.volumeNumber);
          let create = false;
          if (!volume) {
            if (!createMissing) throw new Error("A detected volume does not exist. Enable creation of missing volumes or add it manually.");
            const number = group.volumeNumber ?? filenameNumber;
            if (number === null) throw new Error("Select a fallback volume for chapters without a VOLUME heading.");
            const slug = "volume-" + number;
            if (project.volumes.some((v: any) => v.slug === slug)) throw new Error("Volume slug conflict. No chapters were uploaded.");
            volume = { slug, title: group.volumeTitle || "Volume " + number, description: "", chapters: [] };
            create = true;
          }
          plans.push({ volume, create, chapters: group.chapters });
        }
      }

      for (const plan of plans) {
        if (plan.create) {
          const sortOrder = await volumes.countDocuments({ projectId: project._id }) + 1;
          const inserted = await volumes.insertOne({ projectId: project._id, slug: plan.volume.slug, title: plan.volume.title, description: plan.volume.description ?? "", sortOrder, createdAt: new Date(), updatedAt: new Date() });
          plan.volume._id = inserted.insertedId;
        }
      }
      const destinations = new Set<string>();
      const docs: any[] = [];
      for (const plan of plans) {
        if (destinations.has(plan.volume.slug)) throw new Error("Multiple groups resolve to the same volume.");
        destinations.add(plan.volume.slug);
        const known = new Set((plan.volume.chapters ?? []).map((chapter: any) => chapter.chapterSlug));
        for (const chapter of plan.chapters) {
          const slug = "chapter-" + chapter.number;
          if (known.has(slug) || await chapters.findOne({ volumeId: plan.volume._id, chapterSlug: slug })) {
            throw new Error("Chapter " + chapter.number + " already exists in " + plan.volume.title + ". No chapters were uploaded.");
          }
          const title = "Chapter " + chapter.number + (chapter.title ? " — " + chapter.title : "");
          const sortOrder = await chapters.countDocuments({ volumeId: plan.volume._id }) + plan.chapters.indexOf(chapter) + 1;
          docs.push({ volumeId: plan.volume._id, chapterSlug: slug, title, markdown: chapter.markdown, wordCount: wordCount(chapter.markdown), sortOrder, published: true, tags: [], authorNotes: "", createdAt: new Date(), updatedAt: new Date() });
        }
      }
      if (docs.length) {
        await chapters.insertMany(docs);
        for (const volumeId of new Set(docs.map(doc => String(doc.volumeId)))) {
          const document = docs.find(doc => String(doc.volumeId) === volumeId);
          if (document) await sortVolumeChapters(chapters, document.volumeId);
        }
      }
      return NextResponse.json({
        message: "Uploaded and published " + docs.length + " chapters to MongoDB.",
        chapters: docs.map(doc => ({ title: doc.title, slug: doc.chapterSlug })),
        groups: plans.map(plan => ({ volume: plan.volume.title, chapters: plan.chapters.map(chapter => chapter.number), created: plan.create }))
      });
    }

    if (action === "delete-content" || action === "delete-content-batch") {
      const targets = action === "delete-content-batch" ? body.targets : [{
        kind: body.kind, projectSlug: body.projectSlug, volumeSlug: body.volumeSlug,
        chapterSlug: body.chapterSlug, confirmTitle: body.confirmTitle
      }];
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
          selected.push({ kind, projectSlug, confirmTitle });
          continue;
        }
        const volumeSlug = slugOrThrow(raw.volumeSlug, "Volume slug");
        const volume = await getVolume(db, project._id, volumeSlug);
        if (!volume) throw new Error("Volume not found.");
        if (kind === "volume") {
          if (confirmTitle !== volume.title) throw new Error("Confirmation text does not match the volume title.");
          selected.push({ kind, projectSlug, volumeSlug, confirmTitle });
          continue;
        }
        const chapterSlug = slugOrThrow(raw.chapterSlug, "Chapter slug");
        const chapter = await chapters.findOne({ volumeId: volume._id, chapterSlug });
        if (!chapter || confirmTitle !== chapter.title) throw new Error("Chapter not found or confirmation text does not match.");
        selected.push({ kind, projectSlug, volumeSlug, volumeId: volume._id, chapterId: chapter._id, confirmTitle });
      }
      for (const target of selected) {
        if (target.kind === "project") {
          const project = await projects.findOne({ slug: target.projectSlug });
          const projectVolumes = await volumes.find({ projectId: project._id }, { projection: { _id: 1 } }).toArray();
          await chapters.deleteMany({ volumeId: { $in: projectVolumes.map((volume: any) => volume._id) } });
          await volumes.deleteMany({ projectId: project._id });
          await projects.deleteOne({ slug: target.projectSlug });
        } else if (target.kind === "volume") {
          const project = await projects.findOne({ slug: target.projectSlug });
          const volume = await getVolume(db, project._id, target.volumeSlug);
          if (volume) { await chapters.deleteMany({ volumeId: volume._id }); await volumes.deleteOne({ _id: volume._id }); }
        } else {
          const project = await projects.findOne({ slug: target.projectSlug });
          const volume = await getVolume(db, project._id, target.volumeSlug);
          if (volume) await chapters.deleteOne({ _id: target.chapterId, volumeId: volume._id });
        }
      }
      return NextResponse.json({ message: "Successfully deleted " + selected.length + " selected item(s) from MongoDB.", deletedCount: selected.length });
    }

    if (action === "set-content-visibility") {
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
        const volumeSlug = slugOrThrow(raw.volumeSlug, "Volume slug");
        const volume = await getVolume(db, project._id, volumeSlug);
        if (!volume) throw new Error("Volume not found.");
        if (kind === "volume") { selected.push({ kind, volume }); continue; }
        const chapterSlug = slugOrThrow(raw.chapterSlug, "Chapter slug");
        const chapter = await chapters.findOne({ volumeId: volume._id, chapterSlug });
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
    }

    return NextResponse.json({ error: "Unknown upload action." }, { status: 400 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Upload failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
