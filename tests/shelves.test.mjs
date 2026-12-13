import test from "node:test";
import assert from "node:assert/strict";
import { sanitizeShelves } from "../lib/shelves.ts";

test("keeps valid shelves, drops bad ids, names and slugs", () => {
  assert.deepEqual(sanitizeShelves([
    { id: "re-read", name: "  Re-read  ", projectSlugs: ["the-lost-heir", "the-lost-heir", "Bad Slug", 5] },
    { id: "re-read", name: "duplicate id", projectSlugs: [] },
    { id: "BAD ID", name: "x", projectSlugs: [] },
    { id: "empty", name: "   ", projectSlugs: [] }
  ]), [{ id: "re-read", name: "Re-read", projectSlugs: ["the-lost-heir"] }]);
  assert.deepEqual(sanitizeShelves("nope"), []);
});
