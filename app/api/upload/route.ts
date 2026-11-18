import { inflateRawSync } from "node:zlib";
import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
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
function wordCount(value: string) {
  return value.trim().split(/\s+/).filter(Boolean).length;
}
// Chapter / Ch / CH / ch / C / c, then the number, with or without a space, "-", "_" or "." in between
// (Chapter 5, Ch5, ch-5, C_5, c. 5), optionally followed by a title after a dash, colon, period or underscore.
const CHAPTER_HEADING = /^\s*(?:CHAPTER|CH|C)\.?[\s_-]*(\d+)\s*(?:[—–:._-]\s*(.*))?\s*$/i;
const VOLUME_HEADING = /^\s*(?:VOLUME|VOL|V(?=[\s._\d-]))\.?[\s_-]*([0-9]+|[IVXLCDM]+)\s*(?:[—–:._-]\s*(.*))?\s*$/i;
function volumeHeadingOf(paragraph: string): { number: number; label: string; title: string } | null {
  const match = paragraph.match(VOLUME_HEADING);
  const number = match ? parseVolumeToken(match[1]) : null;
  if (!match || number === null) return null;
  return { number, label: /^\d+$/.test(match[1]) ? String(number) : match[1].toUpperCase(), title: (match[2] ?? "").replace(/^[\s—–:._-]+/, "").trim() };
}
function chapterNumber(chapter: { chapterSlug?: string; title?: string }): number | null {
  const match = (chapter.chapterSlug ?? "").match(/^chapter-(\d+)$/i)
    ?? (chapter.title ?? "").match(/^(?:chapter|ch|c)\.?[\s_-]*(\d+)\b/i);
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
  if (!text || text.length > 180 || /[.!?]$/.test(text) || /^(?:CHAPTER|CH|C|VOLUME|VOL|V)\.?[\s_-]*\d+/i.test(text) || volumeHeadingOf(text) !== null) return false;
  const letters = text.match(/[\p{L}]/gu) ?? [];
  return letters.length > 0 && letters.filter(letter => letter === letter.toLocaleUpperCase()).length / letters.length >= 0.85;
}
const SPECIAL_WORDS = ["prologue", "epilogue", "interlude", "intermission", "afterword", "preface", "foreword"];
const SPECIAL_HEADING = new RegExp("^\\s*(" + SPECIAL_WORDS.join("|") + ")\\s*(?:[—–:-]\\s*(.*))?\\s*$", "i");
type ParsedChapter = { number: number | null; slug: string; title: string; displayTitle: string; markdown: string };
type OpenChapter = { number: number | null; word?: string; title: string; paragraphs: string[] };
// "COTN_Epilogue.docx" -> "epilogue"; used when a file or volume is named after a special section instead of "Volume N".
function specialWord(value: string): string | null {
  const match = value.toLowerCase().match(new RegExp("(?:^|[^a-z0-9])(" + SPECIAL_WORDS.join("|") + ")(?=$|[^a-z0-9])"));
  return match ? match[1] : null;
}
function capitalize(value: string) { return value.charAt(0).toUpperCase() + value.slice(1); }
function makeChapter(open: OpenChapter): ParsedChapter {
  const base = open.number !== null ? "Chapter " + open.number : capitalize(open.word ?? "chapter");
  const displayTitle = base + (open.title ? " — " + open.title : "");
  return { number: open.number, slug: open.number !== null ? "chapter-" + open.number : open.word ?? "chapter", title: open.title, displayTitle, markdown: "# " + displayTitle + "\n\n" + open.paragraphs.join("\n\n") + "\n" };
}
// A file with no headings at all, named after a special section (e.g. COTN_Epilogue.docx), is one chapter.
function wholeFileChapter(paragraphs: string[], fileName: string): ParsedChapter | null {
  const word = specialWord(fileName);
  const body = paragraphs.filter(Boolean);
  return word && body.length ? makeChapter({ number: null, word, title: "", paragraphs: body }) : null;
}
function parseChapterParagraphs(paragraphs: string[], onChapter: (chapter: ParsedChapter) => void, onVolumeHeading?: (heading: { number: number; label: string; title: string }) => void) {
  let current: OpenChapter | null = null;
  const finish = () => { if (current) onChapter(makeChapter(current)); current = null; };
  for (let i = 0; i < paragraphs.length; i++) {
    const paragraph = paragraphs[i];
    const volumeHeading = onVolumeHeading ? volumeHeadingOf(paragraph) : null;
    if (volumeHeading) { finish(); onVolumeHeading!(volumeHeading); continue; }
    const numbered = paragraph.match(CHAPTER_HEADING);
    const special = numbered ? null : paragraph.match(SPECIAL_HEADING);
    if (numbered || special) {
      finish();
      let title = ((numbered ? numbered[2] : special![2]) || "").replace(/^[\s—–:._-]+/, "").trim();
      if (!title && paragraphs[i + 1] && standaloneTitle(paragraphs[i + 1]) && !SPECIAL_HEADING.test(paragraphs[i + 1])) title = paragraphs[++i].trim();
      current = numbered ? { number: Number(numbered[1]), title, paragraphs: [] } : { number: null, word: special![1].toLowerCase(), title, paragraphs: [] };
    } else if (current && paragraph) current.paragraphs.push(paragraph);
  }
  finish();
}
function splitDocxIntoChapters(paragraphs: string[], fileName = "") {
  const chapters: ParsedChapter[] = [];
  parseChapterParagraphs(paragraphs, chapter => chapters.push(chapter));
  if (!chapters.length) {
    const whole = wholeFileChapter(paragraphs, fileName);
    if (whole) return [whole];
    throw new Error("No chapter headings were detected. Expected CHAPTER 1 — TITLE headings, or a heading such as EPILOGUE.");
  }
  if (new Set(chapters.map(chapter => chapter.slug)).size !== chapters.length) throw new Error("Duplicate chapter numbers were detected.");
  return chapters;
}
// Volume numbers are digits or a *valid* Roman numeral ("IV" yes, "MIX" in "Volume Mix" or "CIVIL" no).
function parseVolumeToken(token: string): number | null {
  if (/^\d+$/.test(token)) return Number(token) || null;
  const upper = token.toUpperCase();
  if (!/^M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/.test(upper)) return null;
  const values: Record<string, number> = { I:1,V:5,X:10,L:50,C:100,D:500,M:1000 };
  let total = 0;
  for (let i = 0; i < upper.length; i++) total += (values[upper[i+1]] ?? 0) > values[upper[i]] ? -values[upper[i]] : values[upper[i]];
  return total || null;
}
// Volume / Vol / V / v, then the number, with or without a space, "-", "_" or "." in between
// (Volume 2, Vol.2, V2, v-II, volume_IV). A bare "V" needs a separator or digit so "VI" stays the numeral 6.
function volumeNumber(value: string): number | null {
  const named = value.match(/(?:^|[^a-z0-9])(?:volume|vol)\.?[\s_-]*([0-9]+|[ivxlcdm]+)(?=$|[^a-z0-9])/i);
  const short = value.match(/(?:^|[^a-z0-9])v(?:\.|[\s_-]+|(?=\d))[\s_-]*([0-9]+|[ivxlcdm]+)(?=$|[^a-z0-9])/i);
  const match = named ?? short;
  return match ? parseVolumeToken(match[1]) : null;
}
function splitDocxIntoVolumeGroups(paragraphs: string[], fallbackVolumeSlug: string, fileName = "") {
  type Group = { volumeTitle: string; volumeNumber: number | null; chapters: ParsedChapter[] };
  const groups: Group[] = [];
  let active: Group = { volumeTitle: "", volumeNumber: null, chapters: [] };
  const hasVolumeHeading = paragraphs.some(paragraph => volumeHeadingOf(paragraph) !== null);
  const finishGroup = () => { if (active.chapters.length) groups.push(active); };
  parseChapterParagraphs(paragraphs, chapter => {
    // Bodyless chapter lines above the first VOLUME heading are a table of contents, not chapters.
    const tableOfContentsEntry = hasVolumeHeading && !active.volumeTitle && chapter.markdown.trim() === "# " + chapter.displayTitle;
    if (!tableOfContentsEntry) active.chapters.push(chapter);
  }, vh => {
    finishGroup();
    active = { volumeTitle: "Volume " + vh.label + (vh.title ? " — " + vh.title : ""), volumeNumber: vh.number, chapters: [] };
  });
  finishGroup();
  if (!groups.length) {
    const whole = wholeFileChapter(paragraphs, fileName);
    if (!whole) throw new Error("No chapter headings were detected. Expected CHAPTER 1 — TITLE headings, or a heading such as EPILOGUE.");
    groups.push({ volumeTitle: "", volumeNumber: null, chapters: [whole] });
  }
  if (groups.some(group => new Set(group.chapters.map(chapter => chapter.slug)).size !== group.chapters.length)) throw new Error("Duplicate chapter numbers were detected within a volume.");
  if (groups.some(group => !group.volumeTitle)) {
    // Chapters before the first VOLUME heading go to the fallback volume (selected, or detected from the filename).
    if (groups.length > 1 && !fallbackVolumeSlug) throw new Error("Some chapters appear before the first VOLUME heading. Select a fallback volume, or add a VOLUME heading above them.");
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
          const slug = chapter.slug;
          if (known.has(slug) || await chapters.findOne({ volumeId: plan.volume._id, chapterSlug: slug })) {
            throw new Error(chapter.displayTitle + " already exists in " + plan.volume.title + ". No chapters were uploaded.");
          }
          const title = chapter.displayTitle;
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
        groups: plans.map(plan => ({ volume: plan.volume.title, chapters: plan.chapters.map(chapter => chapter.number ?? chapter.slug), created: plan.create }))
      });
    }

    return NextResponse.json({ error: "Unknown upload action." }, { status: 400 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Upload failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
