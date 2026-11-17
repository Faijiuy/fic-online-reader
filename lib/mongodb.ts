import { MongoClient, type Db } from "mongodb";

declare global {
  // eslint-disable-next-line no-var
  var _ficReaderMongoClientPromise: Promise<MongoClient> | undefined;
}

let clientPromise: Promise<MongoClient> | undefined;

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
  return client.db("fic_online_reader");
}
