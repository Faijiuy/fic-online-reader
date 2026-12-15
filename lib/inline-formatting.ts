// Bold, italic and underline from uploaded DOCX files are stored in chapter Markdown as <b>, <i> and <u> tags (Markdown's
// ** and * fail next to punctuation in Thai text, and Markdown has no underline). The reader ignores raw HTML, except these
// three tags (and <strong>, <em>), which remarkInlineFormatting turns into formatting. Nothing else of HTML is rendered.

const INLINE_TAG = /^<(\/?)(b|strong|i|em|u)>$/i;
const INLINE_TAGS = /<\/?(?:b|strong|i|em|u)>/gi;

/** The text without formatting tags: for search snippets, translation and word matching. */
export const stripInlineTags = (text: string) => text.replace(INLINE_TAGS, "");

type MdNode = { type: string; value?: string; children?: MdNode[]; data?: Record<string, unknown> };

function formatted(tag: string, children: MdNode[]): MdNode {
  if (tag === "b" || tag === "strong") return { type: "strong", children };
  if (tag === "i" || tag === "em") return { type: "emphasis", children };
  return { type: "emphasis", data: { hName: "u" }, children }; // rendered as <u>
}

function wrapTags(children: MdNode[]): MdNode[] {
  const output: MdNode[] = [];
  for (let i = 0; i < children.length; i++) {
    const node = children[i];
    const tag = node.type === "html" ? node.value?.trim().match(INLINE_TAG) : null;
    if (tag && !tag[1]) {
      // Find the matching closing tag among the following siblings (same tag nested inside counts).
      const name = tag[2].toLowerCase();
      let depth = 0, close = -1;
      for (let j = i + 1; j < children.length; j++) {
        const other = children[j].type === "html" ? children[j].value?.trim().match(INLINE_TAG) : null;
        if (!other || other[2].toLowerCase() !== name) continue;
        if (!other[1]) depth++;
        else if (depth === 0) { close = j; break; }
        else depth--;
      }
      if (close > 0) {
        output.push(formatted(name, wrapTags(children.slice(i + 1, close))));
        i = close;
        continue;
      }
    }
    if (tag) continue; // a tag without its partner is dropped, like other raw HTML
    if (node.children) node.children = wrapTags(node.children);
    output.push(node);
  }
  return output;
}

/** remark plugin: <b>…</b>, <i>…</i>, <u>…</u> inside a paragraph become bold, italic and underlined text. */
export function remarkInlineFormatting() {
  return (tree: MdNode) => { if (tree.children) tree.children = wrapTags(tree.children); };
}

export type InlineTag = "b" | "i" | "u";
/** One text change: replace text[from, to) with `insert`, then select [selectionStart, selectionEnd) in the new text. */
export type TextEdit = { from: number; to: number; insert: string; selectionStart: number; selectionEnd: number };

/**
 * Bold / italic / underline for the selection in a plain text box (Manage → Edit text):
 * - selection already inside <b>…</b> (tags just outside it, or selected with it) → the tags are removed;
 * - otherwise the selection is wrapped, with spaces at its edges left outside the tags;
 * - nothing selected → empty tags are inserted with the cursor between them.
 */
export function toggleInlineTag(text: string, start: number, end: number, tag: InlineTag): TextEdit {
  const open = `<${tag}>`, close = `</${tag}>`;
  if (text.slice(start - open.length, start) === open && text.slice(end, end + close.length) === close) {
    return { from: start - open.length, to: end + close.length, insert: text.slice(start, end), selectionStart: start - open.length, selectionEnd: end - open.length };
  }
  const selected = text.slice(start, end);
  if (selected.length >= open.length + close.length && selected.startsWith(open) && selected.endsWith(close)) {
    const inner = selected.slice(open.length, selected.length - close.length);
    return { from: start, to: end, insert: inner, selectionStart: start, selectionEnd: start + inner.length };
  }
  if (start === end) return { from: start, to: end, insert: open + close, selectionStart: start + open.length, selectionEnd: start + open.length };
  const lead = selected.match(/^\s*/)![0].length, trail = selected.match(/\s*$/)![0].length;
  if (lead === selected.length) return { from: start, to: end, insert: selected, selectionStart: start, selectionEnd: end };
  const core = selected.slice(lead, selected.length - trail);
  const insert = selected.slice(0, lead) + open + core + close + selected.slice(selected.length - trail);
  return { from: start, to: end, insert, selectionStart: start + lead + open.length, selectionEnd: start + lead + open.length + core.length };
}
