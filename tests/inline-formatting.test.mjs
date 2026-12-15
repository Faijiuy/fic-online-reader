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
