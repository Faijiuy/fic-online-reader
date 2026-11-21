import { MongoClient, type Db } from "mongodb";

declare global {
  // eslint-disable-next-line no-var
  var _ficReaderMongoClientPromise: Promise<MongoClient> | undefined;
}

let clientPromise: Promise<MongoClient> | undefined;
let indexesReady: Promise<void> | undefined;

// Without these, every chapter / outline lookup scans whole collections (including chapter text).
// createIndex is a no-op when the index already exists; failures (permissions, name clashes) are ignored.
function ensureIndexes(db: Db): Promise<void> {
  indexesReady ??= Promise.allSettled([
    db.collection("projects").createIndex({ slug: 1 }, { name: "projects_slug" }),
    db.collection("volumes").createIndex({ projectId: 1, slug: 1 }, { name: "volumes_project_slug" }),
    db.collection("volumes").createIndex({ projectId: 1, sortOrder: 1 }, { name: "volumes_project_order" }),
    db.collection("chapters").createIndex({ volumeId: 1, chapterSlug: 1 }, { name: "chapters_volume_slug" }),
    db.collection("chapters").createIndex({ volumeId: 1, sortOrder: 1 }, { name: "chapters_volume_order" })
  ]).then(() => undefined);
  return indexesReady;
}

export async function getDatabase(): Promise<Db> {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("Missing MONGODB_URI environment variable.");
  if (process.env.NODE_ENV === "development") {
    if (!global._ficReaderMongoClientPromise) {
      global._ficReaderMongoClientPromise = new MongoClient(uri).connect();
    }
    clientPromise = global._ficReaderMongoClientPromise;
  } else if (!clientPromise) {
    clientPromise = new MongoClient(uri).connect();
  }
  const client = await clientPromise;
  const db = client.db("fic_online_reader");
  await ensureIndexes(db);
  return db;
}
