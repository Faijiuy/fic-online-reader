import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Highlights and notes, stored in reader_state next to reading progress:
// { _id: "highlight:<uuid>", kind: "highlight", chapterKey: "project:volume:chapter", text, occurrence, note, createdAt, updatedAt }
// `occurrence` says which copy of `text` in the chapter is meant when the same words appear more than once.
const CHAPTER_KEY_PATTERN = /^[^\s:]{1,200}:[^\s:]{1,200}:[^\s:]{1,200}$/;
const MAX_TEXT = 2000;
const MAX_NOTE = 4000;

function json(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store, max-age=0" } });
}
const collection = async () => (await getDatabase()).collection<any>("reader_state");
const toClient = (record: any) => ({ id: String(record._id).slice("highlight:".length), chapterKey: record.chapterKey, text: record.text, occurrence: record.occurrence ?? 0, note: record.note ?? "", createdAt: record.createdAt });
const idOf = (value: unknown) => typeof value === "string" && /^[0-9a-f-]{36}$/.test(value) ? "highlight:" + value : null;

export async function GET(request: NextRequest) {
  const chapterKey = request.nextUrl.searchParams.get("chapterKey") ?? "";
  if (!CHAPTER_KEY_PATTERN.test(chapterKey)) return json({ error: "Chapter key is invalid." }, 400);
  try {
    const records = await (await collection()).find({ kind: "highlight", chapterKey }).sort({ createdAt: 1 }).toArray();
    return json({ highlights: records.map(toClient) });
  } catch {
    return json({ error: "Could not load highlights." }, 503);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    if (typeof body.chapterKey !== "string" || !CHAPTER_KEY_PATTERN.test(body.chapterKey)) return json({ error: "Chapter key is invalid." }, 400);
    const text = typeof body.text === "string" ? body.text.replace(/⁠/g, "").trim() : "";
    if (!text || text.length > MAX_TEXT) return json({ error: `Select between 1 and ${MAX_TEXT} characters to highlight.` }, 400);
    const note = typeof body.note === "string" ? body.note.trim().slice(0, MAX_NOTE) : "";
    const occurrence = Number.isInteger(body.occurrence) && body.occurrence >= 0 ? body.occurrence : 0;
    const now = new Date();
    // No note: no note field at all (as after deleting one).
    const record = { _id: "highlight:" + randomUUID(), kind: "highlight", chapterKey: body.chapterKey, text, occurrence, ...(note ? { note } : {}), createdAt: now, updatedAt: now };
    await (await collection()).insertOne(record);
    return json({ highlight: toClient(record) });
  } catch {
    return json({ error: "Could not save the highlight." }, 503);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const body = await request.json();
    const _id = idOf(body.id);
    if (!_id || typeof body.note !== "string") return json({ error: "Highlight or note is invalid." }, 400);
    const note = body.note.trim().slice(0, MAX_NOTE);
    // An empty note is a deleted note: the field is removed from the record, not kept as "". The highlight stays.
    const update = note ? { $set: { note, updatedAt: new Date() } } : { $unset: { note: "" }, $set: { updatedAt: new Date() } };
    const result = await (await collection()).findOneAndUpdate({ _id, kind: "highlight" }, update, { returnDocument: "after" });
    return result ? json({ highlight: toClient(result) }) : json({ error: "Highlight not found." }, 404);
  } catch {
    return json({ error: "Could not save the note." }, 503);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const body = await request.json();
    const _id = idOf(body.id);
    if (!_id) return json({ error: "Highlight is invalid." }, 400);
    await (await collection()).deleteOne({ _id, kind: "highlight" });
    return json({ ok: true });
  } catch {
    return json({ error: "Could not delete the highlight." }, 503);
  }
}
