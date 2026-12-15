import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown from "react-markdown";
import { remarkInlineFormatting, stripInlineTags } from "../lib/inline-formatting.ts";

const render = markdown => renderToStaticMarkup(createElement(ReactMarkdown, { remarkPlugins: [remarkInlineFormatting] }, markdown));

test("<b>, <i>, <u> become bold, italic, underline; nesting works", () => {
  assert.equal(render("ก <b>หนา</b> <i>เอียง</i> <u>ขีด</u> <b><i>ทั้งสอง</i></b>"), "<p>ก <strong>หนา</strong> <em>เอียง</em> <u>ขีด</u> <strong><em>ทั้งสอง</em></strong></p>");
});
test("other HTML is never rendered (shown as text, as before); an unmatched tag is dropped", () => {
  assert.equal(render("a <script>x</script> <b>open only"), "<p>a &lt;script&gt;x&lt;/script&gt; open only</p>");
  assert.ok(!render("<span onclick=\"x\">t</span>").includes("<span"));
});
test("stripInlineTags removes only the formatting tags", () => {
  assert.equal(stripInlineTags("<b>a</b> <i>b</i> <u>c</u> <span>d</span>"), "a b c <span>d</span>");
});

import { toggleInlineTag } from "../lib/inline-formatting.ts";
const apply = (text, start, end, tag) => {
  const edit = toggleInlineTag(text, start, end, tag);
  const out = text.slice(0, edit.from) + edit.insert + text.slice(edit.to);
  return [out, out.slice(edit.selectionStart, edit.selectionEnd)];
};
test("toggleInlineTag wraps the selection, spaces stay outside", () => {
  assert.deepEqual(apply("say hello there", 3, 10, "b"), ["say <b>hello</b> there", "hello"]);
});
test("toggleInlineTag removes tags around or inside the selection", () => {
  assert.deepEqual(apply("say <b>hello</b> there", 7, 12, "b"), ["say hello there", "hello"]);
  assert.deepEqual(apply("say <i>hello</i> there", 4, 16, "i"), ["say hello there", "hello"]);
});
test("toggleInlineTag with nothing selected inserts empty tags, cursor inside", () => {
  const edit = toggleInlineTag("ab", 1, 1, "u");
  assert.deepEqual([edit.insert, edit.selectionStart], ["<u></u>", 4]);
});
test("toggleInlineTag nests different tags", () => {
  assert.deepEqual(apply("<b>word</b>", 3, 7, "i"), ["<b><i>word</i></b>", "word"]);
});
