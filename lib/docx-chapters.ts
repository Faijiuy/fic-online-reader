function decodeXml(value: string): string {
  return value.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&amp;/g, "&");
}
// Paragraph text from word/document.xml. Text, tabs and line breaks are read in document order, because a line break
// often sits between two text pieces of the same run (<w:t>CHAPTER 07</w:t><w:br/><w:t>TITLE</w:t>); keeping only the
// <w:t> contents would glue the pieces together ("CHAPTER 07TITLE").
const DOCX_TOKEN = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\s*\/>|<w:br(?:\s[^>]*)?\/>|<w:cr\s*\/>/g;
const tokenText = (xml: string) => [...xml.matchAll(DOCX_TOKEN)].map(token => token[1] !== undefined ? decodeXml(token[1]) : token[0].startsWith("<w:tab") ? "\t" : "\n").join("");

// ---- bold / italic / underline ----
// Formatting set on a run (<w:r><w:rPr><w:b/>…) is kept while the file is parsed as invisible private-use marks, so the
// heading rules still see plain text (see plainText). makeChapter turns the marks into <b>, <i>, <u> tags in the chapter
// text (see lib/inline-formatting.ts); titles are always plain.
type RunFormat = { b: boolean; i: boolean; u: boolean };
const MARK_OPEN = { b: "\uE000", i: "\uE002", u: "\uE004" } as const;
const MARK_CLOSE = { b: "\uE001", i: "\uE003", u: "\uE005" } as const;
const MARK_HTML: Record<string, string> = { "\uE000": "<b>", "\uE001": "</b>", "\uE002": "<i>", "\uE003": "</i>", "\uE004": "<u>", "\uE005": "</u>" };
const MARKS = /[\uE000-\uE005]/g;
/** Paragraph text without formatting marks. */
export const plainText = (value: string) => value.replace(MARKS, "");
const marksToHtml = (value: string) => value.replace(MARKS, mark => MARK_HTML[mark]);

function runFormat(run: string): RunFormat {
  const properties = run.match(/<w:rPr>([\s\S]*?)<\/w:rPr>/)?.[1] ?? "";
  // <w:b/> is on, <w:b w:val="0"/> (or false/off/none) is off. bCs / iCs are the same for Thai (complex script) text.
  const on = (tag: string) => {
    const match = properties.match(new RegExp("<w:" + tag + "(\\s[^>]*)?\\/>"));
    return Boolean(match) && !/^(?:0|false|off|none)$/i.test(match![1]?.match(/w:val="([^"]*)"/)?.[1] ?? "");
  };
  return { b: on("b") || on("bCs"), i: on("i") || on("iCs"), u: on("u") };
}

// Wraps one line of same-format text in marks; spaces stay outside, so "<b>word </b>" never happens.
function withMarks(text: string, format: RunFormat): string {
  const match = text.match(/^(\s*)([\s\S]*?)(\s*)$/)!;
  if (!match[2]) return text;
  const keys = (["b", "i", "u"] as const).filter(key => format[key]);
  return match[1] + keys.map(key => MARK_OPEN[key]).join("") + match[2] + keys.reverse().map(key => MARK_CLOSE[key]).join("") + match[3];
}

function paragraphText(inner: string): string {
  const runs = [...inner.matchAll(/<w:r(?:\s[^>]*)?>([\s\S]*?)<\/w:r>/g)];
  if (!runs.length) return tokenText(inner);
  // Neighbouring runs with the same format are joined first (Word splits text into many runs).
  const pieces: { text: string; format: RunFormat }[] = [];
  for (const run of runs) {
    const text = tokenText(run[1]);
    if (!text) continue;
    const format = runFormat(run[1]);
    const last = pieces[pieces.length - 1];
    if (last && last.format.b === format.b && last.format.i === format.i && last.format.u === format.u) last.text += text;
    else pieces.push({ text, format });
  }
  // Marks never span a line break, so a heading block split into lines (expandHeadingLines) keeps each line whole.
  return pieces.map(piece => piece.text.split("\n").map(line => withMarks(line, piece.format)).join("\n")).join("");
}

export function paragraphsFromDocumentXml(xml: string): string[] {
  return [...xml.matchAll(/<w:p(?:\s[^>]*)?>([\s\S]*?)<\/w:p>/g)].map(match => normalizeThaiText(paragraphText(match[1])).trim());
}

// ---- Thai ----
/** Thai digits ๐-๙ to 0-9. */
export const thaiDigits = (value: string) => value.replace(/[๐-๙]/g, digit => String(digit.charCodeAt(0) - 0x0E50));
/**
 * Fixes common problems in Thai text typed in Word, so headings match and search/fonts see one spelling:
 * - zero-width spaces and byte-order marks (invisible, used as line-break hints) are removed;
 * - sara am typed as nikhahit + sara aa ("ํา", also with a tone mark in between: "ํ่า") becomes "ำ";
 * - two sara e typed for sara ae ("เเ") becomes "แ".
 */
export function normalizeThaiText(value: string): string {
  return value.replace(/[\u200B\uFEFF]/g, "").replace(/\u0E4D([\u0E48-\u0E4B]?)\u0E32/g, "$1\u0E33").replace(/\u0E40\u0E40/g, "\u0E41");
}
const THAI_NUMBER_WORDS: [string, number][] = [["ศูนย์", 0], ["หนึ่ง", 1], ["เอ็ด", 1], ["สอง", 2], ["ยี่", 2], ["สาม", 3], ["สี่", 4], ["ห้า", 5], ["หก", 6], ["เจ็ด", 7], ["แปด", 8], ["เก้า", 9]];
const THAI_NUMBER_UNITS: [string, number][] = [["สิบ", 10], ["ร้อย", 100], ["พัน", 1000]];
// A Thai number: digits (1, ๑๒) or written out (หนึ่ง, สิบสอง, ยี่สิบเอ็ด, หนึ่งร้อยห้า).
const THAI_NUMBER = "(?:[0-9๐-๙]+|(?:" + [...THAI_NUMBER_WORDS, ...THAI_NUMBER_UNITS].map(([word]) => word).join("|") + ")+)";
export function parseThaiNumber(token: string): number | null {
  if (/^[0-9๐-๙]+$/.test(token)) return Number(thaiDigits(token));
  let total = 0, pending: number | null = null, rest = token;
  while (rest) {
    const digit = THAI_NUMBER_WORDS.find(([word]) => rest.startsWith(word));
    const unit = digit ? undefined : THAI_NUMBER_UNITS.find(([word]) => rest.startsWith(word));
    if (digit) { pending = digit[1]; rest = rest.slice(digit[0].length); }
    else if (unit) { total += (pending ?? 1) * unit[1]; pending = null; rest = rest.slice(unit[0].length); }
    else return null;
  }
  return total + (pending ?? 0);
}
const SEPARATOR = "[—–:._-]";
// บทที่ 1 / บท 1 / ตอนที่ 1 / ตอน 1 (digits, Thai digits or words: บทที่ ๑, บทที่หนึ่ง), optional title after a dash, colon,
// period or underscore (บทที่ 1: วันเกิด). After บทที่ / ตอนที่ a short title may also follow a plain space (บทที่ 1 วันเกิด);
// ตอนที่ also means "when", so its spaced title must be shorter.
const THAI_CHAPTER_HEADING = new RegExp("^\\s*(บทที่|บท|ตอนที่|ตอน)\\s*(" + THAI_NUMBER + ")\\s*(?:" + SEPARATOR + "\\s*(.*))?\\s*$");
const THAI_CHAPTER_SPACED_TITLE = new RegExp("^\\s*(บทที่|ตอนที่)\\s*(" + THAI_NUMBER + ")\\s+([^\\s—–:._-].*?)\\s*$");
// `label` is the Thai word as written (บทที่ / ตอนที่ / บท / ตอน), used in the saved title: "บทที่ 1 — วันเกิด".
function thaiChapterHeadingOf(paragraph: string): { number: number; title: string; label: string } | null {
  const match = paragraph.match(THAI_CHAPTER_HEADING);
  if (match) { const number = parseThaiNumber(match[2]); return number === null ? null : { number, title: (match[3] ?? "").trim(), label: match[1] }; }
  const spaced = paragraph.match(THAI_CHAPTER_SPACED_TITLE);
  if (!spaced || spaced[3].length > (spaced[1] === "ตอนที่" ? 40 : 80)) return null;
  const number = parseThaiNumber(spaced[2]);
  return number === null ? null : { number, title: spaced[3], label: spaced[1] };
}
// เล่มที่ 1 / เล่ม I / ภาคที่ ๒ / เล่มที่สอง, optional title after a separator, or after a space following เล่มที่ / ภาคที่.
const THAI_VOLUME_HEADING = new RegExp("^\\s*(เล่มที่|เล่ม|ภาคที่|ภาค)\\s*(" + THAI_NUMBER + "|[IVXLCDM]+)(?:\\s*" + SEPARATOR + "\\s*(.*)|\\s+(.*))?\\s*$", "i");
// `prefix` is the Thai word as written (เล่มที่ / เล่ม / ภาคที่ / ภาค), used in the volume title: "เล่มที่ I — …".
function thaiVolumeHeadingOf(paragraph: string): { number: number; label: string; title: string; prefix: string } | null {
  const match = paragraph.match(THAI_VOLUME_HEADING);
  if (!match) return null;
  if (match[4] !== undefined && (!/ที่$/.test(match[1]) || match[4].length > 80)) return null;
  const roman = /^[IVXLCDM]+$/i.test(match[2]);
  const number = roman ? parseVolumeToken(match[2]) : parseThaiNumber(match[2]);
  if (!number) return null;
  return { number, label: roman ? match[2].toUpperCase() : String(number), title: (match[3] ?? match[4] ?? "").replace(/^[\s—–:._-]+/, "").trim(), prefix: match[1] };
}
// Thai names of special sections, mapped to the English word used for slugs and titles.
const THAI_SPECIAL_WORDS: [string, string][] = [
  ["บทนำ", "prologue"], ["ปฐมบท", "prologue"], ["อารัมภบท", "prologue"], ["เกริ่นนำ", "prologue"],
  ["บทส่งท้าย", "epilogue"], ["ปัจฉิมบท", "epilogue"], ["บทแทรก", "interlude"],
  ["คำนำผู้เขียน", "preface"], ["คำนำผู้แปล", "preface"], ["คำนำ", "preface"], ["คำนิยม", "foreword"],
  ["คำส่งท้าย", "afterword"], ["ตอนพิเศษ", "special"], ["บทพิเศษ", "special"]
];
const THAI_SPECIAL_HEADING = new RegExp("^\\s*(" + THAI_SPECIAL_WORDS.map(([word]) => word).join("|") + ")\\s*(" + THAI_NUMBER + ")?(?:\\s*" + SEPARATOR + "\\s*(.*)|\\s+(.{1,60}))?\\s*$");
// `thai` is the section name as written (บทนำ, ตอนพิเศษ …), used in the saved title; `word` gives the slug.
function thaiSpecialHeadingOf(paragraph: string): { word: string; number: number | null; title: string; thai: string } | null {
  const match = paragraph.match(THAI_SPECIAL_HEADING);
  if (!match) return null;
  const word = THAI_SPECIAL_WORDS.find(([thai]) => thai === match[1])![1];
  return { word, number: match[2] ? parseThaiNumber(match[2]) : null, title: (match[3] ?? match[4] ?? "").trim(), thai: match[1] };
}
/** Short Thai line that can be a chapter title on its own (Thai has no capitals, so the all-caps test cannot be used). */
function thaiTitleLine(text: string): boolean {
  return text.length <= 40 && !/[“”"'‘’«»|…!?]/.test(text) && !/\.$/.test(text) && (text.match(/\s/g)?.length ?? 0) <= 3;
}
/** Slug for a chapter title typed or detected in Thai: "บทที่ 5 …" → chapter-5, "บทนำ" → prologue, "ตอนพิเศษ 2" → special-2. */
export function thaiChapterSlug(title: string): string {
  const text = normalizeThaiText(title).trim();
  const numbered = text.match(new RegExp("^(?:บทที่|บท|ตอนที่|ตอน)\\s*(" + THAI_NUMBER + ")(?=$|[\\s—–:._-])"));
  const number = numbered ? parseThaiNumber(numbered[1]) : null;
  if (number !== null) return "chapter-" + number;
  const special = thaiSpecialPrefix(text);
  return special ?? "";
}
/** Slug for a volume title in Thai: "เล่มที่ 2 …" / "ภาค II" → volume-2, "บทส่งท้าย" → epilogue. */
export function thaiVolumeSlug(title: string): string {
  const text = normalizeThaiText(title).trim();
  const numbered = text.match(new RegExp("^(?:เล่มที่|เล่ม|ภาคที่|ภาค)\\s*(" + THAI_NUMBER + "|[ivxlcdm]+)(?=$|[\\s—–:._-])", "i"));
  if (numbered) {
    const number = /^[ivxlcdm]+$/i.test(numbered[1]) ? parseVolumeToken(numbered[1]) : parseThaiNumber(numbered[1]);
    return number ? "volume-" + number : "";
  }
  return thaiSpecialPrefix(text) ?? "";
}
function thaiSpecialPrefix(text: string): string | null {
  const match = text.match(new RegExp("^(" + THAI_SPECIAL_WORDS.map(([word]) => word).join("|") + ")\\s*(" + THAI_NUMBER + ")?"));
  if (!match) return null;
  const word = THAI_SPECIAL_WORDS.find(([thai]) => thai === match[1])![1];
  const number = match[2] ? parseThaiNumber(match[2]) : null;
  return word + (number ? "-" + number : "");
}
// Numbers written as words: "ten", "twenty-one", "one hundred and five" (1-999).
const UNIT_WORDS: Record<string, number> = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS_WORDS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const ONE_NUMBER_WORD = "(?:" + [...Object.keys(UNIT_WORDS), ...Object.keys(TENS_WORDS), "hundred"].join("|") + ")";
// Words are joined by spaces, "_" or a hyphen with no spaces around it, so "Chapter One - Two Brothers" keeps "Two Brothers" as the title.
const NUMBER_WORDS = ONE_NUMBER_WORD + "(?:(?:[\\s_]+|-)(?:and|" + ONE_NUMBER_WORD + "))*";
export function parseNumberWords(text: string): number | null {
  let total = 0, current = 0, seen = false;
  for (const word of text.toLowerCase().split(/[\s_-]+/).filter(Boolean)) {
    if (word === "and") continue;
    if (word in UNIT_WORDS) current += UNIT_WORDS[word];
    else if (word in TENS_WORDS) current += TENS_WORDS[word];
    else if (word === "hundred") { current = (current || 1) * 100; total += current; current = 0; }
    else return null;
    seen = true;
  }
  return seen ? total + current : null;
}
// Chapter / Ch / CH / ch / C / c, then the number, with or without a space, "-", "_" or "." in between
// (Chapter 5, Ch5, ch-5, C_5, c. 5), optionally followed by a title after a dash, colon, period or underscore.
// With the full word "Chapter" the number may also be spelled out (Chapter Ten, Chapter Twenty-One).
const CHAPTER_HEADING = new RegExp("^\\s*(?:CHAPTER|CH|C)\\.?[\\s_-]*(\\d+|" + NUMBER_WORDS + ")\\s*(?:[—–:._-]\\s*(.*))?\\s*$", "i");
export function chapterHeadingOf(paragraph: string): { number: number; title: string; label?: string } | null {
  paragraph = plainText(paragraph);
  const thai = thaiChapterHeadingOf(paragraph);
  if (thai) return thai;
  const match = paragraph.match(CHAPTER_HEADING);
  if (!match) return null;
  const spelledOut = !/^\d+$/.test(match[1]);
  if (spelledOut && !/^\s*chapter/i.test(paragraph)) return null; // "C one" / "Ch ten" are not headings
  const number = spelledOut ? parseNumberWords(match[1]) : Number(match[1]);
  return number === null ? null : { number, title: match[2] ?? "" };
}
const VOLUME_HEADING = new RegExp("^\\s*(?:VOLUME|VOL|V(?=[\\s._\\d-]))\\.?[\\s_-]*([0-9]+|" + NUMBER_WORDS + "|[IVXLCDM]+)\\s*(?:[—–:._-]\\s*(.*))?\\s*$", "i");
export function volumeHeadingOf(paragraph: string): { number: number; label: string; title: string; prefix?: string } | null {
  paragraph = plainText(paragraph);
  const thai = thaiVolumeHeadingOf(paragraph);
  if (thai) return thai;
  const match = paragraph.match(VOLUME_HEADING);
  const number = match ? parseVolumeToken(match[1]) : null;
  if (!match || number === null) return null;
  const isRoman = /^[ivxlcdm]+$/i.test(match[1]);
  if (!/^\d+$/.test(match[1]) && !isRoman && !/^\s*vol/i.test(paragraph)) return null; // "V two" is not a heading
  return { number, label: isRoman ? match[1].toUpperCase() : String(number), title: (match[2] ?? "").replace(/^[\s—–:._-]+/, "").trim() };
}
// Minor words that stay lower case inside an English title ("The Day of the Crown").
const MINOR_TITLE_WORDS = /^(?:a|an|the|and|or|nor|but|of|in|on|at|to|for|with|by|from|as|into|over|vs\.?)$/i;
function titleCaseLine(text: string) {
  const words = text.split(/\s+/).filter(Boolean);
  if (!words.length || words.length > 10 || !/[A-Za-z]/.test(text)) return false;
  return words.every((word, index) => !/^[A-Za-z]/.test(word) || /^[A-Z]/.test(word) || (index > 0 && MINOR_TITLE_WORDS.test(word)));
}
// `titleCase`: also accept a Title Case English line (only used after a Thai heading).
function standaloneTitle(value: string, titleCase = false) {
  const text = plainText(value).trim();
  if (!text || text.length > 180 || /[.!?]$/.test(text) || /^(?:CHAPTER|CH|C|VOLUME|VOL|V)\.?[\s_-]*\d+/i.test(text) || chapterHeadingOf(text) !== null || volumeHeadingOf(text) !== null) return false;
  if (specialHeadingOf(text) !== null) return false;
  if (/[\u0E00-\u0E7F]/.test(text)) return thaiTitleLine(text);
  if (titleCase && titleCaseLine(text)) return true;
  const letters = text.match(/[\p{L}]/gu) ?? [];
  return letters.length > 0 && letters.filter(letter => letter === letter.toLocaleUpperCase()).length / letters.length >= 0.85;
}
const SPECIAL_WORDS = ["prologue", "epilogue", "interlude", "intermission", "afterword", "preface", "foreword"];
const SPECIAL_HEADING = new RegExp("^\\s*(" + SPECIAL_WORDS.join("|") + ")\\s*(?:[—–:-]\\s*(.*))?\\s*$", "i");
/** PROLOGUE / Epilogue: title, or a Thai section name (บทนำ, บทส่งท้าย, ตอนพิเศษ 2 …). `number` numbers repeated sections. */
export function specialHeadingOf(paragraph: string): { word: string; number: number | null; title: string; thai?: string } | null {
  paragraph = plainText(paragraph);
  const english = paragraph.match(SPECIAL_HEADING);
  if (english) return { word: english[1].toLowerCase(), number: null, title: english[2] ?? "" };
  return thaiSpecialHeadingOf(paragraph);
}
export type ParsedChapter = { number: number | null; slug: string; title: string; displayTitle: string; markdown: string };
// `label` / `thaiWord`: the heading's Thai wording, kept in the saved title (slugs stay chapter-1, prologue …).
type OpenChapter = { number: number | null; label?: string; word?: string; thaiWord?: string; wordNumber?: number | null; title: string; paragraphs: string[] };
// "COTN_Epilogue.docx" -> "epilogue"; used when a file or volume is named after a special section instead of "Volume N".
export function specialWord(value: string): string | null {
  const match = value.toLowerCase().match(new RegExp("(?:^|[^a-z0-9])(" + SPECIAL_WORDS.join("|") + ")(?=$|[^a-z0-9])"));
  if (match) return match[1];
  const thai = THAI_SPECIAL_WORDS.find(([word]) => normalizeThaiText(value).includes(word));
  return thai ? thai[1] : null;
}
/**
 * The volume set aside for a special section, if the story has one: a prologue chapter goes to the one volume whose
 * slug or title starts with "prologue" (or บทนำ / ปฐมบท … for a Thai title), not to the volume the DOCX would put it in.
 * None, or more than one, gives undefined.
 */
export function dedicatedVolume<V extends { slug: string; title: string }>(chapterSlug: string, volumes: V[]): V | undefined {
  const word = chapterSlug.match(/^([a-z]+)(?:-\d+)?$/)?.[1];
  if (!word || !(SPECIAL_WORDS.includes(word) || word === "special")) return undefined;
  const thaiWords = THAI_SPECIAL_WORDS.filter(([, english]) => english === word).map(([thai]) => thai);
  const matches = volumes.filter(volume => volume.slug.toLowerCase().startsWith(word) || volume.title.trim().toLowerCase().startsWith(word)
    || thaiWords.some(thai => normalizeThaiText(volume.title).trim().startsWith(thai)));
  return matches.length === 1 ? matches[0] : undefined;
}
export function capitalize(value: string) { return value.charAt(0).toUpperCase() + value.slice(1); }
function makeChapter(open: OpenChapter): ParsedChapter {
  const wordNumber = open.wordNumber ? " " + open.wordNumber : "";
  const base = open.number !== null ? (open.label ?? "Chapter") + " " + open.number : (open.thaiWord ?? capitalize(open.word ?? "chapter")) + wordNumber;
  const displayTitle = base + (open.title ? " — " + open.title : "");
  const slug = open.number !== null ? "chapter-" + open.number : (open.word ?? "chapter") + (open.wordNumber ? "-" + open.wordNumber : "");
  return { number: open.number, slug, title: open.title, displayTitle, markdown: "# " + displayTitle + "\n\n" + open.paragraphs.map(marksToHtml).join("\n\n") + "\n" };
}
// A file with no headings at all, named after a special section (e.g. COTN_Epilogue.docx), is one chapter.
function wholeFileChapter(paragraphs: string[], fileName: string): ParsedChapter | null {
  const word = specialWord(fileName);
  const body = paragraphs.filter(Boolean);
  return word && body.length ? makeChapter({ number: null, word, title: "", paragraphs: body }) : null;
}
function parseChapterParagraphs(paragraphs: string[], onChapter: (chapter: ParsedChapter) => void, onVolumeHeading?: (heading: { number: number; label: string; title: string; prefix?: string }) => void) {
  let current: OpenChapter | null = null;
  const finish = () => { if (current) onChapter(makeChapter(current)); current = null; };
  for (let i = 0; i < paragraphs.length; i++) {
    const paragraph = paragraphs[i];
    const volumeHeading = onVolumeHeading ? volumeHeadingOf(paragraph) : null;
    if (volumeHeading) {
      // "Chapter 22 — Title" followed by "VOLUME II" and then the text: the volume line labels the chapter that was just
      // opened (nothing written under it yet), so that chapter stays open and moves into the new volume.
      // A volume line followed by a chapter heading is the usual layout (and a table of contents): it closes the chapter.
      let next = i + 1;
      while (next < paragraphs.length && !paragraphs[next].trim()) next++;
      const nextIsHeading = next < paragraphs.length && (chapterHeadingOf(paragraphs[next]) !== null || specialHeadingOf(paragraphs[next]) !== null || volumeHeadingOf(paragraphs[next]) !== null);
      const labelsOpenChapter = current !== null && (current as OpenChapter).paragraphs.length === 0 && next < paragraphs.length && !nextIsHeading;
      if (!labelsOpenChapter) finish();
      onVolumeHeading!(volumeHeading);
      continue;
    }
    const numbered = chapterHeadingOf(paragraph);
    const special = numbered ? null : specialHeadingOf(paragraph);
    if (numbered || special) {
      finish();
      let title = ((numbered ? numbered.title : special!.title) || "").replace(/^[\s—–:._-]+/, "").trim();
      const next = paragraphs[i + 1];
      // After a Thai heading ("บทที่ 1"), an English line in Title Case ("Two Households") is the chapter's title too:
      // the story text is Thai, so such a line is not the first sentence.
      const thaiHeading = /[\u0E00-\u0E7F]/.test(paragraph);
      if (!title && next && (standaloneTitle(next) || (thaiHeading && standaloneTitle(next, true)))) title = plainText(paragraphs[++i]).trim();
      current = numbered ? { number: numbered.number, label: numbered.label, title, paragraphs: [] } : { number: null, word: special!.word, thaiWord: special!.thai, wordNumber: special!.number, title, paragraphs: [] };
    } else if (current && paragraph) current.paragraphs.push(paragraph);
  }
  finish();
}
// A heading block can be one paragraph with line breaks ("CHAPTER 10⏎A QUESTION KEPT QUIET⏎SUNDAY, ..."), as typed with
// Shift+Enter in Word. Split such a short block into one paragraph per line so the heading rules see each line.
// Longer paragraphs, and paragraphs with line breaks but no heading line (verse, signatures), are left as they are.
function expandHeadingLines(paragraphs: string[]): string[] {
  const isHeading = (line: string) => chapterHeadingOf(line) !== null || specialHeadingOf(line) !== null || volumeHeadingOf(line) !== null;
  return paragraphs.flatMap(paragraph => {
    if (!paragraph.includes("\n")) return [paragraph];
    const lines = paragraph.split("\n").map(line => line.trim()).filter(Boolean);
    return lines.length > 1 && lines.length <= 4 && lines.some(isHeading) ? lines : [paragraph];
  });
}
// A table of contents (สารบัญ / Contents) lists the chapter headings before the chapters themselves. Such a line becomes a
// chapter with no text; when the same chapter comes again later, the empty one is dropped instead of reported as a duplicate.
const isEmptyChapter = (chapter: ParsedChapter) => chapter.markdown.trim() === "# " + chapter.displayTitle;
function withoutTableOfContents(chapters: ParsedChapter[]): ParsedChapter[] {
  return chapters.filter((chapter, index) => !(isEmptyChapter(chapter) && chapters.slice(index + 1).some(later => later.slug === chapter.slug)));
}
export function splitDocxIntoChapters(paragraphs: string[], fileName = "") {
  paragraphs = expandHeadingLines(paragraphs);
  let chapters: ParsedChapter[] = [];
  parseChapterParagraphs(paragraphs, chapter => chapters.push(chapter));
  chapters = withoutTableOfContents(chapters);
  if (!chapters.length) {
    const whole = wholeFileChapter(paragraphs, fileName);
    if (whole) return [whole];
    throw new Error("No chapter headings were detected. Expected CHAPTER 1 — TITLE headings, or a heading such as EPILOGUE.");
  }
  if (new Set(chapters.map(chapter => chapter.slug)).size !== chapters.length) throw new Error("Duplicate chapter numbers were detected.");
  return chapters;
}
// Volume numbers are digits or a *valid* Roman numeral ("IV" yes, "MIX" in "Volume Mix" or "CIVIL" no).
function parseVolumeToken(token: string): number | null {
  if (/^\d+$/.test(token)) return Number(token) || null;
  const upper = token.toUpperCase();
  if (/^[a-z]+(?:[\s_-]+[a-z]+)*$/i.test(token) && !/^[ivxlcdm]+$/i.test(token)) return parseNumberWords(token) || null;
  if (!/^M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/.test(upper)) return null;
  const values: Record<string, number> = { I:1,V:5,X:10,L:50,C:100,D:500,M:1000 };
  let total = 0;
  for (let i = 0; i < upper.length; i++) total += (values[upper[i+1]] ?? 0) > values[upper[i]] ? -values[upper[i]] : values[upper[i]];
  return total || null;
}
// Volume / Vol / V / v, then the number, with or without a space, "-", "_" or "." in between
// (Volume 2, Vol.2, V2, v-II, volume_IV). A bare "V" needs a separator or digit so "VI" stays the numeral 6.
export function volumeNumber(value: string): number | null {
  const named = value.match(new RegExp("(?:^|[^a-z0-9])(?:volume|vol)\\.?[\\s_-]*([0-9]+|" + NUMBER_WORDS + "|[ivxlcdm]+)(?=$|[^a-z0-9])", "i"));
  const short = value.match(/(?:^|[^a-z0-9])v(?:\.|[\s_-]+|(?=\d))[\s_-]*([0-9]+|[ivxlcdm]+)(?=$|[^a-z0-9])/i);
  const match = named ?? short;
  if (match) return parseVolumeToken(match[1]);
  const thai = normalizeThaiText(value).match(new RegExp("(?:เล่มที่|เล่ม|ภาคที่|ภาค)[\\s_-]*(" + THAI_NUMBER + ")"));
  const number = thai ? parseThaiNumber(thai[1]) : null;
  return number || null;
}
// Some files repeat a header block ("BOOK TITLE" + "VOLUME II — ...") before every chapter. When an identical
// volume heading comes back after a chapter, the book-title line right above it is header, not chapter content.
function withoutRepeatedHeaderTitles(paragraphs: string[]): string[] {
  const same = (a: string, b: string) => plainText(a).trim().toLowerCase() === plainText(b).trim().toLowerCase();
  const previousText = (index: number) => { let i = index - 1; while (i >= 0 && !paragraphs[i].trim()) i--; return i; };
  const firstSeen = new Map<string, number>();
  const dropped = new Set<number>();
  paragraphs.forEach((paragraph, index) => {
    if (volumeHeadingOf(paragraph) === null) return;
    const key = plainText(paragraph).trim().toLowerCase();
    const first = firstSeen.get(key);
    if (first === undefined) { firstSeen.set(key, index); return; }
    const title = previousText(index), firstTitle = previousText(first);
    if (title <= first || firstTitle < 0 || !same(paragraphs[title], paragraphs[firstTitle])) return;
    const text = paragraphs[title];
    if (!paragraphs.slice(first + 1, index).some(value => chapterHeadingOf(value) !== null)) return;
    if (chapterHeadingOf(text) !== null || specialHeadingOf(text) !== null || volumeHeadingOf(text) !== null) return;
    dropped.add(title);
  });
  return dropped.size ? paragraphs.filter((_, index) => !dropped.has(index)) : paragraphs;
}
export function splitDocxIntoVolumeGroups(paragraphs: string[], fallbackVolumeSlug: string, fileName = "") {
  type Group = { volumeTitle: string; volumeNumber: number | null; chapters: ParsedChapter[] };
  paragraphs = withoutRepeatedHeaderTitles(expandHeadingLines(paragraphs));
  const groups: Group[] = [];
  let active: Group = { volumeTitle: "", volumeNumber: null, chapters: [] };
  const hasVolumeHeading = paragraphs.some(paragraph => volumeHeadingOf(paragraph) !== null);
  const finishGroup = () => { if (active.chapters.length) groups.push(active); };
  parseChapterParagraphs(paragraphs, chapter => {
    // Bodyless chapter lines above the first VOLUME heading are a table of contents, not chapters.
    const tableOfContentsEntry = hasVolumeHeading && !active.volumeTitle && chapter.markdown.trim() === "# " + chapter.displayTitle;
    if (!tableOfContentsEntry) active.chapters.push(chapter);
  }, vh => {
    finishGroup();
    active = { volumeTitle: (vh.prefix ?? "Volume") + " " + vh.label + (vh.title ? " — " + vh.title : ""), volumeNumber: vh.number, chapters: [] };
  });
  finishGroup();
  // Table of contents lines (see withoutTableOfContents), across all volumes.
  const all = groups.flatMap(group => group.chapters);
  const kept = new Set(withoutTableOfContents(all));
  for (const group of groups) group.chapters = group.chapters.filter(chapter => kept.has(chapter));
  for (let i = groups.length - 1; i >= 0; i--) if (!groups[i].chapters.length) groups.splice(i, 1);
  if (!groups.length) {
    const whole = wholeFileChapter(paragraphs, fileName);
    if (!whole) throw new Error("No chapter headings were detected. Expected CHAPTER 1 — TITLE headings, or a heading such as EPILOGUE.");
    groups.push({ volumeTitle: "", volumeNumber: null, chapters: [whole] });
  }
  // The same volume heading repeated later (e.g. before every chapter): merge into the first group, in document order.
  // A different title for the same volume number is ambiguous, so it still fails.
  for (let i = 1; i < groups.length; i++) {
    const earlier = groups.slice(0, i).find(group => group.volumeNumber !== null && group.volumeNumber === groups[i].volumeNumber);
    if (!earlier) continue;
    if (earlier.volumeTitle !== groups[i].volumeTitle) throw new Error("Multiple groups resolve to the same volume.");
    earlier.chapters.push(...groups[i].chapters);
    groups.splice(i--, 1);
  }
  if (groups.some(group => new Set(group.chapters.map(chapter => chapter.slug)).size !== group.chapters.length)) throw new Error("Duplicate chapter numbers were detected within a volume.");
  if (groups.some(group => !group.volumeTitle)) {
    // Chapters before the first VOLUME heading go to the fallback volume (selected, or detected from the filename).
    if (groups.length > 1 && !fallbackVolumeSlug) throw new Error("Some chapters appear before the first VOLUME heading. Select a fallback volume, or add a VOLUME heading above them.");
    groups[0].volumeTitle = fallbackVolumeSlug;
  }
  return groups;
}
