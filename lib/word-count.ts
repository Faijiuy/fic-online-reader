// Thai is written without spaces between words, so splitting on whitespace would count a whole sentence as one word.
// Text containing Thai is counted with the browser/Node word segmenter instead; other text keeps the whitespace count.
const THAI = /[฀-๿]/;
let segmenter: Intl.Segmenter | null | undefined;

export function countWords(text: string): number {
  const value = text.trim();
  if (!value) return 0;
  if (THAI.test(value)) {
    if (segmenter === undefined) segmenter = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter("th", { granularity: "word" }) : null;
    if (segmenter) {
      let count = 0;
      for (const segment of segmenter.segment(value)) if (segment.isWordLike) count++;
      return count;
    }
  }
  return value.split(/\s+/).filter(Boolean).length;
}
