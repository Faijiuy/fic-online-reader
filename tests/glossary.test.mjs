import test from "node:test";
import assert from "node:assert/strict";
import { formatCharacterLines, parseCharacterLines, rehypeGlossary } from "../lib/glossary.ts";

test("parses names with notes, and comma-separated names without", () => {
  assert.deepEqual(parseCharacterLines("ฮยอนโจ — นักสืบในโซล\nซอรยอง: แม่ของจงอิน\nจงอิน, ดาอิน\nYuna - niece\n\nจงอิน"), [
    { name: "ฮยอนโจ", note: "นักสืบในโซล" }, { name: "ซอรยอง", note: "แม่ของจงอิน" }, { name: "จงอิน", note: "" }, { name: "ดาอิน", note: "" }, { name: "Yuna", note: "niece" }
  ]);
  assert.equal(formatCharacterLines([{ name: "ฮยอนโจ", note: "นักสืบ" }, { name: "ยูนา", note: "" }]), "ฮยอนโจ — นักสืบ\nยูนา");
});

test("wraps names with a note, also when Thai letters are separated by word joiners", () => {
  const tree = { type: "root", children: [{ type: "element", tagName: "p", properties: {}, children: [{ type: "text", value: "ฮ⁠ยอน⁠โจบอกว่า Yuna ยิ้ม" }] }] };
  rehypeGlossary({ entries: [{ name: "ฮยอนโจ", note: "นักสืบ" }, { name: "Yuna", note: "niece" }, { name: "ยิ้ม", note: "" }] })(tree);
  const parts = tree.children[0].children.map(child => child.type === "text" ? child.value : ["term", child.properties.dataName, child.children[0].value]);
  assert.deepEqual(parts, [["term", "ฮยอนโจ", "ฮ⁠ยอน⁠โจ"], "บอกว่า ", ["term", "Yuna", "Yuna"], " ยิ้ม"]);
});
