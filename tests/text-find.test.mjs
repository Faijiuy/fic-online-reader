import test from "node:test";
import assert from "node:assert/strict";
import { findInText, replaceInText } from "../lib/text-find.ts";

const replaced = (text, find, replacement, options) => replaceInText(text, findInText(text, find, options).matches, replacement);

test("Thai whole word: เขา on its own, not inside ภูเขา", () => {
  const text = "เขาเดินขึ้นภูเขา แล้วเขาก็ยิ้ม";
  const result = findInText(text, "เขา", { wholeWord: true });
  assert.equal(result.matches.length, 2);
  assert.equal(result.skipped.insideWord, 1);
  assert.equal(replaced(text, "เขา", "เธอ", { wholeWord: true }), "เธอเดินขึ้นภูเขา แล้วเธอก็ยิ้ม");
});
test("without whole word, every place matches (as before)", () => {
  assert.equal(findInText("เขาเดินขึ้นภูเขา", "เขา").matches.length, 2);
});
test("never splits a letter from its tone mark or vowel sign", () => {
  const result = findInText("แก้วใบนี้ของแก", "แก", { wholeWord: false });
  assert.equal(result.matches.length, 1); // the last แก; แก้ว keeps its tone mark
  assert.equal(result.skipped.splitsLetter, 1);
});
test("a name the dictionary does not know still matches whole", () => {
  const text = "ฮยอนโจเดินมา ฮยอนโจยิ้ม";
  assert.equal(findInText(text, "ฮยอนโจ", { wholeWord: true }).matches.length, 2);
});
test("English whole word and case", () => {
  assert.equal(replaced("Tom and Tommy met tom.", "tom", "Tim", { wholeWord: true }), "Tim and Tommy met Tim.");
  assert.equal(replaced("Tom and tom", "Tom", "X", { matchCase: true }), "X and tom");
});
