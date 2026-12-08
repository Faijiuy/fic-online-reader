import test from "node:test";
import assert from "node:assert/strict";
import { joinMarkdownBlocks, splitBlockLines, splitMarkdownBlocks } from "../lib/markdown-blocks.ts";

test("splits paragraphs on blank lines and marks what can be translated", () => {
  const blocks = splitMarkdownBlocks("# Title\n\nFirst line.\nSecond line.\n\n\n* * *\n\n---\n\n| a | b |\n|---|---|\n\n◇◇◇\n\nLast.");
  assert.deepEqual(blocks.map(block => block.translatable), [true, true, false, false, false, false, true]);
  assert.equal(blocks[1].text, "First line.\nSecond line.");
});

test("keeps a fenced code block whole and untranslated, even with blank lines inside", () => {
  const blocks = splitMarkdownBlocks("Before.\n```\ncode one\n\ncode two\n```\nAfter.");
  assert.deepEqual(blocks, [
    { text: "Before.", translatable: true },
    { text: "```\ncode one\n\ncode two\n```", translatable: false },
    { text: "After.", translatable: true }
  ]);
});

test("normalises Windows line endings", () => {
  assert.deepEqual(splitMarkdownBlocks("One.\r\n\r\nTwo.").map(block => block.text), ["One.", "Two."]);
});

test("separates Markdown line markers from the text to translate", () => {
  assert.deepEqual(splitBlockLines("## Chapter One\n> - quoted item\n12. Numbered\nPlain *text*"), [
    { prefix: "## ", body: "Chapter One" },
    { prefix: "> - ", body: "quoted item" },
    { prefix: "12. ", body: "Numbered" },
    { prefix: "", body: "Plain *text*" }
  ]);
});

test("joins blocks back with blank lines", () => {
  const source = "A.\n\nB.\nC.";
  assert.equal(joinMarkdownBlocks(splitMarkdownBlocks(source).map(block => block.text)), source);
});
