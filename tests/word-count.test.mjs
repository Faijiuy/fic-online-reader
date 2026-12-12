import test from "node:test";
import assert from "node:assert/strict";
import { countWords } from "../lib/word-count.ts";

test("English is counted by spaces, as before", () => {
  assert.equal(countWords("  The crown had access to many forms of self-deception.  "), 9);
  assert.equal(countWords(""), 0);
});

test("Thai is counted by words, not by spaces", () => {
  // "จงอินวางชามซุปสาหร่ายลงบนโต๊ะ" has no spaces but several words.
  assert.ok(countWords("จงอินวางชามซุปสาหร่ายลงบนโต๊ะ") >= 5);
  assert.ok(countWords("ข้างในเป็นอัลบั้มปกผ้าสีเขียว ทรงกว้างพอจะกางพาดตักได้") > 2 * 2);
});
