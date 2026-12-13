import test from "node:test";
import assert from "node:assert/strict";
import { romanizeThai } from "../lib/thai-romanize.ts";

test("romanises common Thai words for slugs (approximately RTGS)", () => {
  const expected = {
    "เจ้าชายที่ถูกลืม": "chao chai thi thuk luem", "วันเกิด": "wan koet", "บ้านสองหลัง": "ban song lang",
    "กรุงเทพ": "krungthep", "สวัสดี": "sawatdi", "คน": "khon", "เมือง": "mueang", "เรียน": "rian",
    "ความรัก": "khwam rak", "เรื่องเล่า": "rueang lao", "ศักดิ์สิทธิ์": "saksit", "ไทย": "thai", "ทะเล": "thale", "น้ำ": "nam"
  };
  for (const [thai, latin] of Object.entries(expected)) assert.equal(romanizeThai(thai), latin, thai);
});

test("keeps non-Thai text and digits", () => {
  assert.equal(romanizeThai("Volume 2 ฤดูฝน"), "Volume 2 ruedu fon");
  assert.equal(romanizeThai("Hello"), "Hello");
});
