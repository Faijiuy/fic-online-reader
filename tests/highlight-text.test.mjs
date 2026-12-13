import test from "node:test";
import assert from "node:assert/strict";
import { findOccurrence, occurrenceBefore, stripJoiners } from "../lib/highlight-text.ts";

test("finds the right copy of repeated words", () => {
  const flat = "rain fell. rain stopped. rain again.";
  assert.equal(findOccurrence(flat, "rain", 0), 0);
  assert.equal(findOccurrence(flat, "rain", 2), 25);
  assert.equal(occurrenceBefore(flat, "rain", 25), 2);
  assert.equal(findOccurrence(flat, "rain", findOccurrence(flat, "rain", 1) === 11 ? 1 : 0), 11);
});

test("falls back to the first copy when the saved copy no longer exists; -1 when the words are gone", () => {
  assert.equal(findOccurrence("one rain", "rain", 5), 4);
  assert.equal(findOccurrence("sunny", "rain", 0), -1);
});

test("word joiners are ignored", () => {
  assert.equal(stripJoiners("ฮ⁠ยอน⁠โจ"), "ฮยอนโจ");
});
