// Splits chapter Markdown into pieces that can be machine-translated one at a time, so the Markdown
// syntax itself (heading marks, quote marks, list bullets, code, rules, tables) is never sent to the translator.

export type MarkdownBlock = { text: string; translatable: boolean };
// One line of a translatable block: `prefix` is kept as it is, `body` is translated.
export type MarkdownLine = { prefix: string; body: string };

const FENCE = /^\s*(```|~~~)/;
const RULE = /^\s*([-*_])(\s*\1){2,}\s*$/;
const TABLE_ROW = /^\s*\|/;
const LINE_PREFIX = /^(\s*(?:#{1,6}\s+|>\s?|[-*+]\s+|\d{1,9}[.)]\s+)*)/;
// Text with no letters at all (scene breaks such as "* * *", "◇◇◇", "…") is left alone.
const HAS_LETTER = /\p{L}/u;

/** Blocks are separated by blank lines; a fenced code block is kept whole even if it contains blank lines. */
export function splitMarkdownBlocks(markdown: string): MarkdownBlock[] {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const blocks: MarkdownBlock[] = [];
  let current: string[] = [];
  let inFence = false;
  const flush = () => {
    if (!current.length) return;
    const text = current.join("\n");
    blocks.push({ text, translatable: isTranslatable(current) });
    current = [];
  };
  for (const line of lines) {
    if (FENCE.test(line)) {
      if (!inFence) flush();
      current.push(line);
      inFence = !inFence;
      if (!inFence) flush();
      continue;
    }
    if (inFence) { current.push(line); continue; }
    if (!line.trim()) { flush(); continue; }
    current.push(line);
  }
  flush();
  return blocks;
}

function isTranslatable(lines: string[]): boolean {
  if (FENCE.test(lines[0])) return false;
  if (lines.every(line => RULE.test(line))) return false;
  if (lines.some(line => TABLE_ROW.test(line))) return false;
  return HAS_LETTER.test(lines.join(" "));
}

export function splitBlockLines(block: string): MarkdownLine[] {
  return block.split("\n").map(line => {
    const prefix = line.match(LINE_PREFIX)?.[1] ?? "";
    return { prefix, body: line.slice(prefix.length) };
  });
}

export function joinMarkdownBlocks(blocks: string[]): string {
  return blocks.join("\n\n");
}
