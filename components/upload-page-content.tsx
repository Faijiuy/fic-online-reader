"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowDown, ArrowUp, CheckCircle2, ChevronDown, Eye, EyeOff, FileUp, GripVertical, FolderKanban, Layers3, Trash2, UploadCloud, XCircle } from "lucide-react";
import { filterContentTree } from "@/lib/search-tree";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { SelectAllCheckbox } from "@/components/select-all-checkbox";
import { TreeSearch } from "@/components/tree-search";
import { formatCharacterLines, parseCharacterLines } from "@/lib/glossary";
import { ChapterTextEditor, type EditorJump } from "@/components/chapter-text-editor";
import { FindReplacePanel } from "@/components/find-replace-panel";
import { VersionCleanupPanel } from "@/components/version-cleanup-panel";
import { PROJECT_STATUSES } from "@/lib/project-status";
import { capitalize, chapterHeadingOf, dedicatedVolume, paragraphsFromDocumentXml, specialHeadingOf, specialWord, splitDocxIntoVolumeGroups, thaiChapterSlug, thaiDigits, thaiVolumeSlug, volumeNumber } from "@/lib/docx-chapters";
import { ChapterFilePicker, type DocxPreviewView } from "@/components/chapter-file-picker";
import { TagInput } from "@/components/tag-input";
import { documentXmlFromDocx } from "@/lib/docx-zip";
import { romanizeThai } from "@/lib/thai-romanize";
import { countWords } from "@/lib/word-count";
import { SortableList } from "@/components/sortable-list";
import { toast } from "@/lib/toast";
import { readJson } from "@/lib/read-json";

type Mode = "project" | "volume" | "chapter" | "settings" | "delete" | "order" | "visibility" | "text" | "replace" | "versions";
type Chapter = { slug: string; title: string; sortOrder?: number; disabled?: boolean };
type Volume = { slug: string; title: string; description?: string; disabled?: boolean; chapters?: Chapter[] };
type Project = { slug: string; title: string; description?: string; universe?: string[]; coverVersion?: number; language?: string; linkedSlug?: string; characterNames?: string[]; characterNotes?: { name: string; note: string }[]; status?: string; disabled?: boolean; aiGenerated?: boolean; originalWorkAuthor?: string; originalWorkLink?: string; originalWorkThroughChapter?: string; volumes: Volume[] };
// The picked file itself is kept; it is read and encoded only when it is sent, so a large queue uses little memory.
// Parsed in the browser right after the file is picked (see previewDocx), so problems show before uploading.
type DocxPreviewChapter = { slug: string; title: string; words: number };
type DocxPreview =
  | { status: "reading" }
  | { status: "error"; message: string }
  | { status: "ready"; groups: { volumeTitle: string; volumeNumber: number | null; chapters: DocxPreviewChapter[] }[] };
type DocxFile = { name: string; size: number; file: File; preview?: DocxPreview };

// Covers are shrunk in the browser (at most 800 × 1200, JPEG) so uploads stay small and pages load fast.
async function resizeCover(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 800 / bitmap.width, 1200 / bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.85);
}

// Placeholder volume for chapters with no VOLUME heading; the real one is resolved per project (docxPreviewView).
const PREVIEW_FALLBACK = "selected-volume";
async function previewDocx(file: File): Promise<DocxPreview> {
  try {
    const groups = splitDocxIntoVolumeGroups(paragraphsFromDocumentXml(await documentXmlFromDocx(file)), PREVIEW_FALLBACK, file.name);
    return { status: "ready", groups: groups.map(group => ({
      volumeTitle: group.volumeTitle === PREVIEW_FALLBACK ? "" : group.volumeTitle,
      volumeNumber: group.volumeNumber,
      chapters: group.chapters.map(chapter => ({ slug: chapter.slug, title: chapter.displayTitle, words: countWords(chapter.markdown) }))
    })) };
  } catch (error) {
    return { status: "error", message: error instanceof Error ? error.message : "Could not read this file." };
  }
}

// Where each part of a previewed DOCX will go, following the server's rules (app/api/upload/route.ts, upload-docx-smart):
// a VOLUME heading or the file name's volume number picks an existing volume by number, otherwise the selected volume.
function docxPreviewView(preview: DocxPreview | undefined, fileName: string, project: Project | undefined, fallbackSlug: string, createMissing: boolean, replace: boolean): DocxPreviewView | undefined {
  if (!preview) return undefined;
  if (preview.status === "reading") return { state: "reading" };
  if (preview.status === "error") return { state: "error", message: preview.message };
  const byNumber = (number: number) => project?.volumes.find(volume => volumeNumber(volume.slug) === number || volumeNumber(volume.title) === number);
  const fileNumber = volumeNumber(fileName);
  const fileWord = fileNumber === null ? specialWord(fileName) : null;
  let total = 0, words = 0, existing = 0, missingVolume = false;
  type Part = { target: Volume | undefined; title: string; note?: string; chapters: DocxPreviewChapter[] };
  const parts: Part[] = preview.groups.map(group => {
    const number = group.volumeNumber ?? fileNumber;
    const target = number !== null ? byNumber(number)
      : fileWord && !fallbackSlug ? project?.volumes.find(volume => volume.slug.includes(fileWord) || volume.title.toLowerCase().includes(fileWord))
      : project?.volumes.find(volume => volume.slug === fallbackSlug);
    const title = target?.title ?? (group.volumeTitle || (number !== null ? "Volume " + number : fileWord ? capitalize(fileWord) : "No volume selected"));
    const note = target ? undefined : number !== null || fileWord ? (createMissing ? "new volume" : "volume does not exist") : "choose a fallback volume";
    if (!target && !(createMissing && (number !== null || fileWord))) missingVolume = true;
    return { target, title, note, chapters: group.chapters };
  });
  // A prologue / epilogue goes to the story's own Prologue / Epilogue volume, as the server does (dedicatedVolume).
  for (const part of [...parts]) {
    for (const chapter of [...part.chapters]) {
      const home = project ? dedicatedVolume(chapter.slug, project.volumes) : undefined;
      if (!home || home === part.target) continue;
      part.chapters = part.chapters.filter(entry => entry !== chapter);
      let into = parts.find(other => other.target === home);
      if (!into) parts.push(into = { target: home, title: home.title, chapters: [] });
      into.chapters.push(chapter);
    }
  }
  const volumes = parts.filter(part => part.chapters.length).map(({ target, title, note, chapters: list }) => {
    const known = new Set((target?.chapters ?? []).map(chapter => chapter.slug));
    const chapters = list.map(chapter => {
      total++; words += chapter.words;
      const exists = known.has(chapter.slug);
      if (exists) existing++;
      return { title: chapter.title, words: chapter.words, status: (exists ? (replace ? "replace" : "blocked") : "new") as "new" | "replace" | "blocked" };
    });
    return { title, note, chapters };
  });
  const summary = `${total} ${total === 1 ? "chapter" : "chapters"} · ${words.toLocaleString()} words → ${volumes.map(volume => volume.title).join(", ")}`;
  const warning = missingVolume ? "volume not found" : existing && !replace ? `${existing} already ${existing === 1 ? "exists" : "exist"}: tick Replace or the file will fail` : existing ? `${existing} will be replaced` : undefined;
  return { state: "ready", summary, warning, volumes };
}
type UploadOutcome = { fileName: string; success: boolean; detail: string };
const MAX_DOCX_SIZE = 2_000_000;
const MAX_DOCX_FILES = 50;
const UPLOAD_KEY_SESSION = "fiction-reader-upload-key-session";
const UPLOAD_KEY_TTL = 24 * 60 * 60 * 1000;

async function fileToBase64(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

function generateSlug(value: string): string {
  // Thai titles are romanised first: "บ้านสองหลัง" → "ban-song-lang".
  if (/[\u0E00-\u0E7F]/.test(value)) value = romanizeThai(value);
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-")
    .slice(0, 70)
    .replace(/-+$/g, "");
}

function detectChapterTitle(content: string, fileName: string): string {
  const lines = content.replace(/^\uFEFF/, "").split(/\r?\n/);
  for (const line of lines) {
    const text = line.trim().replace(/^#+\s*/, "").replace(/^\*{1,2}|\*{1,2}$/g, "").trim();
    // Chapter / Ch / CH / c followed by a number (digits, or spelled out after "Chapter"), with or without a space, "-", "_" or ".".
    const heading = chapterHeadingOf(text);
    if (heading) return (heading.label ?? "Chapter") + " " + heading.number + (heading.title.trim() ? " — " + heading.title.trim() : "");
    // PROLOGUE, บทนำ, ตอนพิเศษ 2 … → "Prologue", "Special 2" (+ " — title").
    const special = specialHeadingOf(text);
    if (special) return (special.thai ?? capitalize(special.word)) + (special.number ? " " + special.number : "") + (special.title.trim() ? " — " + special.title.trim() : "");
  }
  const fallback = fileName.replace(/\.(md|txt|html?)$/i, "").replace(/[_-]+/g, " ").trim();
  return fallback;
}

// Digits or a Roman numeral ("12", "xii") -> number; 0 when it is not a usable number.
function numberTokenValue(token: string): number {
  const value = token.toLowerCase();
  if (/^\d+$/.test(value)) return Number(value);
  const values: Record<string, number> = { i: 1, v: 5, x: 10, l: 50, c: 100, d: 500, m: 1000 };
  let total = 0;
  for (let i = 0; i < value.length; i++) {
    const current = values[value[i]];
    const next = values[value[i + 1]] ?? 0;
    total += current < next ? -current : current;
  }
  return total > 0 ? total : 0;
}

function generateNumberedSlug(value: string, prefix: string): string {
  // The number must end the word, so "Volume Dawn" is not read as Roman numeral D (500).
  const match = value.trim().match(new RegExp("^" + prefix + "\\s+([0-9]+|[ivxlcdm]+)(?![a-z0-9])", "i"));
  const number = match ? numberTokenValue(match[1]) : 0;
  return number ? `${prefix}-${number}` : "";
}

// "Chapter 5 — Title" / "บทที่ 5 …" → chapter-5, "Prologue — Title" / "บทนำ" → prologue: the number or section word
// only, never the title. Anything else → a slug of the title (empty for a Thai-only title).
function generateChapterSlug(title: string): string {
  return generateNumberedSlug(title, "chapter") || thaiChapterSlug(title) || specialSlug(title) || generateSlug(title);
}
const HAS_THAI = /[\u0E00-\u0E7F]/;
const THAI_SLUG_HINT = "Thai titles are turned into Latin letters automatically (approximate). Edit the slug if you prefer another spelling.";

const SPECIAL_VOLUME_TITLE = /^\s*(prologue|epilogue|interlude|intermission|afterword|preface|foreword)s?(?![a-z0-9])[\s:—–._-]*(?:([0-9]+|[ivxlcdm]+)(?![a-z0-9]))?(.*)$/i;

// "Prologue — The Day …" -> prologue, "Interlude II — Rain" -> interlude-2, "Interludes" -> interlude: no title in the slug.
function specialSlug(title: string): string {
  const special = title.match(SPECIAL_VOLUME_TITLE);
  if (!special) return "";
  const number = special[2] ? numberTokenValue(special[2]) : 0;
  return special[1].toLowerCase() + (number ? "-" + number : "");
}

// "Volume II — Title" -> volume-2, "Prologue — Title" -> prologue (see specialSlug). Anything else -> plain slug of the title.
function generateVolumeSlug(title: string): string {
  const thai = thaiVolumeSlug(title); // เล่มที่ 2 → volume-2, บทส่งท้าย → epilogue
  if (thai) return thai;
  const numbered = generateNumberedSlug(title, "volume");
  if (numbered) return numbered;
  const special = specialSlug(title);
  if (special) return special;
  return generateSlug(title);
}

export function UploadPageContent({ managementOnly = false }: { managementOnly?: boolean }) {
  const [mode, setMode] = useState<Mode>(managementOnly ? "settings" : "project");
  const [secret, setSecret] = useState("");
  const [showSecret, setShowSecret] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [markdown, setMarkdown] = useState("");
  const [markdownOpen, setMarkdownOpen] = useState(false);
  const [fileName, setFileName] = useState("");
  const [docxFiles, setDocxFiles] = useState<DocxFile[]>([]);
  const [createMissingVolumes, setCreateMissingVolumes] = useState(true);
  const [replaceExisting, setReplaceExisting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState("");
  const [uploadResult, setUploadResult] = useState<{ succeeded: number; total: number; outcomes: UploadOutcome[] } | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  // Bumped when a form is cleared after success: remounts fields that keep their own state (the universe chips).
  const [formResets, setFormResets] = useState(0);
  // Find & replace → "Edit here": the chapter and matches Edit text opens at.
  const [editorJump, setEditorJump] = useState<EditorJump | null>(null);
  // Every universe already used, most used first, for the Universe / fandoms field (spelled as first seen).
  const universeSuggestions = useMemo(() => {
    const counts = new Map<string, { value: string; count: number }>();
    for (const project of projects) for (const raw of project.universe ?? []) {
      const value = raw.trim(); if (!value) continue;
      const key = value.toLocaleLowerCase();
      const entry = counts.get(key) ?? { value, count: 0 };
      entry.count++; counts.set(key, entry);
    }
    return [...counts.values()].sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
  }, [projects]);
  const [selectedProjectSlug, setSelectedProjectSlug] = useState("");
  const [selectedVolumeSlug, setSelectedVolumeSlug] = useState("");
  const [projectSlug, setProjectSlug] = useState("");
  const [volumeSlug, setVolumeSlug] = useState("");
  const [chapterSlug, setChapterSlug] = useState("");
  const [projectTitleThai, setProjectTitleThai] = useState(false);
  const [volumeTitleThai, setVolumeTitleThai] = useState(false);
  const [chapterTitle, setChapterTitle] = useState("");
  const [creditOriginalWork, setCreditOriginalWork] = useState(false);
  const [originalWorkAuthor, setOriginalWorkAuthor] = useState("");
  const [originalWorkLink, setOriginalWorkLink] = useState("");
  const [originalWorkThroughChapter, setOriginalWorkThroughChapter] = useState("");
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editUniverse, setEditUniverse] = useState("");
  const [editCharacterNames, setEditCharacterNames] = useState("");
  // New cover as a resized data URL, "remove", or "" (unchanged).
  const [editCoverImage, setEditCoverImage] = useState("");
  const [editLanguage, setEditLanguage] = useState("");
  const [editLinkedSlug, setEditLinkedSlug] = useState("");
  const [editStatus, setEditStatus] = useState("To read");
  const [editCreditOriginalWork, setEditCreditOriginalWork] = useState(false);
  const [editAiGenerated, setEditAiGenerated] = useState(false);
  const [editOriginalWorkAuthor, setEditOriginalWorkAuthor] = useState("");
  const [editOriginalWorkLink, setEditOriginalWorkLink] = useState("");
  const [editOriginalWorkThroughChapter, setEditOriginalWorkThroughChapter] = useState("");
  const [editVolumeTitle, setEditVolumeTitle] = useState("");
  const [editVolumeDescription, setEditVolumeDescription] = useState("");
  const [editChapterVolumeSlug, setEditChapterVolumeSlug] = useState("");
  const [editChapterSlug, setEditChapterSlug] = useState("");
  const [editChapterTitle, setEditChapterTitle] = useState("");
  const [projectSlugEdited, setProjectSlugEdited] = useState(false);
  const [volumeSlugEdited, setVolumeSlugEdited] = useState(false);
  const [chapterSlugEdited, setChapterSlugEdited] = useState(false);
  const [deleteKind, setDeleteKind] = useState<"project" | "volume" | "chapter">("chapter");
  const [deleteVolumeSlug, setDeleteVolumeSlug] = useState("");
  const [deleteChapterSlug, setDeleteChapterSlug] = useState("");
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const [deleteSelections, setDeleteSelections] = useState<string[]>([]);
  const [visibilitySelections, setVisibilitySelections] = useState<string[]>([]);
  const [moveSelections, setMoveSelections] = useState<string[]>([]);
  const [visibilityQuery, setVisibilityQuery] = useState("");
  const visibilityTree = useMemo(() => filterContentTree(projects, visibilityQuery, { projectsOnly: true }), [projects, visibilityQuery]);
  const [deleteQuery, setDeleteQuery] = useState("");
  const deleteTree = useMemo(() => filterContentTree(projects, deleteQuery, { projectsOnly: true }), [projects, deleteQuery]);
  const toggleVisibilityGroup = (keys: string[], checked: boolean) => setVisibilitySelections(current => checked ? [...new Set([...current, ...keys])] : current.filter(key => !keys.includes(key)));
  const [moveTargetVolumeSlug, setMoveTargetVolumeSlug] = useState("");
  // The target volume's order after the move, as preview keys ("t:" own chapters, "m:" chapters being moved).
  // null = not arranged yet: moved chapters go after the target's own chapters.
  const [movePlacement, setMovePlacement] = useState<string[] | null>(null);
  const selectedProject = projects.find(project => project.slug === selectedProjectSlug);
  const [hideCompleted, setHideCompleted] = useState(false);
  // "Hide completed projects" only filters the publish pickers; the project you already selected always stays listed.
  const isHiddenCompleted = (project: Project) => hideCompleted && project.status === "Completed" && project.slug !== selectedProjectSlug;
  const publishProjects = projects.filter(project => !isHiddenCompleted(project));
  const hiddenCompletedCount = hideCompleted ? projects.filter(project => project.status === "Completed" && project.slug !== selectedProjectSlug).length : 0;
  const volumes = selectedProject?.volumes ?? [];

  // Inline notices stay where they are; a toast also appears at the top so the result is visible without scrolling.
  useEffect(() => { if (message) toast.success(message); }, [message]);
  useEffect(() => { if (error) toast.error(error); }, [error]);
  useEffect(() => {
    if (!uploadResult) return;
    const failed = uploadResult.total - uploadResult.succeeded;
    const summary = `${uploadResult.succeeded} of ${uploadResult.total} ${uploadResult.total === 1 ? "file" : "files"} uploaded`;
    if (failed) toast.error(`${summary}. ${failed} failed — see details below.`);
    else toast.success(`Upload complete: ${summary}.`);
  }, [uploadResult]);

  // Loads every field of the Edit story form from one project (or clears them). Used by the project picker and by
  // ?project= links, so no field keeps the previously selected story's value (language, link, character names …).
  function selectProjectForEditing(project: Project | undefined) {
    setSelectedProjectSlug(project?.slug ?? "");
    setEditTitle(project?.title ?? "");
    setEditDescription(project?.description ?? "");
    setEditUniverse(project?.universe?.join(", ") ?? "");
    setEditCoverImage("");
    setEditLanguage(project?.language ?? "");
    setEditLinkedSlug(project?.linkedSlug ?? "");
    setEditCharacterNames(formatCharacterLines((project?.characterNames ?? []).map(name => ({ name, note: project?.characterNotes?.find(entry => entry.name === name)?.note ?? "" }))));
    setEditStatus(project?.disabled ? "Disabled" : project?.status ?? "To read");
    setEditAiGenerated(Boolean(project?.aiGenerated));
    setEditCreditOriginalWork(Boolean(project?.originalWorkAuthor));
    setEditOriginalWorkAuthor(project?.originalWorkAuthor ?? "");
    setEditOriginalWorkLink(project?.originalWorkLink ?? "");
    setEditOriginalWorkThroughChapter(project?.originalWorkThroughChapter ?? "");
    setSelectedVolumeSlug("");
    setEditVolumeTitle("");
    setEditVolumeDescription("");
    setEditChapterVolumeSlug("");
    setEditChapterSlug("");
    setEditChapterTitle("");
  }

  async function refreshProjects() {
    try {
      const response = await fetch("/api/upload", { cache: "no-store" });
      if (!response.ok) throw new Error("Could not load projects.");
      const result = await readJson(response);
      setProjects(result.projects ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load projects.");
    }
  }

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(UPLOAD_KEY_SESSION);
      if (saved) {
        const session = JSON.parse(saved) as { key?: string; expiresAt?: number };
        if (session.key && session.expiresAt && session.expiresAt > Date.now()) setSecret(session.key);
        else sessionStorage.removeItem(UPLOAD_KEY_SESSION);
      }
    } catch { sessionStorage.removeItem(UPLOAD_KEY_SESSION); }
    void refreshProjects();
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const requestedMode = params.get("mode");
    const requestedProject = params.get("project");
    if (requestedMode === "settings" || requestedMode === "delete" || requestedMode === "visibility" || requestedMode === "order" || requestedMode === "text" || requestedMode === "replace" || requestedMode === "versions") setMode(requestedMode);
    if (!requestedProject) return;
    const project = projects.find(item => item.slug === requestedProject);
    if (!project) return;
    selectProjectForEditing(project);
  }, [projects]);

  useEffect(() => {
    const checkExpiry = () => {
      try {
        const saved = sessionStorage.getItem(UPLOAD_KEY_SESSION);
        if (!saved) return;
        const session = JSON.parse(saved) as { expiresAt?: number };
        if (!session.expiresAt || session.expiresAt <= Date.now()) {
          sessionStorage.removeItem(UPLOAD_KEY_SESSION);
          setSecret("");
        }
      } catch {
        sessionStorage.removeItem(UPLOAD_KEY_SESSION);
        setSecret("");
      }
    };
    const timer = window.setInterval(checkExpiry, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  function updateUploadKey(value: string) {
    setSecret(value);
    if (!value) {
      sessionStorage.removeItem(UPLOAD_KEY_SESSION);
      return;
    }
    sessionStorage.setItem(UPLOAD_KEY_SESSION, JSON.stringify({ key: value, expiresAt: Date.now() + UPLOAD_KEY_TTL }));
  }

  function clearUploadKey() {
    setSecret("");
    sessionStorage.removeItem(UPLOAD_KEY_SESSION);
  }

  async function moveItem(kind: "volume" | "chapter", body: { volumeSlug?: string; chapterSlug?: string; direction?: -1 | 1; order?: string[] }): Promise<boolean> {
    if (!secret || !selectedProjectSlug) return false;
    const fallbackError = `Could not change ${kind} order.`;
    setBusy(true); setMessage(""); setError(""); setUploadResult(null);
    try {
      const response = await fetch(`/api/projects/${encodeURIComponent(selectedProjectSlug)}/${kind === "volume" ? "volumes" : "chapters"}/order`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "x-upload-secret": secret },
        body: JSON.stringify(body)
      });
      const result = await readJson(response);
      if (!response.ok) throw new Error(result.error || fallbackError);
      setMessage(result.message || `${kind === "volume" ? "Volume" : "Chapter"} order saved.`);
      await refreshProjects();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : fallbackError);
      await refreshProjects();
      return false;
    } finally { setBusy(false); }
  }
  // Chapter selection for "move to another volume" belongs to one volume; start fresh when the volume changes.
  useEffect(() => { setMoveSelections([]); setMoveTargetVolumeSlug(""); }, [selectedProjectSlug, selectedVolumeSlug]);
  useEffect(() => { setMovePlacement(null); }, [moveTargetVolumeSlug]);

  async function moveChaptersToVolume(targetOrder: string[]) {
    if (!secret || !selectedProjectSlug || !selectedVolumeSlug || !moveTargetVolumeSlug || !moveSelections.length) return;
    setBusy(true); setMessage(""); setError(""); setUploadResult(null);
    try {
      const response = await fetch(`/api/projects/${encodeURIComponent(selectedProjectSlug)}/chapters/move`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "x-upload-secret": secret },
        body: JSON.stringify({ fromVolumeSlug: selectedVolumeSlug, toVolumeSlug: moveTargetVolumeSlug, chapterSlugs: moveSelections, targetOrder })
      });
      const result = await readJson(response);
      if (!response.ok) throw new Error(result.error || "Could not move chapters.");
      setMessage(result.message || "Chapters moved.");
      setMoveSelections([]); setMovePlacement(null);
      await refreshProjects();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not move chapters.");
    } finally { setBusy(false); }
  }

  const moveVolume = (volumeSlug: string, direction: -1 | 1) => moveItem("volume", { volumeSlug, direction });
  const moveChapter = (volumeSlug: string, chapterSlug: string, direction: -1 | 1) => moveItem("chapter", { volumeSlug, chapterSlug, direction });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mode === "order") return;
    const formElement = event.currentTarget;
    setBusy(true); setMessage(""); setError("");
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const form = submitter ? new FormData(formElement, submitter) : new FormData(formElement);
    const actionByMode: Partial<Record<Mode, string>> = { chapter: "upload-chapter" };
    const payload: Record<string, string> = actionByMode[mode] ? { action: actionByMode[mode]! } : {};
    for (const [key, value] of form.entries()) {
      if (typeof value === "string") payload[key] = value;
    }
    if (mode === "delete") {
      payload.kind = deleteKind;
      payload.projectSlug = selectedProjectSlug;
      payload.volumeSlug = deleteVolumeSlug;
      payload.chapterSlug = deleteChapterSlug;
      payload.confirmTitle = deleteConfirmation;
    }
    if (mode === "visibility") {
      payload.action = "set-content-visibility";
      payload.targets = JSON.stringify(visibilitySelections.map(key => {
        const [kind, projectSlug, volumeSlug, chapterSlug] = key.split("|");
        return { kind, projectSlug, volumeSlug, chapterSlug };
      }));
      payload.disabled = form.get("visibilityAction") === "hide" ? "true" : "false";
    }
    if (mode === "chapter" && !docxFiles.length) {
      const fallbackTitle = chapterTitle.trim() || detectChapterTitle(markdown, fileName) || "Untitled Chapter";
      payload.title = fallbackTitle.slice(0, 240);
      payload.slug = chapterSlug.trim() || generateChapterSlug(fallbackTitle) || `chapter-${Date.now()}`;
      payload.fileName = fileName;
      payload.replaceExisting = replaceExisting ? "true" : "false";
    }
    try {
      if (mode === "chapter" && docxFiles.length) {
        const outcomes: UploadOutcome[] = []; const failedFiles: DocxFile[] = []; let succeeded = 0;
        for (let index=0; index<docxFiles.length; index++) {
          const file=docxFiles[index]; setUploadProgress(`Uploading ${index+1}/${docxFiles.length}: ${file.name}`);
          // One failing file (network drop, timeout) is recorded and the batch carries on with the next file.
          let docxBase64: string;
          try { docxBase64 = await fileToBase64(file.file); }
          catch { failedFiles.push(file); outcomes.push({fileName:file.name,success:false,detail:"This file could not be read from the device. Choose it again and retry."}); continue; }
          try {
            const response=await fetch("/api/upload",{method:"POST",headers:{"Content-Type":"application/json","x-upload-secret":secret},body:JSON.stringify({...payload,action:"upload-docx-smart",docxBase64,docxFileName:file.name,createMissingVolumes,replaceExisting})});
            const result=await readJson(response);
            if(response.ok){succeeded++;outcomes.push({fileName:file.name,success:true,detail:result.message||"Uploaded and published."});}
            else { failedFiles.push(file); outcomes.push({fileName:file.name,success:false,detail:result.error||"Upload failed."}); }
          } catch {
            failedFiles.push(file); outcomes.push({fileName:file.name,success:false,detail:"Network error — check the connection and upload this file again."});
          }
        }
        setUploadResult({succeeded,total:docxFiles.length,outcomes});
        setDocxFiles(failedFiles);setChapterSlug("");setChapterSlugEdited(false);formElement.reset();
      } else if (mode === "delete") {
        const selectedTargets = deleteSelections.map(key => {
          const [kind, projectSlug, volumeSlug, chapterSlug] = key.split("|");
          const project = projects.find(item => item.slug === projectSlug);
          const volume = project?.volumes.find(item => item.slug === volumeSlug);
          const chapter = volume?.chapters?.find(item => item.slug === chapterSlug);
          const title = kind === "project" ? project?.title : kind === "volume" ? volume?.title : chapter?.title;
          if (!title) throw new Error("A selected item is no longer available. Refresh the page and try again.");
          return { kind, projectSlug, volumeSlug, chapterSlug, confirmTitle: title };
        });
        const response = await fetch("/api/content", {
          method: "DELETE",
          headers: { "Content-Type": "application/json", "x-upload-secret": secret },
          body: JSON.stringify({ targets: selectedTargets })
        });
        const result = await readJson(response);
        if (!response.ok) throw new Error(result.error || "Bulk deletion failed.");
        setMessage(result.message || `Successfully deleted ${result.deletedCount ?? selectedTargets.length} item(s) from MongoDB.`);
        setDeleteSelections([]);
        setDeleteConfirmation("");
        await refreshProjects();
      } else if (mode === "visibility") {
        const response = await fetch("/api/content/visibility", { method: "PATCH", headers: { "Content-Type": "application/json", "x-upload-secret": secret }, body: JSON.stringify(payload) });
        const result = await readJson(response);
        if (!response.ok) throw new Error(result.error || "Could not update visibility.");
        setMessage(result.message || "Visibility updated.");
        setVisibilitySelections([]);
        await refreshProjects();
      } else {
        if(mode==="chapter")payload.markdown=markdown;
        const projectPath = `/api/projects/${encodeURIComponent(selectedProjectSlug)}`;
        const endpoint = mode === "settings" ? `${projectPath}/settings` : mode === "volume" ? `${projectPath}/volumes` : mode === "project" ? "/api/projects" : "/api/upload";
        const response=await fetch(endpoint,{method:mode==="settings"?"PATCH":"POST",headers:{"Content-Type":"application/json","x-upload-secret":secret},body:JSON.stringify(payload)});
        const result=await readJson(response);if(!response.ok)throw new Error(result.error||"Upload failed.");
        setMessage(result.message||"Saved to MongoDB.");
        if(mode==="project"){setProjectSlug("");setProjectSlugEdited(false);await refreshProjects();}
        if(mode==="settings"){await refreshProjects();}
        if(mode==="volume"){setVolumeSlug("");setVolumeSlugEdited(false);}
        if(mode==="chapter"){setChapterSlug("");setChapterSlugEdited(false);setChapterTitle("");}
        formElement.reset();setMarkdown("");setFileName("");setFormResets(count=>count+1);
      }
    } catch(err){setError(err instanceof Error?err.message:"Upload failed.");}
    finally{setBusy(false);setUploadProgress("");}
  }

  async function loadFiles(fileList?: FileList | null) {
    if(!fileList?.length)return;
    const incoming=Array.from(fileList);
    const invalid=incoming.find(file=>![".docx",".md",".txt",".html",".htm"].some(ext=>file.name.toLowerCase().endsWith(ext)));
    if(invalid){setError(`Unsupported file: ${invalid.name}. Choose .docx, .md, .txt, or .html.`);return;}
    const docx=incoming.filter(file=>file.name.toLowerCase().endsWith(".docx"));
    if(docx.length){
      if(incoming.length!==docx.length){setError("Select DOCX files together, or one Markdown/text file.");return;}
      if(docx.length+docxFiles.length>MAX_DOCX_FILES){setError(`You can queue up to ${MAX_DOCX_FILES} DOCX files per session.`);return;}
      const oversized=docx.find(file=>file.size>MAX_DOCX_SIZE);
      if(oversized){setError(`${oversized.name} exceeds the 2 MB per-file limit.`);return;}
      const encoded:DocxFile[]=docx.map(file=>({name:file.name,size:file.size,file,preview:{status:"reading"}}));
      // Read each file in the background and show what it contains (chapters, volumes, problems) before uploading.
      void (async()=>{ for(const item of encoded){ const preview=await previewDocx(item.file); setDocxFiles(current=>current.map(entry=>entry.file===item.file?{...entry,preview}:entry)); } })();
      // Upload in natural filename order ("Ch 2" before "Ch 10"): volumes created during upload are ordered by creation.
      setDocxFiles(current=>[...current,...encoded].sort((a,b)=>thaiDigits(a.name).localeCompare(thaiDigits(b.name),"th",{numeric:true,sensitivity:"base"})));setFileName("");setMarkdown("");
    }else{
      if(incoming.length!==1){setError("Choose one Markdown, text, or HTML file at a time.");return;}
      if(incoming[0].size>1_000_000){setError("Markdown, text, and HTML files must be smaller than 1 MB.");return;}
      const source = await incoming[0].text();
      const text = /\.html?$/i.test(incoming[0].name) ? htmlFileToMarkdown(source) : source;
      setMarkdown(text);setDocxFiles([]);setFileName(incoming[0].name);
      const detectedTitle = detectChapterTitle(text, incoming[0].name);
      setChapterTitle(detectedTitle);
      const detectedSlug = generateChapterSlug(detectedTitle);
      setChapterSlug(detectedSlug);setChapterSlugEdited(false);
    }
    setError("");setUploadResult(null);
  }

  function htmlFileToMarkdown(source: string) {
    const doc = new DOMParser().parseFromString(source, "text/html");
    const blocks = [...doc.body.querySelectorAll("h1,h2,h3,h4,p,blockquote,li,pre")];
    return blocks.map(node => {
      if (node.parentElement?.closest("li,blockquote,pre")) return "";
      const text = (node.textContent ?? "").replace(/\u00a0/g, " ").trim();
      if (!text) return "";
      if (/^h[1-6]$/i.test(node.tagName)) return `${"#".repeat(Number(node.tagName[1]))} ${text}`;
      if (node.tagName.toLowerCase() === "li") return `- ${text}`;
      if (node.tagName.toLowerCase() === "blockquote") return `> ${text}`;
      return text;
    }).filter(Boolean).join("\n\n") || (doc.body.textContent ?? "").trim();
  }

  const field = "mt-2 min-h-11 w-full border border-[var(--app-border)] bg-[var(--app-bg)] px-3 py-2.5 text-sm text-[var(--app-fg)] outline-none placeholder:text-[var(--app-muted)] focus:border-[var(--app-accent)]";
  const label = "block text-xs font-medium text-[var(--app-muted)]";

  return <main className="upload-page">
    <div className="upload-heading"><p className="section-eyebrow">{managementOnly ? "COLLECTION MANAGEMENT" : "PUBLISH TO YOUR LIBRARY"}</p><h1>{managementOnly ? "Manage your stories" : "Add to your library"}</h1><p>{managementOnly ? "Update story details and manage your projects, volumes, and chapters." : "Create projects, add volumes, and publish new chapters to your fiction library."} Story content is saved directly to MongoDB.</p></div>

    <section className="upload-panel mt-8 rounded-xl border bg-card p-5 shadow-sm sm:p-6">
      <label className={label} htmlFor="upload-secret">Upload key</label>
      <div className="relative mt-2"><Input id="upload-secret" type={showSecret ? "text" : "password"} autoComplete="off" value={secret} onChange={e=>updateUploadKey(e.target.value)} placeholder="Enter the upload key configured in Vercel" className={field.replace("mt-2 ", "") + " pr-11"}/><Button type="button" variant="ghost" size="icon" aria-label={showSecret ? "Hide upload key" : "Show upload key"} aria-pressed={showSecret} onClick={()=>setShowSecret(value=>!value)} className="absolute right-2 top-1/2 h-8 w-8 -translate-y-1/2 text-[var(--app-muted)] hover:text-[var(--app-fg)]">{showSecret ? <EyeOff size={16}/> : <Eye size={16}/>}</Button></div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2"><p className="text-xs leading-5 text-zinc-500">Kept in this browser tab for up to 24 hours. It clears when the tab is closed or the session expires.</p>{secret&&<Button type="button" variant="link" size="sm" onClick={clearUploadKey} className="h-auto p-0 text-xs text-accent">Clear upload key</Button>}</div>
    </section>

    <div className="upload-tabs mt-8 inline-flex w-full flex-wrap gap-1 rounded-lg border bg-muted/50 p-1 sm:w-auto" role="tablist" aria-label={managementOnly ? "Management tools" : "Upload type"}>
      {(managementOnly ? [{id:"settings" as const,title:"Edit story"},{id:"text" as const,title:"Edit text"},{id:"replace" as const,title:"Find & replace"},{id:"versions" as const,title:"Versions"},{id:"visibility" as const,title:"Hide / show"},{id:"order" as const,title:"Reorder"},{id:"delete" as const,title:"Delete"}] : [{id:"project" as const,title:"Project"},{id:"volume" as const,title:"Volume"},{id:"chapter" as const,title:"Chapter"}]).map(item=><Button key={item.id} type="button" variant="outline" role="tab" aria-selected={mode===item.id} onClick={()=>{setMode(item.id);setMessage("");setError("");setUploadResult(null);}} className={`h-10 min-w-32 justify-center border-0 px-4 text-sm ${mode===item.id?"bg-background text-foreground shadow-sm":"bg-transparent text-muted-foreground hover:bg-background/70 hover:text-foreground"}`}>{item.title}</Button>)}
    </div>

    <form key={mode} onSubmit={submit} className="upload-form mt-4 space-y-6 rounded-xl border bg-card p-5 shadow-sm sm:p-7">
      {mode === "project" && <>
        <div><label className={label}>Project title</label><Input name="title" required maxLength={180} className={field} placeholder="e.g. The World After Umbrella" onChange={e=>{setProjectTitleThai(HAS_THAI.test(e.target.value));if(!projectSlugEdited)setProjectSlug(generateSlug(e.target.value));}}/></div>
        <div><label className={label}>Project slug</label><Input name="slug" required pattern="[a-z0-9]+(?:-[a-z0-9]+)*" value={projectSlug} onChange={e=>{setProjectSlug(e.target.value);setProjectSlugEdited(true);}} className={field} placeholder="auto-generated-from-title"/><p className="mt-1 text-xs text-zinc-500">{projectTitleThai?THAI_SLUG_HINT:"Lowercase letters, numbers, and hyphens only."}</p></div>
        <div><label className={label}>Description</label><Textarea name="description" maxLength={2000} rows={3} className={field} placeholder="A short description of this project."/></div>
        <div><label className={label}>Universe / fandoms (optional)</label><TagInput key={formResets} name="universe" suggestions={universeSuggestions} className={field} placeholder="Pick one or type a new one, e.g. Resident Evil"/></div>
        <div><label className={label}>Project status</label><Select searchable name="status" defaultValue="To read" className={field}>{PROJECT_STATUSES.map(status=><option key={status} value={status}>{status}</option>)}</Select><p className="mt-1 text-xs text-[var(--app-muted)]">Choose the story’s current progress. You can change it later in Edit story.</p></div>
        <label className="flex items-start gap-3 rounded-lg border border-[var(--app-border)] p-4 text-sm text-[var(--app-fg)]"><Checkbox name="aiGenerated" className="mt-0.5"/><span>Mark this project as using AI-generated content<span className="mt-1 block text-xs text-[var(--app-muted)]">Shows an “AI-generated” remark on the project card and page.</span></span></label>
        <div className="space-y-3 rounded-lg border border-[var(--app-border)] p-4"><label className="flex items-start gap-3 text-sm text-[var(--app-fg)]"><Checkbox checked={creditOriginalWork} onChange={e=>{setCreditOriginalWork(e.target.checked);if(!e.target.checked){setOriginalWorkAuthor("");setOriginalWorkLink("");setOriginalWorkThroughChapter("");}}}/><span>Credit the original work’s author</span></label>{creditOriginalWork&&<><div><label className={label}>Original author name</label><Input name="originalWorkAuthor" required maxLength={180} value={originalWorkAuthor} onChange={e=>setOriginalWorkAuthor(e.target.value)} className={field} placeholder="Enter the original author’s name"/></div><div><label className={label}>Link to original work (optional)</label><Input name="originalWorkLink" type="url" maxLength={2048} value={originalWorkLink} onChange={e=>setOriginalWorkLink(e.target.value)} className={field} placeholder="https://…"/></div><div><label className={label}>Original work used through</label><Input name="originalWorkThroughChapter" maxLength={180} value={originalWorkThroughChapter} onChange={e=>setOriginalWorkThroughChapter(e.target.value)} className={field} placeholder="e.g. Chapter 12"/><p className="mt-1 text-xs text-[var(--app-muted)]">Optional. This appears with the attribution on the project page.</p></div></>}<p className="text-xs text-[var(--app-muted)]">This credit will appear on the project page.</p></div>
      </>}
      {mode === "volume" && <>
        <div><label className={label}>Project</label><Select searchable name="projectSlug" required className={field} value={selectedProjectSlug} onChange={e=>{setSelectedProjectSlug(e.target.value);setSelectedVolumeSlug("");}}><option value="">Choose a project</option>{publishProjects.map(p=><option key={p.slug} value={p.slug}>{p.title}</option>)}</Select><label className="mt-2 flex w-fit cursor-pointer items-center gap-2 text-xs text-[var(--app-muted)]"><Checkbox checked={hideCompleted} onChange={e=>setHideCompleted(e.target.checked)}/>Hide completed projects{hiddenCompletedCount>0&&<span>({hiddenCompletedCount} hidden)</span>}</label><p className="mt-1 text-xs text-zinc-500">Project list refreshes automatically after creation.</p></div>
        <div><label className={label}>Volume title</label><Input name="title" required maxLength={180} className={field} placeholder="e.g. Volume I — The Beginning" onChange={e=>{setVolumeTitleThai(HAS_THAI.test(e.target.value));if(!volumeSlugEdited)setVolumeSlug(generateVolumeSlug(e.target.value));}}/></div>
        <div><label className={label}>Volume slug</label><Input name="slug" required pattern="[a-z0-9]+(?:-[a-z0-9]+)*" value={volumeSlug} onChange={e=>{setVolumeSlug(e.target.value);setVolumeSlugEdited(true);}} className={field} placeholder="auto-generated-from-title"/>{volumeTitleThai&&<p className="mt-1 text-xs text-zinc-500">{THAI_SLUG_HINT}</p>}</div>
      </>}

      {mode === "settings" && <>
        <div><label className={label}>Project to edit</label><Select searchable name="projectSlug" required className={field} value={selectedProjectSlug} onChange={e=>selectProjectForEditing(projects.find(item=>item.slug===e.target.value))}><option value="">Choose a project</option>{projects.map(item=><option key={item.slug} value={item.slug}>{item.title}{item.disabled?" (Disabled)":""}</option>)}</Select></div>
        <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-panel)] p-4 space-y-4 sm:p-5">
          <div><p className="text-base font-semibold text-[var(--app-fg)]">Project details</p><p className="mt-1 text-xs text-[var(--app-muted)]">Title, description, fandoms and progress status.</p></div>
          <div><label className={label}>Project title</label><Input name="title" required maxLength={180} value={editTitle} onChange={e=>setEditTitle(e.target.value)} className={field} disabled={!selectedProjectSlug}/></div>
          <div><label className={label}>Description</label><Textarea name="description" maxLength={2000} rows={5} value={editDescription} onChange={e=>setEditDescription(e.target.value)} className={field} disabled={!selectedProjectSlug}/></div>
          <div><label className={label}>Universe / fandoms</label><TagInput name="universe" value={editUniverse.split(",").map(part=>part.trim()).filter(Boolean)} onChange={tags=>setEditUniverse(tags.join(", "))} suggestions={universeSuggestions} className={field} placeholder="Pick one or type a new one" disabled={!selectedProjectSlug}/></div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div><label className={label}>Language of this story</label><Select name="language" value={editLanguage} onChange={e=>setEditLanguage(e.target.value)} className={field} disabled={!selectedProjectSlug}><option value="">Not set</option><option value="en">English</option><option value="th">ไทย (Thai)</option></Select></div>
            <div><label className={label}>Same story in another language</label><Select searchable name="linkedSlug" value={editLinkedSlug} onChange={e=>setEditLinkedSlug(e.target.value)} className={field} disabled={!selectedProjectSlug}><option value="">Not linked</option>{projects.filter(item=>item.slug!==selectedProjectSlug).map(item=><option key={item.slug} value={item.slug}>{item.title}{item.language?` (${item.language==="th"?"ไทย":"English"})`:""}</option>)}</Select></div>
          </div>
          <p className="-mt-2 text-xs text-zinc-500">Linking works both ways. Readers get a button to switch to the other version, which opens where they left off in it. The two versions can have different chapters; nothing is matched chapter by chapter.</p>
          <div><label className={label}>Cover image</label>
            <input type="hidden" name="coverImage" value={editCoverImage}/>
            <div className="mt-2 flex items-center gap-4">
              <div className="cover-field-preview">{editCoverImage && editCoverImage !== "remove" ? <img src={editCoverImage} alt="New cover"/> : selectedProject?.coverVersion && editCoverImage !== "remove" ? <img src={`/api/covers/${selectedProject.slug}?v=${selectedProject.coverVersion}`} alt="Current cover"/> : <span>Generated cover</span>}</div>
              <div className="grid gap-2 text-xs text-zinc-500">
                <label className="inline-flex w-fit cursor-pointer items-center rounded-md border border-[var(--app-border)] px-3 py-2 text-sm text-[var(--app-fg)] hover:border-[var(--app-accent)]">Choose image<input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={!selectedProjectSlug} onChange={async e=>{const file=e.target.files?.[0];e.target.value="";if(!file)return;try{setEditCoverImage(await resizeCover(file));}catch{setError("Could not read that image.");}}}/></label>
                {(selectedProject?.coverVersion || (editCoverImage && editCoverImage !== "remove")) && editCoverImage !== "remove" && <button type="button" className="w-fit text-left text-[var(--app-accent)] underline" onClick={()=>setEditCoverImage(selectedProject?.coverVersion ? "remove" : "")}>Remove cover</button>}
                <span>{editCoverImage === "remove" ? "The generated cover will be used after saving." : editCoverImage ? "New cover — saved when you save the story." : "JPEG, PNG or WebP. Shrunk to 800 × 1200 before upload."}</span>
              </div>
            </div>
          </div>
          {/* Rarely needed, so folded away; fields inside a closed <details> are still submitted with the form. */}
          <details className="delete-tree-group">
            <summary className={label+" flex cursor-pointer select-none items-center gap-2"}><span>Character names (Thai)</span><span className="font-normal opacity-75">· {(()=>{const count=parseCharacterLines(editCharacterNames).length;return count?`${count} saved`:"optional";})()}</span><ChevronDown className="delete-tree-chevron h-3.5 w-3.5 shrink-0"/></summary>
            <div><Textarea name="characterNames" value={editCharacterNames} onChange={e=>setEditCharacterNames(e.target.value)} rows={3} className={field} placeholder={"ฮยอนโจ — นักสืบในโซล\nซอรยอง — แม่ของจงอิน\nจงอิน, ดาอิน"} disabled={!selectedProjectSlug}/><p className="mt-1 text-xs text-zinc-500">One per line, or several on one line separated by commas. Add a note after a dash (Name — who they are) and the name becomes tappable in chapters, showing the note. The reader never breaks a line in the middle of these names.</p></div>
          </details>
          <div><label className={label}>Status</label><Select searchable name="status" value={editStatus} onChange={e=>setEditStatus(e.target.value)} className={field} disabled={!selectedProjectSlug}>{Array.from(new Set([...PROJECT_STATUSES, ...(editStatus && !PROJECT_STATUSES.includes(editStatus as typeof PROJECT_STATUSES[number]) ? [editStatus] : [])])).map(status=><option key={status} value={status}>{status}</option>)}</Select><p className="mt-1 text-xs text-[var(--app-muted)]">Existing custom status values remain available.</p></div>
          <label className="flex items-start gap-3 rounded-lg border border-[var(--app-border)] p-4 text-sm text-[var(--app-fg)]"><Checkbox name="aiGenerated" checked={editAiGenerated} disabled={!selectedProjectSlug} onChange={e=>setEditAiGenerated(e.target.checked)} className="mt-0.5"/><span>Mark this project as using AI-generated content<span className="mt-1 block text-xs text-[var(--app-muted)]">Shows an “AI-generated” remark on the project card and page.</span></span></label>
          <div className="space-y-3 rounded-lg border border-[var(--app-border)] p-4"><label className="flex items-start gap-3 text-sm text-[var(--app-fg)]"><Checkbox name="creditOriginalWork" checked={editCreditOriginalWork} disabled={!selectedProjectSlug} onChange={e=>{setEditCreditOriginalWork(e.target.checked);if(!e.target.checked){setEditOriginalWorkAuthor("");setEditOriginalWorkLink("");setEditOriginalWorkThroughChapter("");}}}/><span>Credit the original work’s author</span></label>{editCreditOriginalWork&&<><div><label className={label}>Original author name</label><Input name="originalWorkAuthor" required maxLength={180} value={editOriginalWorkAuthor} onChange={e=>setEditOriginalWorkAuthor(e.target.value)} className={field} disabled={!selectedProjectSlug} placeholder="Enter the original author’s name"/></div><div><label className={label}>Link to original work (optional)</label><Input name="originalWorkLink" type="url" maxLength={2048} value={editOriginalWorkLink} onChange={e=>setEditOriginalWorkLink(e.target.value)} className={field} disabled={!selectedProjectSlug} placeholder="https://…"/></div><div><label className={label}>Original work used through</label><Input name="originalWorkThroughChapter" maxLength={180} value={editOriginalWorkThroughChapter} onChange={e=>setEditOriginalWorkThroughChapter(e.target.value)} className={field} disabled={!selectedProjectSlug} placeholder="e.g. Chapter 12"/></div></>}<p className="text-xs text-[var(--app-muted)]">This credit, link and source boundary appear on the project page.</p></div>
        </div>
        <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-panel)] p-4 space-y-4 sm:p-5">
          <div><p className="text-base font-semibold text-[var(--app-fg)]">Volume details <span className="font-normal text-[var(--app-muted)]">(optional)</span></p><p className="mt-1 text-xs text-[var(--app-muted)]">Rename a volume or update its description.</p></div>
          <div><label className={label}>Volume to edit</label><Select searchable name="volumeSlug" className={field} value={selectedVolumeSlug} onChange={e=>{const slug=e.target.value;const volume=volumes.find(item=>item.slug===slug);setSelectedVolumeSlug(slug);setEditVolumeTitle(volume?.title??"");setEditVolumeDescription(volume?.description??"");}} disabled={!selectedProjectSlug}><option value="">Do not edit a volume</option>{volumes.map(volume=><option key={volume.slug} value={volume.slug}>{volume.title}</option>)}</Select></div>
          {selectedVolumeSlug && <>
            <div><label className={label}>Volume name / title</label><Input name="volumeTitle" required maxLength={180} value={editVolumeTitle} onChange={e=>setEditVolumeTitle(e.target.value)} className={field}/></div>
            <div><label className={label}>Volume description</label><Textarea name="volumeDescription" maxLength={2000} rows={3} value={editVolumeDescription} onChange={e=>setEditVolumeDescription(e.target.value)} className={field} placeholder="Optional description for this volume."/></div>
            <p className="text-xs text-zinc-500">The volume slug is kept unchanged so existing chapter links continue working.</p>
          </>}
        </div>
        <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-panel)] p-4 space-y-4 sm:p-5">
          <div><p className="text-base font-semibold text-[var(--app-fg)]">Chapter title <span className="font-normal text-[var(--app-muted)]">(optional)</span></p><p className="mt-1 text-xs text-[var(--app-muted)]">Rename one chapter without changing its URL.</p></div>
          <div><label className={label}>Volume</label><Select searchable name="chapterVolumeSlug" className={field} value={editChapterVolumeSlug} onChange={e=>{setEditChapterVolumeSlug(e.target.value);setEditChapterSlug("");setEditChapterTitle("");}} disabled={!selectedProjectSlug}><option value="">Choose a volume</option>{volumes.map(volume=><option key={volume.slug} value={volume.slug}>{volume.title}</option>)}</Select></div>
          {editChapterVolumeSlug && <>
            <div><label className={label}>Chapter to rename</label><Select searchable name="chapterSlug" required className={field} value={editChapterSlug} onChange={e=>{const slug=e.target.value;const chapter=volumes.find(volume=>volume.slug===editChapterVolumeSlug)?.chapters?.find(item=>item.slug===slug);setEditChapterSlug(slug);setEditChapterTitle(chapter?.title??"");}}><option value="">Choose a chapter</option>{(volumes.find(volume=>volume.slug===editChapterVolumeSlug)?.chapters??[]).map(chapter=><option key={chapter.slug} value={chapter.slug}>{chapter.title}</option>)}</Select></div>
            <div><label className={label}>Chapter title</label><Input name="chapterTitle" required maxLength={240} value={editChapterTitle} onChange={e=>setEditChapterTitle(e.target.value)} className={field} disabled={!editChapterSlug}/><p className="mt-1 text-xs text-zinc-500">The chapter URL stays the same when you rename it.</p></div>
          </>}
        </div>
      </>}
      {mode === "visibility" && <>
        <div className="flex items-start gap-3 rounded-xl border border-[var(--app-border)] bg-[var(--app-panel)] p-4"><div className="rounded-md bg-primary/10 p-2 text-primary"><Eye size={17}/></div><div><p className="text-sm font-semibold text-[var(--app-fg)]">Hide or show content</p><p className="mt-1 text-xs leading-5 text-[var(--app-muted)]">Hidden projects, volumes and chapters disappear from the public library and reading pages. They remain in MongoDB and can be shown again here.</p></div></div>
        <TreeSearch query={visibilityQuery} onQueryChange={setVisibilityQuery} matches={visibilityTree.matches} className={field} placeholder="Search projects" noun={["matching project", "matching projects"]}/>
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/30 p-4"><p className="text-sm font-medium">{visibilitySelections.length} selected</p><Button type="button" variant="outline" size="sm" onClick={()=>setVisibilitySelections([])} disabled={!visibilitySelections.length}>Clear selection</Button></div>
        <div className="max-h-[38rem] space-y-3 overflow-y-auto rounded-xl border bg-background p-3 sm:p-4">
          <SelectAllCheckbox noun={visibilityQuery.trim()?"matching projects":"projects"} keys={visibilityTree.projects.map(project=>`project|${project.slug}`)} selected={visibilitySelections} onChange={checked=>toggleVisibilityGroup(visibilityTree.projects.map(project=>`project|${project.slug}`),checked)} className="px-1"/>
          {visibilityTree.projects.map(project=>{
            const projectKey=`project|${project.slug}`;
            return <div key={project.slug} className="rounded-lg border p-3">
              <div className="flex items-center gap-3">
                <Checkbox checked={visibilitySelections.includes(projectKey)} aria-label={`Select project ${project.title}`} onChange={e=>setVisibilitySelections(current=>e.target.checked?[...new Set([...current,projectKey])]:current.filter(key=>key!==projectKey))}/>
                <details className="delete-tree-group min-w-0 flex-1" open={visibilityTree.open.has(project.slug)||undefined}>
                  <summary className="flex cursor-pointer items-center gap-2 text-sm font-medium text-[var(--app-fg)]"><span className="min-w-0 flex-1 truncate">{project.title}</span><span className={`rounded-full px-2 py-0.5 text-[10px] ${project.disabled?"bg-amber-500/15 text-amber-700":"bg-emerald-500/10 text-emerald-700"}`}>{project.disabled?"Disabled":"Visible"}</span><ChevronDown className="delete-tree-chevron h-4 w-4 shrink-0 text-muted-foreground"/></summary>
                  <div className="mt-3 space-y-2 border-l pl-3">
                  <SelectAllCheckbox noun="volumes" keys={project.volumes.map(volume=>`volume|${project.slug}|${volume.slug}`)} selected={visibilitySelections} onChange={checked=>toggleVisibilityGroup(project.volumes.map(volume=>`volume|${project.slug}|${volume.slug}`),checked)}/>
                  {project.volumes.map(volume=>{
                const volumeKey=`volume|${project.slug}|${volume.slug}`;
                return <div key={volume.slug} className="flex items-start gap-3">
                  <Checkbox checked={visibilitySelections.includes(volumeKey)} aria-label={`Select volume ${volume.title}`} onChange={e=>setVisibilitySelections(current=>e.target.checked?[...new Set([...current,volumeKey])]:current.filter(key=>key!==volumeKey))}/>
                  <details className="delete-tree-group min-w-0 flex-1" open={visibilityTree.open.has(project.slug+"|"+volume.slug)||undefined}>
                    <summary className="flex cursor-pointer items-center gap-2 py-0.5 text-sm text-[var(--app-fg)]"><span className="min-w-0 flex-1 truncate">{volume.title}</span><span className="text-[10px] text-[var(--app-muted)]">{volume.disabled?"Disabled":"Visible"}</span><ChevronDown className="delete-tree-chevron h-4 w-4 shrink-0 text-muted-foreground"/></summary>
                    <div className="ml-2 mt-1 space-y-1 border-l pl-3">
                    <SelectAllCheckbox noun="chapters" keys={(volume.chapters??[]).map(chapter=>`chapter|${project.slug}|${volume.slug}|${chapter.slug}`)} selected={visibilitySelections} onChange={checked=>toggleVisibilityGroup((volume.chapters??[]).map(chapter=>`chapter|${project.slug}|${volume.slug}|${chapter.slug}`),checked)}/>
                    {(volume.chapters??[]).map(chapter=>{
                    const chapterKey=`chapter|${project.slug}|${volume.slug}|${chapter.slug}`;
                    return <label key={chapter.slug} className="flex cursor-pointer items-center gap-3 rounded py-1 text-xs text-[var(--app-muted)] hover:bg-muted/50"><Checkbox checked={visibilitySelections.includes(chapterKey)} onChange={e=>setVisibilitySelections(current=>e.target.checked?[...new Set([...current,chapterKey])]:current.filter(key=>key!==chapterKey))}/><span className="min-w-0 flex-1 truncate">{chapter.title}</span><span className="text-[10px]">{chapter.disabled?"Disabled":"Visible"}</span></label>;
                  })}</div>
                  </details>
                </div>;
              })}</div>
                </details>
              </div>
            </div>;
          })}
          {!projects.length&&<p className="text-sm text-[var(--app-muted)]">No projects found.</p>}
          {projects.length>0&&!visibilityTree.projects.length&&<p className="text-sm text-[var(--app-muted)]">Nothing matches “{visibilityQuery.trim()}”.</p>}
        </div>
        <div className="grid gap-3 sm:grid-cols-2"><Button type="submit" name="visibilityAction" value="hide" disabled={busy||!secret||!visibilitySelections.length} variant="outline" className="h-11">Hide selected</Button><Button type="submit" name="visibilityAction" value="show" disabled={busy||!secret||!visibilitySelections.length} className="h-11">Show selected</Button></div>
      </>}
      {mode === "delete" && <>
        <div className="flex items-start gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4"><div className="mt-0.5 rounded-md bg-destructive/10 p-2 text-destructive"><AlertTriangle className="h-4 w-4"/></div><div className="space-y-1"><p className="text-sm font-semibold text-destructive">Permanent deletion</p><p className="text-sm leading-5 text-muted-foreground">Choose projects, volumes, or individual chapters. Selecting a parent automatically excludes its children. Deleted content is permanently removed from MongoDB.</p></div></div>
        <div className="flex flex-col gap-3 rounded-lg border bg-muted/30 p-4 sm:flex-row sm:items-center sm:justify-between"><div className="flex items-center gap-3"><div className="rounded-md bg-primary/10 p-2 text-primary"><Trash2 className="h-4 w-4"/></div><div><p className="text-sm font-semibold">{deleteSelections.length} item(s) selected</p><p className="text-xs text-muted-foreground">Select content below to prepare a bulk deletion.</p></div></div>
          <Button type="button" variant="outline" size="sm" onClick={() => { setDeleteSelections([]); setDeleteConfirmation(""); }} disabled={!deleteSelections.length} className="w-full sm:w-auto">Clear selection</Button>
        </div>
        <TreeSearch query={deleteQuery} onQueryChange={setDeleteQuery} matches={deleteTree.matches} className={field} placeholder="Search projects" noun={["matching project", "matching projects"]}/>
        <div className="max-h-[36rem] space-y-3 overflow-y-auto rounded-lg border bg-background p-3 sm:p-4">
          <SelectAllCheckbox noun={deleteQuery.trim() ? "matching projects" : "projects"} keys={deleteTree.projects.map(project => `project|${project.slug}`)} selected={deleteSelections} className="px-1"
            onChange={checked => { const keys = deleteTree.projects.map(project => `project|${project.slug}`); const slugs = deleteTree.projects.map(project => project.slug); setDeleteSelections(current => checked ? [...current.filter(key => !keys.includes(key) && !slugs.some(slug => key.startsWith(`volume|${slug}|`) || key.startsWith(`chapter|${slug}|`))), ...keys] : current.filter(key => !keys.includes(key))); }}/>
          {deleteTree.projects.map(project => {
            const projectKey = `project|${project.slug}`;
            const projectSelected = deleteSelections.includes(projectKey);
            return <div key={project.slug} className="rounded-lg border bg-card p-3 sm:p-4">
              <div className="flex items-start gap-3">
                <Checkbox checked={projectSelected} aria-label={`Select project ${project.title}`} onChange={e => setDeleteSelections(current => e.target.checked ? [...current.filter(key => key !== projectKey && !key.startsWith(`volume|${project.slug}|`) && !key.startsWith(`chapter|${project.slug}|`)), projectKey] : current.filter(key => key !== projectKey))}/>
                <FolderKanban className="mt-0.5 h-4 w-4 shrink-0 text-primary"/>
                <details className="delete-tree-group min-w-0 flex-1" open={deleteTree.open.has(project.slug) || undefined}>
                  <summary className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-foreground"><span className="min-w-0 flex-1 truncate">{project.title}</span><span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">Project</span><ChevronDown className="delete-tree-chevron h-4 w-4 shrink-0 text-muted-foreground"/></summary>
                  {!projectSelected && <div className="mt-3 space-y-2 border-l pl-3 sm:pl-4">
                    <SelectAllCheckbox noun="volumes" keys={project.volumes.map(volume => `volume|${project.slug}|${volume.slug}`)} selected={deleteSelections}
                      onChange={checked => { const volumeKeys = project.volumes.map(volume => `volume|${project.slug}|${volume.slug}`); setDeleteSelections(current => checked ? [...current.filter(key => !volumeKeys.includes(key) && !key.startsWith(`chapter|${project.slug}|`)), ...volumeKeys] : current.filter(key => !volumeKeys.includes(key))); }}/>
                    {project.volumes.map(volume => {
                    const volumeKey = `volume|${project.slug}|${volume.slug}`;
                    const volumeSelected = deleteSelections.includes(volumeKey);
                    return <div key={volume.slug} className="flex items-start gap-2">
                      <Checkbox checked={volumeSelected} aria-label={`Select volume ${volume.title}`} onChange={e => setDeleteSelections(current => e.target.checked ? [...current.filter(key => !(key.startsWith(`chapter|${project.slug}|${volume.slug}|`) || key === projectKey)), volumeKey] : current.filter(key => key !== volumeKey))}/>
                      <Layers3 className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"/>
                      <details className="delete-tree-group min-w-0 flex-1" open={deleteTree.open.has(project.slug + "|" + volume.slug) || undefined}>
                        <summary className="flex cursor-pointer items-center gap-2 text-sm text-foreground"><span className="min-w-0 flex-1 truncate">{volume.title}</span><span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">Volume</span><ChevronDown className="delete-tree-chevron h-4 w-4 shrink-0 text-muted-foreground"/></summary>
                        {!volumeSelected && <div className="mt-2 space-y-1 border-l pl-3">
                          <SelectAllCheckbox noun="chapters" keys={(volume.chapters ?? []).map(chapter => `chapter|${project.slug}|${volume.slug}|${chapter.slug}`)} selected={deleteSelections}
                            onChange={checked => { const chapterKeys = (volume.chapters ?? []).map(chapter => `chapter|${project.slug}|${volume.slug}|${chapter.slug}`); setDeleteSelections(current => checked ? [...new Set([...current, ...chapterKeys])] : current.filter(key => !chapterKeys.includes(key))); }}/>
                          {(volume.chapters ?? []).map(chapter => {
                          const chapterKey = `chapter|${project.slug}|${volume.slug}|${chapter.slug}`;
                          return <label key={chapter.slug} className="flex min-w-0 cursor-pointer items-center gap-2 rounded-md py-1.5 text-sm text-muted-foreground hover:bg-muted/60 hover:text-foreground">
                            <Checkbox checked={deleteSelections.includes(chapterKey)} onChange={e => setDeleteSelections(current => e.target.checked ? [...current, chapterKey] : current.filter(key => key !== chapterKey))}/>
                            <span className="min-w-0 truncate">{chapter.title}</span>
                          </label>;
                        })}</div>}
                      </details>
                    </div>;
                  })}</div>}
                </details>
              </div>
            </div>;
          })}
          {!projects.length && <p className="text-sm text-[var(--app-muted)]">No projects found.</p>}
          {projects.length > 0 && !deleteTree.projects.length && <p className="text-sm text-[var(--app-muted)]">Nothing matches “{deleteQuery.trim()}”.</p>}
        </div>
        {deleteSelections.length > 0 && <div>
          <label className="text-sm font-medium leading-none">Type DELETE to confirm removal of {deleteSelections.length} selected item(s).</label>
          <Input value={deleteConfirmation} onChange={e=>setDeleteConfirmation(e.target.value)} className="mt-2 h-11 bg-background" placeholder="Type DELETE" autoComplete="off"/>
        </div>}
      </>}
      {mode === "text" && <ChapterTextEditor projects={projects} secret={secret} jump={editorJump ?? undefined}/>}
      {/* Kept mounted while another tab is open, so its results are still there after editing a chapter by hand. */}
      {managementOnly && <div hidden={mode !== "replace"}><FindReplacePanel projects={projects} secret={secret}
        onOpenInEditor={target => { setEditorJump({ ...target, id: Date.now() }); setMode("text"); }}/></div>}
      {mode === "versions" && <VersionCleanupPanel projects={projects} secret={secret}/>}
      {mode === "order" && <>
        <div><label className={label}>Project</label><Select searchable required className={field} value={selectedProjectSlug} onChange={e=>{setSelectedProjectSlug(e.target.value);setSelectedVolumeSlug("");}}><option value="">Choose a project</option>{projects.map(project=><option key={project.slug} value={project.slug}>{project.title}</option>)}</Select></div>
        {selectedProjectSlug && <div className="rounded-lg border p-3">
          <p className="text-sm font-medium text-[var(--app-fg)]">Volume order</p>
          <p className="mb-3 mt-1 text-xs leading-5 text-zinc-500">Drag the handle, or use the arrows, to move volumes. This sequence controls the story contents and how reading continues from one volume to the next.</p>
          <SortableList className="space-y-2" items={volumes} getKey={volume=>volume.slug} disabled={busy||!secret} onReorder={order=>moveItem("volume",{order})}
            renderItem={(volume,{index,handleProps})=><div className="sortable-row flex items-center gap-2 rounded-md border bg-background px-2 py-2">
              <span {...handleProps} className="sortable-handle" title="Drag to reorder"><GripVertical size={16}/></span>
              <Layers3 className="h-4 w-4 shrink-0 text-muted-foreground"/><span className="min-w-0 flex-1 truncate text-sm">{volume.title}{volume.disabled&&<span className="ml-2 text-[10px] text-[var(--app-muted)]">(Hidden)</span>}</span>
              <span className="shrink-0 text-xs text-muted-foreground">{volume.chapters?.length ?? 0} ch.</span>
              <Button type="button" variant="outline" size="sm" aria-label={`Move ${volume.title} up`} disabled={busy||!secret||index===0} onClick={()=>moveVolume(volume.slug,-1)} className="h-8 w-8 p-0"><ArrowUp size={14}/></Button>
              <Button type="button" variant="outline" size="sm" aria-label={`Move ${volume.title} down`} disabled={busy||!secret||index===volumes.length-1} onClick={()=>moveVolume(volume.slug,1)} className="h-8 w-8 p-0"><ArrowDown size={14}/></Button>
            </div>}/>
          {!volumes.length && <p className="text-sm text-muted-foreground">No volumes in this project yet.</p>}
        </div>}
        <div><label className={label}>Volume (to reorder its chapters)</label><Select searchable className={field} value={selectedVolumeSlug} onChange={e=>setSelectedVolumeSlug(e.target.value)} disabled={!selectedProjectSlug}><option value="">Choose a volume</option>{volumes.map(volume=><option key={volume.slug} value={volume.slug}>{volume.title}</option>)}</Select></div>
        {selectedVolumeSlug && (()=>{
          const chapters = volumes.find(volume=>volume.slug===selectedVolumeSlug)?.chapters ?? [];
          const selectedForMove = moveSelections.filter(slug=>chapters.some(chapter=>chapter.slug===slug));
          const otherVolumes = volumes.filter(volume=>volume.slug!==selectedVolumeSlug);
          const allSelected = chapters.length>0 && selectedForMove.length===chapters.length;
          const targetChapters = otherVolumes.find(volume=>volume.slug===moveTargetVolumeSlug)?.chapters ?? [];
          const movingChapters = chapters.filter(chapter=>selectedForMove.includes(chapter.slug));
          // Preview of the target volume: its own chapters (fixed) and each selected chapter as its own draggable row.
          type PreviewItem = { key: string; slug: string; title: string; disabled?: boolean; moving: boolean };
          const previewByKey = new Map<string, PreviewItem>([
            ...targetChapters.map(chapter=>["t:"+chapter.slug, { key: "t:"+chapter.slug, slug: chapter.slug, title: chapter.title, disabled: chapter.disabled, moving: false }] as const),
            ...movingChapters.map(chapter=>["m:"+chapter.slug, { key: "m:"+chapter.slug, slug: chapter.slug, title: chapter.title, disabled: chapter.disabled, moving: true }] as const)
          ]);
          // Keep the saved arrangement for rows that still exist; newly selected chapters join at the end.
          const arranged = (movePlacement ?? []).filter(key=>previewByKey.has(key));
          const preview = [...arranged, ...[...previewByKey.keys()].filter(key=>!arranged.includes(key))].map(key=>previewByKey.get(key)!);
          const ownKeys = preview.filter(item=>!item.moving).map(item=>item.key);
          const movingKeys = preview.filter(item=>item.moving).map(item=>item.key);
          const allAtTop = preview.slice(0, movingKeys.length).every(item=>item.moving);
          const allAtBottom = preview.slice(preview.length - movingKeys.length).every(item=>item.moving);
          return <><div className="rounded-lg border p-3">
            <p className="mb-3 text-xs leading-5 text-zinc-500">Drag the handle, or use the arrows, to move chapters. This sequence is saved to MongoDB and controls the contents list and previous/next reader links.</p>
            <SortableList className="space-y-2" items={chapters} getKey={chapter=>chapter.slug} disabled={busy||!secret} onReorder={order=>moveItem("chapter",{volumeSlug:selectedVolumeSlug,order})}
              renderItem={(chapter,{index,handleProps})=><div className="sortable-row flex items-center gap-2 rounded-md border bg-background px-2 py-2">
                <span {...handleProps} className="sortable-handle" title="Drag to reorder"><GripVertical size={16}/></span>
                <Checkbox checked={moveSelections.includes(chapter.slug)} aria-label={`Select ${chapter.title} to move to another volume`} onChange={e=>setMoveSelections(current=>e.target.checked?[...new Set([...current,chapter.slug])]:current.filter(slug=>slug!==chapter.slug))}/>
                <span className="w-7 shrink-0 text-xs text-muted-foreground">{String(index+1).padStart(2,"0")}</span><span className="min-w-0 flex-1 truncate text-sm">{chapter.title}{chapter.disabled&&<span className="ml-2 text-[10px] text-[var(--app-muted)]">(Hidden)</span>}</span>
                <Button type="button" variant="outline" size="sm" aria-label={`Move ${chapter.title} up`} disabled={busy||!secret||index===0} onClick={()=>moveChapter(selectedVolumeSlug,chapter.slug,-1)} className="h-8 w-8 p-0"><ArrowUp size={14}/></Button>
                <Button type="button" variant="outline" size="sm" aria-label={`Move ${chapter.title} down`} disabled={busy||!secret||index===chapters.length-1} onClick={()=>moveChapter(selectedVolumeSlug,chapter.slug,1)} className="h-8 w-8 p-0"><ArrowDown size={14}/></Button>
              </div>}/>
            {!chapters.length && <p className="text-sm text-muted-foreground">No chapters in this volume yet.</p>}
          </div>
          {chapters.length>0 && <div className="space-y-3 rounded-lg border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div><p className="text-sm font-medium text-[var(--app-fg)]">Move chapters to another volume</p><p className="mt-1 text-xs leading-5 text-zinc-500">Tick chapters above, choose a volume, then move. Chapter URLs change to the new volume; reading progress and bookmarks move with them.</p></div>
              <Button type="button" variant="outline" size="sm" onClick={()=>setMoveSelections(allSelected?[]:chapters.map(chapter=>chapter.slug))}>{allSelected?"Clear selection":"Select all"}</Button>
            </div>
            <div>
              <div><label className={label}>Move to volume</label><Select searchable className={field} value={moveTargetVolumeSlug} onChange={e=>setMoveTargetVolumeSlug(e.target.value)} disabled={!otherVolumes.length}><option value="">{otherVolumes.length?"Choose a volume":"No other volumes in this project"}</option>{otherVolumes.map(volume=><option key={volume.slug} value={volume.slug}>{volume.title}{volume.disabled?" (Hidden)":""}</option>)}</Select></div>
            </div>
            {moveTargetVolumeSlug && selectedForMove.length>0 && <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs leading-5 text-zinc-500">Drag each highlighted chapter to where it should go.</p>
                <div className="flex gap-1.5">
                  <Button type="button" variant="outline" size="sm" disabled={allAtTop} onClick={()=>setMovePlacement([...movingKeys, ...ownKeys])}><ArrowUp size={14}/> All to top</Button>
                  <Button type="button" variant="outline" size="sm" disabled={allAtBottom} onClick={()=>setMovePlacement([...ownKeys, ...movingKeys])}><ArrowDown size={14}/> All to bottom</Button>
                </div>
              </div>
              <SortableList className="space-y-1.5 rounded-md border bg-muted/20 p-2" items={preview} getKey={item=>item.key} disabled={busy}
                onReorder={keys=>{ setMovePlacement(keys); return Promise.resolve(true); }}
                renderItem={(item,{handleProps})=>item.moving
                  ? <div className="sortable-row move-block flex items-center gap-2 rounded-md border px-2 py-1.5">
                      <span {...handleProps} className="sortable-handle" title="Drag to place this chapter"><GripVertical size={16}/></span>
                      <span className="min-w-0 flex-1 truncate text-sm font-medium">{item.title}{item.disabled&&<span className="ml-2 text-[10px] font-normal text-[var(--app-muted)]">(Hidden)</span>}</span>
                      <span className="shrink-0 rounded-full bg-[var(--app-accent)] px-2 py-0.5 text-[10px] font-medium text-white">Moving</span>
                    </div>
                  : <div className="flex items-center gap-2 rounded-md border bg-background px-3 py-1.5 text-sm text-[var(--app-muted)]"><span className="min-w-0 flex-1 truncate">{item.title}{item.disabled&&<span className="ml-2 text-[10px]">(Hidden)</span>}</span></div>}/>
              {!targetChapters.length && <p className="text-xs text-zinc-500">This volume is empty; the chapters will be its first.</p>}
            </div>}
            <Button type="button" onClick={()=>moveChaptersToVolume(preview.map(item=>item.slug))} disabled={busy||!secret||!selectedForMove.length||!moveTargetVolumeSlug} className="h-11 w-full text-sm font-semibold">{busy?"Moving…":selectedForMove.length?`Move ${selectedForMove.length} ${selectedForMove.length===1?"chapter":"chapters"}${moveTargetVolumeSlug?` to “${otherVolumes.find(volume=>volume.slug===moveTargetVolumeSlug)?.title ?? ""}”`:""}`:"Select chapters to move"}</Button>
          </div>}
          </>;
        })()}
      </>}
      {mode === "chapter" && <>
        <p className="rounded-lg border border-[var(--app-border)] bg-muted/30 px-4 py-3 text-xs leading-5 text-[var(--app-muted)]">After upload, chapters with a “Chapter N” title or “chapter-N” slug are sorted numerically. This automatic sort replaces the volume’s current manual order; unnumbered chapters follow numbered ones.</p>
        <div><label className={label}>Project</label><Select searchable name="projectSlug" required className={field} value={selectedProjectSlug} onChange={e=>{setSelectedProjectSlug(e.target.value);setSelectedVolumeSlug("");}}><option value="">Choose a project</option>{publishProjects.map(p=><option key={p.slug} value={p.slug}>{p.title}</option>)}</Select><label className="mt-2 flex w-fit cursor-pointer items-center gap-2 text-xs text-[var(--app-muted)]"><Checkbox checked={hideCompleted} onChange={e=>setHideCompleted(e.target.checked)}/>Hide completed projects{hiddenCompletedCount>0&&<span>({hiddenCompletedCount} hidden)</span>}</label></div>
        <div><label className={label}>Volume</label><Select searchable name="volumeSlug" className={field} value={selectedVolumeSlug} onChange={e=>setSelectedVolumeSlug(e.target.value)} disabled={!selectedProjectSlug}><option value="">Choose a fallback volume (optional if detected)</option>{volumes.map(v=><option key={v.slug} value={v.slug}>{v.title}</option>)}</Select><p className="mt-1 text-xs text-zinc-500">Optional when the DOCX filename or VOLUME heading identifies an existing volume. Otherwise, chapters use this fallback.</p>{selectedProjectSlug && volumes.length===0 && <p className="mt-1 text-xs text-zinc-500">This project has no volumes yet. Add a volume first, or upload a DOCX with a detected volume and allow missing-volume creation.</p>}</div>
        {!docxFiles.length && <>
        <div><label className={label}>Chapter title</label><Input name="title" maxLength={240} value={chapterTitle} className={field} placeholder="Chapter 1 — A New Beginning" onChange={e=>{setChapterTitle(e.target.value);if(!chapterSlugEdited)setChapterSlug(generateChapterSlug(e.target.value));}}/><p className="mt-1 text-xs text-zinc-500">Detected from the uploaded Markdown/text heading or filename. You can edit it.</p></div>
        <div><label className={label}>Chapter slug</label><Input name="slug" pattern="[a-z0-9]+(?:-[a-z0-9]+)*" value={chapterSlug} onChange={e=>{setChapterSlug(e.target.value);setChapterSlugEdited(true);}} className={field} placeholder="auto-generated-from-title"/><p className="mt-1 text-xs text-zinc-500">Generated from the detected chapter number/title. You can type a custom slug.</p></div>
        </>}
        <div><label className={label}>Chapter file</label>
          <ChapterFilePicker docxFiles={docxFiles.map(file=>({...file,view:docxPreviewView(file.preview,file.name,selectedProject,selectedVolumeSlug,createMissingVolumes,replaceExisting)}))} maxFiles={MAX_DOCX_FILES} textFileName={fileName} busy={busy} uploadProgress={uploadProgress} createMissingVolumes={createMissingVolumes}
            replaceExisting={replaceExisting} onReplaceExistingChange={setReplaceExisting}
            onFiles={loadFiles}
            onRemoveDocx={index=>setDocxFiles(current=>current.filter((_,i)=>i!==index))}
            onClearDocx={()=>setDocxFiles([])}
            onClearTextFile={()=>{setFileName("");setMarkdown("");setChapterTitle("");setChapterSlug("");setChapterSlugEdited(false);}}
            onCreateMissingVolumesChange={setCreateMissingVolumes}/>
        </div>
        <details className="delete-tree-group" open={markdownOpen} onToggle={e=>setMarkdownOpen(e.currentTarget.open)}>
          <summary className={label+" flex cursor-pointer select-none items-center gap-2"}><span>Or paste chapter Markdown</span>{!markdownOpen&&markdown.trim()&&<span className="text-[10px] font-normal">({markdown.trim().split(/\s+/).filter(Boolean).length.toLocaleString()} words)</span>}<ChevronDown className="delete-tree-chevron ml-auto h-4 w-4 shrink-0"/></summary>
          <Textarea value={markdown} onChange={e=>{setMarkdown(e.target.value);setDocxFiles([]);}} rows={12} className={field+" font-mono text-sm leading-6"} placeholder="# Chapter title&#10;&#10;Your chapter text..."/><p className="mt-1 text-xs text-zinc-500">{markdown.trim()?markdown.trim().split(/\s+/).filter(Boolean).length.toLocaleString()+" words": "Markdown is saved as a published chapter."}</p>
        </details>
        {/* Pasted Markdown has no file card, so the Replace option (shown with loaded files) is offered here too. */}
        {!fileName&&!docxFiles.length&&markdown.trim()&&<label className="file-queue-option"><Checkbox checked={replaceExisting} onChange={event=>setReplaceExisting(event.target.checked)} className="mt-0.5"/><span>Replace the chapter if it already exists. It gets the new title and text but keeps its link, position, reading progress and bookmarks. Off: an existing chapter stops the upload.</span></label>}
      </>}
      {error&&<p role="alert" className="border border-red-500/30 bg-red-500/5 p-3 text-sm text-red-500">{error}</p>}
      {uploadResult&&<details key={uploadResult.outcomes.map(item=>item.fileName).join("|")} open={uploadResult.succeeded!==uploadResult.total} role="status" aria-live="polite" className="delete-tree-group overflow-hidden rounded-xl border border-[var(--app-border)] bg-[var(--app-panel)] shadow-sm">
        <summary className="flex cursor-pointer items-start gap-3 bg-[var(--app-soft)] px-4 py-4 sm:px-5">
          <span className={`mt-0.5 rounded-full p-2 ${uploadResult.succeeded===uploadResult.total?"bg-emerald-500/10 text-[var(--app-accent)]":"bg-amber-500/10 text-amber-600"}`}>{uploadResult.succeeded===uploadResult.total?<CheckCircle2 size={20}/>:<UploadCloud size={20}/>}</span>
          <div className="min-w-0"><h2 className="font-medium text-[var(--app-fg)]">{uploadResult.succeeded===uploadResult.total?"Upload complete":"Upload finished"}</h2><p className="mt-1 text-xs text-[var(--app-muted)]">{uploadResult.succeeded} of {uploadResult.total} {uploadResult.total===1?"file":"files"} uploaded successfully · <span className="underline underline-offset-2">details</span></p></div>
          <ChevronDown className="delete-tree-chevron ml-auto mt-1 h-4 w-4 shrink-0 text-[var(--app-muted)]"/>
        </summary>
        <ul className="space-y-2 border-t border-[var(--app-border)] p-3 sm:p-4">{uploadResult.outcomes.map((outcome,index)=><li key={`${outcome.fileName}-${index}`} className="flex min-w-0 items-start gap-3 rounded-lg border border-[var(--app-border)] bg-[var(--app-bg)] p-3">
          {outcome.success?<CheckCircle2 size={17} className="mt-0.5 shrink-0 text-[var(--app-accent)]"/>:<XCircle size={17} className="mt-0.5 shrink-0 text-red-500"/>}
          <div className="min-w-0 flex-1"><p className="break-words text-sm font-medium text-[var(--app-fg)]">{outcome.fileName}</p><p className={`mt-1 break-words text-xs leading-5 ${outcome.success?"text-[var(--app-muted)]":"text-red-500"}`}>{outcome.detail}</p></div>
        </li>)}</ul>
      </details>}
      {message&&<div role="status" className="flex items-start gap-3 rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-4 text-sm text-[var(--app-accent)]"><CheckCircle2 size={18} className="mt-0.5 shrink-0"/><p>{message}</p></div>}
      {mode !== "order" && mode !== "visibility" && mode !== "text" && mode !== "replace" && mode !== "versions" && <div className={mode==="chapter"&&(docxFiles.length||markdown.trim())?"upload-submit-bar":undefined}><Button type="submit" disabled={busy||!secret||(mode==="chapter"&&!markdown.trim()&&!docxFiles.length)||(mode==="settings"&&!selectedProjectSlug)||(mode==="delete"&&(!deleteSelections.length||deleteConfirmation!=="DELETE"))} variant={mode==="delete"?"destructive":"default"} className="h-11 w-full text-sm font-semibold">{busy?"Saving…":mode==="project"?"Create project":mode==="volume"?"Add volume":mode==="settings"?"Save settings":mode==="delete"?"Delete selected permanently":docxFiles.length?`Upload and split ${docxFiles.length} DOCX ${docxFiles.length===1?"file":"files"}`:"Upload and publish chapter"}</Button></div>}
    </form>
    <p className="mt-5 text-xs leading-5 text-zinc-500">DOCX uploads allow up to {MAX_DOCX_FILES} files per batch, 2 MB each; each file is sent separately, in filename order. Project and chapter changes are saved in MongoDB and appear in the library immediately.</p>
  </main>;
}
