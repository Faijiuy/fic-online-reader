import { inflateRawSync } from "node:zlib";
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

async function githubGitData(path: string, init?: RequestInit) {
  const token = process.env.GITHUB_TOKEN;
  if (!token) throw new Error("Upload service is not configured yet. Add GITHUB_TOKEN in Vercel.");
  const response = await fetch("https://api.github.com/repos/" + owner + "/" + repo + "/" + path, {
    ...init,
    headers: {
      Authorization: "Bearer " + token,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(init?.body ? { "Content-Type": "application/json" } : {})
    },
    cache: "no-store"
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.message || "GitHub Git Data API returned " + response.status + ".");
  return payload;
}

async function deleteGithubFile(path: string, sha: string, message: string) {
  return github(path, { method: "DELETE", body: JSON.stringify({ message, sha, branch }) });
}
async function listDirectoryFiles(path: string): Promise<{ path: string; sha: string }[]> {
  const entries = await github(path);
  if (!Array.isArray(entries)) return [];
  const files: { path: string; sha: string }[] = [];
  for (const entry of entries) {
    if (entry.type === "file" && entry.sha) files.push({ path: entry.path, sha: entry.sha });
    else if (entry.type === "dir") files.push(...await listDirectoryFiles(entry.path));
  }
  return files;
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



function decodeXml(value: string): string {
  return value.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&amp;/g, "&");
}
function extractDocxParagraphs(base64: string): string[] {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64) || base64.length > 2_800_000) {
    throw new Error("The Word file is invalid or exceeds the 2 MB limit.");
  }
  const zip = Buffer.from(base64, "base64");
  let eocd = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 65557); i--) {
    if (zip.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("This file is not a valid DOCX document.");
  const entries = zip.readUInt16LE(eocd + 10);
  let offset = zip.readUInt32LE(eocd + 16);
  let xml = "";
  for (let i = 0; i < entries; i++) {
    if (zip.readUInt32LE(offset) !== 0x02014b50) throw new Error("The Word file has an invalid ZIP structure.");
    const method = zip.readUInt16LE(offset + 10);
    const compressedSize = zip.readUInt32LE(offset + 20);
    const nameLength = zip.readUInt16LE(offset + 28);
    const extraLength = zip.readUInt16LE(offset + 30);
    const commentLength = zip.readUInt16LE(offset + 32);
    const localOffset = zip.readUInt32LE(offset + 42);
    const name = zip.toString("utf8", offset + 46, offset + 46 + nameLength);
    if (name === "word/document.xml") {
      const localNameLength = zip.readUInt16LE(localOffset + 26);
      const localExtraLength = zip.readUInt16LE(localOffset + 28);
      const start = localOffset + 30 + localNameLength + localExtraLength;
      const compressed = zip.subarray(start, start + compressedSize);
      const data = method === 0 ? compressed : method === 8 ? inflateRawSync(compressed, { maxOutputLength: 10_000_000 }) : null;
      if (!data) throw new Error("This DOCX compression format is not supported.");
      xml = data.toString("utf8");
      break;
    }
    offset += 46 + nameLength + extraLength + commentLength;
  }
  if (!xml) throw new Error("Could not find the document text inside this DOCX file.");
  return [...xml.matchAll(/<w:p(?:\s[^>]*)?>([\s\S]*?)<\/w:p>/g)].map(match => {
    const paragraph = match[1]
      .replace(/<w:tab\s*\/>/g, "\t")
      .replace(/<w:br(?:\s[^>]*)?\/>/g, "\n");
    const text = [...paragraph.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)]
      .map(part => decodeXml(part[1])).join("");
    return text.trim();
  });
}
function isStandaloneChapterTitle(value: string): boolean {
  const text = value.trim();
  if (!text || text.length > 180 || /[.!?]$/.test(text)) return false;
  if (/^(?:CHAPTER|VOLUME)\s+\d+/i.test(text)) return false;
  const letters = text.match(/[\p{L}]/gu) ?? [];
  if (!letters.length) return false;
  return letters.filter(letter => letter === letter.toLocaleUpperCase()).length / letters.length >= 0.85;
}

function splitDocxIntoChapters(paragraphs: string[]) {
  const chapters: { number: number; title: string; markdown: string }[] = [];
  let current: { number: number; title: string; paragraphs: string[] } | null = null;
  for (let index = 0; index < paragraphs.length; index++) {
    const paragraph = paragraphs[index];
    const heading = paragraph.match(/^\s*CHAPTER\s+(\d+)\s*(?:[—–-]\s*(.*))?\s*$/i);
    if (heading) {
      if (current) chapters.push({ number: current.number, title: current.title, markdown: `# Chapter ${current.number}${current.title ? ` — ${current.title}` : ""}\n\n${current.paragraphs.join("\n\n")}\n` });
      let title = (heading[2] || "").trim();
      if (!title && paragraphs[index + 1] && isStandaloneChapterTitle(paragraphs[index + 1])) title = paragraphs[++index].trim();
      current = { number: Number(heading[1]), title, paragraphs: [] };
    } else if (current && paragraph) current.paragraphs.push(paragraph);
  }
  if (current) chapters.push({ number: current.number, title: current.title, markdown: `# Chapter ${current.number}${current.title ? ` — ${current.title}` : ""}\n\n${current.paragraphs.join("\n\n")}\n` });
  if (!chapters.length) throw new Error("No chapter headings were detected. Expected headings such as CHAPTER 1 — THE LAST BREATH.");
  const numbers = chapters.map(chapter => chapter.number);
  if (new Set(numbers).size !== numbers.length) throw new Error("Duplicate chapter numbers were detected in this Word file. Please check the chapter headings.");
  return chapters;
}


function volumeNumberFromText(value: string): number | null {
  const match = value.match(/(?:^|[^a-z0-9])volume[\s._-]*([0-9]+|[ivxlcdm]+)(?=$|[^a-z0-9])/i)
    || value.match(/(?:^|[^a-z0-9])v[\s._-]*([0-9]+|[ivxlcdm]+)(?=$|[^a-z0-9])/i);
  if (!match) return null;
  const token = match[1].toUpperCase();
  if (/^\d+$/.test(token)) return Number(token);
  const values: Record<string, number> = { I:1,V:5,X:10,L:50,C:100,D:500,M:1000 };
  let total = 0;
  for (let i = 0; i < token.length; i++) total += (values[token[i+1]] ?? 0) > values[token[i]] ? -values[token[i]] : values[token[i]];
  return total || null;
}

function splitDocxIntoVolumeGroups(paragraphs: string[], fallbackVolumeSlug: string) {
  type Chapter = { number: number; title: string; markdown: string };
  type Group = { volumeTitle: string; volumeNumber: number | null; chapters: Chapter[] };
  const groups: Group[] = [];
  let active: Group = { volumeTitle: "", volumeNumber: null, chapters: [] };
  let current: { number: number; title: string; paragraphs: string[] } | null = null;
  const finishChapter = () => {
    if (!current) return;
    active.chapters.push({ number: current.number, title: current.title, markdown: `# Chapter ${current.number}${current.title ? ` — ${current.title}` : ""}\n\n${current.paragraphs.join("\n\n")}\n` });
    current = null;
  };
  const finishGroup = () => { finishChapter(); if (active.chapters.length) groups.push(active); };
  for (let paragraphIndex = 0; paragraphIndex < paragraphs.length; paragraphIndex++) {
    const paragraph = paragraphs[paragraphIndex];
    const vh = paragraph.match(/^\s*VOLUME\s+([0-9]+|[IVXLCDM]+)\s*(?:[—–:-]\s*(.*))?\s*$/i);
    if (vh) {
      finishGroup();
      const token = vh[1].toUpperCase();
      const vals: Record<string, number> = { I:1,V:5,X:10,L:50,C:100,D:500,M:1000 };
      let n = /^\d+$/.test(token) ? Number(token) : 0;
      if (!n) for (let i=0;i<token.length;i++) n += (vals[token[i+1]]??0)>vals[token[i]] ? -vals[token[i]] : vals[token[i]];
      active = { volumeTitle: `Volume ${token}${vh[2] ? ` — ${vh[2].trim()}` : ""}`, volumeNumber:n||null, chapters:[] };
      continue;
    }
    const h=paragraph.match(/^\s*CHAPTER\s+(\d+)\s*(?:[—–-]\s*(.*))?\s*$/i);
    if(h){
      finishChapter();
      let title=(h[2]||"").trim();
      if(!title && paragraphs[paragraphIndex+1] && isStandaloneChapterTitle(paragraphs[paragraphIndex+1])) title=paragraphs[++paragraphIndex].trim();
      current={number:Number(h[1]),title,paragraphs:[]};
    } else if(current&&paragraph) current.paragraphs.push(paragraph);
  }
  finishGroup();
  if(!groups.length) throw new Error("No chapter headings were detected. Expected CHAPTER 1 — TITLE headings.");
  if(groups.some(g=>new Set(g.chapters.map(c=>c.number)).size!==g.chapters.length)) throw new Error("Duplicate chapter numbers were detected within a volume.");
  if(groups.some(g=>!g.volumeTitle)){if(groups.length>1)throw new Error("Some chapters appear before the first VOLUME heading. Move them under a volume heading or upload them separately.");groups[0].volumeTitle=fallbackVolumeSlug;}
  return groups;
}

export async function GET() {
  try {
    const { data: index } = await readJson("content/projects.json");
    const projects = await Promise.all(index.projects.map(async (item: { slug: string; title: string }) => {
      try {
        const { data: project } = await readJson(`content/projects/${item.slug}/project.json`);
        return { slug: item.slug, title: project.title ?? item.title, description: project.description ?? "", universe: project.universe ?? [], status: project.status ?? "In progress", volumes: (project.volumes ?? []).map((volume: { slug: string; title: string; description?: string; chapters?: { slug: string; title: string }[] }) => ({ slug: volume.slug, title: volume.title, description: volume.description ?? "", chapters: volume.chapters ?? [] })) };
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


    if (action === "delete-content-batch") {
      if (!Array.isArray(body.targets) || body.targets.length < 1 || body.targets.length > 100) {
        return NextResponse.json({ error: "Select between 1 and 100 items to delete." }, { status: 400 });
      }
      const { data: index } = await readJson("content/projects.json");
      const cache = new Map<string, { data: any; path: string }>();
      const selected: any[] = [];
      for (const raw of body.targets) {
        if (!raw || typeof raw !== "object") throw new Error("Invalid deletion target.");
        const kind = requiredText(raw.kind, "delete target", 20);
        if (!["project", "volume", "chapter"].includes(kind)) throw new Error("Choose a valid delete target.");
        const projectSlug = slugOrThrow(raw.projectSlug, "Project slug");
        const confirmTitle = requiredText(raw.confirmTitle, "confirmation title", kind === "chapter" ? 240 : 180);
        if (!index.projects.some((item: { slug: string }) => item.slug === projectSlug)) throw new Error("Project not found.");
        if (!cache.has(projectSlug)) {
          const path = "content/projects/" + projectSlug + "/project.json";
          const result = await readJson(path);
          cache.set(projectSlug, { data: result.data, path });
        }
        const project = cache.get(projectSlug)!.data;
        if (kind === "project") {
          if (confirmTitle !== project.title) throw new Error("Confirmation text does not match the project title.");
          selected.push({ kind, projectSlug, confirmTitle });
          continue;
        }
        const volumeSlug = slugOrThrow(raw.volumeSlug, "Volume slug");
        const volume = (project.volumes ?? []).find((item: { slug: string }) => item.slug === volumeSlug);
        if (!volume) throw new Error("Volume not found.");
        if (kind === "volume") {
          if (confirmTitle !== volume.title) throw new Error("Confirmation text does not match the volume title.");
          selected.push({ kind, projectSlug, volumeSlug, confirmTitle });
          continue;
        }
        const chapterSlug = slugOrThrow(raw.chapterSlug, "Chapter slug");
        const chapter = (volume.chapters ?? []).find((item: { slug: string }) => item.slug === chapterSlug);
        if (!chapter) throw new Error("Chapter not found.");
        if (confirmTitle !== chapter.title) throw new Error("Confirmation text does not match the chapter title.");
        selected.push({ kind, projectSlug, volumeSlug, chapterSlug, confirmTitle });
      }

      const projectDeletes = new Set(selected.filter(item => item.kind === "project").map(item => item.projectSlug));
      const volumeDeletes = new Set(selected.filter(item => item.kind === "volume" && !projectDeletes.has(item.projectSlug)).map(item => item.projectSlug + "/" + item.volumeSlug));
      const targets = selected.filter(item => {
        if (projectDeletes.has(item.projectSlug)) return item.kind === "project";
        if (item.kind === "chapter" && volumeDeletes.has(item.projectSlug + "/" + item.volumeSlug)) return false;
        return true;
      });
      const removedProjects = new Set<string>();
      const changedProjects = new Set<string>();
      const prefixes: string[] = [];
      const chapterPaths: string[] = [];
      for (const target of targets) {
        const project = cache.get(target.projectSlug)!.data;
        if (target.kind === "project") {
          prefixes.push("content/projects/" + target.projectSlug + "/");
          removedProjects.add(target.projectSlug);
        } else if (target.kind === "volume") {
          prefixes.push("content/projects/" + target.projectSlug + "/volumes/" + target.volumeSlug + "/");
          project.volumes = project.volumes.filter((item: { slug: string }) => item.slug !== target.volumeSlug);
          changedProjects.add(target.projectSlug);
        } else {
          chapterPaths.push("content/projects/" + target.projectSlug + "/volumes/" + target.volumeSlug + "/chapters/" + target.chapterSlug + ".md");
          const volume = project.volumes.find((item: { slug: string }) => item.slug === target.volumeSlug);
          volume.chapters = (volume.chapters ?? []).filter((item: { slug: string }) => item.slug !== target.chapterSlug);
          changedProjects.add(target.projectSlug);
        }
      }

      const ref = await githubGitData("git/ref/heads/" + encodeURIComponent(branch));
      const parentSha = ref.object?.sha;
      if (!parentSha) throw new Error("Could not resolve the current GitHub branch.");
      const parent = await githubGitData("git/commits/" + parentSha);
      const currentTree = await githubGitData("git/trees/" + parent.tree.sha + "?recursive=1");
      if (currentTree.truncated) throw new Error("Repository tree is too large for a safe bulk delete. No files were changed.");
      const filePaths = new Set<string>();
      for (const entry of currentTree.tree ?? []) {
        if (entry.type === "blob" && prefixes.some(prefix => entry.path.startsWith(prefix))) filePaths.add(entry.path);
      }
      for (const path of chapterPaths) {
        if (!(currentTree.tree ?? []).some((entry: any) => entry.type === "blob" && entry.path === path)) {
          throw new Error("A selected chapter file was not found. No files were changed.");
        }
        filePaths.add(path);
      }
      const treeElements: any[] = Array.from(filePaths).map(path => ({ path, mode: "100644", type: "blob", sha: null }));
      const indexNext = { ...index, projects: index.projects.filter((item: { slug: string }) => !removedProjects.has(item.slug)) };
      const writes: { path: string; content: string }[] = [
        { path: "content/projects.json", content: JSON.stringify(indexNext, null, 2) + "\n" }
      ];
      for (const slug of changedProjects) {
        const item = cache.get(slug)!;
        writes.push({ path: item.path, content: JSON.stringify(item.data, null, 2) + "\n" });
      }
      const blobs = await Promise.all(writes.map(async item => {
        const blob = await githubGitData("git/blobs", { method: "POST", body: JSON.stringify({ content: item.content, encoding: "utf-8" }) });
        return { path: item.path, mode: "100644", type: "blob", sha: blob.sha };
      }));
      const nextTree = await githubGitData("git/trees", { method: "POST", body: JSON.stringify({ base_tree: parent.tree.sha, tree: treeElements.concat(blobs) }) });
      const commit = await githubGitData("git/commits", {
        method: "POST",
        body: JSON.stringify({ message: "Bulk delete " + targets.length + " item(s) from fiction library", tree: nextTree.sha, parents: [parentSha] })
      });
      await githubGitData("git/refs/heads/" + encodeURIComponent(branch), { method: "PATCH", body: JSON.stringify({ sha: commit.sha, force: false }) });
      return NextResponse.json({ message: "Successfully deleted " + targets.length + " selected item(s) in one GitHub commit.", deletedCount: targets.length, deletedFileCount: filePaths.size, commit: commit.sha });
    }

    if (action === "delete-content") {
      const kind = requiredText(body.kind, "delete target", 20);
      const projectSlug = slugOrThrow(body.projectSlug, "Project slug");
      const { data: index, sha: indexSha } = await readJson("content/projects.json");
      const entry = index.projects.find((item: { slug: string }) => item.slug === projectSlug);
      if (!entry) throw new Error("Project not found.");
      const projectPath = `content/projects/${projectSlug}/project.json`;
      const { data: project, sha: projectSha } = await readJson(projectPath);
      if (kind === "project") {
        if (requiredText(body.confirmTitle, "confirmation title", 180) !== project.title) throw new Error("Confirmation text does not match the project title.");
        const files = await listDirectoryFiles(`content/projects/${projectSlug}`);
        for (const file of files) await deleteGithubFile(file.path, file.sha, `Delete project ${project.title}`);
        index.projects = index.projects.filter((item: { slug: string }) => item.slug !== projectSlug);
        await writeFile("content/projects.json", JSON.stringify(index, null, 2) + "\\n", `Remove project ${project.title}`, indexSha);
        return NextResponse.json({ message: `Project “${project.title}” and its volumes and chapters were deleted.` });
      }
      const volumeSlug = slugOrThrow(body.volumeSlug, "Volume slug");
      const volume = project.volumes.find((item: { slug: string }) => item.slug === volumeSlug);
      if (!volume) throw new Error("Volume not found.");
      if (kind === "volume") {
        if (requiredText(body.confirmTitle, "confirmation title", 180) !== volume.title) throw new Error("Confirmation text does not match the volume title.");
        const files = await listDirectoryFiles(`content/projects/${projectSlug}/volumes/${volumeSlug}`);
        for (const file of files) await deleteGithubFile(file.path, file.sha, `Delete volume ${volume.title}`);
        project.volumes = project.volumes.filter((item: { slug: string }) => item.slug !== volumeSlug);
        await writeFile(projectPath, JSON.stringify(project, null, 2) + "\\n", `Remove volume ${volume.title}`, projectSha);
        return NextResponse.json({ message: `Volume “${volume.title}” and its chapters were deleted.` });
      }
      if (kind === "chapter") {
        const chapterSlug = slugOrThrow(body.chapterSlug, "Chapter slug");
        const chapter = (volume.chapters ?? []).find((item: { slug: string }) => item.slug === chapterSlug);
        if (!chapter) throw new Error("Chapter not found.");
        if (requiredText(body.confirmTitle, "confirmation title", 240) !== chapter.title) throw new Error("Confirmation text does not match the chapter title.");
        const chapterPath = `content/projects/${projectSlug}/volumes/${volumeSlug}/chapters/${chapterSlug}.md`;
        const file = await github(chapterPath);
        if (!file) throw new Error("Chapter file not found in GitHub.");
        await deleteGithubFile(chapterPath, file.sha, `Delete chapter ${chapter.title}`);
        volume.chapters = (volume.chapters ?? []).filter((item: { slug: string }) => item.slug !== chapterSlug);
        await writeFile(projectPath, JSON.stringify(project, null, 2) + "\\n", `Remove chapter ${chapter.title}`, projectSha);
        return NextResponse.json({ message: `Chapter “${chapter.title}” was deleted.` });
      }
      throw new Error("Choose a valid delete target.");
    }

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
      index.projects.push({ slug, title, description, universe, status: "In progress" });
      await writeFile("content/projects.json", JSON.stringify(index, null, 2) + "\n", `Register project: ${title}`, indexSha);
      return NextResponse.json({ message: `Project “${title}” created.` });
    }


    if (action === "update-project-settings") {
      const projectSlug = slugOrThrow(body.projectSlug, "Project slug");
      const title = requiredText(body.title, "project title", 180);
      const description = requiredText(body.description, "project description", 2000);
      const universe = typeof body.universe === "string" && body.universe.trim()
        ? body.universe.split(",").map((part: string) => part.trim()).filter(Boolean).slice(0, 10) : [];
      const status = typeof body.status === "string" && body.status.trim() ? body.status.trim().slice(0, 80) : "In progress";
      const path = `content/projects/${projectSlug}/project.json`;
      const { data: project, sha } = await readJson(path);
      project.title = title;
      project.description = description;
      project.universe = universe;
      project.status = status;
      let volumeMessage = "";
      if (typeof body.volumeSlug === "string" && body.volumeSlug.trim()) {
        const volumeSlug = slugOrThrow(body.volumeSlug, "Volume slug");
        const volume = project.volumes.find((item: { slug: string }) => item.slug === volumeSlug);
        if (!volume) throw new Error("Selected volume was not found.");
        volume.title = requiredText(body.volumeTitle, "volume title", 180);
        volume.description = typeof body.volumeDescription === "string" ? body.volumeDescription.trim().slice(0, 2000) : "";
        volumeMessage = ` Volume “${volume.title}” updated.`;
      }
      await writeFile(path, JSON.stringify(project, null, 2) + "\n", `Update project settings: ${title}`, sha);
      const { data: index, sha: indexSha } = await readJson("content/projects.json");
      const entry = index.projects.find((item: { slug: string }) => item.slug === projectSlug);
      if (!entry) throw new Error("Project index entry was not found after updating project settings.");
      entry.title = title;
      entry.description = description;
      entry.universe = universe;
      entry.status = status;
      await writeFile("content/projects.json", JSON.stringify(index, null, 2) + "\n", `Update project listing: ${title}`, indexSha);
      return NextResponse.json({ message: `Project settings saved.${volumeMessage}` });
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



    if (action === "upload-docx-smart") {
      const projectSlug=slugOrThrow(body.projectSlug,"Project slug");
      const selectedFallbackVolumeSlug=typeof body.volumeSlug==="string" && body.volumeSlug.trim() ? slugOrThrow(body.volumeSlug,"Fallback volume slug") : "";
      const docxBase64=requiredText(body.docxBase64,"Word document",2_800_000);
      const docxFileName=typeof body.docxFileName==="string" ? body.docxFileName.slice(0,240) : "";
      const createMissingVolumes=body.createMissingVolumes===true;
      const path=`content/projects/${projectSlug}/project.json`;
      const {data:project,sha}=await readJson(path);
      const filenameVolumeNumber=volumeNumberFromText(docxFileName);
      let fallbackVolumeSlug=selectedFallbackVolumeSlug;
      if(filenameVolumeNumber!==null){
        const filenameVolume=project.volumes.find((volume:{slug:string,title:string})=>
          volumeNumberFromText(volume.slug)===filenameVolumeNumber || volumeNumberFromText(volume.title)===filenameVolumeNumber
        );
        // Detected filename volume takes priority over the manually selected fallback.
        if(filenameVolume) fallbackVolumeSlug=filenameVolume.slug;
        else fallbackVolumeSlug=`volume-${filenameVolumeNumber}`;
      }
      const groups=splitDocxIntoVolumeGroups(extractDocxParagraphs(docxBase64),fallbackVolumeSlug);
      const planned=groups.map(group=>{
        if(!group.volumeNumber){
          const fallback=project.volumes.find((v:{slug:string,title:string})=>
            v.slug===fallbackVolumeSlug ||
            (filenameVolumeNumber!==null && (volumeNumberFromText(v.slug)===filenameVolumeNumber || volumeNumberFromText(v.title)===filenameVolumeNumber))
          );
          if(fallback)return {...group,volume:fallback,create:false};
          if(filenameVolumeNumber!==null && createMissingVolumes){
            return {...group,volume:{slug:fallbackVolumeSlug,title:`Volume ${filenameVolumeNumber}`,chapters:[]},create:true};
          }
          throw new Error("Select a valid fallback volume for chapters without a VOLUME heading, or enable creation of missing detected volumes.");
        }
        const match=project.volumes.find((v:{slug:string,title:string})=>
          volumeNumberFromText(v.slug)===group.volumeNumber || volumeNumberFromText(v.title)===group.volumeNumber
        );
        if(match)return {...group,volume:match,create:false};
        if(!createMissingVolumes)throw new Error(`${group.volumeTitle} does not exist. Enable “Create missing volumes” or add it manually. No chapters were uploaded.`);
        const slug=`volume-${group.volumeNumber}`;
        if(project.volumes.some((v:{slug:string})=>v.slug===slug))throw new Error(`Volume slug conflict for ${group.volumeTitle}. No chapters were uploaded.`);
        return {...group,volume:{slug,title:group.volumeTitle,chapters:[]},create:true};
      });
      const destinations=new Set<string>();
      for(const item of planned){
        if(destinations.has(item.volume.slug))throw new Error(`Multiple groups resolve to ${item.volume.title}. Consolidate their headings first.`);
        destinations.add(item.volume.slug);
        const known=new Set((item.volume.chapters??[]).map((c:{slug:string})=>c.slug));
        for(const chapter of item.chapters){
          const slug=`chapter-${chapter.number}`;
          if(known.has(slug)||await github(`content/projects/${projectSlug}/volumes/${item.volume.slug}/chapters/${slug}.md`))throw new Error(`Chapter ${chapter.number} already exists in ${item.volume.title}. No chapters were uploaded.`);
        }
      }
      for(const item of planned){
        if(item.create)project.volumes.push(item.volume);
        for(const chapter of item.chapters){
          const slug=`chapter-${chapter.number}`,title=`Chapter ${chapter.number}${chapter.title?` — ${chapter.title}`:""}`;
          await writeFile(`content/projects/${projectSlug}/volumes/${item.volume.slug}/chapters/${slug}.md`,chapter.markdown,`Upload ${title} to ${item.volume.title}`);
          item.volume.chapters.push({slug,title,wordCount:chapter.markdown.trim().split(/\s+/).filter(Boolean).length,published:true});
        }
        item.volume.chapters.sort((a:{slug:string},b:{slug:string})=>Number(a.slug.slice(8))-Number(b.slug.slice(8)));
      }
      await writeFile(path,JSON.stringify(project,null,2)+"\n",`Smart upload chapters to ${project.title}`,sha);
      return NextResponse.json({message:`Smart upload complete: ${planned.map(i=>i.volume.title+": "+i.chapters.map(c=>c.number).join(", ")).join("; ")}.`,groups:planned.map(i=>({volume:i.volume.title,chapters:i.chapters.map(c=>c.number),created:i.create}))});
    }

    if (action === "upload-docx-batch") {
      const projectSlug = slugOrThrow(body.projectSlug, "Project slug");
      const volumeSlug = slugOrThrow(body.volumeSlug, "Volume slug");
      const docxBase64 = requiredText(body.docxBase64, "Word document", 2_800_000);
      const path = `content/projects/${projectSlug}/project.json`;
      const { data: project, sha } = await readJson(path);
      const volume = project.volumes.find((item: { slug: string }) => item.slug === volumeSlug);
      if (!volume) return NextResponse.json({ error: "Volume not found. Create the volume first." }, { status: 404 });
      const chapters = splitDocxIntoChapters(extractDocxParagraphs(docxBase64));
      const existing = new Set((volume.chapters ?? []).map((item: { slug: string }) => item.slug));
      const duplicates = chapters.filter(chapter => existing.has(`chapter-${chapter.number}`));
      if (duplicates.length) {
        return NextResponse.json({ error: `These chapters already exist in this volume: ${duplicates.map(chapter => chapter.number).join(", ")}. No files were uploaded.` }, { status: 409 });
      }
      for (const chapter of chapters) {
        const chapterSlug = `chapter-${chapter.number}`;
        const chapterPath = `content/projects/${projectSlug}/volumes/${volumeSlug}/chapters/${chapterSlug}.md`;
        if (await github(chapterPath)) {
          return NextResponse.json({ error: `Chapter ${chapter.number} already has a file in GitHub. No new files were uploaded.` }, { status: 409 });
        }
      }
      for (const chapter of chapters) {
        const chapterSlug = `chapter-${chapter.number}`;
        const chapterTitle = `Chapter ${chapter.number}${chapter.title ? ` — ${chapter.title}` : ""}`;
        await writeFile(
          `content/projects/${projectSlug}/volumes/${volumeSlug}/chapters/${chapterSlug}.md`,
          chapter.markdown,
          `Upload ${chapterTitle}`
        );
        volume.chapters.push({
          slug: chapterSlug,
          title: chapterTitle,
          wordCount: chapter.markdown.trim().split(/\s+/).filter(Boolean).length,
          published: true
        });
      }
      volume.chapters.sort((a: { slug: string }, b: { slug: string }) => Number(a.slug.slice(8)) - Number(b.slug.slice(8)));
      await writeFile(path, JSON.stringify(project, null, 2) + "\n", `Register ${chapters.length} chapters in ${volume.title}`, sha);
      return NextResponse.json({
        message: `Detected and uploaded ${chapters.length} chapters: ${chapters.map(chapter => chapter.number).join(", ")}.`,
        chapters: chapters.map(chapter => ({ number: chapter.number, title: chapter.title, slug: `chapter-${chapter.number}` }))
      });
    }

    if (action === "upload-chapter") {
      const projectSlug = slugOrThrow(body.projectSlug, "Project slug");
      const volumeSlug = slugOrThrow(body.volumeSlug, "Volume slug");
      const slug = slugOrThrow(body.slug, "Chapter slug");
      const title = requiredText(body.title, "chapter title", 240);
      if (typeof body.markdown !== "string" || !body.markdown.trim() || body.markdown.length > 1_000_000) throw new Error("Please provide valid chapter Markdown.");
      const markdown = body.markdown;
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
      await writeFile(chapterPath, markdown, `Upload chapter: ${title}`);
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
