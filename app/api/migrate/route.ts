import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const owner = process.env.GITHUB_OWNER || "Faijiuy";
const repo = process.env.GITHUB_REPO || "fic-online-reader";
const branch = process.env.GITHUB_BRANCH || "main";

async function github(path: string) {
  const token = process.env.GITHUB_TOKEN;
  if (!token) throw new Error("GITHUB_TOKEN is required for the one-time GitHub-to-MongoDB migration.");
  const response = await fetch("https://api.github.com/repos/" + owner + "/" + repo + "/" + path, {
    headers: {
      Authorization: "Bearer " + token,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28"
    },
    cache: "no-store"
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.message || "GitHub migration read failed (" + response.status + ").");
  return payload;
}

function decodeBlob(blob: any): string {
  if (blob.encoding !== "base64" || typeof blob.content !== "string") {
    throw new Error("GitHub returned an unsupported blob encoding.");
  }
  return Buffer.from(blob.content.replace(/\n/g, ""), "base64").toString("utf8");
}

export async function POST(request: NextRequest) {
  try {
    const configuredSecret = process.env.UPLOAD_SECRET;
    const suppliedSecret = request.headers.get("x-upload-secret");
    if (!configuredSecret || !suppliedSecret || suppliedSecret.length !== configuredSecret.length ||
        !Buffer.from(suppliedSecret).equals(Buffer.from(configuredSecret))) {
      return NextResponse.json({ error: "Migration access denied." }, { status: 401 });
    }

    const ref = await github("git/ref/heads/" + encodeURIComponent(branch));
    const commit = await github("git/commits/" + ref.object.sha);
    const tree = await github("git/trees/" + commit.tree.sha + "?recursive=1");
    if (tree.truncated) throw new Error("GitHub returned a truncated repository tree. Migration stopped without changing the database.");

    const entries: Array<{ path: string; sha: string }> = (tree.tree || [])
      .filter((entry: any) => entry.type === "blob" && typeof entry.path === "string" && entry.path.startsWith("content/") &&
        (entry.path === "content/projects.json" || /\/project\.json$/.test(entry.path) || /\/chapters\/[^/]+\.md$/.test(entry.path)))
      .map((entry: any) => ({ path: entry.path, sha: entry.sha }));

    const blobCache = new Map<string, string>();
    const getText = async (path: string) => {
      const entry = entries.find(item => item.path === path);
      if (!entry) return null;
      if (!blobCache.has(entry.sha)) {
        const blob = await github("git/blobs/" + entry.sha);
        blobCache.set(entry.sha, decodeBlob(blob));
      }
      return blobCache.get(entry.sha)!;
    };

    const indexText = await getText("content/projects.json");
    if (!indexText) throw new Error("The source project index was not found.");
    const index = JSON.parse(indexText) as { projects: Array<{ slug: string; title?: string }> };
    if (!Array.isArray(index.projects)) throw new Error("The source project index is invalid.");

    // Warm the blob cache concurrently to keep the one-time import within serverless time limits.
    for (let offset = 0; offset < entries.length; offset += 8) {
      await Promise.all(entries.slice(offset, offset + 8).map(entry => getText(entry.path)));
    }

    const db = await getDatabase();
    const projectCollection = db.collection("projects");
    const chapterCollection = db.collection("chapters");
    await projectCollection.createIndex({ slug: 1 }, { unique: true });
    await chapterCollection.createIndex({ projectSlug: 1, volumeSlug: 1, chapterSlug: 1 }, { unique: true });

    let migratedProjects = 0;
    let migratedChapters = 0;
    const errors: string[] = [];

    for (const item of index.projects) {
      try {
        const projectText = await getText("content/projects/" + item.slug + "/project.json");
        if (!projectText) {
          errors.push(item.slug + ": project.json missing");
          continue;
        }
        const project = JSON.parse(projectText);
        project.slug = item.slug;
        project.volumes = Array.isArray(project.volumes) ? project.volumes : [];
        await projectCollection.updateOne({ slug: item.slug }, { $set: project }, { upsert: true });
        migratedProjects++;

        for (const volume of project.volumes) {
          volume.chapters = Array.isArray(volume.chapters) ? volume.chapters : [];
          for (const chapter of volume.chapters) {
            const path = "content/projects/" + item.slug + "/volumes/" + volume.slug + "/chapters/" + chapter.slug + ".md";
            const markdown = await getText(path);
            if (markdown === null) {
              errors.push(item.slug + "/" + volume.slug + "/" + chapter.slug + ": markdown file missing");
              continue;
            }
            await chapterCollection.updateOne(
              { projectSlug: item.slug, volumeSlug: volume.slug, chapterSlug: chapter.slug },
              { $set: {
                projectSlug: item.slug,
                volumeSlug: volume.slug,
                chapterSlug: chapter.slug,
                title: chapter.title,
                wordCount: chapter.wordCount ?? markdown.trim().split(/\s+/).filter(Boolean).length,
                published: chapter.published === true,
                authorNotes: chapter.authorNotes ?? "",
                tags: Array.isArray(chapter.tags) ? chapter.tags : [],
                markdown,
                migratedAt: new Date(),
                sourceCommit: ref.object.sha
              } },
              { upsert: true }
            );
            migratedChapters++;
          }
        }
      } catch (error) {
        errors.push(item.slug + ": " + (error instanceof Error ? error.message : "migration error"));
      }
    }

    return NextResponse.json({
      message: "GitHub content migration completed.",
      sourceCommit: ref.object.sha,
      migratedProjects,
      migratedChapters,
      errors
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Migration failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
