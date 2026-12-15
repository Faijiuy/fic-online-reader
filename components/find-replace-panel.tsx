"use client";

import { confirmDialog } from "@/lib/dialog";
import { useEffect, useRef, useState } from "react";
import { ChevronDown, LoaderCircle, PencilLine, Replace, Search } from "lucide-react";
import type { EditorJump } from "@/components/chapter-text-editor";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { readJson } from "@/lib/read-json";
import { toast } from "@/lib/toast";

type Project = { slug: string; title: string };
type MatchRow = { index: number; before: string; text: string; after: string };
type ChapterMatches = { chapterId: string; stamp: string; chapterTitle: string; volumeTitle?: string; volumeSlug?: string; chapterSlug?: string; count: number; matches: MatchRow[] };
const keyOf = (chapterId: string, index: number) => chapterId + ":" + index;

const fieldClass = "mt-2 min-h-11 w-full border border-[var(--app-border)] bg-[var(--app-bg)] px-3 py-2.5 text-sm text-[var(--app-fg)]";
const labelClass = "block text-xs font-medium text-[var(--app-muted)]";

/** Manage → Find & replace: change words (e.g. a name's spelling) in every chapter of a story, after a preview. */
export function FindReplacePanel({ projects, secret, onOpenInEditor }: { projects: Project[]; secret: string; onOpenInEditor?: (jump: Omit<EditorJump, "id">) => void }) {
  const [projectSlug, setProjectSlug] = useState("");
  const [find, setFind] = useState("");
  const [replace, setReplace] = useState("");
  const [matchCase, setMatchCase] = useState(false);
  const [wholeWord, setWholeWord] = useState(true);
  const [preview, setPreview] = useState<{ total: number; chapters: ChapterMatches[]; find: string; skipped?: { insideWord: number; splitsLetter: number } } | null>(null);
  // Matches left out of the replace (unticked). Everything is ticked after a new search.
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<Set<string>>(new Set());
  // Whole paragraphs around matches, loaded when a row is expanded.
  const [paragraphs, setParagraphs] = useState<Map<string, { before: string; text: string; after: string } | "loading">>(new Map());
  const [task, setTask] = useState<"find" | "replace" | null>(null);
  const busy = task !== null;
  const ready = Boolean(secret && projectSlug && find.trim());
  const selectedCount = preview ? preview.total - excluded.size : 0;
  const url = `/api/projects/${encodeURIComponent(projectSlug)}/find-replace`;
  const headers = { "Content-Type": "application/json", "x-upload-secret": secret };

  async function findMatches() {
    setTask("find");
    try {
      const response = await fetch(url, { method: "POST", headers, body: JSON.stringify({ find, replace, matchCase, wholeWord }) });
      const data = await readJson(response);
      if (!response.ok) throw new Error(data.error || "Find & replace failed.");
      setPreview({ total: data.total, chapters: data.chapters, find, skipped: data.skipped });
      setExcluded(new Set());
      setParagraphs(new Map());
      setOpen(new Set((data.chapters ?? []).map((chapter: { chapterId: string }) => chapter.chapterId)));
    } catch (error) { toast.error(error instanceof Error ? error.message : "Find & replace failed."); }
    finally { setTask(null); }
  }

  async function replaceSelected() {
    if (!preview || !selectedCount) return;
    const selections = preview.chapters.map(chapter => ({ chapterId: chapter.chapterId, stamp: chapter.stamp, indexes: chapter.matches.filter(match => !excluded.has(keyOf(chapter.chapterId, match.index))).map(match => match.index) })).filter(item => item.indexes.length);
    const ok = await confirmDialog({ title: `Replace ${selectedCount} ${selectedCount === 1 ? "match" : "matches"}?`, message: `“${preview.find}” becomes “${replace || "(deleted)"}” in ${selections.length} ${selections.length === 1 ? "chapter" : "chapters"}${excluded.size ? `; ${excluded.size} unticked ${excluded.size === 1 ? "match stays" : "matches stay"} as ${excluded.size === 1 ? "it is" : "they are"}` : ""}. Each chapter's previous text is kept in its version history.`, confirmLabel: "Replace" });
    if (!ok) return;
    setTask("replace");
    try {
      const response = await fetch(url, { method: "POST", headers, body: JSON.stringify({ find: preview.find, replace, matchCase, wholeWord, apply: true, selections }) });
      const data = await readJson(response);
      if (!response.ok) throw new Error(data.error || "Find & replace failed.");
      (data.changedSince?.length ? toast.info : toast.success)(data.message || "Replaced.");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Find & replace failed."); setTask(null); return; }
    setTask(null);
    await findMatches(); // what is left (the unticked ones)
  }

  const setMany = (keys: string[], include: boolean) => setExcluded(current => {
    const next = new Set(current);
    for (const key of keys) { if (include) next.delete(key); else next.add(key); }
    return next;
  });
  async function toggleParagraph(chapterId: string, match: MatchRow) {
    const key = keyOf(chapterId, match.index);
    if (paragraphs.has(key)) { setParagraphs(current => { const next = new Map(current); next.delete(key); return next; }); return; }
    setParagraphs(current => new Map(current).set(key, "loading"));
    try {
      const response = await fetch(url, { method: "POST", headers, body: JSON.stringify({ paragraph: { chapterId, index: match.index, length: match.text.length } }) });
      const data = await readJson(response);
      if (!response.ok) throw new Error(data.error || "Could not load the paragraph.");
      setParagraphs(current => new Map(current).set(key, { before: String(data.before ?? ""), text: String(data.text ?? ""), after: String(data.after ?? "") }));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load the paragraph.");
      setParagraphs(current => { const next = new Map(current); next.delete(key); return next; });
    }
  }
  const toggleOpen = (chapterId: string, isOpen: boolean) => setOpen(current => { const next = new Set(current); if (isOpen) next.add(chapterId); else next.delete(chapterId); return next; });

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
      <Button type="button" variant="outline" disabled={busy || !ready} onClick={() => void findMatches()}>{task === "find" ? <LoaderCircle size={15} className="animate-spin"/> : <Search size={15}/>} {task === "find" ? "Finding…" : "Find matches"}</Button>
    </div>
    {preview && (preview.total ? <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto text-xs text-[var(--app-muted)]">{preview.total} {preview.total === 1 ? "match" : "matches"} in {preview.chapters.length} {preview.chapters.length === 1 ? "chapter" : "chapters"} · <strong className="text-[var(--app-fg)]">{selectedCount} selected</strong>. Untick the ones to leave as they are.</p>
        <Button type="button" size="sm" variant="outline" disabled={busy || !excluded.size} onClick={() => setExcluded(new Set())}>Select all</Button>
        <Button type="button" size="sm" variant="ghost" disabled={busy || selectedCount === 0} onClick={() => setExcluded(new Set(preview.chapters.flatMap(chapter => chapter.matches.map(match => keyOf(chapter.chapterId, match.index)))))}>Select none</Button>
      </div>
      <SkippedNote skipped={preview.skipped}/>
      <ul className="find-review-list">{preview.chapters.map(chapter => {
        const keys = chapter.matches.map(match => keyOf(chapter.chapterId, match.index));
        const ticked = keys.filter(key => !excluded.has(key)).length;
        const isOpen = open.has(chapter.chapterId);
        const canOpen = Boolean(onOpenInEditor && chapter.volumeSlug && chapter.chapterSlug);
        return <li key={chapter.chapterId}>
          <details className="find-review-chapter" open={isOpen} onToggle={event => toggleOpen(chapter.chapterId, event.currentTarget.open)}>
            <summary>
              <TriCheckbox checked={ticked === keys.length} partial={ticked > 0 && ticked < keys.length} disabled={busy} label={`Select all matches in ${chapter.chapterTitle}`} onChange={value => setMany(keys, value)}/>
              <span className="min-w-0 flex-1"><span className="font-medium text-[var(--app-fg)]">{chapter.chapterTitle}</span> <span className="text-[var(--app-muted)]">· {chapter.volumeTitle}</span></span>
              <span className="flex-none text-[var(--app-muted)]">{ticked} of {keys.length}</span>
              {canOpen && <button type="button" className="find-result-open" title="Open this chapter in Edit text to change it by hand"
                onClick={event => { event.preventDefault(); onOpenInEditor!({ projectSlug, volumeSlug: chapter.volumeSlug!, chapterSlug: chapter.chapterSlug!, find: preview.find, replace, wholeWord, matchCase }); }}><PencilLine size={12} aria-hidden="true"/>Edit here</button>}
              <ChevronDown className="delete-tree-chevron h-4 w-4 flex-none text-[var(--app-muted)]"/>
            </summary>
            {isOpen && <ul className="find-review-matches">{chapter.matches.map((match, position) => {
              const key = keyOf(chapter.chapterId, match.index);
              const on = !excluded.has(key);
              const paragraph = paragraphs.get(key);
              return <li key={key} className="find-review-row" data-off={!on || undefined}>
                {/* Clicking the row opens / closes the paragraph; only the checkbox ticks or unticks. */}
                <div className="find-review-match" role="button" tabIndex={0} aria-expanded={Boolean(paragraph)} title={paragraph ? "Hide the paragraph" : "Show the whole paragraph"}
                  onClick={() => void toggleParagraph(chapter.chapterId, match)}
                  onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); void toggleParagraph(chapter.chapterId, match); } }}>
                  <span className="find-review-check" onClick={event => event.stopPropagation()}><Checkbox checked={on} disabled={busy} aria-label="Replace this match" onChange={event => setMany([key], event.target.checked)}/></span>
                  <span className="find-review-number" title={`Match ${position + 1} of ${chapter.matches.length} in this chapter`}>#{position + 1}</span>
                  <span className="find-review-text">{match.before}<del>{match.text}</del>{on && replace ? <ins>{replace}</ins> : null}{match.after}</span>
                  <span className="find-review-expand" aria-hidden="true">{paragraph === "loading" ? <LoaderCircle size={14} className="animate-spin"/> : <ChevronDown size={14} className={paragraph ? "rotate-180" : ""}/>}</span>
                </div>
                {paragraph && paragraph !== "loading" && <p className="find-review-paragraph">{paragraph.before}<del>{paragraph.text}</del>{on && replace ? <ins>{replace}</ins> : null}{paragraph.after}</p>}
              </li>;
            })}</ul>}
          </details>
        </li>;
      })}</ul>
      <div className="sticky bottom-3 z-10 flex justify-end">
        <Button type="button" className="shadow-lg" disabled={busy || !selectedCount || preview.find !== find} onClick={() => void replaceSelected()}>{task === "replace" ? <LoaderCircle size={15} className="animate-spin"/> : <Replace size={15}/>} {task === "replace" ? "Saving…" : `Replace selected (${selectedCount})`}</Button>
      </div>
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

// A checkbox that shows a dash when only some of its group are ticked.
function TriCheckbox({ checked, partial, disabled, label, onChange }: { checked: boolean; partial: boolean; disabled?: boolean; label: string; onChange: (value: boolean) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (ref.current) ref.current.indeterminate = partial; }, [partial]);
  return <Checkbox ref={ref} checked={checked} disabled={disabled} aria-label={label} aria-checked={partial ? "mixed" : checked}
    onClick={event => event.stopPropagation()} onChange={event => onChange(event.target.checked)}/>;
}
