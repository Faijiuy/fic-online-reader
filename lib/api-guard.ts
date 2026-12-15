import { NextRequest, NextResponse } from "next/server";

export function uploadAccessDenied(request: NextRequest) {
  const secret = process.env.UPLOAD_SECRET;
  const supplied = request.headers.get("x-upload-secret");
  if (!secret || !supplied || supplied.length !== secret.length || !Buffer.from(supplied).equals(Buffer.from(secret))) {
    return NextResponse.json({ error: "Upload access denied. Check the upload key configured for this site." }, { status: 401 });
  }
  return null;
}

export function validSlug(value: unknown): value is string {
  return typeof value === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && value.length <= 70;
}

export function slugOrThrow(value: unknown, label: string) {
  if (!validSlug(value)) throw new Error(label + " must use lowercase letters, numbers, and hyphens only.");
  return value;
}

/** Text that may be left empty (missing counts as ""); too long is still refused. */
export function optionalText(value: unknown, label: string, max = 3000): string {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string" || value.length > max) throw new Error("Please provide a valid " + label + ".");
  return value.trim();
}
export function requiredText(value: unknown, label: string, max = 3000): string {
  if (typeof value !== "string" || !value.trim() || value.length > max) throw new Error("Please provide a valid " + label + ".");
  return value.trim();
}
