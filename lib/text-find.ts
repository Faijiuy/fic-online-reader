// Find & replace matching that understands Thai (Manage → Find & replace).
// Thai has no spaces between words, so plain matching finds "เขา" inside "ภูเขา" too. Here:
// - wholeWord: a match must start and end at a word boundary. For Thai text the boundaries come from the browser's / Node's
//   Thai word dictionary (Intl.Segmenter); only the two ends are checked, so a name the dictionary does not know
//   (ฮยอนโจ, split ฮ|ยอน|โจ) still matches as a whole. For English, a letter or digit right next to the match means it is
//   inside a longer word.
// - A match that would cut a letter off its vowel or tone mark ("แก" at the start of "แก้ว") is always skipped.

export type FindOptions = { matchCase?: boolean; wholeWord?: boolean };
export type FindResult = {
  matches: { index: number; length: number }[];
  /** Matches left out because they are part of a longer word / would split a letter from its marks. */
  skipped: { insideWord: number; splitsLetter: number };
};

const THAI = /[฀-๿]/;
const MARK = /\p{M}/u; // combining vowel signs, tone marks, accents
const WORD_CHAR = /[\p{L}\p{N}]/u;
const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

let wordSegmenter: Intl.Segmenter | null | undefined;
function thaiSegmenter(): Intl.Segmenter | null {
  if (wordSegmenter === undefined) wordSegmenter = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter("th", { granularity: "word" }) : null;
  return wordSegmenter;
}

/** Word boundaries (string offsets) of the Thai run [start, end) of `text`, cached per run. */
function makeBoundaryLookup(text: string) {
  const cache = new Map<number, Set<number>>();
  return (position: number): Set<number> | null => {
    const segmenter = thaiSegmenter();
    if (!segmenter) return null;
    let start = position, end = position;
    while (start > 0 && THAI.test(text[start - 1])) start--;
    while (end < text.length && THAI.test(text[end])) end++;
    const cached = cache.get(start);
    if (cached) return cached;
    const boundaries = new Set<number>([start, end]);
    for (const part of segmenter.segment(text.slice(start, end))) boundaries.add(start + part.index);
    cache.set(start, boundaries);
    return boundaries;
  };
}

// Is there a word boundary between text[position - 1] and text[position]?
function isWordBoundary(text: string, position: number, boundariesAt: (position: number) => Set<number> | null): boolean {
  const before = text[position - 1], after = text[position];
  if (before === undefined || after === undefined) return true;
  if (THAI.test(before) && THAI.test(after)) {
    const boundaries = boundariesAt(position);
    return boundaries ? boundaries.has(position) : true; // no dictionary available: cannot tell, allow it
  }
  // English (or Thai next to Latin): inside a word when both sides are letters/digits.
  return !(WORD_CHAR.test(before) && WORD_CHAR.test(after));
}

export function findInText(text: string, find: string, options: FindOptions = {}): FindResult {
  const result: FindResult = { matches: [], skipped: { insideWord: 0, splitsLetter: 0 } };
  if (!find) return result;
  const pattern = new RegExp(escapeRegExp(find), options.matchCase ? "gu" : "giu");
  const boundariesAt = makeBoundaryLookup(text);
  for (const match of text.matchAll(pattern)) {
    const start = match.index!, end = start + match[0].length;
    // A mark right after the match belongs to the match's last letter; a match starting with a mark takes it from the
    // letter before. Either way the letter would be split.
    const splits = (end < text.length && MARK.test(text[end])) || (start > 0 && MARK.test(text[start]));
    if (splits) { result.skipped.splitsLetter++; continue; }
    if (options.wholeWord && !(isWordBoundary(text, start, boundariesAt) && isWordBoundary(text, end, boundariesAt))) { result.skipped.insideWord++; continue; }
    result.matches.push({ index: start, length: end - start });
  }
  return result;
}

/** `text` with every accepted match replaced. */
export function replaceInText(text: string, matches: FindResult["matches"], replacement: string): string {
  let output = "", last = 0;
  for (const match of matches) { output += text.slice(last, match.index) + replacement; last = match.index + match.length; }
  return output + text.slice(last);
}
