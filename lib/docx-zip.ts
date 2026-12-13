// Reads word/document.xml out of a .docx (a ZIP file) in the browser, for the upload preview.
// The server has its own reader (app/api/upload/route.ts, using node:zlib); this one uses DecompressionStream.

/** Finds word/document.xml in the ZIP's central directory and returns its compressed bytes and method. */
export function findDocumentXml(zip: Uint8Array): { method: number; data: Uint8Array } {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  let end = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { end = i; break; }
  }
  if (end < 0) throw new Error("This file is not a valid DOCX document.");
  const entries = view.getUint16(end + 10, true);
  let offset = view.getUint32(end + 16, true);
  const decoder = new TextDecoder();
  for (let i = 0; i < entries; i++) {
    if (view.getUint32(offset, true) !== 0x02014b50) throw new Error("The Word file has an invalid ZIP structure.");
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);
    const name = decoder.decode(zip.subarray(offset + 46, offset + 46 + nameLength));
    if (name === "word/document.xml") {
      const start = localOffset + 30 + view.getUint16(localOffset + 26, true) + view.getUint16(localOffset + 28, true);
      return { method, data: zip.subarray(start, start + compressedSize) };
    }
    offset += 46 + nameLength + extraLength + commentLength;
  }
  throw new Error("Could not find the document text inside this DOCX file.");
}

export async function documentXmlFromDocx(file: Blob): Promise<string> {
  const { method, data } = findDocumentXml(new Uint8Array(await file.arrayBuffer()));
  if (method === 0) return new TextDecoder().decode(data);
  if (method !== 8 || typeof DecompressionStream === "undefined") throw new Error("This browser cannot preview this DOCX file.");
  const stream = new Blob([data.slice()]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Response(stream).text();
}
