import test from "node:test";
import assert from "node:assert/strict";
import { dedicatedVolume, splitDocxIntoVolumeGroups, splitDocxIntoChapters } from "../lib/docx-chapters.ts";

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

// ---- heading block written as ONE paragraph with line breaks (Shift+Enter in Word) ----
const DATE = "SUNDAY, 29 NOVEMBER 2026 | MORNING | APARTMENT, SEOUL, SOUTH KOREA";
test("CHAPTER / title / date on separate lines of one paragraph", () => {
  const groups = splitDocxIntoVolumeGroups(["CHAPTER 10\nA QUESTION KEPT QUIET\n" + DATE, "Gabriel woke before the alarm."], "volume-1");
  assert.deepEqual(summary(groups), [{ volume: "volume-1", number: null, chapters: ["chapter-10"] }]);
  assert.equal(groups[0].chapters[0].displayTitle, "Chapter 10 — A QUESTION KEPT QUIET");
  assert.equal(groups[0].chapters[0].markdown, "# Chapter 10 — A QUESTION KEPT QUIET\n\n" + DATE + "\n\nGabriel woke before the alarm.\n");
});
test("title on the second line, date as its own paragraph", () => {
  const groups = splitDocxIntoVolumeGroups(["CHAPTER 10\nA QUESTION KEPT QUIET", DATE, "Body."], "volume-1");
  assert.equal(groups[0].chapters[0].displayTitle, "Chapter 10 — A QUESTION KEPT QUIET");
});
test("same result as the heading lines written as separate paragraphs", () => {
  const joined = splitDocxIntoVolumeGroups(["VOLUME I", "CHAPTER 10\nA QUESTION KEPT QUIET", DATE, "Body."], "");
  const separate = splitDocxIntoVolumeGroups(["VOLUME I", "CHAPTER 10", "A QUESTION KEPT QUIET", DATE, "Body."], "");
  assert.deepEqual(joined, separate);
});
test("single-chapter upload path also accepts line-break headings", () => {
  const chapters = splitDocxIntoChapters(["CHAPTER 10\nA QUESTION KEPT QUIET", "Body."]);
  assert.equal(chapters[0].displayTitle, "Chapter 10 — A QUESTION KEPT QUIET");
});
test("repeated header block written with line breaks still merges into one volume", () => {
  const block = n => "THE FALLEN STAR\nVOLUME II — THE BROTHERS WHO STAY\nCHAPTER " + n + " — T" + n;
  const groups = splitDocxIntoVolumeGroups([block(19), "one", block(20), "two", block(21), "three"], "");
  assert.deepEqual(summary(groups), [{ volume: "Volume II — THE BROTHERS WHO STAY", number: 2, chapters: ["chapter-19", "chapter-20", "chapter-21"] }]);
  for (const chapter of groups[0].chapters) assert.doesNotMatch(chapter.markdown, /THE FALLEN STAR/);
});
test("ordinary body paragraphs with line breaks are left untouched", () => {
  const poem = "Roses are red\nViolets are blue";
  const groups = splitDocxIntoVolumeGroups(["VOLUME 1", "CHAPTER 1 — A", poem, "more"], "");
  assert.equal(groups[0].chapters[0].markdown, "# Chapter 1 — A\n\n" + poem + "\n\nmore\n");
});

// ---- text extraction from word/document.xml (line breaks and tabs between text pieces must survive) ----
import { paragraphsFromDocumentXml, plainText } from "../lib/docx-chapters.ts";
const para = inner => "<w:p><w:pPr><w:jc w:val=\"center\"/></w:pPr><w:r><w:rPr><w:b/></w:rPr>" + inner + "</w:r></w:p>";
test("a line break between two <w:t> pieces becomes a newline (not glued together)", () => {
  assert.deepEqual(paragraphsFromDocumentXml(para("<w:t>CHAPTER 07</w:t><w:br/><w:t>A FACE FROM NOWHERE</w:t>")).map(plainText), ["CHAPTER 07\nA FACE FROM NOWHERE"]);
});
test("a line break between separate runs becomes a newline", () => {
  assert.deepEqual(paragraphsFromDocumentXml("<w:p><w:r><w:t>CHAPTER 7</w:t></w:r><w:r><w:br/></w:r><w:r><w:t>THE TITLE</w:t></w:r></w:p>"), ["CHAPTER 7\nTHE TITLE"]);
});
test("tabs between text pieces are kept, tab stop definitions are ignored", () => {
  assert.deepEqual(paragraphsFromDocumentXml("<w:p><w:pPr><w:tabs><w:tab w:val=\"left\" w:pos=\"720\"/></w:tabs></w:pPr><w:r><w:t>A</w:t><w:tab/><w:t>B</w:t></w:r></w:p>"), ["A\tB"]);
});
test("xml entities are decoded, empty paragraphs stay empty, text with xml:space is read", () => {
  assert.deepEqual(paragraphsFromDocumentXml("<w:p><w:r><w:t xml:space=\"preserve\">Tom &amp; Jerry &quot;ok&quot; </w:t></w:r></w:p><w:p/>".replace("<w:p/>", "<w:p></w:p>")), ["Tom & Jerry \"ok\"", ""]);
});
test("your file's structure: CHAPTER NN / title in one run parses into chapters 7 to 9", () => {
  const chapter = (n, title) => para("<w:t>CHAPTER " + n + "</w:t><w:br/><w:t>" + title + "</w:t>") + "<w:p><w:r><w:t>THURSDAY, 26 NOVEMBER 2026 | MORNING | SEOUL, SOUTH KOREA</w:t></w:r></w:p><w:p><w:r><w:t>Body " + n + ".</w:t></w:r></w:p>";
  const xml = "<w:body>" + chapter("07", "A FACE FROM NOWHERE") + chapter("08", "AN UNEXPECTED CONVERSATION") + chapter("09", "THE SPACE AT THE TABLE") + "</w:body>";
  const groups = splitDocxIntoVolumeGroups(paragraphsFromDocumentXml(xml), "volume-1", "THE_FALLEN_STAR_V1_B3_Ch07-09.docx");
  assert.deepEqual(groups.map(g => g.chapters.map(c => c.displayTitle)), [["Chapter 7 — A FACE FROM NOWHERE", "Chapter 8 — AN UNEXPECTED CONVERSATION", "Chapter 9 — THE SPACE AT THE TABLE"]]);
  assert.equal(groups[0].volumeTitle, "volume-1");
});
test("soft line breaks inside a body paragraph no longer glue words together", () => {
  assert.deepEqual(paragraphsFromDocumentXml("<w:p><w:r><w:t>first line</w:t><w:br/><w:t>second line</w:t></w:r></w:p>"), ["first line\nsecond line"]);
});

// ---- numbers written as words ----
import { chapterHeadingOf, volumeNumber, volumeHeadingOf } from "../lib/docx-chapters.ts";
test("chapter headings with the number spelled out", () => {
  const cases = [["CHAPTER TEN", 10, ""], ["Chapter One — The Beginning", 1, "The Beginning"], ["chapter twenty-one: Smoke", 21, "Smoke"], ["Chapter Twenty One", 21, ""],
    ["CHAPTER ONE HUNDRED AND FIVE", 105, ""], ["Chapter Nineteen", 19, ""], ["CHAPTER FORTY-TWO - Ash", 42, "Ash"], ["Chapter Zero", 0, ""]];
  for (const [text, number, rest] of cases) { const heading = chapterHeadingOf(text); assert.ok(heading, text); assert.equal(heading.number, number, text); assert.equal(heading.title.replace(/^\s+/, ""), rest, text); }
});
test("digit headings behave as before", () => {
  assert.equal(chapterHeadingOf("CHAPTER 7").number, 7);
  assert.equal(chapterHeadingOf("Ch.12 — Title").number, 12);
  assert.equal(chapterHeadingOf("c_3").number, 3);
});
test("ordinary text is not mistaken for a spelled-out chapter heading", () => {
  for (const text of ["Chapter one began with rain.", "Cone", "Ch ten", "C one", "Chapter tenant", "Chapter One Two Brothers", "chapters of ten", "Tenth", "One day he left."]) assert.equal(chapterHeadingOf(text), null, text);
});
test("a spelled-out heading is parsed into a chapter with the same slug as digits", () => {
  const words = splitDocxIntoVolumeGroups(["VOLUME I", "CHAPTER TEN", "A QUESTION KEPT QUIET", "Body."], "");
  const digits = splitDocxIntoVolumeGroups(["VOLUME I", "CHAPTER 10", "A QUESTION KEPT QUIET", "Body."], "");
  assert.deepEqual(words, digits);
  assert.deepEqual(words[0].chapters.map(c => c.slug), ["chapter-10"]);
});
test("chapter line followed by a spelled-out chapter heading is not taken as its title", () => {
  const groups = splitDocxIntoVolumeGroups(["VOLUME I", "CHAPTER ONE", "CHAPTER TWO", "Body of two."], "");
  assert.deepEqual(groups[0].chapters.map(c => c.slug), ["chapter-1", "chapter-2"]);
});
test("volume headings with the number spelled out", () => {
  assert.equal(volumeHeadingOf("VOLUME TWO — THE BROTHERS WHO STAY").number, 2);
  assert.equal(volumeHeadingOf("Volume Three").number, 3);
  assert.equal(volumeHeadingOf("Vol. Twelve").number, 12);
  assert.equal(volumeHeadingOf("VOLUME II").number, 2);
  assert.equal(volumeHeadingOf("V two"), null);
  assert.equal(volumeHeadingOf("Volume Mixed Feelings"), null);
});
test("volume number from names spelled out, and digits still work", () => {
  assert.equal(volumeNumber("THE_FALLEN_STAR_Volume_Two_B1.docx"), 2);
  assert.equal(volumeNumber("Volume Five"), 5);
  assert.equal(volumeNumber("volume-3"), 3);
  assert.equal(volumeNumber("THE_FALLEN_STAR_V1_B3_Ch07-09.docx"), 1);
});
test("spelled-out volume heading groups chapters, and repeated headers still merge", () => {
  const block = n => ["THE FALLEN STAR", "VOLUME TWO — THE BROTHERS WHO STAY", "CHAPTER " + n];
  const groups = splitDocxIntoVolumeGroups([...block("NINETEEN"), "a", ...block("TWENTY"), "b"], "");
  assert.deepEqual(summary(groups), [{ volume: "Volume 2 — THE BROTHERS WHO STAY", number: 2, chapters: ["chapter-19", "chapter-20"] }]);
});

// ---- chapter heading FIRST, VOLUME line underneath it (THE_FALLEN_STAR_V2_V3_B8_Ch22-24 layout) ----
const D = "WEDNESDAY, 16 DECEMBER 2026 | BEFORE DAWN | APARTMENT, SEOUL, SOUTH KOREA";
const underChapter = [
  "Chapter 22 — The Grief That Stayed", "VOLUME II", D, "Body of 22.", "More of 22.",
  "Chapter 23 — A Schedule Abroad", "VOLUME III", D, "Body of 23.",
  "Chapter 24 — The Journey Goes Wrong", "VOLUME III", D, "Body of 24."
];
test("volume line under a chapter heading belongs to that chapter (22 in II, 23 and 24 in III)", () => {
  const groups = splitDocxIntoVolumeGroups(underChapter, "");
  assert.deepEqual(summary(groups), [
    { volume: "Volume II", number: 2, chapters: ["chapter-22"] },
    { volume: "Volume III", number: 3, chapters: ["chapter-23", "chapter-24"] }
  ]);
});
test("those chapters keep their date line and text", () => {
  const groups = splitDocxIntoVolumeGroups(underChapter, "");
  assert.equal(groups[0].chapters[0].markdown, "# Chapter 22 — The Grief That Stayed\n\n" + D + "\n\nBody of 22.\n\nMore of 22.\n");
  assert.equal(groups[1].chapters[0].markdown, "# Chapter 23 — A Schedule Abroad\n\n" + D + "\n\nBody of 23.\n");
  assert.equal(groups[1].chapters[1].markdown, "# Chapter 24 — The Journey Goes Wrong\n\n" + D + "\n\nBody of 24.\n");
});
test("chapter title on its own line, then the volume line, then the text", () => {
  const groups = splitDocxIntoVolumeGroups(["CHAPTER 22", "THE GRIEF THAT STAYED", "VOLUME II", D, "Body."], "");
  assert.deepEqual(summary(groups), [{ volume: "Volume II", number: 2, chapters: ["chapter-22"] }]);
  assert.equal(groups[0].chapters[0].displayTitle, "Chapter 22 — THE GRIEF THAT STAYED");
  assert.match(groups[0].chapters[0].markdown, /Body\./);
});
test("a single chapter with its volume line underneath", () => {
  const groups = splitDocxIntoVolumeGroups(["Chapter 22 — The Grief That Stayed", "VOLUME II", D, "Body of 22."], "");
  assert.deepEqual(summary(groups), [{ volume: "Volume II", number: 2, chapters: ["chapter-22"] }]);
});
test("volume heading followed directly by a chapter heading is unchanged (usual layout and table of contents)", () => {
  const usual = splitDocxIntoVolumeGroups(["VOLUME I", "CHAPTER 1 — A", "x", "VOLUME II", "CHAPTER 2 — B", "y"], "");
  assert.deepEqual(summary(usual), [{ volume: "Volume I", number: 1, chapters: ["chapter-1"] }, { volume: "Volume II", number: 2, chapters: ["chapter-2"] }]);
  const toc = splitDocxIntoVolumeGroups(["CHAPTER 1", "CHAPTER 2", "VOLUME 1", "CHAPTER 1 — A", "x", "CHAPTER 2 — B", "y"], "");
  assert.deepEqual(summary(toc), [{ volume: "Volume 1", number: 1, chapters: ["chapter-1", "chapter-2"] }]);
});
test("mixed: chapter-first for one chapter, volume-first for the next", () => {
  const groups = splitDocxIntoVolumeGroups(["Chapter 5 — A", "VOLUME I", "text five", "VOLUME II", "Chapter 6 — B", "text six"], "");
  assert.deepEqual(summary(groups), [{ volume: "Volume I", number: 1, chapters: ["chapter-5"] }, { volume: "Volume II", number: 2, chapters: ["chapter-6"] }]);
});

test("Thai chapter headings: บทที่ / บท / ตอนที่ / ตอน, Arabic or Thai digits", () => {
  assert.deepEqual(chapterHeadingOf("บทที่ 1: วันเกิด"), { number: 1, title: "วันเกิด", label: "บทที่" });
  assert.deepEqual(chapterHeadingOf("บทที่ ๑๒ — บ้านสองหลัง"), { number: 12, title: "บ้านสองหลัง", label: "บทที่" });
  assert.deepEqual(chapterHeadingOf("ตอนที่ 3 บันทึกที่ได้คืน"), { number: 3, title: "บันทึกที่ได้คืน", label: "ตอนที่" });
  assert.deepEqual(chapterHeadingOf("บท 4"), { number: 4, title: "", label: "บท" });
  assert.deepEqual(chapterHeadingOf("ตอน 5"), { number: 5, title: "", label: "ตอน" });
});

test("Thai prose that starts like a heading is not a heading", () => {
  assert.equal(chapterHeadingOf("ตอนหกขวบ พี่เขาอยากชิมทุกอย่างที่อยู่ในถ้วยพ่อ"), null);
  assert.equal(chapterHeadingOf("“ตอนถ่ายรูปพ่อซ่อมแล้ว” ซองโฮท้วงจากเก้าอี้"), null);
  assert.equal(chapterHeadingOf("ตอน 3 โมง เขาก็มา"), null); // ตอน + number + text with only a space is not a heading
  assert.equal(chapterHeadingOf("บทที่ 1 " + "ก".repeat(120)), null); // too long to be a title line
});

test("Thai volume headings: เล่มที่ / เล่ม / ภาคที่, with Roman, Arabic or Thai digits", () => {
  assert.deepEqual(volumeHeadingOf("เล่มที่ I: เจ้าชายที่ถูกลืม"), { number: 1, label: "I", title: "เจ้าชายที่ถูกลืม", prefix: "เล่มที่" });
  assert.deepEqual(volumeHeadingOf("เล่ม 2"), { number: 2, label: "2", title: "", prefix: "เล่ม" });
  assert.deepEqual(volumeHeadingOf("ภาคที่ ๓ - ฝน"), { number: 3, label: "3", title: "ฝน", prefix: "ภาคที่" });
});

test("a Thai DOCX splits into its volume and chapters; lines before the first chapter are left out", () => {
  const groups = splitDocxIntoVolumeGroups([
    "THE CROWN HE NEVER KNEW", "The Officer Who Survived (R3)", "เล่มที่ I: เจ้าชายที่ถูกลืม", "Batch 01  /  ฉบับทดลองภาษาไทย",
    "บทที่ 1: วันเกิด", "ย่อหน้าแรก", "“ตอนถ่ายรูปพ่อซ่อมแล้ว” ซองโฮท้วง",
    "บทที่ 2: บ้านสองหลัง", "ย่อหน้าที่สอง"
  ], "volume-1", "TCHNK_R3_V1_B01_Ch01-03_TFV.docx");
  assert.equal(groups.length, 1);
  assert.equal(groups[0].volumeTitle, "เล่มที่ I — เจ้าชายที่ถูกลืม");
  assert.equal(groups[0].volumeNumber, 1);
  assert.deepEqual(groups[0].chapters.map(chapter => [chapter.slug, chapter.displayTitle]), [["chapter-1", "บทที่ 1 — วันเกิด"], ["chapter-2", "บทที่ 2 — บ้านสองหลัง"]]);
  assert.equal(groups[0].chapters[0].markdown, "# บทที่ 1 — วันเกิด\n\nย่อหน้าแรก\n\n“ตอนถ่ายรูปพ่อซ่อมแล้ว” ซองโฮท้วง\n");
});

// ---- more Thai cases ----
import { normalizeThaiText, parseThaiNumber, specialHeadingOf, thaiChapterSlug, thaiVolumeSlug, paragraphsFromDocumentXml as thaiXml } from "../lib/docx-chapters.ts";

test("Thai numbers written as words", () => {
  assert.equal(parseThaiNumber("หนึ่ง"), 1);
  assert.equal(parseThaiNumber("สิบ"), 10);
  assert.equal(parseThaiNumber("สิบเอ็ด"), 11);
  assert.equal(parseThaiNumber("ยี่สิบเอ็ด"), 21);
  assert.equal(parseThaiNumber("สามสิบสอง"), 32);
  assert.equal(parseThaiNumber("หนึ่งร้อยห้า"), 105);
  assert.equal(parseThaiNumber("๑๒"), 12);
  assert.equal(parseThaiNumber("ทุ่ม"), null);
  assert.deepEqual(chapterHeadingOf("บทที่สิบสอง: ฝน"), { number: 12, title: "ฝน", label: "บทที่" });
  assert.deepEqual(chapterHeadingOf("ตอนที่หนึ่ง"), { number: 1, title: "", label: "ตอนที่" });
  assert.deepEqual(volumeHeadingOf("เล่มที่สอง — ฤดูฝน"), { number: 2, label: "2", title: "ฤดูฝน", prefix: "เล่มที่" });
  assert.deepEqual(volumeHeadingOf("ภาคที่ 3 เมืองใหม่"), { number: 3, label: "3", title: "เมืองใหม่", prefix: "ภาคที่" });
  assert.equal(chapterHeadingOf("ตอนสามทุ่มเขาก็กลับมา"), null);
  assert.equal(chapterHeadingOf("ตอนที่สองคนเดินเข้ามา"), null);
  assert.equal(volumeHeadingOf("ภาคเหนือหนาวมาก"), null);
});

test("Thai special sections map to prologue / epilogue / interlude / preface / special", () => {
  assert.deepEqual(specialHeadingOf("บทนำ"), { word: "prologue", number: null, title: "", thai: "บทนำ" });
  assert.deepEqual(specialHeadingOf("ปฐมบท: จุดเริ่มต้น"), { word: "prologue", number: null, title: "จุดเริ่มต้น", thai: "ปฐมบท" });
  assert.deepEqual(specialHeadingOf("บทส่งท้าย"), { word: "epilogue", number: null, title: "", thai: "บทส่งท้าย" });
  assert.deepEqual(specialHeadingOf("บทแทรก ๒ — ฝน"), { word: "interlude", number: 2, title: "ฝน", thai: "บทแทรก" });
  assert.deepEqual(specialHeadingOf("ตอนพิเศษ 1 วันหยุด"), { word: "special", number: 1, title: "วันหยุด", thai: "ตอนพิเศษ" });
  assert.deepEqual(specialHeadingOf("EPILOGUE: After"), { word: "epilogue", number: null, title: "After" });
  assert.equal(specialHeadingOf("บทนำของเรื่องนี้ยาวมากและเป็นประโยคธรรมดาที่ไม่ใช่หัวข้อแต่อย่างใดเลยจริง ๆ นะ ยาวเกินหกสิบตัวอักษร"), null);
});

test("Thai DOCX with special sections, numbered specials and a title on its own line", () => {
  const groups = splitDocxIntoVolumeGroups([
    "บทนำ", "ก่อนเรื่องจะเริ่ม", "ย่อหน้าบทนำ",
    "บทที่ 1", "วันเกิด", "วันพุธที่ 14 มกราคม 2026 | เช้า | บ้านครอบครัวคิม", "ย่อหน้าแรก",
    "บทที่ 2", "“พี่มาแล้วเหรอ” เขาถาม", "ย่อหน้าที่สอง",
    "ตอนพิเศษ 1", "เช้าวันหยุดนั้นฝนตกตั้งแต่ตีห้า จงอินตื่นมาเพราะเสียงน้ำหยดจากรางบนหลังคาบ้าน", "ตอนพิเศษ 2: ฝน", "อีกย่อหน้า",
    "บทส่งท้าย", "หลายปีต่อมา เขายังจำเช้าวันนั้นได้ดีกว่าวันเกิดครั้งไหน ๆ ที่ผ่านมา"
  ], "volume-1", "story.docx");
  assert.deepEqual(groups[0].chapters.map(chapter => [chapter.slug, chapter.displayTitle]), [
    ["prologue", "บทนำ — ก่อนเรื่องจะเริ่ม"],
    ["chapter-1", "บทที่ 1 — วันเกิด"],
    ["chapter-2", "บทที่ 2"], // a line of dialogue is not taken as the title
    ["special-1", "ตอนพิเศษ 1"],
    ["special-2", "ตอนพิเศษ 2 — ฝน"],
    ["epilogue", "บทส่งท้าย"]
  ]);
  assert.match(groups[0].chapters[1].markdown, /^# บทที่ 1 — วันเกิด\n\nวันพุธที่ 14/); // the dated line stays in the text
});

test("a Thai table of contents (สารบัญ) before the chapters is not a duplicate", () => {
  const paragraphs = ["สารบัญ", "บทที่ 1: วันเกิด ........ 3", "บทที่ 2: บ้านสองหลัง ........ 15", "บทที่ 1: วันเกิด", "ข้อความ", "บทที่ 2: บ้านสองหลัง", "ข้อความสอง"];
  assert.deepEqual(splitDocxIntoChapters(paragraphs).map(chapter => chapter.displayTitle), ["บทที่ 1 — วันเกิด", "บทที่ 2 — บ้านสองหลัง"]);
  assert.deepEqual(splitDocxIntoVolumeGroups(paragraphs, "volume-1").map(group => group.chapters.map(chapter => chapter.slug)), [["chapter-1", "chapter-2"]]);
});

test("Word quirks in Thai text are cleaned: split sara am, double sara e, zero-width spaces", () => {
  assert.equal(normalizeThaiText("บทนํา"), "บทนำ");
  assert.equal(normalizeThaiText("นํ้า"), "น้ำ");
  assert.equal(normalizeThaiText("เเม่"), "แม่");
  assert.equal(normalizeThaiText("บท​ที่﻿ 1"), "บทที่ 1");
  const [heading] = thaiXml('<w:p><w:r><w:t>บทนํา</w:t></w:r></w:p>');
  assert.deepEqual(specialHeadingOf(heading), { word: "prologue", number: null, title: "", thai: "บทนำ" });
});

test("Thai file names and titles give volume and chapter slugs", () => {
  assert.equal(volumeNumber("นิยาย_เล่ม2_บท1-3.docx"), 2);
  assert.equal(volumeNumber("เล่มที่สาม.docx"), 3);
  assert.equal(thaiVolumeSlug("เล่มที่ 2: ฤดูฝน"), "volume-2");
  assert.equal(thaiVolumeSlug("ภาค IV"), "volume-4");
  assert.equal(thaiVolumeSlug("บทส่งท้าย"), "epilogue");
  assert.equal(thaiVolumeSlug("เจ้าชายที่ถูกลืม"), "");
  assert.equal(thaiChapterSlug("บทที่ ๕ วันเกิด"), "chapter-5");
  assert.equal(thaiChapterSlug("ตอนพิเศษ 2"), "special-2");
  assert.equal(thaiChapterSlug("บทนำ"), "prologue");
});

// ---- prologue / epilogue go to the story's own volume for them ----
const storyVolumes = [
  { slug: "prologue-the-day-the-crown-prince-vanished", title: "Prologue — The Day the Crown Prince Vanished" },
  { slug: "volume-1", title: "Volume I — The Forgotten Prince" },
  { slug: "after", title: "บทส่งท้าย" }
];
test("dedicatedVolume finds the Prologue volume by slug or title, English or Thai", () => {
  assert.equal(dedicatedVolume("prologue", storyVolumes)?.slug, "prologue-the-day-the-crown-prince-vanished");
  assert.equal(dedicatedVolume("epilogue", storyVolumes)?.slug, "after");
  assert.equal(dedicatedVolume("chapter-1", storyVolumes), undefined);
  assert.equal(dedicatedVolume("interlude-2", storyVolumes), undefined);
});
test("dedicatedVolume gives up when two volumes could be meant", () => {
  assert.equal(dedicatedVolume("prologue", [{ slug: "prologue", title: "Prologue" }, { slug: "prologue-2", title: "Prologue II" }]), undefined);
});

// ---- Thai heading with the title on the next line in English ----
test("Thai heading takes an English Title Case line below it as the title", () => {
  const chapters = splitDocxIntoChapters(["บทที่ 1", "Birthday", "วันพุธที่ 14 มกราคม", "บทที่ 2", "Two Households", "ปลายเดือนมกราคม", "บทนำ", "The Day the Crown Prince Vanished", "เช้า"]);
  assert.deepEqual(chapters.map(c => c.displayTitle), ["บทที่ 1 — Birthday", "บทที่ 2 — Two Households", "บทนำ — The Day the Crown Prince Vanished"]);
});
test("English heading still does not take a mixed-case first sentence as the title", () => {
  const chapters = splitDocxIntoChapters(["CHAPTER 1", "Rain Fell Hard", "More text."]);
  assert.equal(chapters[0].displayTitle, "Chapter 1");
});

// ---- bold / italic / underline ----
const run = (text, props = "") => `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ""}<w:t xml:space="preserve">${text}</w:t></w:r>`;
const doc = (...paragraphs) => paragraphs.map(inner => `<w:p>${inner}</w:p>`).join("");
test("bold, italic and underline runs become <b>, <i>, <u> in the chapter text", () => {
  const xml = doc(run("CHAPTER 1 — Start"), run("Plain "), run("bold", "<w:b/>") + run(" and ") + run("italic", "<w:i/>") + run(" and ") + run("under", "<w:u w:val=\"single\"/>") + run(" end."));
  const [chapter] = splitDocxIntoChapters(paragraphsFromDocumentXml(xml));
  assert.equal(chapter.markdown, "# Chapter 1 — Start\n\nPlain\n\n<b>bold</b> and <i>italic</i> and <u>under</u> end.\n");
});
test("formatting: switched-off values, Thai (complex script) bold, joined runs, spaces kept outside", () => {
  const xml = doc(run("บทที่ 1 — ทดสอบ"), run("ไม่หนา", "<w:b w:val=\"0\"/>") + run("หนา ", "<w:bCs/>") + run("มาก", "<w:bCs/>") + run("ไม่ขีด", "<w:u w:val=\"none\"/>"));
  const [chapter] = splitDocxIntoChapters(paragraphsFromDocumentXml(xml));
  assert.equal(chapter.markdown, "# บทที่ 1 — ทดสอบ\n\nไม่หนา<b>หนา มาก</b>ไม่ขีด\n");
});
test("a bold heading is still a heading, and its title is saved without formatting", () => {
  const xml = doc(run("CHAPTER 2", "<w:b/>"), run("THE TITLE", "<w:b/><w:i/>"), run("Text."));
  const [chapter] = splitDocxIntoChapters(paragraphsFromDocumentXml(xml));
  assert.equal(chapter.displayTitle, "Chapter 2 — THE TITLE");
  assert.equal(chapter.markdown, "# Chapter 2 — THE TITLE\n\nText.\n");
});
