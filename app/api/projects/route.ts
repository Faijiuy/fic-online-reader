import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { normalizeProjectStatus } from "@/lib/project-status";
import { requiredText, slugOrThrow, uploadAccessDenied, optionalText } from "@/lib/api-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function optionalHttpUrl(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) return "";
  const input = value.trim();
  if (input.length > 2048) throw new Error("The original work link is too long.");
  let url: URL;
  try { url = new URL(input); } catch { throw new Error("Enter a valid link to the original work."); }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("The original work link must start with http:// or https://.");
  return url.toString();
}

export async function POST(request: NextRequest) {
  const denied = uploadAccessDenied(request);
  if (denied) return denied;
  try {
    const body = await request.json();
    const projects = (await getDatabase()).collection<any>("projects");
    const slug = slugOrThrow(body.slug, "Project slug");
    const title = requiredText(body.title, "project title", 180);
    const description = optionalText(body.description, "project description", 2000); // may be empty
    const universe = typeof body.universe === "string" && body.universe.trim() ? body.universe.split(",").map((part: string) => part.trim()).filter(Boolean).slice(0, 10) : [];
    const originalWorkAuthor = typeof body.originalWorkAuthor === "string" ? body.originalWorkAuthor.trim().slice(0, 180) : "";
    const originalWorkLink = originalWorkAuthor ? optionalHttpUrl(body.originalWorkLink) : "";
    const originalWorkThroughChapter = originalWorkAuthor && typeof body.originalWorkThroughChapter === "string" ? body.originalWorkThroughChapter.trim().slice(0, 180) : "";
    const aiGenerated = body.aiGenerated === "on" || body.aiGenerated === "true" || body.aiGenerated === true;
    if (await projects.findOne({ slug })) return NextResponse.json({ error: "A project with this slug already exists." }, { status: 409 });
    const requestedStatus = normalizeProjectStatus(body.status);
    const disabled = requestedStatus === "Disabled";
    const status = disabled ? "To read" : requestedStatus;
    await projects.insertOne({ slug, title, description, universe, status, disabled, ...(aiGenerated ? { aiGenerated: true } : {}), ...(originalWorkAuthor ? { originalWorkAuthor } : {}), ...(originalWorkLink ? { originalWorkLink } : {}), ...(originalWorkThroughChapter ? { originalWorkThroughChapter } : {}), volumes: [], createdAt: new Date(), updatedAt: new Date() });
    return NextResponse.json({ message: "Project “" + title + "” created." }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not create project." }, { status: 400 });
  }
}
