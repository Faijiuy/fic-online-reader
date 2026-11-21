import test from "node:test";
import assert from "node:assert/strict";
import { attachVolumes, getProjectsWithVolumes, getProjectWithVolumes } from "../lib/content-store.ts";

// ---- tiny in-memory stand-in for the parts of the Mongo driver this code uses ----
function matches(doc, filter) {
  return Object.entries(filter).every(([key, cond]) => {
    if (cond && typeof cond === "object" && "$in" in cond) return cond.$in.some(value => String(value) === String(doc[key]));
    if (cond && typeof cond === "object" && "$ne" in cond) return doc[key] !== cond.$ne;
    return String(doc[key]) === String(cond);
  });
}
function fakeDb(data, counter) {
  return { collection: name => ({
    find(filter = {}, options = {}) {
      counter.queries++;
      let rows = data[name].filter(doc => matches(doc, filter));
      const cursor = {
        sort(spec) { rows = [...rows].sort((a, b) => { for (const [k, dir] of Object.entries(spec)) { const x = a[k] ?? 0, y = b[k] ?? 0; if (x !== y) return (x < y ? -1 : 1) * dir; } return 0; }); return cursor; },
        async toArray() { const p = options.projection; return rows.map(doc => { if (!p) return { ...doc }; const out = { _id: doc._id }; for (const k of Object.keys(p)) if (p[k] && k in doc) out[k] = doc[k]; return out; }); }
      };
      return cursor;
    },
    async findOne(filter) { counter.queries++; const doc = data[name].find(item => matches(item, filter)); return doc ? { ...doc } : null; }
  }) };
}

// ---- reference: the previous implementation (one chapters query per volume per project) ----
async function oldGetProjectWithVolumes(db, slug, includeDisabled = false) {
  const project = await db.collection("projects").findOne({ slug, ...(includeDisabled ? {} : { disabled: { $ne: true } }) });
  if (!project) return null;
  const volumes = await db.collection("volumes").find({ projectId: project._id, ...(includeDisabled ? {} : { disabled: { $ne: true } }) }).sort({ sortOrder: 1, _id: 1 }).toArray();
  const hydrated = await Promise.all(volumes.map(async volume => {
    const chapters = await db.collection("chapters").find({ volumeId: volume._id, ...(includeDisabled ? {} : { disabled: { $ne: true } }) }, { projection: { chapterSlug: 1, title: 1, wordCount: 1, published: 1, sortOrder: 1, authorNotes: 1, tags: 1, disabled: 1 } }).sort({ sortOrder: 1, _id: 1 }).toArray();
    const { _id, projectId, ...publicVolume } = volume;
    return { ...publicVolume, chapters: chapters.map(c => ({ slug: c.chapterSlug, title: c.title, wordCount: c.wordCount, published: c.published, sortOrder: c.sortOrder, authorNotes: c.authorNotes, tags: c.tags, disabled: c.disabled === true })) };
  }));
  const { _id, ...publicProject } = project;
  return { ...publicProject, volumes: hydrated };
}

const data = {
  projects: [
    { _id: "p1", slug: "alpha", title: "Alpha", status: "In progress" },
    { _id: "p2", slug: "beta", title: "Beta", disabled: true },
    { _id: "p3", slug: "empty", title: "No volumes" },
    { _id: "p4", slug: "gamma", title: "Gamma" }
  ],
  volumes: [
    { _id: "v1", projectId: "p1", slug: "volume-1", title: "Vol 1", sortOrder: 1 },
    { _id: "v2", projectId: "p1", slug: "volume-2", title: "Vol 2", sortOrder: 2, disabled: true },
    { _id: "v3", projectId: "p1", slug: "volume-0", title: "Vol 0", sortOrder: 1 },
    { _id: "v4", projectId: "p2", slug: "volume-1", title: "B1", sortOrder: 1 },
    { _id: "v5", projectId: "p4", slug: "volume-1", title: "G1", sortOrder: 1 },
    { _id: "v6", projectId: "p4", slug: "volume-2", title: "G2 (no chapters)", sortOrder: 2 }
  ],
  chapters: [
    { _id: "c1", volumeId: "v1", chapterSlug: "chapter-2", title: "Two", markdown: "x".repeat(50), wordCount: 5, published: true, sortOrder: 2, tags: ["a"] },
    { _id: "c2", volumeId: "v1", chapterSlug: "chapter-1", title: "One", markdown: "x", wordCount: 3, published: true, sortOrder: 1, authorNotes: "note" },
    { _id: "c3", volumeId: "v1", chapterSlug: "chapter-3", title: "Three", markdown: "x", published: false, sortOrder: 3, disabled: true },
    { _id: "c4", volumeId: "v1", chapterSlug: "tie-b", title: "Tie B", markdown: "x", published: true, sortOrder: 4 },
    { _id: "c5", volumeId: "v1", chapterSlug: "tie-a", title: "Tie A", markdown: "x", published: true, sortOrder: 4 },
    { _id: "c6", volumeId: "v2", chapterSlug: "chapter-1", title: "Hidden volume", markdown: "x", published: true, sortOrder: 1 },
    { _id: "c7", volumeId: "v3", chapterSlug: "prologue", title: "Prologue", markdown: "x", published: true, sortOrder: 1 },
    { _id: "c8", volumeId: "v5", chapterSlug: "chapter-1", title: "G one", markdown: "x", published: true, sortOrder: 1 }
  ]
};

for (const includeDisabled of [true, false]) {
  test(`one project matches the previous output (includeDisabled=${includeDisabled})`, async () => {
    for (const slug of ["alpha", "beta", "empty", "gamma", "missing"]) {
      const expected = await oldGetProjectWithVolumes(fakeDb(data, { queries: 0 }), slug, includeDisabled);
      const actual = await getProjectWithVolumes(fakeDb(data, { queries: 0 }), slug, includeDisabled);
      assert.deepEqual(JSON.parse(JSON.stringify(actual)), JSON.parse(JSON.stringify(expected)), slug);
    }
  });
  test(`all projects match the previous output (includeDisabled=${includeDisabled})`, async () => {
    const db = fakeDb(data, { queries: 0 });
    const projects = await db.collection("projects").find(includeDisabled ? {} : { disabled: { $ne: true } }).sort({ _id: 1 }).toArray();
    const expected = await Promise.all(projects.map(project => oldGetProjectWithVolumes(fakeDb(data, { queries: 0 }), project.slug, includeDisabled)));
    const actual = await getProjectsWithVolumes(fakeDb(data, { queries: 0 }), includeDisabled);
    assert.deepEqual(JSON.parse(JSON.stringify(actual)), JSON.parse(JSON.stringify(expected)));
  });
}

test("no chapter text is returned and the query count no longer grows with volumes", async () => {
  const counter = { queries: 0 };
  const result = await getProjectsWithVolumes(fakeDb(data, counter), true);
  assert.equal(JSON.stringify(result).includes("markdown"), false);
  assert.equal(counter.queries, 3); // projects + volumes + chapters, however many projects and volumes exist
});

test("a project with no volumes skips the chapters query", async () => {
  const counter = { queries: 0 };
  const [result] = await attachVolumes(fakeDb(data, counter), [data.projects[2]], true);
  assert.deepEqual(result.volumes, []);
  assert.equal(counter.queries, 1);
});
