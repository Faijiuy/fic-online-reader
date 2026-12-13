// Thai has no spaces between words, so browsers break lines with a word dictionary. Names that are not in the
// dictionary (e.g. Korean names written in Thai: ฮยอนโจ, ซอรยอง) are cut into pieces (ฮ|ยอน|โจ), and a line can end
// in the middle of a name, even after a lone consonant ("… ฮ" / "ยอนโจ …").
// This adds an invisible WORD JOINER (U+2060, "no line break here") inside such names before the text is displayed.
// The stored chapter text is never changed.

const WORD_JOINER = "⁠";
const THAI_RUN = /[฀-๿]+/g;
// One consonant with at most a tone mark and no vowel ("ฮ", "ร", "น"): never a word on its own in a name split.
const LONE_CONSONANT = /^[ก-ฮ][่-์]?$/;
// Pieces that repeat together at least this many times in a chapter are treated as one word (names recur).
const MIN_REPEATS = 4;
// Only short pieces are joined, and a joined group stays short, so lines keep enough places to break.
const MAX_PIECE = 4;
const MAX_GROUP = 12;

let segmenter: Intl.Segmenter | null | undefined;
function getSegmenter(): Intl.Segmenter | null {
  if (segmenter === undefined) segmenter = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter("th", { granularity: "word" }) : null;
  return segmenter;
}

/** Names the author listed for the project (Manage → Edit story → Character names): never broken, however rare. */
export function protectNames(text: string, names: string[]): string {
  const graphemes = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter("th", { granularity: "grapheme" }) : null;
  const thaiNames = [...new Set(names.map(name => name.trim()).filter(name => /[\u0E00-\u0E7F]/.test(name)))].sort((a, b) => b.length - a.length);
  for (const name of thaiNames) {
    // A joiner between letters (graphemes), never between a letter and its vowel or tone mark.
    const parts = graphemes ? [...graphemes.segment(name)].map(part => part.segment) : [...name];
    if (parts.length > 1) text = text.split(name).join(parts.join(WORD_JOINER));
  }
  return text;
}

export function keepThaiNamesTogether(text: string, names: string[] = []): string {
  if (!/[\u0E00-\u0E7F]/.test(text)) return text;
  text = protectNames(text, names);
  const segment = getSegmenter();
  if (!segment) return text;
  const split = (run: string) => [...segment.segment(run)].map(part => part.segment);

  // Count pairs and triples of short pieces across the whole text.
  const runs = text.match(THAI_RUN) ?? [];
  const pieces = new Map(runs.map(run => [run, split(run)]));
  const counts = new Map<string, number>();
  for (const run of runs) { // every occurrence counts, including identical sentences
    const parts = pieces.get(run)!;
    for (let size = 2; size <= 3; size++) {
      for (let start = 0; start + size <= parts.length; start++) {
        const group = parts.slice(start, start + size);
        if (group.some(part => part.length > MAX_PIECE)) continue;
        const key = group.join("|");
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }
  }
  const repeated = (group: string[]) => (counts.get(group.join("|")) ?? 0) >= MIN_REPEATS;

  return text.replace(THAI_RUN, run => {
    const parts = pieces.get(run) ?? split(run);
    if (parts.length < 2) return run;
    let output = parts[0];
    let groupLength = parts[0].length;
    for (let i = 1; i < parts.length; i++) {
      const before = parts[i - 1], after = parts[i];
      const join = LONE_CONSONANT.test(before) || LONE_CONSONANT.test(after)
        || repeated([before, after])
        || (i >= 2 && repeated([parts[i - 2], before, after]))
        || (i + 1 < parts.length && repeated([before, after, parts[i + 1]]));
      if (join && groupLength + after.length <= MAX_GROUP) { output += WORD_JOINER + after; groupLength += after.length; }
      else { output += after; groupLength = after.length; }
    }
    return output;
  });
}
