"use client";

import { FormEvent, useEffect, useState } from "react";

type Mode = "project" | "volume" | "chapter";
type Volume = { slug: string; title: string };
type Project = { slug: string; title: string; volumes: Volume[] };

function generateSlug(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\\u0300-\\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-")
    .slice(0, 70)
    .replace(/-+$/g, "");
}

function generateNumberedSlug(value: string, prefix: "volume" | "chapter"): string {
  const match = value.trim().match(new RegExp("^" + prefix + "\\s+([0-9]+|[ivxlcdm]+)", "i"));
  if (!match) return "";
  const token = match[1].toLowerCase();
  if (/^\\d+$/.test(token)) return `${prefix}-${Number(token)}`;
  const values: Record<string, number> = { i: 1, v: 5, x: 10, l: 50, c: 100, d: 500, m: 1000 };
  let total = 0;
  for (let i = 0; i < token.length; i++) {
    const current = values[token[i]];
    const next = values[token[i + 1]] ?? 0;
    total += current < next ? -current : current;
  }
  return total > 0 ? `${prefix}-${total}` : "";
}

export default function UploadPage() {
  const [mode, setMode] = useState<Mode>("project");
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [markdown, setMarkdown] = useState("");
  const [fileName, setFileName] = useState("");
  const [docxBase64, setDocxBase64] = useState("");
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProjectSlug, setSelectedProjectSlug] = useState("");
  const [selectedVolumeSlug, setSelectedVolumeSlug] = useState("");
  const [projectSlug, setProjectSlug] = useState("");
  const [volumeSlug, setVolumeSlug] = useState("");
  const [chapterSlug, setChapterSlug] = useState("");
  const [projectSlugEdited, setProjectSlugEdited] = useState(false);
  const [volumeSlugEdited, setVolumeSlugEdited] = useState(false);
  const [chapterSlugEdited, setChapterSlugEdited] = useState(false);
  const selectedProject = projects.find(project => project.slug === selectedProjectSlug);
  const volumes = selectedProject?.volumes ?? [];

  async function refreshProjects() {
    try {
      const response = await fetch("/api/upload", { cache: "no-store" });
      if (!response.ok) throw new Error("Could not load projects.");
      const result = await response.json();
      setProjects(result.projects ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load projects.");
    }
  }

  useEffect(() => { void refreshProjects(); }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    setBusy(true); setMessage(""); setError("");
    const form = new FormData(formElement);
    const actionByMode: Record<Mode, string> = { project: "create-project", volume: "add-volume", chapter: "upload-chapter" };
    const payload: Record<string, string> = { action: actionByMode[mode] };
    for (const [key, value] of form.entries()) {
      if (typeof value === "string") payload[key] = value;
    }
    if (mode === "chapter") {
      if (docxBase64) { payload.action = "upload-docx-batch"; payload.docxBase64 = docxBase64; }
      else payload.markdown = markdown;
    }
    try {
      const response = await fetch("/api/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-upload-secret": secret },
        body: JSON.stringify(payload)
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Upload failed.");
      setMessage(result.message || "Saved to GitHub.");
      if (mode === "project") {
        setProjectSlug(""); setProjectSlugEdited(false);
        await refreshProjects();
      }
      if (mode === "volume") { setVolumeSlug(""); setVolumeSlugEdited(false); }
      if (mode === "chapter") { setChapterSlug(""); setChapterSlugEdited(false); }
      formElement.reset();
      setMarkdown(""); setFileName(""); setDocxBase64("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally { setBusy(false); }
  }

  async function loadFile(file?: File) {
    if (!file) return;
    const lowerName = file.name.toLowerCase();
    if (!lowerName.endsWith(".md") && !lowerName.endsWith(".txt") && !lowerName.endsWith(".docx")) {
      setError("Please choose a Word (.docx), Markdown (.md), or text (.txt) file."); return;
    }
    if (file.size > 2_500_000) { setError("Files must be smaller than 2.5 MB."); return; }
    if (lowerName.endsWith(".docx")) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let binary = "";
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      setDocxBase64(btoa(binary)); setMarkdown("");
    } else {
      setMarkdown(await file.text()); setDocxBase64("");
    }
    setFileName(file.name); setError("");
  }

  const field = "mt-2 min-h-12 w-full rounded-xl border border-white/10 bg-[#111114] px-4 py-3 text-base text-white outline-none placeholder:text-zinc-600 focus:border-accent";
  const label = "block text-sm font-medium text-zinc-300";

  return <main className="mx-auto min-h-[70vh] max-w-3xl px-5 py-10 sm:px-6 sm:py-14">
    <p className="text-xs uppercase tracking-[.25em] text-accent">Library management</p>
    <h1 className="mt-3 font-display text-4xl sm:text-5xl">Manual upload</h1>
    <p className="mt-4 text-sm leading-6 text-zinc-400">Create projects, add volumes, and publish Markdown chapters directly to your GitHub library.</p>

    <section className="mt-8 rounded-2xl border border-white/10 bg-panel p-4 sm:p-6">
      <label className={label} htmlFor="upload-secret">Upload key</label>
      <input id="upload-secret" type="password" autoComplete="off" value={secret} onChange={e=>setSecret(e.target.value)} placeholder="Enter the upload key configured in Vercel" className={field}/>
      <p className="mt-2 text-xs leading-5 text-zinc-500">This key is used only for upload requests and is not saved by this page. It is separate from future Google sign-in.</p>
    </section>

    <div className="mt-7 grid grid-cols-3 gap-2" role="tablist" aria-label="Upload type">
      {([{id:"project",title:"Project"},{id:"volume",title:"Volume"},{id:"chapter",title:"Chapter"}] as const).map(item=><button key={item.id} type="button" role="tab" aria-selected={mode===item.id} onClick={()=>{setMode(item.id);setMessage("");setError("");}} className={`min-h-12 rounded-xl border px-2 text-sm font-medium transition ${mode===item.id?"border-accent bg-accent/10 text-accent":"border-white/10 bg-panel text-zinc-400 hover:text-white"}`}>{item.title}</button>)}
    </div>

    <form key={mode} onSubmit={submit} className="mt-4 space-y-5 rounded-2xl border border-white/10 bg-panel p-4 sm:p-6">
      {mode === "project" && <>
        <div><label className={label}>Project title</label><input name="title" required maxLength={180} className={field} placeholder="e.g. The World After Umbrella" onChange={e=>{if(!projectSlugEdited)setProjectSlug(generateSlug(e.target.value));}}/></div>
        <div><label className={label}>Project slug</label><input name="slug" required pattern="[a-z0-9]+(?:-[a-z0-9]+)*" value={projectSlug} onChange={e=>{setProjectSlug(e.target.value);setProjectSlugEdited(true);}} className={field} placeholder="auto-generated-from-title"/><p className="mt-1 text-xs text-zinc-500">Lowercase letters, numbers, and hyphens only.</p></div>
        <div><label className={label}>Description</label><textarea name="description" required maxLength={2000} rows={3} className={field} placeholder="A short description of this project."/></div>
        <div><label className={label}>Universe / fandoms (optional)</label><input name="universe" className={field} placeholder="Resident Evil, Avengers"/></div>
      </>}
      {mode === "volume" && <>
        <div><label className={label}>Project</label><select name="projectSlug" required className={field} value={selectedProjectSlug} onChange={e=>{setSelectedProjectSlug(e.target.value);setSelectedVolumeSlug("");}}><option value="">Choose a project</option>{projects.map(p=><option key={p.slug} value={p.slug}>{p.title}</option>)}</select><p className="mt-1 text-xs text-zinc-500">Project list refreshes automatically after creation.</p></div>
        <div><label className={label}>Volume title</label><input name="title" required maxLength={180} className={field} placeholder="e.g. Volume I — The Beginning" onChange={e=>{if(!volumeSlugEdited)setVolumeSlug(generateNumberedSlug(e.target.value, "volume"));}}/></div>
        <div><label className={label}>Volume slug</label><input name="slug" required pattern="[a-z0-9]+(?:-[a-z0-9]+)*" value={volumeSlug} onChange={e=>{setVolumeSlug(e.target.value);setVolumeSlugEdited(true);}} className={field} placeholder="auto-generated-from-title"/></div>
      </>}
      {mode === "chapter" && <>
        <div><label className={label}>Project</label><select name="projectSlug" required className={field} value={selectedProjectSlug} onChange={e=>{setSelectedProjectSlug(e.target.value);setSelectedVolumeSlug("");}}><option value="">Choose a project</option>{projects.map(p=><option key={p.slug} value={p.slug}>{p.title}</option>)}</select></div>
        <div><label className={label}>Volume</label><select name="volumeSlug" required className={field} value={selectedVolumeSlug} onChange={e=>setSelectedVolumeSlug(e.target.value)} disabled={!selectedProjectSlug}><option value="">Choose a volume</option>{volumes.map(v=><option key={v.slug} value={v.slug}>{v.title}</option>)}</select>{selectedProjectSlug && volumes.length===0 && <p className="mt-1 text-xs text-zinc-500">This project has no volumes yet. Add a volume first.</p>}</div>
        <div><label className={label}>Chapter title</label><input name="title" required maxLength={240} className={field} placeholder="Chapter 1 — A New Beginning" onChange={e=>{if(!chapterSlugEdited)setChapterSlug(generateNumberedSlug(e.target.value, "chapter"));}}/></div>
        <div><label className={label}>Chapter slug</label><input name="slug" required pattern="[a-z0-9]+(?:-[a-z0-9]+)*" value={chapterSlug} onChange={e=>{setChapterSlug(e.target.value);setChapterSlugEdited(true);}} className={field} placeholder="auto-generated-from-title"/></div>
        <div><label className={label}>Chapter file (.docx, .md, or .txt)</label><input type="file" accept=".docx,.md,.txt,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/markdown,text/plain" onChange={e=>loadFile(e.target.files?.[0])} className="mt-2 block w-full text-sm text-zinc-400 file:mr-4 file:min-h-11 file:rounded-lg file:border-0 file:bg-accent file:px-4 file:font-semibold file:text-ink"/>{fileName&&<p className="mt-2 text-xs text-accent">Loaded: {fileName}{docxBase64 ? " — Word batch will be split into chapters automatically." : ""}</p>}</div>
        <div><label className={label}>Or paste chapter Markdown</label><textarea value={markdown} onChange={e=>{setMarkdown(e.target.value);setDocxBase64("");}} rows={12} className={field+" font-mono text-sm leading-6"} placeholder="# Chapter title&#10;&#10;Your chapter text..."/><p className="mt-1 text-xs text-zinc-500">{markdown.trim()?markdown.trim().split(/\s+/).filter(Boolean).length.toLocaleString()+" words": "Markdown is saved as a published chapter."}</p></div>
      </>}
      {error&&<p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{error}</p>}
      {message&&<p role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-300">{message}</p>}
      <button disabled={busy||!secret||(mode==="chapter"&&!markdown.trim()&&!docxBase64)} className="min-h-12 w-full rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-ink transition hover:bg-[#e6cca4] disabled:cursor-not-allowed disabled:opacity-40">{busy?"Saving to GitHub…":mode==="project"?"Create project":mode==="volume"?"Add volume":docxBase64?"Split and upload chapters":"Upload and publish chapter"}</button>
    </form>
    <p className="mt-5 text-xs leading-5 text-zinc-500">Uploads are committed to the configured GitHub branch. Chapter uploads are marked published immediately and become visible on the reader after Vercel deploys.</p>
  </main>;
}
