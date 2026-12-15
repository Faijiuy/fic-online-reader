"use client";

import { confirmDialog } from "@/lib/dialog";
import { useState } from "react";
import { PencilLine, Replace, Search } from "lucide-react";
import type { EditorJump } from "@/components/chapter-text-editor";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { readJson } from "@/lib/read-json";
import { toast } from "@/lib/toast";

type Project = { slug: string; title: string };
type Match = { chapterTitle: string; volumeTitle?: string; volumeSlug?: string; chapterSlug?: string; count: number; sample: string };

const fieldClass = "mt-2 min-h-11 w-full border border-[var(--app-border)] bg-[var(--app-bg)] px-3 py-2.5 text-sm text-[var(--app-fg)]";
const labelClass = "block text-xs font-medium text-[var(--app-muted)]";

/** Manage → Find & replace: change words (e.g. a name's spelling) in every chapter of a story, after a preview. */
export function FindReplacePanel({ projects, secret, onOpenInEditor }: { projects: Project[]; secret: string; onOpenInEditor?: (jump: Omit<EditorJump, "id">) => void }) {
  const [projectSlug, setProjectSlug] = useState("");
  const [find, setFind] = useState("");
  const [replace, setReplace] = useState("");
  const [matchCase, setMatchCase] = useState(false);
  const [wholeWord, setWholeWord] = useState(true);
  const [preview, setPreview] = useState<{ total: number; chapters: Match[]; find: string; skipped?: { insideWord: number; splitsLetter: number } } | null>(null);
  const [busy, setBusy] = useState(false);
  const ready = Boolean(secret && projectSlug && find.trim());

  async function run(apply: boolean) {
    setBusy(true);
    try {
      const response = await fetch(`/api/projects/${encodeURIComponent(projectSlug)}/find-replace`, { method: "POST", headers: { "Content-Type": "application/json", "x-upload-secret": secret }, body: JSON.stringify({ find, replace, matchCase, wholeWord, apply }) });
      const data = await readJson(response);
      if (!response.ok) throw new Error(data.error || "Find & replace failed.");
      if (apply) { toast.success(data.message || "Replaced."); setPreview(null); }
      else setPreview({ total: data.total, chapters: data.chapters, find, skipped: data.skipped });
    } catch (error) { toast.error(error instanceof Error ? error.message : "Find & replace failed."); }
    finally { setBusy(false); }
  }

  return <div className="space-y-5">
    <div className="flex items-start gap-3 rounded-xl border border-[var(--app-border)] bg-[var(--app-panel)] p-4"><div className="rounded-md bg-primary/10 p-2 text-primary"><Replace size={17}/></div><div><p className="text-sm font-semibold text-[var(--app-fg)]">Find &amp; replace in a story</p><p className="mt-1 text-xs leading-5 text-[var(--app-muted)]">Change words in every chapter at once, for example a character’s spelling. You see every match first. Each changed chapter keeps its previous text in its version history (Edit text tab).</p></div></div>
    <div><label className={labelClass}>Project</label><Select searchable className={fieldClass} value={projectSlug} onChange={e => { setProjectSlug(e.target.value); setPreview(null); }}><option value="">Choose a project</option>{projects.map(item => <option key={item.slug} value={item.slug}>{item.title}</option>)}</Select></div>
    <div className="grid gap-4 sm:grid-cols-2">
      <div><label className={labelClass}>Find</label><Input value={find} onChange={e => { setFind(e.target.value); setPreview(null); }} maxLength={200} className={fieldClass} placeholder="ฮยอนโจ"/></div>
      <div><label className={labelClass}>Replace with</label><Input value={replace} onChange={e => setReplace(e.target.value)} maxLength={200} className={fieldClass} placeholder="ฮยอนโจว (empty = delete)"/></div>
    </div>
    <div className="grid gap-2">
      <label className="flex items-start gap-2 text-sm text-[var(--app-fg)]"><Checkbox className="mt-0.5" checked={wholeWord} onChange={e => { setWholeWord(e.target.checked); setPreview(null); }}/><span>Whole words only <span className="block text-xs text-[var(--app-muted)]">Thai words are found with a Thai dictionary, so “เขา” does not match inside “ภูเขา”. Turn off to change every place the letters appear.</span></span></label>
      <label className="flex items-center gap-2 text-sm text-[var(--app-fg)]"><Checkbox checked={matchCase} onChange={e => { setMatchCase(e.target.checked); setPreview(null); }}/>Match upper / lower case (English)</label>
    </div>
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="outline" disabled={busy || !ready} onClick={() => void run(false)}><Search size={15}/> Find matches</Button>
      {preview && preview.total > 0 && <Button type="button" disabled={busy || preview.find !== find} onClick={async () => { if (await confirmDialog({ title: `Replace ${preview.total} ${preview.total === 1 ? "match" : "matches"}?`, message: `“${find}” becomes “${replace}” in ${preview.chapters.length} ${preview.chapters.length === 1 ? "chapter" : "chapters"}. Each chapter's previous text is kept in its history.`, confirmLabel: "Replace all" })) void run(true); }}><Replace size={15}/> Replace all ({preview.total})</Button>}
    </div>
    {preview && (preview.total ? <div className="space-y-2">
      <p className="text-xs text-[var(--app-muted)]">{preview.total} {preview.total === 1 ? "match" : "matches"} in {preview.chapters.length} {preview.chapters.length === 1 ? "chapter" : "chapters"}:</p>
      <SkippedNote skipped={preview.skipped}/>
      <ul className="max-h-96 space-y-2 overflow-y-auto">{preview.chapters.map((chapter, index) => {
        const canOpen = Boolean(onOpenInEditor && chapter.volumeSlug && chapter.chapterSlug);
        const body = <>
          <p className="flex items-start gap-2 font-medium text-[var(--app-fg)]"><span className="min-w-0 flex-1">{chapter.chapterTitle} <span className="font-normal text-[var(--app-muted)]">· {chapter.volumeTitle} · {chapter.count}×</span></span>
            {canOpen && <span className="find-result-open"><PencilLine size={12} aria-hidden="true"/>Edit here</span>}</p>
          <p className="mt-1 leading-5 text-[var(--app-muted)]">{chapter.sample}</p>
        </>;
        // Opens the chapter in Edit text with the matches selected, to change them by hand.
        return <li key={index}>{canOpen
          ? <button type="button" className="find-result w-full rounded-lg border border-[var(--app-border)] p-3 text-left text-xs" title="Open this chapter in Edit text at the matches"
              onClick={() => onOpenInEditor!({ projectSlug, volumeSlug: chapter.volumeSlug!, chapterSlug: chapter.chapterSlug!, find: preview.find, wholeWord, matchCase })}>{body}</button>
          : <div className="rounded-lg border border-[var(--app-border)] p-3 text-xs">{body}</div>}</li>;
      })}</ul>
    </div> : <div className="space-y-2"><p className="text-xs text-[var(--app-muted)]">No chapters contain “{preview.find}”{preview.skipped && (preview.skipped.insideWord || preview.skipped.splitsLetter) ? " as a whole word" : ""}.</p><SkippedNote skipped={preview.skipped}/></div>)}
  </div>;
}

// What the preview left out, so it is clear why some places will not change.
function SkippedNote({ skipped }: { skipped?: { insideWord: number; splitsLetter: number } }) {
  if (!skipped || (!skipped.insideWord && !skipped.splitsLetter)) return null;
  const parts = [
    skipped.insideWord ? `${skipped.insideWord} inside longer words` : "",
    skipped.splitsLetter ? `${skipped.splitsLetter} that would split a letter from its tone mark or vowel` : ""
  ].filter(Boolean);
  return <p className="rounded-lg bg-[var(--app-soft)] px-3 py-2 text-xs text-[var(--app-muted)]">Not changed: {parts.join(", ")}.</p>;
}
