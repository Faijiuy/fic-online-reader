function decodeXml(value: string): string {
  return value.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&amp;/g, "&");
}
// Paragraph text from word/document.xml. Text, tabs and line breaks are read in document order, because a line break
// often sits between two text pieces of the same run (<w:t>CHAPTER 07</w:t><w:br/><w:t>TITLE</w:t>); keeping only the
// <w:t> contents would glue the pieces together ("CHAPTER 07TITLE").
const DOCX_TOKEN = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\s*\/>|<w:br(?:\s[^>]*)?\/>|<w:cr\s*\/>/g;
export function paragraphsFromDocumentXml(xml: string): string[] {
  return [...xml.matchAll(/<w:p(?:\s[^>]*)?>([\s\S]*?)<\/w:p>/g)].map(match =>
    [...match[1].matchAll(DOCX_TOKEN)].map(token => token[1] !== undefined ? decodeXml(token[1]) : token[0].startsWith("<w:tab") ? "\t" : "\n").join("").trim()
  );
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
export function chapterHeadingOf(paragraph: string): { number: number; title: string } | null {
  const match = paragraph.match(CHAPTER_HEADING);
  if (!match) return null;
  const spelledOut = !/^\d+$/.test(match[1]);
  if (spelledOut && !/^\s*chapter/i.test(paragraph)) return null; // "C one" / "Ch ten" are not headings
  const number = spelledOut ? parseNumberWords(match[1]) : Number(match[1]);
  return number === null ? null : { number, title: match[2] ?? "" };
}
const VOLUME_HEADING = new RegExp("^\\s*(?:VOLUME|VOL|V(?=[\\s._\\d-]))\\.?[\\s_-]*([0-9]+|" + NUMBER_WORDS + "|[IVXLCDM]+)\\s*(?:[—–:._-]\\s*(.*))?\\s*$", "i");
export function volumeHeadingOf(paragraph: string): { number: number; label: string; title: string } | null {
  const match = paragraph.match(VOLUME_HEADING);
  const number = match ? parseVolumeToken(match[1]) : null;
  if (!match || number === null) return null;
  const isRoman = /^[ivxlcdm]+$/i.test(match[1]);
  if (!/^\d+$/.test(match[1]) && !isRoman && !/^\s*vol/i.test(paragraph)) return null; // "V two" is not a heading
  return { number, label: isRoman ? match[1].toUpperCase() : String(number), title: (match[2] ?? "").replace(/^[\s—–:._-]+/, "").trim() };
}
function standaloneTitle(value: string) {
  const text = value.trim();
  if (!text || text.length > 180 || /[.!?]$/.test(text) || /^(?:CHAPTER|CH|C|VOLUME|VOL|V)\.?[\s_-]*\d+/i.test(text) || chapterHeadingOf(text) !== null || volumeHeadingOf(text) !== null) return false;
  const letters = text.match(/[\p{L}]/gu) ?? [];
  return letters.length > 0 && letters.filter(letter => letter === letter.toLocaleUpperCase()).length / letters.length >= 0.85;
}
const SPECIAL_WORDS = ["prologue", "epilogue", "interlude", "intermission", "afterword", "preface", "foreword"];
const SPECIAL_HEADING = new RegExp("^\\s*(" + SPECIAL_WORDS.join("|") + ")\\s*(?:[—–:-]\\s*(.*))?\\s*$", "i");
export type ParsedChapter = { number: number | null; slug: string; title: string; displayTitle: string; markdown: string };
type OpenChapter = { number: number | null; word?: string; title: string; paragraphs: string[] };
// "COTN_Epilogue.docx" -> "epilogue"; used when a file or volume is named after a special section instead of "Volume N".
export function specialWord(value: string): string | null {
  const match = value.toLowerCase().match(new RegExp("(?:^|[^a-z0-9])(" + SPECIAL_WORDS.join("|") + ")(?=$|[^a-z0-9])"));
  return match ? match[1] : null;
}
export function capitalize(value: string) { return value.charAt(0).toUpperCase() + value.slice(1); }
function makeChapter(open: OpenChapter): ParsedChapter {
  const base = open.number !== null ? "Chapter " + open.number : capitalize(open.word ?? "chapter");
  const displayTitle = base + (open.title ? " — " + open.title : "");
  return { number: open.number, slug: open.number !== null ? "chapter-" + open.number : open.word ?? "chapter", title: open.title, displayTitle, markdown: "# " + displayTitle + "\n\n" + open.paragraphs.join("\n\n") + "\n" };
}
// A file with no headings at all, named after a special section (e.g. COTN_Epilogue.docx), is one chapter.
function wholeFileChapter(paragraphs: string[], fileName: string): ParsedChapter | null {
  const word = specialWord(fileName);
  const body = paragraphs.filter(Boolean);
  return word && body.length ? makeChapter({ number: null, word, title: "", paragraphs: body }) : null;
}
function parseChapterParagraphs(paragraphs: string[], onChapter: (chapter: ParsedChapter) => void, onVolumeHeading?: (heading: { number: number; label: string; title: string }) => void) {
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
      const nextIsHeading = next < paragraphs.length && (chapterHeadingOf(paragraphs[next]) !== null || SPECIAL_HEADING.test(paragraphs[next]) || volumeHeadingOf(paragraphs[next]) !== null);
      const labelsOpenChapter = current !== null && (current as OpenChapter).paragraphs.length === 0 && next < paragraphs.length && !nextIsHeading;
      if (!labelsOpenChapter) finish();
      onVolumeHeading!(volumeHeading);
      continue;
    }
    const numbered = chapterHeadingOf(paragraph);
    const special = numbered ? null : paragraph.match(SPECIAL_HEADING);
    if (numbered || special) {
      finish();
      let title = ((numbered ? numbered.title : special![2]) || "").replace(/^[\s—–:._-]+/, "").trim();
      if (!title && paragraphs[i + 1] && standaloneTitle(paragraphs[i + 1]) && !SPECIAL_HEADING.test(paragraphs[i + 1])) title = paragraphs[++i].trim();
      current = numbered ? { number: numbered.number, title, paragraphs: [] } : { number: null, word: special![1].toLowerCase(), title, paragraphs: [] };
    } else if (current && paragraph) current.paragraphs.push(paragraph);
  }
  finish();
}
// A heading block can be one paragraph with line breaks ("CHAPTER 10⏎A QUESTION KEPT QUIET⏎SUNDAY, ..."), as typed with
// Shift+Enter in Word. Split such a short block into one paragraph per line so the heading rules see each line.
// Longer paragraphs, and paragraphs with line breaks but no heading line (verse, signatures), are left as they are.
function expandHeadingLines(paragraphs: string[]): string[] {
  const isHeading = (line: string) => chapterHeadingOf(line) !== null || SPECIAL_HEADING.test(line) || volumeHeadingOf(line) !== null;
  return paragraphs.flatMap(paragraph => {
    if (!paragraph.includes("\n")) return [paragraph];
    const lines = paragraph.split("\n").map(line => line.trim()).filter(Boolean);
    return lines.length > 1 && lines.length <= 4 && lines.some(isHeading) ? lines : [paragraph];
  });
}
export function splitDocxIntoChapters(paragraphs: string[], fileName = "") {
  paragraphs = expandHeadingLines(paragraphs);
  const chapters: ParsedChapter[] = [];
  parseChapterParagraphs(paragraphs, chapter => chapters.push(chapter));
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
  return match ? parseVolumeToken(match[1]) : null;
}
// Some files repeat a header block ("BOOK TITLE" + "VOLUME II — ...") before every chapter. When an identical
// volume heading comes back after a chapter, the book-title line right above it is header, not chapter content.
function withoutRepeatedHeaderTitles(paragraphs: string[]): string[] {
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const previousText = (index: number) => { let i = index - 1; while (i >= 0 && !paragraphs[i].trim()) i--; return i; };
  const firstSeen = new Map<string, number>();
  const dropped = new Set<number>();
  paragraphs.forEach((paragraph, index) => {
    if (volumeHeadingOf(paragraph) === null) return;
    const key = paragraph.trim().toLowerCase();
    const first = firstSeen.get(key);
    if (first === undefined) { firstSeen.set(key, index); return; }
    const title = previousText(index), firstTitle = previousText(first);
    if (title <= first || firstTitle < 0 || !same(paragraphs[title], paragraphs[firstTitle])) return;
    const text = paragraphs[title];
    if (!paragraphs.slice(first + 1, index).some(value => chapterHeadingOf(value) !== null)) return;
    if (chapterHeadingOf(text) !== null || SPECIAL_HEADING.test(text) || volumeHeadingOf(text) !== null) return;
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
    active = { volumeTitle: "Volume " + vh.label + (vh.title ? " — " + vh.title : ""), volumeNumber: vh.number, chapters: [] };
  });
  finishGroup();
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
