import test from "node:test";
import assert from "node:assert/strict";
import { deflateRawSync } from "node:zlib";
import { documentXmlFromDocx, findDocumentXml } from "../lib/docx-zip.ts";

// Builds a minimal ZIP with the given entries (method 8 = deflate).
function zip(entries) {
  const locals = [], centrals = []; let offset = 0;
  for (const [name, text] of entries) {
    const nameBytes = Buffer.from(name), data = deflateRawSync(Buffer.from(text));
    const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt32LE(data.length, 18); local.writeUInt16LE(nameBytes.length, 26);
    const central = Buffer.alloc(46); central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(8, 10); central.writeUInt32LE(data.length, 20); central.writeUInt16LE(nameBytes.length, 28); central.writeUInt32LE(offset, 42);
    locals.push(local, nameBytes, data); centrals.push(central, nameBytes);
    offset += 30 + nameBytes.length + data.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...locals, directory, end]));
}

test("reads word/document.xml from a DOCX zip", async () => {
  const xml = "<w:document><w:p><w:r><w:t>บทที่ 1: วันเกิด</w:t></w:r></w:p></w:document>";
  const file = new Blob([zip([["[Content_Types].xml", "<Types/>"], ["word/document.xml", xml]])]);
  assert.equal(await documentXmlFromDocx(file), xml);
});

test("rejects files that are not a DOCX", () => {
  assert.throws(() => findDocumentXml(new Uint8Array(100)), /not a valid DOCX/);
  assert.throws(() => findDocumentXml(zip([["other.xml", "x"]])), /Could not find the document text/);
});
