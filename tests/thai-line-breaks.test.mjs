import test from "node:test";
import assert from "node:assert/strict";
import { keepThaiNamesTogether } from "../lib/thai-line-breaks.ts";

const WJ = "⁠";
const names = Array.from({ length: 5 }, () => "ฮยอนโจบอกว่าจำไม่ได้ ซอรยองกลับจำได้แม่น").join("\n\n");

test("text without Thai is returned unchanged", () => {
  const text = "Hyeonjo said he could not remember.";
  assert.equal(keepThaiNamesTogether(text), text);
});

test("only invisible word joiners are added; the text itself is unchanged", () => {
  assert.equal(keepThaiNamesTogether(names).replaceAll(WJ, ""), names);
});

test("a lone consonant piece is never left at a line break (ฮ|ยอนโจ, ซอ|ร|ยอง)", () => {
  const once = keepThaiNamesTogether("ฮยอนโจบอกว่า ซอรยองกลับ");
  assert.ok(once.includes("ฮ" + WJ + "ยอน"));
  assert.ok(once.includes("ซอ" + WJ + "ร" + WJ + "ยอง"));
});

test("repeated names are kept whole", () => {
  const output = keepThaiNamesTogether(names);
  assert.ok(output.includes("ฮ" + WJ + "ยอน" + WJ + "โจ"));
  assert.ok(output.includes("ซอ" + WJ + "ร" + WJ + "ยอง"));
});

test("joined groups stay short (at most 12 characters), so lines can still break", () => {
  const long = Array.from({ length: 6 }, () => "ฮยอนโจซอรยองจงอินดาอินยูนา").join(" ");
  const output = keepThaiNamesTogether(long);
  assert.equal(output.replaceAll(WJ, ""), long);
  const segmenter = new Intl.Segmenter("th", { granularity: "word" });
  for (const run of output.split(" ")) {
    // Walk the pieces; a piece preceded by a joiner continues the current group.
    let position = 0, group = 0;
    for (const { segment } of segmenter.segment(run.replaceAll(WJ, ""))) {
      if (run[position] === WJ) { position++; group += segment.length; } else group = segment.length;
      position += segment.length;
      assert.ok(group <= 12, "group longer than 12 characters in " + run);
    }
  }
});

test("listed character names are never broken, even when they appear once", () => {
  const output = keepThaiNamesTogether("มินจีกลับบ้าน แล้วฮันซึลก็ตามมา", ["มินจี", "ฮันซึล", "Hansol"]);
  assert.equal(output.replaceAll(WJ, ""), "มินจีกลับบ้าน แล้วฮันซึลก็ตามมา");
  assert.ok(output.includes("มิ" + WJ + "น" + WJ + "จี"));
  assert.ok(output.includes("ฮั" + WJ + "น" + WJ + "ซึ" + WJ + "ล"));
  // Joiners sit between letters, never between a letter and its vowel/tone mark.
  assert.ok(!/\u2060[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/.test(output));
});
