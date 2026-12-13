// Character glossary: names with a short note (Manage → Edit story → Character names, "Name — note").
// In the reader each name with a note is wrapped in <span class="glossary-term"> so tapping it shows the note.
import type { Element, ElementContent, Root, RootContent } from "hast";

export type CharacterNote = { name: string; note: string };

/**
 * Parses the Character names box. Each line is either "Name — note" (also "Name: note" or "Name - note"),
 * or a comma-separated list of names without notes.
 */
export function parseCharacterLines(text: string): CharacterNote[] {
  const entries: CharacterNote[] = [];
  for (const line of text.split("\n").map(value => value.trim()).filter(Boolean)) {
    const withNote = line.match(/^(.{1,60}?)\s*(?:—|–|:|\s-\s)\s*(.+)$/);
    if (withNote) entries.push({ name: withNote[1].trim(), note: withNote[2].trim().slice(0, 300) });
    else for (const name of line.split(",").map(value => value.trim()).filter(Boolean)) if (name.length <= 60) entries.push({ name, note: "" });
  }
  const seen = new Set<string>();
  return entries.filter(entry => entry.name && !seen.has(entry.name) && seen.add(entry.name)).slice(0, 300);
}

export const formatCharacterLines = (entries: CharacterNote[]) => entries.map(entry => entry.note ? `${entry.name} — ${entry.note}` : entry.name).join("\n");

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** rehype plugin: wraps names that have a note (allowing the invisible word joiners added between Thai letters). */
export function rehypeGlossary(options: { entries: CharacterNote[] }) {
  const entries = options.entries.filter(entry => entry.note).sort((a, b) => b.name.length - a.name.length);
  const graphemes = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter("th", { granularity: "grapheme" }) : null;
  const patternOf = (name: string) => (graphemes ? [...graphemes.segment(name)].map(part => part.segment) : [...name]).map(escapeRegExp).join("⁠?");
  const pattern = entries.length ? new RegExp(entries.map(entry => patternOf(entry.name)).join("|"), "g") : null;
  const noteOf = (found: string) => entries.find(entry => entry.name === found.replace(/⁠/g, ""));
  const visit = (node: Root | Element) => {
    if (node.type === "element" && (node.tagName === "code" || node.tagName === "pre" || node.tagName === "a")) return;
    const children: (RootContent | ElementContent)[] = [];
    for (const child of node.children) {
      if (child.type !== "text" || !pattern) { if (child.type === "element") visit(child); children.push(child); continue; }
      let last = 0;
      for (const match of child.value.matchAll(pattern)) {
        const entry = noteOf(match[0]);
        if (!entry) continue;
        if (match.index! > last) children.push({ type: "text", value: child.value.slice(last, match.index) });
        children.push({ type: "element", tagName: "span", properties: { className: ["glossary-term"], dataName: entry.name, dataNote: entry.note, title: entry.note, tabIndex: 0, role: "button" }, children: [{ type: "text", value: match[0] }] });
        last = match.index! + match[0].length;
      }
      if (last < child.value.length) children.push({ type: "text", value: child.value.slice(last) });
    }
    node.children = children as typeof node.children;
  };
  return (tree: Root) => { if (pattern) visit(tree); };
}
