// Approximate romanisation of Thai (loosely following RTGS, the official system) for web addresses (slugs).
// Thai spelling is irregular (silent letters, implied vowels), so the result is readable rather than exact;
// the upload form lets the user edit the slug.

const INITIAL: Record<string, string> = {
  ก: "k", ข: "kh", ฃ: "kh", ค: "kh", ฅ: "kh", ฆ: "kh", ง: "ng", จ: "ch", ฉ: "ch", ช: "ch", ซ: "s", ฌ: "ch", ญ: "y",
  ฎ: "d", ฏ: "t", ฐ: "th", ฑ: "th", ฒ: "th", ณ: "n", ด: "d", ต: "t", ถ: "th", ท: "th", ธ: "th", น: "n", บ: "b", ป: "p",
  ผ: "ph", ฝ: "f", พ: "ph", ฟ: "f", ภ: "ph", ม: "m", ย: "y", ร: "r", ล: "l", ว: "w", ศ: "s", ษ: "s", ส: "s", ห: "h",
  ฬ: "l", อ: "", ฮ: "h"
};
const FINAL: Record<string, string> = {
  ก: "k", ข: "k", ค: "k", ฆ: "k", ง: "ng", จ: "t", ช: "t", ซ: "t", ฌ: "t", ญ: "n", ฎ: "t", ฏ: "t", ฐ: "t", ฑ: "t", ฒ: "t",
  ณ: "n", ด: "t", ต: "t", ถ: "t", ท: "t", ธ: "t", น: "n", บ: "p", ป: "p", พ: "p", ฟ: "p", ภ: "p", ม: "m", ย: "i",
  ร: "n", ล: "n", ว: "o", ศ: "t", ษ: "t", ส: "t", ฬ: "n"
};
const CONSONANT = /[ก-ฮ]/;
const LEADING = "เแโใไ";
const MARKS = "ัิีึืุู็"; // vowel marks written above/below the consonant
const AFTER = "าะำ"; // vowels written after the consonant
const SKIP = /[่้๊๋ๆฯ⁠]/g; // tone marks, repetition and abbreviation signs

// "abc".includes("") is true, so "is this (possibly missing) letter one of these" needs its own check.
const isIn = (set: string, char: string) => char !== "" && set.includes(char);

function romanizeWord(word: string): string {
  // A consonant (with any vowel mark) under the silent mark ์ is not pronounced: ศักดิ์ → ศัก.
  const chars = [...word.replace(SKIP, "").replace(/[ก-ฮ][ัิีึืุู]?์/g, "")];
  let out = "", i = 0;
  const at = (k: number) => chars[k] ?? "";
  // A consonant at k ends the current syllable when no vowel belongs to it (nothing above/below/after it).
  const isFinalAt = (k: number) => CONSONANT.test(at(k)) && !isIn(MARKS, at(k + 1)) && !isIn(AFTER, at(k + 1)) && !(at(k + 1) === "ว" && CONSONANT.test(at(k + 2)) && !isIn(MARKS, at(k + 2)))
    && !(at(k + 1) === "อ" && k + 1 < chars.length - 0 && !CONSONANT.test(at(k + 2)) && at(k + 2) !== "");
  while (i < chars.length) {
    const lead = isIn(LEADING, at(i)) ? at(i++) : "";
    if (at(i) === "ฤ") { out += "rue"; i++; continue; }
    if (!CONSONANT.test(at(i))) { if (lead === "ใ" || lead === "ไ") out += "ai"; i++; continue; }
    let initial = INITIAL[at(i++)];
    // Silent ห / อ before a sonorant (หนู, หลาย, อยู่), and clusters such as กร, คล, ปร, พล, กว, ขว, ตร.
    if ((initial === "h" && isIn("งญนมยรลว", at(i)) && at(i - 1) === "ห") || (at(i - 1) === "อ" && at(i) === "ย")) initial = INITIAL[at(i++)];
    else if (isIn("กขคปพผตบด", at(i - 1)) && isIn("รลว", at(i)) && (isIn(MARKS, at(i + 1)) || isIn(AFTER, at(i + 1)) || lead || at(i + 1) === "อ" || CONSONANT.test(at(i + 1)) && at(i) !== "ว")) {
      if (!(at(i) === "ว" && !isIn(MARKS, at(i + 1)) && !isIn(AFTER, at(i + 1)))) initial += INITIAL[at(i++)];
    }
    let vowel = "";
    const mark = isIn(MARKS, at(i)) ? at(i++) : "";
    if (lead === "เ") {
      if (mark === "ี" && at(i) === "ย") { vowel = "ia"; i++; }
      else if (mark === "ื" && at(i) === "อ") { vowel = "uea"; i++; }
      else if (mark === "ิ") vowel = "oe";
      else if (at(i) === "า" && at(i + 1) === "ะ") { vowel = "o"; i += 2; }
      else if (at(i) === "า") { vowel = "ao"; i++; }
      else if (at(i) === "อ") { vowel = "oe"; i++; }
      else { vowel = "e"; if (at(i) === "ะ") i++; }
    } else if (lead === "แ") { vowel = "ae"; if (at(i) === "ะ") i++; }
    else if (lead === "โ") { vowel = "o"; if (at(i) === "ะ") i++; }
    else if (lead === "ใ" || lead === "ไ") vowel = "ai";
    else if (mark === "ั" && at(i) === "ว") { vowel = "ua"; i++; }
    else if (mark) vowel = { "ั": "a", "ิ": "i", "ี": "i", "ึ": "ue", "ื": "ue", "ุ": "u", "ู": "u", "็": "o" }[mark] ?? "";
    else if (at(i) === "า" || at(i) === "ะ") { vowel = "a"; i++; }
    else if (at(i) === "ำ") { vowel = "am"; i++; }
    else if (at(i) === "ว" && CONSONANT.test(at(i + 1))) { vowel = "ua"; i++; }
    else if (at(i) === "อ" && (CONSONANT.test(at(i + 1)) || i + 1 >= chars.length)) { vowel = "o"; i++; }
    else vowel = isFinalAt(i) ? "o" : "a"; // implied vowel: o in a closed syllable (คน), a in an open one (ส·บาย)
    if (mark === "ื" && at(i) === "อ") i++; // ือ
    if (vowel === "ue" && at(i) === "อ") i++;
    let final = "";
    if ((lead === "ใ" || lead === "ไ") && at(i) === "ย") i++; // ไทย: the ย after ไ is silent
    else if (i < chars.length && isFinalAt(i) && !(isIn(LEADING, at(i)))) {
      // Only a consonant followed by another consonant / end of word / leading vowel closes the syllable.
      const next = at(i + 1);
      if (next === "" || CONSONANT.test(next) || isIn(LEADING, next)) { final = FINAL[at(i)] ?? ""; i++; }
    }
    out += initial + vowel + final;
  }
  return out;
}

/** Thai text → lowercase Latin slug words ("บ้านสองหลัง" → "ban-song-lang"); other characters are kept as they are. */
export function romanizeThai(text: string): string {
  const words = typeof Intl !== "undefined" && "Segmenter" in Intl
    ? [...new Intl.Segmenter("th", { granularity: "word" }).segment(text)].map(part => part.segment)
    : text.split(/(\s+)/);
  return words.map(word => /[ก-๛]/.test(word) ? " " + word.replace(/[ก-๛]+/g, romanizeWord) + " " : word).join("").replace(/\s+/g, " ").trim();
}
