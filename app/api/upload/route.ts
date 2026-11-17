import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const owner = process.env.GITHUB_OWNER || "Faijiuy";
const repo = process.env.GITHUB_REPO || "fic-online-reader";
const branch = process.env.GITHUB_BRANCH || "main";
const apiBase = `https://api.github.com/repos/${owner}/${repo}/contents`;

function validSlug(value: unknown): value is string {
  return typeof value === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && value.length <= 70;
}
function requiredText(value: unknown, label: string, max = 3000): string {
  if (typeof value !== "string" || !value.trim() || value.length > max) throw new Error(`Please provide a valid ${label}.`);
  return value.trim();
}
async function github(path: string, init?: RequestInit) {
  const token = process.env.GITHUB_TOKEN;
  if (!token) throw new Error("Upload service is not configured yet. Add GITHUB_TOKEN in Vercel.");
  const response = await fetch(`${apiBase}/${path.split("/").map(encodeURIComponent).join("/")}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(init?.body ? { "Content-Type": "application/json" } : {})
    },
    cache: "no-store"
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 404) return null;
    throw new Error(payload.message || `GitHub returned ${response.status}.`);
  }
  return payload;
}
async function readJson(path: string) {
  const result = await github(path);
  if (!result) throw new Error(`Could not find ${path}.`);
  const content = Buffer.from(result.content, "base64").toString("utf8");
  return { data: JSON.parse(content), sha: result.sha };
}
async function writeFile(path: string, content: string, message: string, sha?: string) {
  return github(path, { method: "PUT", body: JSON.stringify({
    message, content: Buffer.from(content, "utf8").toString("base64"), branch, ...(sha ? { sha } : {})
  }) });
}
function slugOrThrow(value: unknown, label: string) {
  if (!validSlug(value)) throw new Error(`${label} must use lowercase letters, numbers, and hyphens only.`);
  return value;
}


export async function GET() {
  try {
    const { data: index } = await readJson("content/projects.json");
    const projects = await Promise.all(index.projects.map(async (item: { slug: string; title: string }) => {
      try {
        const { data: project } = await readJson(`content/projects/${item.slug}/project.json`);
        return { slug: item.slug, title: item.title, volumes: (project.volumes ?? []).map((volume: { slug: string; title: string }) => ({ slug: volume.slug, title: volume.title })) };
      } catch {
        return { slug: item.slug, title: item.title, volumes: [] };
      }
    }));
    return NextResponse.json({ projects }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not load projects.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const configuredSecret = process.env.UPLOAD_SECRET;
    const suppliedSecret = request.headers.get("x-upload-secret");
    if (!configuredSecret || !suppliedSecret || suppliedSecret.length !== configuredSecret.length ||
        !Buffer.from(suppliedSecret).equals(Buffer.from(configuredSecret))) {
      return NextResponse.json({ error: "Upload access denied. Check the upload key configured for this site." }, { status: 401 });
    }

    const body = await request.json();
    const action = requiredText(body.action, "action", 40);

    if (action === "create-project") {
      const slug = slugOrThrow(body.slug, "Project slug");
      const title = requiredText(body.title, "project title", 180);
      const description = requiredText(body.description, "project description", 2000);
      const universe = typeof body.universe === "string" && body.universe.trim()
        ? body.universe.split(",").map((part: string) => part.trim()).filter(Boolean).slice(0, 10) : [];
      const { data: index, sha: indexSha } = await readJson("content/projects.json");
      if (index.projects.some((item: { slug: string }) => item.slug === slug)) {
        return NextResponse.json({ error: "A project with this slug already exists." }, { status: 409 });
      }
      const projectPath = `content/projects/${slug}/project.json`;
      if (await github(projectPath)) return NextResponse.json({ error: "A project folder with this slug already exists." }, { status: 409 });
      const project = { slug, title, description, universe, status: "In progress", volumes: [] };
      await writeFile(projectPath, JSON.stringify(project, null, 2) + "\n", `Create project: ${title}`);
      index.projects.push({ slug, title, description, universe });
      await writeFile("content/projects.json", JSON.stringify(index, null, 2) + "\n", `Register project: ${title}`, indexSha);
      return NextResponse.json({ message: `Project “${title}” created.` });
    }

    if (action === "add-volume") {
      const projectSlug = slugOrThrow(body.projectSlug, "Project slug");
      const slug = slugOrThrow(body.slug, "Volume slug");
      const title = requiredText(body.title, "volume title", 180);
      const path = `content/projects/${projectSlug}/project.json`;
      const { data: project, sha } = await readJson(path);
      if (project.volumes.some((volume: { slug: string }) => volume.slug === slug)) {
        return NextResponse.json({ error: "This volume already exists in the project." }, { status: 409 });
      }
      project.volumes.push({ slug, title, chapters: [] });
      await writeFile(path, JSON.stringify(project, null, 2) + "\n", `Add volume ${title} to ${project.title}`, sha);
      return NextResponse.json({ message: `Volume “${title}” added to ${project.title}.` });
    }

    if (action === "upload-chapter") {
      const projectSlug = slugOrThrow(body.projectSlug, "Project slug");
      const volumeSlug = slugOrThrow(body.volumeSlug, "Volume slug");
      const slug = slugOrThrow(body.slug, "Chapter slug");
      const title = requiredText(body.title, "chapter title", 240);
      const markdown = requiredText(body.markdown, "chapter Markdown", 1_000_000);
      const path = `content/projects/${projectSlug}/project.json`;
      const { data: project, sha } = await readJson(path);
      const volume = project.volumes.find((item: { slug: string }) => item.slug === volumeSlug);
      if (!volume) return NextResponse.json({ error: "Volume not found. Create the volume first." }, { status: 404 });
      if (volume.chapters.some((item: { slug: string }) => item.slug === slug)) {
        return NextResponse.json({ error: "A chapter with this slug already exists in this volume." }, { status: 409 });
      }
      const chapterPath = `content/projects/${projectSlug}/volumes/${volumeSlug}/chapters/${slug}.md`;
      if (await github(chapterPath)) return NextResponse.json({ error: "A Markdown file with this chapter slug already exists." }, { status: 409 });
      const wordCount = markdown.trim().split(/\s+/).filter(Boolean).length;
      await writeFile(chapterPath, markdown.endsWith("\n") ? markdown : markdown + "\n", `Upload chapter: ${title}`);
      volume.chapters.push({ slug, title, wordCount, published: true });
      await writeFile(path, JSON.stringify(project, null, 2) + "\n", `Register chapter: ${title}`, sha);
      return NextResponse.json({ message: `Chapter “${title}” uploaded and published.`, wordCount });
    }

    return NextResponse.json({ error: "Unknown upload action." }, { status: 400 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Upload failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
