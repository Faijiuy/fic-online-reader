import { MongoClient } from "mongodb";

const uri = process.env.MONGODB_URI;
if (!uri) throw new Error("Set MONGODB_URI before running this script.");

const mappings = new Map([
  ["In collection", "To read"],
  ["Not started", "To read"],
  ["Ongoing", "In progress"],
  ["Cancelled", "On hiatus"],
  ["Dropped", "On hiatus"],
]);
const apply = process.argv.includes("--apply");
const client = new MongoClient(uri);

try {
  await client.connect();
  const projects = client.db("fic_online_reader").collection("projects");
  let matched = 0;
  for (const [oldStatus, newStatus] of mappings) {
    const filter = { status: { $regex: `^${oldStatus.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" } };
    const count = await projects.countDocuments(filter);
    matched += count;
    console.log(`${oldStatus} → ${newStatus}: ${count} project(s)${apply ? "" : " (dry run)"}`);
    if (apply && count) await projects.updateMany(filter, { $set: { status: newStatus, updatedAt: new Date() } });
  }
  const missingStatusFilter = { $or: [{ status: { $exists: false } }, { status: null }, { status: "" }] };
  const missingCount = await projects.countDocuments(missingStatusFilter);
  matched += missingCount;
  console.log(`Missing status → To read: ${missingCount} project(s)${apply ? "" : " (dry run)"}`);
  if (apply && missingCount) await projects.updateMany(missingStatusFilter, { $set: { status: "To read", updatedAt: new Date() } });
  console.log(apply ? `Updated ${matched} project(s).` : `Dry run found ${matched} project(s). Re-run with --apply to update them.`);
} finally {
  await client.close();
}
