import test from "node:test";
import assert from "node:assert/strict";
import { withoutRepeatedTitle } from "../lib/chapter-text.ts";

test("drops a first heading that repeats the chapter title", () => {
  assert.equal(withoutRepeatedTitle("# Chapter 1 — วันเกิด\n\nวันพุธที่ 14\n\nต่อ", "Chapter 1 — วันเกิด"), "วันพุธที่ 14\n\nต่อ");
  assert.equal(withoutRepeatedTitle("\n## CHAPTER 1: Rain ##\nText", "Chapter 1 — rain"), "Text");
});

test("keeps the heading when it differs, or when the text does not start with a heading", () => {
  assert.equal(withoutRepeatedTitle("# Part One\n\nText", "Chapter 1"), "# Part One\n\nText");
  assert.equal(withoutRepeatedTitle("Text first\n\n# Chapter 1", "Chapter 1"), "Text first\n\n# Chapter 1");
  assert.equal(withoutRepeatedTitle("# Chapter 1", ""), "# Chapter 1");
});
