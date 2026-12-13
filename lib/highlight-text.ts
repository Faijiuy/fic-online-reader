// Finding highlighted words again in a chapter. Pure string helpers (unit tested); the DOM part is in
// hooks/use-highlights.ts. Invisible word joiners (U+2060, added for Thai line breaking) are ignored everywhere.

export const stripJoiners = (value: string) => value.replace(/⁠/g, "");

/** Index of the `occurrence`-th copy (0-based) of `text` in `flat`; falls back to the first copy, -1 if none. */
export function findOccurrence(flat: string, text: string, occurrence: number): number {
  let index = -1, from = 0;
  for (let n = 0; n <= occurrence; n++) {
    const found = flat.indexOf(text, from);
    if (found < 0) return n === 0 ? -1 : flat.indexOf(text);
    index = found; from = found + 1;
  }
  return index;
}

/** How many copies of `text` start before `start` — saved with a highlight so the same copy is found again. */
export function occurrenceBefore(flat: string, text: string, start: number): number {
  let count = 0;
  for (let found = flat.indexOf(text); found >= 0 && found < start; found = flat.indexOf(text, found + 1)) count++;
  return count;
}
