// Internal API: upload a DOCX from a script or an AI assistant (not the browser /upload page).
// It runs the very same import as the upload page (lib/docx-import.ts), so reading, splitting
// and saving to MongoDB behave exactly as they do there.
//
// Auth: `Authorization: Bearer <INTERNAL_API_TOKEN>`. With INTERNAL_API_TOKEN unset the endpoint is off.
//
// Body, either:
//   multipart/form-data: file (the .docx), projectSlug, and optionally volumeSlug, mode, createMissingVolumes, replaceExisting
//   application/json:    { projectSlug, docxBase64, docxFileName?, volumeSlug?, mode?, createMissingVolumes?, replaceExisting? }
// mode is "smart" (default: volumes from VOLUME headings and the file name, like the upload page)
// or "batch" (every chapter into volumeSlug, which must exist).
import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { importDocx, type DocxImportAction } from "@/lib/docx-import";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_DOCX_BYTES = 2 * 1024 * 1024; // same 2 MB limit as the upload page

function accessDenied(request: NextRequest) {
  const token = process.env.INTERNAL_API_TOKEN;
  if (!token) return NextResponse.json({ error: "The internal API is not enabled on this site." }, { status: 503 });
  const header = request.headers.get("authorization") ?? "";
  const supplied = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  const a = Buffer.from(supplied);
  const b = Buffer.from(token);
  if (!supplied || a.length !== b.length || !timingSafeEqual(a, b)) {
    return NextResponse.json({ error: "Internal API access denied." }, { status: 401 });
  }
  return null;
}

function flag(value: unknown) {
  return value === true || value === "true" || value === "1";
}

/** Turns either kind of request into the fields the upload page sends. */
async function readBody(request: NextRequest): Promise<Record<string, unknown>> {
  const type = request.headers.get("content-type") ?? "";
  if (type.includes("multipart/form-data")) {
    const form = await request.formData();
    const file = form.get("file");
    if (!file || typeof file === "string") throw new Error("Attach the Word document as the form field \"file\".");
    if (file.size > MAX_DOCX_BYTES) throw new Error("The Word file is invalid or exceeds the 2 MB limit.");
    const text = (name: string) => {
      const value = form.get(name);
      return typeof value === "string" ? value : undefined;
    };
    return {
      projectSlug: text("projectSlug"),
      volumeSlug: text("volumeSlug"),
      mode: text("mode"),
      createMissingVolumes: text("createMissingVolumes"),
      replaceExisting: text("replaceExisting"),
      docxFileName: text("docxFileName") ?? file.name,
      docxBase64: Buffer.from(await file.arrayBuffer()).toString("base64")
    };
  }
  if (type.includes("application/json")) {
    const body = await request.json();
    if (!body || typeof body !== "object") throw new Error("Send a JSON object.");
    return body;
  }
  throw new Error("Send the DOCX as multipart/form-data or application/json.");
}

export async function POST(request: NextRequest) {
  const denied = accessDenied(request);
  if (denied) return denied;
  try {
    const body = await readBody(request);
    const mode = body.mode === undefined || body.mode === "" ? "smart" : body.mode;
    if (mode !== "smart" && mode !== "batch") throw new Error("mode must be \"smart\" or \"batch\".");
    const action: DocxImportAction = mode === "batch" ? "upload-docx-batch" : "upload-docx-smart";
    const db = await getDatabase();
    const result = await importDocx(db, action, {
      ...body,
      // The upload page sends real booleans; form fields arrive as text.
      createMissingVolumes: flag(body.createMissingVolumes),
      replaceExisting: flag(body.replaceExisting)
    });
    return NextResponse.json(result.json, { status: result.status, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Upload failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
