import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { DEFAULT_PREFERENCES, sanitizePreferences } from "@/lib/reader-preferences";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CHAPTER_KEY_PATTERN = /^[^\s:]{1,200}:[^\s:]{1,200}:[^\s:]{1,200}$/;
const PREFERENCES_ID = "preferences";

function json(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store, max-age=0" } });
}

async function collection() {
  return (await getDatabase()).collection<any>("reader_state");
}

export async function GET() {
  try {
    const col = await collection();
    const preferences = await col.findOne({ _id: PREFERENCES_ID });
    const records = await col.find({ kind: "progress" }).toArray();
    const progress: Record<string, { position: number; percent: number; bookmark: boolean; updatedAt: number }> = {};
    for (const record of records) {
      if (typeof record.chapterKey !== "string") continue;
      progress[record.chapterKey] = {
        position: Number(record.position) || 0,
        percent: Number(record.percent) || 0,
        bookmark: record.bookmark === true,
        updatedAt: record.updatedAt ? new Date(record.updatedAt).getTime() : 0
      };
    }
    return json({ preferences: preferences ? sanitizePreferences(preferences.value) : DEFAULT_PREFERENCES, progress });
  } catch {
    return json({ error: "Could not load reader state." }, 503);
  }
}

export async function PUT(request: NextRequest) {
  try {
    const body = await request.json();
    const col = await collection();
    const now = new Date();

    if (body.type === "preferences") {
      await col.updateOne(
        { _id: PREFERENCES_ID },
        { $set: { kind: "preferences", value: sanitizePreferences(body.value), updatedAt: now }, $setOnInsert: { createdAt: now } },
        { upsert: true }
      );
      return json({ ok: true });
    }

    if (typeof body.chapterKey !== "string" || !CHAPTER_KEY_PATTERN.test(body.chapterKey)) {
      return json({ error: "Chapter key is invalid." }, 400);
    }
    const _id = "progress:" + body.chapterKey;

    if (body.type === "progress") {
      const position = Number(body.position);
      const percent = Number(body.percent);
      if (!Number.isFinite(position) || position < 0 || position > 1e8 || !Number.isFinite(percent) || percent < 0 || percent > 100) {
        return json({ error: "Progress is invalid." }, 400);
      }
      await col.updateOne(
        { _id },
        { $set: { kind: "progress", chapterKey: body.chapterKey, position: Math.round(position), percent: Math.round(percent), updatedAt: now }, $setOnInsert: { createdAt: now, bookmark: false } },
        { upsert: true }
      );
      return json({ ok: true });
    }

    if (body.type === "bookmark") {
      if (typeof body.bookmark !== "boolean") return json({ error: "Bookmark is invalid." }, 400);
      await col.updateOne(
        { _id },
        { $set: { kind: "progress", chapterKey: body.chapterKey, bookmark: body.bookmark, updatedAt: now }, $setOnInsert: { createdAt: now, position: 0, percent: 0 } },
        { upsert: true }
      );
      return json({ ok: true });
    }

    return json({ error: "Unknown update type." }, 400);
  } catch {
    return json({ error: "Could not save reader state." }, 503);
  }
}
