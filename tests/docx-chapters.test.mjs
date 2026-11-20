import test from "node:test";
import assert from "node:assert/strict";
import { splitDocxIntoVolumeGroups, splitDocxIntoChapters } from "../lib/docx-chapters.ts";

const summary = groups => groups.map(g => ({ volume: g.volumeTitle, number: g.volumeNumber, chapters: g.chapters.map(c => c.slug) }));

// ---- existing behaviour (must not change) ----
test("one volume heading, several chapters", () => {
  const groups = splitDocxIntoVolumeGroups(["VOLUME I — Start", "CHAPTER 1 — A", "body 1", "CHAPTER 2 — B", "body 2"], "");
  assert.deepEqual(summary(groups), [{ volume: "Volume I — Start", number: 1, chapters: ["chapter-1", "chapter-2"] }]);
});
test("two different volumes stay separate groups", () => {
  const groups = splitDocxIntoVolumeGroups(["VOLUME 1", "CHAPTER 1 — A", "x", "VOLUME 2", "CHAPTER 1 — B", "y"], "");
  assert.deepEqual(summary(groups), [
    { volume: "Volume 1", number: 1, chapters: ["chapter-1"] },
    { volume: "Volume 2", number: 2, chapters: ["chapter-1"] }
  ]);
});
test("no volume heading uses fallback volume", () => {
  const groups = splitDocxIntoVolumeGroups(["CHAPTER 3 — A", "x"], "volume-2");
  assert.deepEqual(summary(groups), [{ volume: "volume-2", number: null, chapters: ["chapter-3"] }]);
});
test("table of contents before first heading is dropped", () => {
  const groups = splitDocxIntoVolumeGroups(["CHAPTER 1", "CHAPTER 2", "VOLUME 1", "CHAPTER 1 — A", "x", "CHAPTER 2 — B", "y"], "");
  assert.deepEqual(summary(groups), [{ volume: "Volume 1", number: 1, chapters: ["chapter-1", "chapter-2"] }]);
});
test("duplicate chapter number inside one volume throws", () => {
  assert.throws(() => splitDocxIntoVolumeGroups(["VOLUME 1", "CHAPTER 1 — A", "x", "CHAPTER 1 — B", "y"], ""), /Duplicate chapter numbers/);
});
test("chapters before first heading without fallback throw", () => {
  assert.throws(() => splitDocxIntoVolumeGroups(["CHAPTER 1 — A", "x", "VOLUME 2", "CHAPTER 1 — B", "y"], ""), /before the first VOLUME heading/);
});
test("no headings throws", () => {
  assert.throws(() => splitDocxIntoVolumeGroups(["just text"], ""), /No chapter headings/);
  assert.throws(() => splitDocxIntoChapters(["just text"]), /No chapter headings/);
});
test("a repeated title line without a repeated volume heading is left untouched", () => {
  const groups = splitDocxIntoVolumeGroups(["VOLUME 1", "CHAPTER 1 — A", "THE FALLEN STAR", "x"], "");
  assert.match(groups[0].chapters[0].markdown, /THE FALLEN STAR/);
});

// ---- repeated header block before every chapter ----
const HEADER = ["THE FALLEN STAR", "VOLUME II — THE BROTHERS WHO STAY"];
const repeated = [
  ...HEADER, "CHAPTER 19 — Smoke", "Nineteen body.",
  ...HEADER, "CHAPTER 20 — Ash", "Twenty body.",
  ...HEADER, "CHAPTER 21 — Dust", "Twenty-one body."
];
test("repeated header block merges into one group in document order", () => {
  const groups = splitDocxIntoVolumeGroups(repeated, "");
  assert.deepEqual(summary(groups), [{ volume: "Volume II — THE BROTHERS WHO STAY", number: 2, chapters: ["chapter-19", "chapter-20", "chapter-21"] }]);
});
test("repeated book-title line is not chapter content", () => {
  const chapters = splitDocxIntoVolumeGroups(repeated, "")[0].chapters;
  for (const chapter of chapters) assert.doesNotMatch(chapter.markdown, /THE FALLEN STAR/);
  assert.equal(chapters[0].markdown, "# Chapter 19 — Smoke\n\nNineteen body.\n");
  assert.equal(chapters[2].markdown, "# Chapter 21 — Dust\n\nTwenty-one body.\n");
});
test("repeated header with the same chapter number twice still throws", () => {
  const doc = [...HEADER, "CHAPTER 19 — A", "x", ...HEADER, "CHAPTER 19 — B", "y"];
  assert.throws(() => splitDocxIntoVolumeGroups(doc, ""), /Duplicate chapter numbers/);
});
test("same volume number with a different title is ambiguous and still throws", () => {
  const doc = ["VOLUME II — ONE", "CHAPTER 1 — A", "x", "VOLUME II — TWO", "CHAPTER 2 — B", "y"];
  assert.throws(() => splitDocxIntoVolumeGroups(doc, ""), /same volume/i);
});
test("merging keeps other volumes separate", () => {
  const doc = [...HEADER, "CHAPTER 1 — A", "a", ...HEADER, "CHAPTER 2 — B", "b", "VOLUME III", "CHAPTER 1 — C", "c"];
  assert.deepEqual(summary(splitDocxIntoVolumeGroups(doc, "")).map(g => g.chapters), [["chapter-1", "chapter-2"], ["chapter-1"]]);
});
