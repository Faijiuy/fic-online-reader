import type { Collection } from "mongodb";
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
let favoriteSchemaReady = false;

function json(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store, max-age=0" } });
}

async function ensureFavoriteSchema(collection: Collection<any>) {
  if (favoriteSchemaReady) return;

  // Convert the previous one-document-per-browser shape to one ObjectId
  // document per project before creating the unique constraint.
  const legacyRecords = await collection.find({ $or: [{ favorites: { $exists: true } }, { ownerId: { $exists: true } }] }).toArray();
  for (const record of legacyRecords) {
    const slugs = Array.isArray(record.favorites)
      ? record.favorites.filter((slug: unknown): slug is string => typeof slug === "string" && SLUG_PATTERN.test(slug))
      : typeof record.projectSlug === "string" && SLUG_PATTERN.test(record.projectSlug) ? [record.projectSlug] : [];
    const now = new Date();
    for (const projectSlug of slugs) {
      await collection.updateOne(
        { projectSlug },
        { $set: { updatedAt: now }, $setOnInsert: { createdAt: record.createdAt ?? now } },
        { upsert: true }
      );
    }
    await collection.deleteOne({ _id: record._id });
  }

  await collection.createIndex({ projectSlug: 1 }, { unique: true, name: "project_favorite_unique" });
  favoriteSchemaReady = true;
}

async function favoritesFor(collection: Collection<any>) {
  const records = await collection.find({ projectSlug: { $exists: true } }, { projection: { projectSlug: 1, _id: 0 } }).toArray();
  return records.map((record: { projectSlug?: string }) => record.projectSlug).filter((slug: unknown): slug is string => typeof slug === "string");
}

export async function GET(_request: NextRequest) {
  try {
    const collection = (await getDatabase()).collection<any>("reader_favorites");
    await ensureFavoriteSchema(collection);
    return json({ favorites: await favoritesFor(collection) });
  } catch {
    return json({ error: "Could not load favorites." }, 503);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const db = await getDatabase();
    const collection = db.collection<any>("reader_favorites");
    await ensureFavoriteSchema(collection);
    const now = new Date();

    if (body.action === "sync") {
      if (!Array.isArray(body.favorites) || body.favorites.length > 2000 || body.favorites.some((slug: unknown) => typeof slug !== "string" || !SLUG_PATTERN.test(slug))) {
        return json({ error: "Favorite list is invalid." }, 400);
      }
      const slugs = [...new Set(body.favorites as string[])];
      for (const projectSlug of slugs) {
        await collection.updateOne(
          { projectSlug },
          { $set: { updatedAt: now }, $setOnInsert: { createdAt: now } },
          { upsert: true }
        );
      }
    } else {
      if (typeof body.slug !== "string" || !SLUG_PATTERN.test(body.slug) || typeof body.favorite !== "boolean") {
        return json({ error: "Favorite update is invalid." }, 400);
      }
      if (body.favorite && !(await db.collection("projects").findOne({ slug: body.slug }, { projection: { _id: 1 } }))) {
        return json({ error: "Project not found." }, 404);
      }
      if (body.favorite) {
        await collection.updateOne(
          { projectSlug: body.slug },
          { $set: { updatedAt: now }, $setOnInsert: { createdAt: now } },
          { upsert: true }
        );
      } else {
        await collection.deleteOne({ projectSlug: body.slug });
      }
    }

    return json({ favorites: await favoritesFor(collection) });
  } catch {
    return json({ error: "Could not save favorites." }, 503);
  }
}
