"use client";

import { useRef, useState } from "react";
import { CheckCircle2, ChevronDown, FileCode2, FileText, FolderPlus, LoaderCircle, UploadCloud, X } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";

/** What a queued DOCX will become, worked out in the browser with the same parser the server uses. */
export type DocxPreviewView =
  | { state: "reading" }
  | { state: "error"; message: string }
  | { state: "ready"; summary: string; warning?: string; volumes: { title: string; note?: string; chapters: { title: string; words: number; status: "new" | "replace" | "blocked" }[] }[] };
type QueuedDocx = { name: string; size: number; view?: DocxPreviewView };

type Props = {
  docxFiles: QueuedDocx[];
  maxFiles: number;
  /** Name of the single Markdown / text / HTML file that was loaded, if any. */
  textFileName: string;
  busy: boolean;
  uploadProgress: string;
  createMissingVolumes: boolean;
  replaceExisting: boolean;
  onReplaceExistingChange: (value: boolean) => void;
  onFiles: (files: FileList | null) => void;
  onRemoveDocx: (index: number) => void;
  onClearDocx: () => void;
  onClearTextFile: () => void;
  onCreateMissingVolumesChange: (value: boolean) => void;
};

function formatSize(bytes: number) {
  return bytes >= 1_000_000 ? (bytes / 1_000_000).toFixed(2) + " MB" : Math.max(1, Math.round(bytes / 1000)) + " KB";
}

function kindOf(name: string): { label: string; icon: typeof FileText } {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  if (ext === "docx") return { label: "DOCX", icon: FileText };
  if (ext === "md") return { label: "Markdown", icon: FileCode2 };
  if (ext === "html" || ext === "htm") return { label: "HTML", icon: FileCode2 };
  return { label: "Text", icon: FileText };
}

const STATUS_LABEL = { new: "new", replace: "replaces existing", blocked: "already exists" } as const;

function PreviewDetails({ view }: { view?: DocxPreviewView }) {
  if (!view) return null;
  if (view.state === "reading") return <span className="file-card-preview is-muted">Reading chapters…</span>;
  if (view.state === "error") return <span className="file-card-preview is-error">Won’t upload: {view.message}</span>;
  return <details className="file-card-preview">
    <summary>{view.summary}{view.warning && <span className="is-error"> · {view.warning}</span>}</summary>
    {view.volumes.map((volume, index) => <div key={index} className="file-card-preview-volume">
      <p>{volume.title}{volume.note && <span> · {volume.note}</span>}</p>
      <ol>{volume.chapters.map((chapter, chapterIndex) => <li key={chapterIndex} data-status={chapter.status}><span>{chapter.title}</span><span>{chapter.words.toLocaleString()} words{chapter.status !== "new" && " · " + STATUS_LABEL[chapter.status]}</span></li>)}</ol>
    </div>)}
  </details>;
}

function FileCard({ name, detail, onRemove, disabled, view }: { name: string; detail: string; onRemove: () => void; disabled?: boolean; view?: DocxPreviewView }) {
  const { label, icon: Icon } = kindOf(name);
  return <li className="file-card">
    <span className="file-card-icon" aria-hidden="true"><Icon size={18}/></span>
    <span className="min-w-0 flex-1">
      <span className="file-card-name" title={name}>{name}</span>
      <span className="file-card-meta"><span className="file-card-kind">{label}</span>{detail}</span>
      <PreviewDetails view={view}/>
    </span>
    <button type="button" onClick={onRemove} disabled={disabled} className="file-card-remove" aria-label={`Remove ${name}`} title="Remove"><X size={15}/></button>
  </li>;
}

export function ChapterFilePicker({ docxFiles, maxFiles, textFileName, busy, uploadProgress, createMissingVolumes, replaceExisting, onReplaceExistingChange, onFiles, onRemoveDocx, onClearDocx, onClearTextFile, onCreateMissingVolumesChange }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [showAll, setShowAll] = useState(false);
  // Long queues show the first few files; the rest are one tap away.
  const COLLAPSED_COUNT = 5;
  const visibleDocx = showAll ? docxFiles : docxFiles.slice(0, COLLAPSED_COUNT);
  const hiddenCount = docxFiles.length - visibleDocx.length;
  const hasFiles = docxFiles.length > 0 || Boolean(textFileName);
  const totalSize = docxFiles.reduce((sum, file) => sum + file.size, 0);
  const resetInput = () => { if (inputRef.current) inputRef.current.value = ""; };

  return <div className="file-picker">
    <input ref={inputRef} id="chapter-files" type="file" multiple className="file-drop-input sr-only"
      accept=".docx,.md,.txt,.html,.htm,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/markdown,text/plain,text/html"
      onChange={event => onFiles(event.target.files)}/>
    <label htmlFor="chapter-files" className="file-drop" data-dragging={dragging} data-filled={hasFiles}
      onDragOver={event => { event.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={event => { event.preventDefault(); setDragging(false); onFiles(event.dataTransfer.files); }}>
      <span className="file-drop-badge" aria-hidden="true">{hasFiles ? <FolderPlus size={22}/> : <UploadCloud size={24}/>}</span>
      <span className="file-drop-title">{dragging ? "Drop to add your files" : hasFiles ? "Add more files" : "Drop your chapter files here"}</span>
      <span className="file-drop-sub">or <span className="file-drop-browse">browse from your device</span></span>
      <span className="file-drop-chips" aria-hidden="true">
        <span>.docx</span><span>.md</span><span>.txt</span><span>.html</span>
      </span>
    </label>
    <p className="file-picker-hint">Up to {maxFiles} DOCX files (2 MB each), or one Markdown, text or HTML file.</p>

    {hasFiles && <div className="file-queue">
      <div className="file-queue-head">
        <span className="inline-flex items-center gap-1.5"><CheckCircle2 size={14} className="text-[var(--app-accent)]"/>{docxFiles.length ? "Ready to upload" : "File loaded"}</span>
        {docxFiles.length > 0 && <span className="inline-flex items-center gap-2">{docxFiles.length}/{maxFiles} files · {formatSize(totalSize)}{docxFiles.length > 1 && <button type="button" className="file-queue-clear" disabled={busy} onClick={() => { onClearDocx(); setShowAll(false); resetInput(); }}>Clear all</button>}</span>}
      </div>
      <ul className="file-queue-list">
        {visibleDocx.map((file, index) => <FileCard key={file.name + index} name={file.name} detail={formatSize(file.size)} disabled={busy} view={file.view}
          onRemove={() => { onRemoveDocx(index); if (docxFiles.length === 1) resetInput(); }}/>)}
        {textFileName && <FileCard name={textFileName} detail="Chapter title and slug detected below" disabled={busy}
          onRemove={() => { onClearTextFile(); resetInput(); }}/>}
      </ul>
      {(hiddenCount > 0 || (showAll && docxFiles.length > COLLAPSED_COUNT)) && <button type="button" className="file-queue-more" onClick={() => setShowAll(value => !value)}>
        <ChevronDown size={14} className={showAll ? "rotate-180" : ""} aria-hidden="true"/>{showAll ? "Show fewer" : `Show all ${docxFiles.length} files (${hiddenCount} more)`}
      </button>}
      {hasFiles && <label className="file-queue-option"><Checkbox checked={replaceExisting} onChange={event => onReplaceExistingChange(event.target.checked)} className="mt-0.5"/><span>Replace chapters that already exist. They get the new title and text but keep their link, position, reading progress and bookmarks. Off: an existing chapter stops the upload.</span></label>}
      {docxFiles.length > 0 && <>
        <label className="file-queue-option"><Checkbox checked={createMissingVolumes} onChange={event => onCreateMissingVolumesChange(event.target.checked)} className="mt-0.5"/><span>Create a volume only if the detected volume does not already exist.</span></label>
        <details className="file-queue-help">
          <summary><ChevronDown size={14} className="file-queue-help-chevron" aria-hidden="true"/>How volumes are matched</summary>
          <p>Smart upload reuses an existing volume when its number matches the DOCX filename or a VOLUME heading (Roman numerals work too). A detected volume takes priority over the selected fallback. A new volume is only created when nothing matches and the option above is on. Files without a detected volume use the selected volume. Files upload one after another, and failed files stay queued so you can retry.</p>
        </details>
      </>}
    </div>}

    {uploadProgress && <p role="status" className="file-progress"><LoaderCircle size={14} className="animate-spin" aria-hidden="true"/>{uploadProgress}</p>}
  </div>;
}
