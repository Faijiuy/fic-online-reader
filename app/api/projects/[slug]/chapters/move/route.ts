import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { getVolume } from "@/lib/content-store";
import { slugOrThrow, uploadAccessDenied } from "@/lib/api-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_CHAPTERS_PER_MOVE = 500;

// Body: { fromVolumeSlug, toVolumeSlug, chapterSlugs: string[], position?: "start" | "end" | number }
// A number inserts the chapters before that index of the target volume (0 = first; past the end = last).
// Or targetOrder: string[] — the target volume's full chapter order after the move (its own chapters plus the moved
// ones, each placed individually). It must list exactly those chapters, once each.
// Moves chapters (in their current order) into another volume of the same project. The chapter slug is kept,
// so only the volume part of the reading URL changes; saved reading progress and bookmarks move with it.
export async function PATCH(request: NextRequest, { params }: { params: { slug: string } }) {
  const denied = uploadAccessDenied(request);
  if (denied) return denied;
  try {
    const body = await request.json();
    const projectSlug = slugOrThrow(params.slug, "Project slug");
    const fromVolumeSlug = slugOrThrow(body.fromVolumeSlug, "Source volume slug");
    const toVolumeSlug = slugOrThrow(body.toVolumeSlug, "Target volume slug");
    if (fromVolumeSlug === toVolumeSlug) throw new Error("Choose a different volume to move the chapters to.");
    if (!Array.isArray(body.chapterSlugs) || !body.chapterSlugs.length) throw new Error("Select at least one chapter to move.");
    if (body.chapterSlugs.length > MAX_CHAPTERS_PER_MOVE) throw new Error(`You can move up to ${MAX_CHAPTERS_PER_MOVE} chapters at once.`);
    const requested = new Set(body.chapterSlugs.map((value: unknown) => slugOrThrow(value, "Chapter slug")));

    const db = await getDatabase();
    const chapters = db.collection<any>("chapters");
    const project = await db.collection<any>("projects").findOne({ slug: projectSlug });
    if (!project) return NextResponse.json({ error: "Project not found." }, { status: 404 });
    const [from, to] = await Promise.all([getVolume(db, project._id, fromVolumeSlug), getVolume(db, project._id, toVolumeSlug)]);
    if (!from) return NextResponse.json({ error: "Source volume not found." }, { status: 404 });
    if (!to) return NextResponse.json({ error: "Target volume not found." }, { status: 404 });

    const projection = { projection: { chapterSlug: 1, title: 1, sortOrder: 1 } };
    const [source, target] = await Promise.all([
      chapters.find({ volumeId: from._id }, projection).sort({ sortOrder: 1, _id: 1 }).toArray(),
      chapters.find({ volumeId: to._id }, projection).sort({ sortOrder: 1, _id: 1 }).toArray()
    ]);
    const moving = source.filter((chapter: any) => requested.has(chapter.chapterSlug));
    if (moving.length !== requested.size) return NextResponse.json({ error: "Some selected chapters are no longer in this volume. Refresh the page and try again." }, { status: 409 });
    // Chapter slugs must stay unique inside a volume, or two chapters would share one reading URL.
    const targetSlugs = new Set(target.map((chapter: any) => chapter.chapterSlug));
    const clashes = moving.filter((chapter: any) => targetSlugs.has(chapter.chapterSlug));
    if (clashes.length) {
      return NextResponse.json({ error: `“${to.title}” already has a chapter with the same slug as ${clashes.map((chapter: any) => "“" + chapter.title + "”").slice(0, 3).join(", ")}${clashes.length > 3 ? ` and ${clashes.length - 3} more` : ""}. Rename or remove it first.` }, { status: 409 });
    }

    const now = new Date();
    const remaining = source.filter((chapter: any) => !requested.has(chapter.chapterSlug));
    let newTarget: any[];
    if (Array.isArray(body.targetOrder)) {
      const bySlug = new Map([...target, ...moving].map((chapter: any) => [chapter.chapterSlug, chapter]));
      const order = body.targetOrder.map((value: unknown) => slugOrThrow(value, "Chapter slug"));
      if (order.length !== bySlug.size || new Set(order).size !== order.length || order.some((slug: string) => !bySlug.has(slug))) {
        return NextResponse.json({ error: `The chapter list of “${to.title}” has changed. Refresh the page and try again.` }, { status: 409 });
      }
      newTarget = order.map((slug: string) => bySlug.get(slug));
    } else {
      const insertAt = body.position === "start" ? 0
        : Number.isInteger(body.position) ? Math.min(Math.max(0, body.position), target.length)
        : target.length;
      newTarget = [...target.slice(0, insertAt), ...moving, ...target.slice(insertAt)];
    }
    const movingIds = new Set(moving.map((chapter: any) => String(chapter._id)));
    await chapters.bulkWrite([
      ...newTarget.map((chapter: any, index: number) => ({
        updateOne: { filter: { _id: chapter._id }, update: { $set: { ...(movingIds.has(String(chapter._id)) ? { volumeId: to._id } : {}), sortOrder: index + 1, updatedAt: now } } }
      })),
      ...remaining.map((chapter: any, index: number) => ({
        updateOne: { filter: { _id: chapter._id }, update: { $set: { sortOrder: index + 1, updatedAt: now } } }
      }))
    ]);

    const count = moving.length;
    const moved = `Moved ${count} ${count === 1 ? "chapter" : "chapters"} to “${to.title}”.`;
    // The chapters have moved at this point; a failure here only affects saved reading positions, so report it without failing the move.
    try {
      await moveReaderState(db, projectSlug, fromVolumeSlug, toVolumeSlug, moving.map((chapter: any) => chapter.chapterSlug));
    } catch {
      return NextResponse.json({ message: moved + " Saved reading progress for them could not be carried over." });
    }
    return NextResponse.json({ message: moved });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not move chapters." }, { status: 400 });
  }
}

// Reading progress, bookmarks, highlights and notes are stored per "project:volume:chapter" key (with _id "progress:" + key).
// _id cannot be updated, so each record is copied to its new key and the old one removed.
// A record that already exists under the new key is kept as it is.
async function moveReaderState(db: Awaited<ReturnType<typeof getDatabase>>, projectSlug: string, fromVolumeSlug: string, toVolumeSlug: string, chapterSlugs: string[]) {
  const state = db.collection<any>("reader_state");
  const oldKeys = chapterSlugs.map(slug => `${projectSlug}:${fromVolumeSlug}:${slug}`);
  // Highlights and notes have their own ids, so only their chapter key changes.
  await Promise.all(chapterSlugs.map(slug => state.updateMany({ kind: "highlight", chapterKey: `${projectSlug}:${fromVolumeSlug}:${slug}` }, { $set: { chapterKey: `${projectSlug}:${toVolumeSlug}:${slug}` } })));
  const records = await state.find({ kind: "progress", chapterKey: { $in: oldKeys } }).toArray();
  if (!records.length) return;
  await state.bulkWrite(records.flatMap((record: any) => {
    const chapterKey = `${projectSlug}:${toVolumeSlug}:${record.chapterKey.split(":")[2]}`;
    const { _id, ...rest } = record;
    return [
      { updateOne: { filter: { _id: "progress:" + chapterKey }, update: { $setOnInsert: { ...rest, chapterKey } }, upsert: true } },
      { deleteOne: { filter: { _id } } }
    ];
  }), { ordered: true });
}
