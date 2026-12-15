"use client";

import { confirmDialog } from "@/lib/dialog";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import ReactMarkdown from "react-markdown";
import { remarkInlineFormatting, toggleInlineTag, type InlineTag } from "@/lib/inline-formatting";
import { findInText, replaceInText } from "@/lib/text-find";
import remarkGfm from "remark-gfm";
import { Bold, ChevronDown, ChevronUp, Eye, History, Italic, LoaderCircle, PencilLine, RotateCcw, Save, Search, Trash2, Underline, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { SelectAllCheckbox } from "@/components/select-all-checkbox";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { readJson } from "@/lib/read-json";
import { toast } from "@/lib/toast";
import { countWords } from "@/lib/word-count";

type Chapter = { slug: string; title: string };
type Volume = { slug: string; title: string; chapters?: Chapter[] };
type Project = { slug: string; title: string; volumes: Volume[] };
type Version = { id: string; title: string; wordCount: number; reason: string; savedAt: string };

const fieldClass = "mt-2 min-h-11 w-full border border-[var(--app-border)] bg-[var(--app-bg)] px-3 py-2.5 text-sm text-[var(--app-fg)]";
const labelClass = "block text-xs font-medium text-[var(--app-muted)]";

// Unsaved edits are kept in this browser (per chapter) instead of a browser "Leave site?" warning: closing or reloading
// the tab loses nothing, and the edits are offered back the next time the chapter is opened here.
type StoredDraft = { draft: string; base: string };
const draftKey = (project: string, volume: string, chapter: string) => `chapter-draft:${project}:${volume}:${chapter}`;
function readDraft(key: string): StoredDraft | null {
  try { const value = JSON.parse(localStorage.getItem(key) ?? "null"); return value && typeof value.draft === "string" && typeof value.base === "string" ? value : null; } catch { return null; }
}
function writeDraft(key: string, value: StoredDraft | null) {
  try { if (value) localStorage.setItem(key, JSON.stringify(value)); else localStorage.removeItem(key); } catch { /* storage full or blocked */ }
}

/** Manage → Edit text: fix a chapter's text in the browser, preview it, and restore earlier versions. */
/** Open a chapter at the matches of a search (from Find & replace). `id` changes for every request. */
export type EditorJump = { id: number; projectSlug: string; volumeSlug: string; chapterSlug: string; find: string; replace: string; wholeWord: boolean; matchCase: boolean };

// Pixel offset of `index` inside a textarea's text, measured with a hidden copy that wraps lines the same way.
function caretTop(box: HTMLTextAreaElement, index: number): number {
  const style = getComputedStyle(box);
  const copy = document.createElement("div");
  for (const name of ["fontFamily", "fontSize", "fontWeight", "lineHeight", "letterSpacing", "paddingTop", "paddingLeft", "paddingRight", "tabSize"] as const) copy.style[name] = style[name];
  Object.assign(copy.style, { position: "absolute", visibility: "hidden", top: "0", left: "-9999px", boxSizing: "border-box", width: box.clientWidth + "px", whiteSpace: "pre-wrap", overflowWrap: "break-word", border: "0" });
  copy.textContent = box.value.slice(0, index);
  const marker = document.createElement("span");
  marker.textContent = "|";
  copy.appendChild(marker);
  document.body.appendChild(copy);
  const top = marker.offsetTop;
  copy.remove();
  return top;
}

export function ChapterTextEditor({ projects, secret, jump }: { projects: Project[]; secret: string; jump?: EditorJump }) {
  const [projectSlug, setProjectSlug] = useState("");
  const [volumeSlug, setVolumeSlug] = useState("");
  const [chapterSlug, setChapterSlug] = useState("");
  const [saved, setSaved] = useState<string | null>(null); // text as stored
  const [draft, setDraft] = useState("");
  const [versions, setVersions] = useState<Version[]>([]);
  const [selectedVersions, setSelectedVersions] = useState<string[]>([]); // ticked in the history, for Delete selected
  const [view, setView] = useState<"edit" | "preview">("edit");
  const [versionPreview, setVersionPreview] = useState<{ id: string; markdown: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const project = projects.find(item => item.slug === projectSlug);
  const volume = project?.volumes.find(item => item.slug === volumeSlug);
  const changed = saved !== null && draft !== saved;
  const headers = useMemo(() => ({ "Content-Type": "application/json", "x-upload-secret": secret }), [secret]);
  const base = `/api/projects/${encodeURIComponent(projectSlug)}/chapters/text`;
  const storageKey = projectSlug && volumeSlug && chapterSlug ? draftKey(projectSlug, volumeSlug, chapterSlug) : "";
  const router = useRouter();
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Review of a search (opened from Find & replace): every match is highlighted in the text; each one can be replaced or
  // skipped, or all remaining ones replaced at once. This only changes the text in the box (Ctrl/⌘+Z undoes it);
  // nothing is stored until Save changes.
  type SearchState = { find: string; replace: string; wholeWord: boolean; matchCase: boolean };
  const [search, setSearch] = useState<SearchState | null>(null);
  const [skipped, setSkipped] = useState<number[]>([]); // start offsets of the matches left as they are
  const [current, setCurrent] = useState<number | null>(null); // start offset of the selected match
  const [replacedCount, setReplacedCount] = useState(0);
  const pendingJump = useRef<EditorJump | null>(null);
  const selectFrom = useRef<number | null>(null); // after a change: select the next match from this offset
  const allMatches = useMemo(() => search ? findInText(draft, search.find, { wholeWord: search.wholeWord, matchCase: search.matchCase }).matches : [], [draft, search]);
  const skippedSet = useMemo(() => new Set(skipped), [skipped]);
  const toReview = useMemo(() => allMatches.filter(match => !skippedSet.has(match.index)), [allMatches, skippedSet]);
  const currentPosition = toReview.findIndex(match => match.index === current);

  // Skipped / selected offsets stay on the same text while the draft changes (typing, replacing, undo).
  const previousDraft = useRef(draft);
  useEffect(() => {
    const before = previousDraft.current;
    previousDraft.current = draft;
    if (before === draft) return;
    let start = 0;
    while (start < before.length && start < draft.length && before[start] === draft[start]) start++;
    let endBefore = before.length, endAfter = draft.length;
    while (endBefore > start && endAfter > start && before[endBefore - 1] === draft[endAfter - 1]) { endBefore--; endAfter--; }
    const delta = draft.length - before.length;
    const move = (offset: number) => offset < start ? offset : offset >= endBefore ? offset + delta : null;
    setSkipped(list => list.map(move).filter((offset): offset is number => offset !== null));
    setCurrent(offset => offset === null ? null : move(offset));
  }, [draft]);

  function selectMatch(match: { index: number; length: number }) {
    const box = textareaRef.current;
    if (!box) return;
    setCurrent(match.index);
    box.focus({ preventScroll: true });
    box.setSelectionRange(match.index, match.index + match.length);
    box.scrollTop = Math.max(0, caretTop(box, match.index) - box.clientHeight / 3);
    box.scrollIntoView({ block: "center", behavior: "smooth" });
  }
  // Once the matches are worked out again after a change, select the next one still to review.
  useEffect(() => {
    if (selectFrom.current === null) return;
    const from = selectFrom.current;
    selectFrom.current = null;
    const next = toReview.find(match => match.index >= from) ?? toReview[0];
    if (next) requestAnimationFrame(() => selectMatch(next)); else setCurrent(null);
  });
  const activeMatch = () => toReview[currentPosition] ?? toReview[0];
  const stepMatch = (direction: 1 | -1) => {
    if (!toReview.length) return;
    const position = currentPosition < 0 ? (direction === 1 ? 0 : toReview.length - 1) : (currentPosition + direction + toReview.length) % toReview.length;
    selectMatch(toReview[position]);
  };
  // Replaces text in the box like typing (one undo step); falls back to setting the text directly.
  function typeOver(from: number, to: number, text: string) {
    const box = textareaRef.current;
    if (!box) return;
    box.focus({ preventScroll: true });
    box.setSelectionRange(from, to);
    const done = typeof document.execCommand === "function" && document.execCommand("insertText", false, text);
    if (!done) setDraft(value => value.slice(0, from) + text + value.slice(to));
  }
  function replaceCurrent() {
    const match = activeMatch();
    if (!match || !search) return;
    typeOver(match.index, match.index + match.length, search.replace);
    setReplacedCount(count => count + 1);
    selectFrom.current = match.index + search.replace.length;
  }
  function skipCurrent() {
    const match = activeMatch();
    if (!match) return;
    setSkipped(list => [...list, match.index]);
    const next = toReview.find(other => other.index > match.index) ?? toReview.find(other => other.index !== match.index);
    if (next) selectMatch(next); else setCurrent(null);
  }
  function replaceAllHere() {
    if (!search || !toReview.length) return;
    const box = textareaRef.current;
    if (!box) return;
    // One edit from the first to the last match, so a single undo brings them all back.
    const first = toReview[0], last = toReview[toReview.length - 1];
    const span = draft.slice(first.index, last.index + last.length);
    const shifted = toReview.map(match => ({ index: match.index - first.index, length: match.length }));
    typeOver(first.index, last.index + last.length, replaceInText(span, shifted, search.replace));
    setReplacedCount(count => count + toReview.length);
    setCurrent(null);
  }

  // A new jump: open its chapter (asking first if there are unsaved edits), then select the first match once loaded.
  useEffect(() => {
    if (!jump) return;
    void pick(() => {
      pendingJump.current = jump;
      setView("edit");
      setSearch({ find: jump.find, replace: jump.replace, wholeWord: jump.wholeWord, matchCase: jump.matchCase });
      setSkipped([]); setCurrent(null); setReplacedCount(0);
      setProjectSlug(jump.projectSlug); setVolumeSlug(jump.volumeSlug); setChapterSlug(jump.chapterSlug);
    });
  }, [jump?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const target = pendingJump.current;
    if (!target || saved === null || target.chapterSlug !== chapterSlug || target.volumeSlug !== volumeSlug || target.projectSlug !== projectSlug) return;
    pendingJump.current = null;
    selectFrom.current = 0;
    setSkipped([]); setCurrent(null); setReplacedCount(0);
  }); // eslint-disable-line react-hooks/exhaustive-deps

  // The highlight layer under the text box: the same text, transparent, with the matches marked, scrolled with the box.
  const highlightRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = textareaRef.current, layer = highlightRef.current;
    if (!box || !layer) return;
    const fit = () => {
      const style = getComputedStyle(box);
      const scrollbar = box.offsetWidth - box.clientWidth - parseFloat(style.borderLeftWidth) - parseFloat(style.borderRightWidth);
      for (const name of ["fontFamily", "fontSize", "fontWeight", "lineHeight", "letterSpacing", "paddingTop", "paddingBottom", "paddingLeft", "borderTopWidth", "borderBottomWidth", "borderLeftWidth", "borderRightWidth", "borderRadius", "tabSize"] as const) layer.style[name] = style[name];
      layer.style.paddingRight = `${parseFloat(style.paddingRight) + Math.max(0, scrollbar)}px`;
      layer.style.width = box.offsetWidth + "px";
      layer.style.height = box.offsetHeight + "px";
      layer.scrollTop = box.scrollTop;
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(box);
    return () => observer.disconnect();
  }, [search, view, saved !== null]); // eslint-disable-line react-hooks/exhaustive-deps

  // Bold / italic / underline on the selection (stored as <b>, <i>, <u>, like DOCX uploads). The change goes through the
  // browser's insertText, so Ctrl/⌘+Z undoes it like typing; if that is unavailable, the text is set directly.
  function format(tag: InlineTag) {
    const box = textareaRef.current;
    if (!box) return;
    const edit = toggleInlineTag(box.value, box.selectionStart, box.selectionEnd, tag);
    box.focus();
    box.setSelectionRange(edit.from, edit.to);
    const inserted = typeof document.execCommand === "function" && document.execCommand("insertText", false, edit.insert);
    if (!inserted) setDraft(box.value.slice(0, edit.from) + edit.insert + box.value.slice(edit.to));
    requestAnimationFrame(() => box.setSelectionRange(edit.selectionStart, edit.selectionEnd));
  }

  useEffect(() => {
    setSaved(null); setDraft(""); setVersions([]); setVersionPreview(null); setSelectedVersions([]);
    if (!projectSlug || !volumeSlug || !chapterSlug || !secret) return;
    let cancelled = false;
    setBusy(true);
    fetch(`${base}?volume=${encodeURIComponent(volumeSlug)}&chapter=${encodeURIComponent(chapterSlug)}`, { headers, cache: "no-store" })
      .then(async response => { const data = await readJson(response); if (!response.ok) throw new Error(data.error || "Could not load the chapter."); return data; })
      .then(async data => {
        if (cancelled) return;
        setSaved(data.markdown); setDraft(data.markdown); setVersions(data.versions ?? []);
        // Edits left unsaved here last time: offer them back.
        const key = draftKey(projectSlug, volumeSlug, chapterSlug);
        const stored = readDraft(key);
        if (!stored || stored.draft === data.markdown) { writeDraft(key, null); return; }
        const keep = await confirmDialog({
          title: "Bring back your unsaved changes?",
          message: stored.base === data.markdown ? "You edited this chapter here earlier without saving." : "You edited this chapter here earlier without saving. The chapter has changed since then, so check the text before saving.",
          confirmLabel: "Bring back", cancelLabel: "Discard them"
        });
        if (cancelled) return;
        if (keep) setDraft(stored.draft); else writeDraft(key, null);
      })
      .catch(error => { if (!cancelled) toast.error(error.message); })
      .finally(() => { if (!cancelled) setBusy(false); });
    return () => { cancelled = true; };
  }, [projectSlug, volumeSlug, chapterSlug, secret, base, headers]);

  // Keep unsaved edits in this browser (see readDraft); saved or unchanged text clears them.
  useEffect(() => {
    if (!storageKey || saved === null) return;
    const timer = window.setTimeout(() => writeDraft(storageKey, draft !== saved ? { draft, base: saved } : null), 400);
    return () => window.clearTimeout(timer);
  }, [storageKey, draft, saved]);

  // Following a link in the app with unsaved edits asks first (in the app's own dialog).
  useEffect(() => {
    if (!changed) return;
    const onClick = async (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!link || link.target === "_blank" || event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname + url.search === window.location.pathname + window.location.search) return;
      event.preventDefault(); event.stopPropagation();
      if (await confirmDialog({ title: "Leave without saving?", message: "Your changes stay in this browser and are offered back when you open this chapter again.", confirmLabel: "Leave", cancelLabel: "Stay" })) router.push(url.pathname + url.search + url.hash);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [changed, router]);

  async function pick(setter: () => void) {
    if (changed && !(await confirmDialog({ title: "Discard your changes?", message: "Your unsaved changes to this chapter will be lost.", confirmLabel: "Discard", danger: true }))) return;
    if (changed && storageKey) writeDraft(storageKey, null);
    setter();
  }

  async function save() {
    setBusy(true); setSaving(true);
    try {
      const response = await fetch(base, { method: "PUT", headers, body: JSON.stringify({ volumeSlug, chapterSlug, markdown: draft }) });
      const data = await readJson(response);
      if (!response.ok) throw new Error(data.error || "Could not save.");
      setSaved(draft); if (data.versions) setVersions(data.versions);
      if (storageKey) writeDraft(storageKey, null);
      toast.success(data.message || "Saved.");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not save."); }
    finally { setBusy(false); setSaving(false); }
  }

  // Removes saved versions (the given ones, or "all") from the database. The current text stays as it is.
  async function deleteVersions(ids: string[] | "all") {
    const count = ids === "all" ? versions.length : ids.length;
    if (!count) return;
    const ok = await confirmDialog(ids === "all"
      ? { title: `Delete all ${count} versions?`, message: "The whole history of this chapter is removed for good. The current text stays as it is.", confirmLabel: "Delete all", danger: true }
      : { title: count === 1 ? "Delete this version?" : `Delete ${count} versions?`, message: "Removed from the history for good; they cannot be restored. The current text stays as it is.", confirmLabel: "Delete", danger: true });
    if (!ok) return;
    setBusy(true);
    try {
      const response = await fetch(base, { method: "DELETE", headers, body: JSON.stringify({ volumeSlug, chapterSlug, ...(ids === "all" ? { all: true } : { versionIds: ids }) }) });
      const data = await readJson(response);
      if (!response.ok) throw new Error(data.error || "Could not delete.");
      setVersions(data.versions ?? []);
      setSelectedVersions([]);
      if (ids === "all" || (versionPreview && ids.includes(versionPreview.id))) setVersionPreview(null);
      toast.success(data.message || "Deleted.");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not delete."); }
    finally { setBusy(false); }
  }

  async function previewVersion(id: string) {
    if (versionPreview?.id === id) { setVersionPreview(null); return; }
    const response = await fetch(`${base}?volume=${encodeURIComponent(volumeSlug)}&chapter=${encodeURIComponent(chapterSlug)}&version=${id}`, { headers, cache: "no-store" });
    const data = await readJson(response);
    if (!response.ok) { toast.error(data.error || "Could not load that version."); return; }
    setVersionPreview({ id, markdown: data.markdown });
  }

  async function restore(id: string) {
    if (!(await confirmDialog({ title: "Restore this version?", message: changed ? "Your unsaved changes will be lost. The current saved text is kept in the history." : "The current text is kept in the history.", confirmLabel: "Restore" }))) return;
    setBusy(true);
    try {
      const response = await fetch(base, { method: "POST", headers, body: JSON.stringify({ volumeSlug, chapterSlug, restoreVersionId: id }) });
      const data = await readJson(response);
      if (!response.ok) throw new Error(data.error || "Could not restore.");
      setSaved(data.markdown); setDraft(data.markdown); setVersions(data.versions ?? []); setVersionPreview(null);
      if (storageKey) writeDraft(storageKey, null);
      toast.success(data.message || "Restored.");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not restore."); }
    finally { setBusy(false); }
  }

  return <div className="space-y-5">
    <div className="flex items-start gap-3 rounded-xl border border-[var(--app-border)] bg-[var(--app-panel)] p-4"><div className="rounded-md bg-primary/10 p-2 text-primary"><PencilLine size={17}/></div><div><p className="text-sm font-semibold text-[var(--app-fg)]">Edit chapter text</p><p className="mt-1 text-xs leading-5 text-[var(--app-muted)]">Fix typos without re-uploading. Every save keeps the previous text in the chapter’s version history (last 20), so you can always go back.</p></div></div>
    <div className="grid gap-4 sm:grid-cols-3">
      <div><label className={labelClass}>Project</label><Select searchable className={fieldClass} value={projectSlug} onChange={e => { const value = e.target.value; pick(() => { setProjectSlug(value); setVolumeSlug(""); setChapterSlug(""); }); }}><option value="">Choose a project</option>{projects.map(item => <option key={item.slug} value={item.slug}>{item.title}</option>)}</Select></div>
      <div><label className={labelClass}>Volume</label><Select searchable className={fieldClass} value={volumeSlug} disabled={!project} onChange={e => { const value = e.target.value; pick(() => { setVolumeSlug(value); setChapterSlug(""); }); }}><option value="">Choose a volume</option>{project?.volumes.map(item => <option key={item.slug} value={item.slug}>{item.title}</option>)}</Select></div>
      <div><label className={labelClass}>Chapter</label><Select searchable className={fieldClass} value={chapterSlug} disabled={!volume} onChange={e => { const value = e.target.value; pick(() => setChapterSlug(value)); }}><option value="">Choose a chapter</option>{volume?.chapters?.map(item => <option key={item.slug} value={item.slug}>{item.title}</option>)}</Select></div>
    </div>
    {!secret && <p className="text-xs text-[var(--app-muted)]">Enter the upload key above to load chapters.</p>}
    {saved !== null && <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-lg border border-[var(--app-border)] p-0.5" role="tablist">
          <button type="button" role="tab" aria-selected={view === "edit"} onClick={() => setView("edit")} className={"rounded-md px-3 py-1.5 text-xs " + (view === "edit" ? "bg-primary/10 font-semibold text-primary" : "text-[var(--app-muted)]")}><PencilLine size={13} className="mr-1 inline"/>Edit</button>
          <button type="button" role="tab" aria-selected={view === "preview"} onClick={() => setView("preview")} className={"rounded-md px-3 py-1.5 text-xs " + (view === "preview" ? "bg-primary/10 font-semibold text-primary" : "text-[var(--app-muted)]")}><Eye size={13} className="mr-1 inline"/>Preview</button>
        </div>
        <span className="text-xs text-[var(--app-muted)]">{countWords(draft).toLocaleString()} words{changed ? " · unsaved changes" : " · saved"}</span>
      </div>
      {view === "edit"
        ? <div>
          {search && <div className="editor-find-bar" role="toolbar" aria-label="Review matches in this chapter">
            <div className="editor-find-row">
              <Search size={14} aria-hidden="true"/>
              <span className="editor-find-term" title={search.find}>“{search.find}”</span>
              <span aria-hidden="true">→</span>
              <input className="editor-find-replace" value={search.replace} onChange={event => setSearch({ ...search, replace: event.target.value })} placeholder="(delete)" aria-label="Replace with" maxLength={200}/>
              <span className="editor-find-count">{toReview.length ? `${currentPosition >= 0 ? currentPosition + 1 : "–"} of ${toReview.length}` : "all reviewed"}</span>
              <button type="button" className="editor-find-icon" aria-label="Previous match" title="Previous match" disabled={!toReview.length} onMouseDown={event => event.preventDefault()} onClick={() => stepMatch(-1)}><ChevronUp size={15}/></button>
              <button type="button" className="editor-find-icon" aria-label="Next match" title="Next match" disabled={!toReview.length} onMouseDown={event => event.preventDefault()} onClick={() => stepMatch(1)}><ChevronDown size={15}/></button>
              <button type="button" className="editor-find-icon" aria-label="Close review" title="Close review" onClick={() => { setSearch(null); setCurrent(null); }}><X size={15}/></button>
            </div>
            <div className="editor-find-row">
              <button type="button" className="editor-find-action" disabled={!toReview.length} onMouseDown={event => event.preventDefault()} onClick={skipCurrent}>Skip</button>
              <button type="button" className="editor-find-action is-primary" disabled={!toReview.length} onMouseDown={event => event.preventDefault()} onClick={replaceCurrent}>Replace</button>
              <button type="button" className="editor-find-action" disabled={!toReview.length} onMouseDown={event => event.preventDefault()} onClick={replaceAllHere}>Replace all here ({toReview.length})</button>
              <span className="editor-find-note">{replacedCount || skipped.length ? `${replacedCount} replaced · ${skipped.length} skipped · ` : ""}not saved until you press Save changes</span>
            </div>
          </div>}
          <div className="editor-format-bar" role="toolbar" aria-label="Text formatting">
            {([["b", Bold, "Bold", "B"], ["i", Italic, "Italic", "I"], ["u", Underline, "Underline", "U"]] as const).map(([tag, Icon, name, key]) =>
              <button key={tag} type="button" title={`${name} (Ctrl/⌘+${key})`} aria-label={name}
                onMouseDown={event => event.preventDefault() /* keep the text selection */} onClick={() => format(tag)}><Icon size={15}/></button>)}
            <span>Select text, then choose a style. Choose again to remove it.</span>
          </div>
          <div className="editor-text-wrap">
          {search && <div ref={highlightRef} className="editor-highlights" aria-hidden="true">{(() => {
            const parts: ReactNode[] = [];
            let last = 0;
            for (const match of allMatches) {
              parts.push(draft.slice(last, match.index));
              const state = match.index === current ? "current" : skippedSet.has(match.index) ? "skipped" : "pending";
              parts.push(<mark key={match.index} data-state={state}>{draft.slice(match.index, match.index + match.length)}</mark>);
              last = match.index + match.length;
            }
            parts.push(draft.slice(last) + "\u200b");
            return parts;
          })()}</div>}
          <Textarea ref={textareaRef} value={draft} onChange={e => setDraft(e.target.value)} rows={22} spellCheck className={fieldClass.replace("mt-2 ", "") + " rounded-t-none font-mono text-sm leading-6" + (search ? " editor-text-over" : "")}
            onScroll={event => { if (highlightRef.current) highlightRef.current.scrollTop = event.currentTarget.scrollTop; }}
            onKeyDown={event => {
              if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
              const tag = ({ b: "b", i: "i", u: "u" } as const)[event.key.toLowerCase() as "b" | "i" | "u"];
              if (tag) { event.preventDefault(); format(tag); }
            }}/>
          </div>
        </div>
        : <div className="chapter-editor-preview reader-prose">{<ReactMarkdown remarkPlugins={[remarkGfm, remarkInlineFormatting]}>{draft}</ReactMarkdown>}</div>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={() => void save()} disabled={busy || !changed || !draft.trim()}>{saving ? <LoaderCircle size={15} className="animate-spin"/> : <Save size={15}/>} {saving ? "Saving…" : "Save changes"}</Button>
        <Button type="button" variant="outline" onClick={() => setDraft(saved)} disabled={busy || !changed}>Undo all changes</Button>
      </div>
      <section className="rounded-xl border border-[var(--app-border)] p-4">
        <div className="flex items-center justify-between gap-2">
          <p className="flex items-center gap-2 text-sm font-semibold text-[var(--app-fg)]"><History size={15}/> Version history{versions.length > 0 && <span className="font-normal text-[var(--app-muted)]">({versions.length})</span>}</p>
          <span className="flex items-center gap-1">
            {selectedVersions.length > 0 && <Button type="button" size="sm" variant="ghost" className="text-red-600 hover:text-red-700" onClick={() => void deleteVersions(selectedVersions)} disabled={busy}><Trash2 size={13}/>Delete selected ({selectedVersions.length})</Button>}
            {versions.length > 1 && !selectedVersions.length && <Button type="button" size="sm" variant="ghost" className="text-red-600 hover:text-red-700" onClick={() => void deleteVersions("all")} disabled={busy}><Trash2 size={13}/>Delete all</Button>}
          </span>
        </div>
        <SelectAllCheckbox className="mt-2" keys={versions.map(version => version.id)} selected={selectedVersions} noun="versions" disabled={busy}
          onChange={on => setSelectedVersions(on ? versions.map(version => version.id) : [])}/>
        {versions.length ? <ul className="mt-3 grid gap-2">{versions.map((version, index) => <li key={version.id} className="rounded-lg border border-[var(--app-border)] p-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Checkbox checked={selectedVersions.includes(version.id)} disabled={busy} aria-label={`Select the version from ${new Date(version.savedAt).toLocaleString()}`}
              onChange={event => setSelectedVersions(current => event.target.checked ? [...current, version.id] : current.filter(id => id !== version.id))}/>
            <span className="font-medium text-[var(--app-fg)]">{new Date(version.savedAt).toLocaleString()}</span>
            <span className="text-[var(--app-muted)]">· {version.reason} · {version.wordCount.toLocaleString()} words</span>
            {index === 0 && <span className="version-newest-pill" title="The most recent saved version (the text just before the latest change)">Newest</span>}
            <span className="ml-auto flex gap-1.5">
              <Button type="button" size="sm" variant="ghost" onClick={() => void previewVersion(version.id)}><Eye size={13}/>{versionPreview?.id === version.id ? "Hide" : "View"}</Button>
              <Button type="button" size="sm" variant="outline" onClick={() => void restore(version.id)} disabled={busy}><RotateCcw size={13}/>Restore</Button>
              <Button type="button" size="sm" variant="ghost" className="text-red-600 hover:text-red-700" aria-label="Delete this version" title="Delete this version" onClick={() => void deleteVersions([version.id])} disabled={busy}><Trash2 size={13}/></Button>
            </span>
          </div>
          {versionPreview?.id === version.id && <div className="chapter-editor-preview reader-prose mt-3 max-h-80 overflow-y-auto"><ReactMarkdown remarkPlugins={[remarkGfm, remarkInlineFormatting]}>{versionPreview.markdown}</ReactMarkdown></div>}
        </li>)}</ul> : <p className="mt-2 text-xs text-[var(--app-muted)]">No earlier versions yet. One is saved every time this chapter is edited, replaced by an upload, changed by find &amp; replace, or restored.</p>}
      </section>
    </>}
  </div>;
}
