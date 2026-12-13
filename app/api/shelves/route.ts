import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { sanitizeShelves } from "@/lib/shelves";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Shelves (the reader's own groups of stories), one document in reader_state: { _id: "shelves", kind, shelves }.
const ID = "shelves";
const json = (body: Record<string, unknown>, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store, max-age=0" } });

export async function GET() {
  try {
    const record = await (await getDatabase()).collection<any>("reader_state").findOne({ _id: ID });
    return json({ shelves: sanitizeShelves(record?.shelves) });
  } catch { return json({ error: "Could not load shelves." }, 503); }
}

export async function PUT(request: NextRequest) {
  try {
    const body = await request.json();
    const shelves = sanitizeShelves(body.shelves);
    await (await getDatabase()).collection<any>("reader_state").updateOne({ _id: ID }, { $set: { kind: "shelves", shelves, updatedAt: new Date() } }, { upsert: true });
    return json({ shelves });
  } catch { return json({ error: "Could not save shelves." }, 503); }
}
