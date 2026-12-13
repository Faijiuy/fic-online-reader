// Chapter text helpers shared by the reader (no React, so they can be unit tested).

// Letters and digits only, lower case: "CHAPTER 1: Rain" and "Chapter 1 — rain" compare equal.
const comparable = (value: string) => value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/**
 * DOCX uploads start the chapter text with its own heading ("# Chapter 1 — วันเกิด"), which the reader already shows
 * as the page title. Drops that first heading when it says the same as the chapter title; anything else is kept.
 */
export function withoutRepeatedTitle(markdown: string, title: string): string {
  const match = markdown.match(/^\s*#{1,6}[ \t]+(.+?)[ \t#]*(?:\r?\n|$)/);
  if (!match || !title.trim() || comparable(match[1]) !== comparable(title)) return markdown;
  return markdown.slice(match[0].length).replace(/^\s*\n/, "");
}
