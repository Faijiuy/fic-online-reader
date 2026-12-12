import test from "node:test";
import assert from "node:assert/strict";
import { filterContentTree, normalizeSearch } from "../lib/search-tree.ts";

const projects = [
  { title: "The Crown He Never Knew", slug: "the-crown", volumes: [
    { title: "Volume 1", slug: "volume-1", chapters: [{ title: "Prologue", slug: "prologue" }, { title: "Rain", slug: "rain" }] },
    { title: "Interlude", slug: "interlude", chapters: [{ title: "Café night", slug: "cafe-night" }] }
  ] },
  { title: "Other Story", slug: "other", volumes: [{ title: "Book One", slug: "book-one", chapters: [{ title: "Rainfall", slug: "rainfall" }] }] }
];

test("empty query keeps everything", () => {
  const result = filterContentTree(projects, "  ");
  assert.equal(result.projects, projects);
  assert.equal(result.matches, 0);
});

test("a matching project is kept whole and nothing is opened for it", () => {
  const result = filterContentTree(projects, "crown");
  assert.deepEqual(result.projects.map(project => project.slug), ["the-crown"]);
  assert.equal(result.projects[0], projects[0]);
  assert.equal(result.open.size, 0);
});

test("a matching volume is kept whole inside its project, which is opened", () => {
  const result = filterContentTree(projects, "interlude");
  assert.deepEqual(result.projects[0].volumes.map(volume => volume.slug), ["interlude"]);
  assert.equal(result.projects[0].volumes[0].chapters.length, 1);
  assert.deepEqual([...result.open], ["the-crown"]);
});

test("matching chapters are kept with the path to them, across projects", () => {
  const result = filterContentTree(projects, "RAIN");
  assert.deepEqual(result.projects.map(project => project.slug), ["the-crown", "other"]);
  assert.deepEqual(result.projects[0].volumes.map(volume => volume.chapters.map(chapter => chapter.slug)), [["rain"]]);
  assert.deepEqual([...result.open].sort(), ["other", "other|book-one", "the-crown", "the-crown|volume-1"]);
  assert.equal(result.matches, 2);
});

test("ignores accents and case", () => {
  assert.equal(normalizeSearch("Café"), "cafe");
  assert.equal(filterContentTree(projects, "cafe").matches, 1);
});

test("no matches gives an empty list", () => {
  assert.deepEqual(filterContentTree(projects, "zzz").projects, []);
});

test("projectsOnly matches project titles and slugs only, keeping each project whole", () => {
  const byTitle = filterContentTree(projects, "crown", { projectsOnly: true });
  assert.deepEqual(byTitle.projects, [projects[0]]);
  assert.equal(byTitle.matches, 1);
  assert.equal(byTitle.open.size, 0);
  assert.deepEqual(filterContentTree(projects, "other", { projectsOnly: true }).projects, [projects[1]]);
  assert.deepEqual(filterContentTree(projects, "rain", { projectsOnly: true }).projects, []); // chapter titles are not searched
});
