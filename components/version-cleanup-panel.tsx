"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronDown, History, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Select } from "@/components/ui/select";
import { SelectAllCheckbox } from "@/components/select-all-checkbox";
import { confirmDialog } from "@/lib/dialog";
import { readJson } from "@/lib/read-json";
import { toast } from "@/lib/toast";

type Project = { slug: string; title: string };
type Version = { id: string; reason: string; wordCount: number; savedAt: string };
type VolumeVersions = { slug: string; title: string; chapters: { slug: string; title: string; versions: Version[] }[] };

const fieldClass = "mt-2 min-h-11 w-full border border-[var(--app-border)] bg-[var(--app-bg)] px-3 py-2.5 text-sm text-[var(--app-fg)]";
const labelClass = "block text-xs font-medium text-[var(--app-muted)]";

/**
 * Manage → Versions: every saved version (chapter history) of one story, grouped by volume and chapter, to delete many at
 * once. Deleted versions are removed from the database; the chapters' current text stays as it is.
 */
export function VersionCleanupPanel({ projects, secret }: { projects: Project[]; secret: string }) {
  const [projectSlug, setProjectSlug] = useState("");
  const [volumes, setVolumes] = useState<VolumeVersions[] | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const headers = useMemo(() => ({ "Content-Type": "application/json", "x-upload-secret": secret }), [secret]);
  const url = `/api/projects/${encodeURIComponent(projectSlug)}/versions`;

  const load = useCallback(async () => {
    if (!projectSlug || !secret) { setVolumes(null); return; }
    setBusy(true);
    try {
      const response = await fetch(url, { headers, cache: "no-store" });
      const data = await readJson(response);
      if (!response.ok) throw new Error(data.error || "Could not load the versions.");
      setVolumes(data.volumes ?? []);
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not load the versions."); setVolumes(null); }
    finally { setBusy(false); }
  }, [projectSlug, secret, url, headers]);
  useEffect(() => { setSelected([]); void load(); }, [load]);

  const all = useMemo(() => (volumes ?? []).flatMap(volume => volume.chapters.flatMap(chapter => chapter.versions.map(version => version.id))), [volumes]);
  // Every version except each chapter's newest one: a quick way to clear old history but keep one step back.
  const allButNewest = useMemo(() => (volumes ?? []).flatMap(volume => volume.chapters.flatMap(chapter => chapter.versions.slice(1).map(version => version.id))), [volumes]);
  const chapterCount = (volumes ?? []).reduce((sum, volume) => sum + volume.chapters.length, 0);
  const selectedSet = new Set(selected);
  const setMany = (ids: string[], on: boolean) => setSelected(current => on ? [...new Set([...current, ...ids])] : current.filter(id => !ids.includes(id)));

  async function deleteSelected() {
    if (!selected.length) return;
    const ok = await confirmDialog({ title: `Delete ${selected.length} ${selected.length === 1 ? "version" : "versions"}?`, message: "They are removed from the database for good and cannot be restored. The chapters' current text stays as it is.", confirmLabel: "Delete", danger: true });
    if (!ok) return;
    setBusy(true);
    try {
      const response = await fetch(url, { method: "DELETE", headers, body: JSON.stringify({ versionIds: selected }) });
      const data = await readJson(response);
      if (!response.ok) throw new Error(data.error || "Could not delete.");
      toast.success(data.message || "Deleted.");
      setSelected([]);
      await load();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not delete."); setBusy(false); }
  }

  return <div className="space-y-5">
    <div className="flex items-start gap-3 rounded-xl border border-[var(--app-border)] bg-[var(--app-panel)] p-4">
      <div className="rounded-md bg-primary/10 p-2 text-primary"><History size={17}/></div>
      <div><p className="text-sm font-semibold text-[var(--app-fg)]">Clean up version history</p><p className="mt-1 text-xs leading-5 text-[var(--app-muted)]">A version is saved every time a chapter is edited, replaced by an upload, changed by find &amp; replace or restored (up to 20 per chapter). Delete the ones you no longer need. The chapters’ current text is never changed.</p></div>
    </div>
    <div><label className={labelClass}>Project</label><Select searchable className={fieldClass} value={projectSlug} onChange={e => setProjectSlug(e.target.value)}><option value="">Choose a project</option>{projects.map(project => <option key={project.slug} value={project.slug}>{project.title}</option>)}</Select></div>
    {!secret && <p className="text-xs text-[var(--app-muted)]">Enter the upload key above to see versions.</p>}

    {volumes && (all.length === 0
      ? <p className="rounded-lg border border-dashed border-[var(--app-border)] p-4 text-center text-xs text-[var(--app-muted)]">This story has no saved versions.</p>
      : <>
        <div className="flex flex-wrap items-center gap-2">
          <p className="mr-auto text-xs text-[var(--app-muted)]">{all.length} {all.length === 1 ? "version" : "versions"} in {chapterCount} {chapterCount === 1 ? "chapter" : "chapters"}{selected.length ? ` · ${selected.length} selected` : ""}</p>
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setSelected(all)}>Select all</Button>
          <Button type="button" size="sm" variant="outline" disabled={busy || !allButNewest.length} onClick={() => setSelected(allButNewest)} title="Select every version except the newest of each chapter">Keep newest only</Button>
          <Button type="button" size="sm" variant="ghost" disabled={busy || !selected.length} onClick={() => setSelected([])}>Clear</Button>
          <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void load()} aria-label="Reload"><RefreshCw size={14}/></Button>
        </div>
        <div className="space-y-3">{volumes.map(volume => {
          const volumeIds = volume.chapters.flatMap(chapter => chapter.versions.map(version => version.id));
          return <details key={volume.slug} open className="delete-tree-group rounded-xl border border-[var(--app-border)] bg-[var(--app-panel)]">
            <summary className="flex cursor-pointer items-center gap-2 p-4 text-sm font-semibold text-[var(--app-fg)]"><span className="min-w-0 flex-1 truncate">{volume.title}</span><span className="text-xs font-normal text-[var(--app-muted)]">{volumeIds.length} {volumeIds.length === 1 ? "version" : "versions"}</span><ChevronDown className="delete-tree-chevron h-4 w-4 shrink-0"/></summary>
            <div className="space-y-2 px-4 pb-4">
              <SelectAllCheckbox keys={volumeIds} selected={selected} noun="versions in this volume" onChange={on => setMany(volumeIds, on)} disabled={busy}/>
              {volume.chapters.map(chapter => {
                const ids = chapter.versions.map(version => version.id);
                const count = ids.filter(id => selectedSet.has(id)).length;
                return <details key={chapter.slug} className="delete-tree-group rounded-lg border border-[var(--app-border)]">
                  <summary className="flex cursor-pointer items-center gap-3 p-3 text-xs">
                    <Checkbox checked={count === ids.length} ref={element => { if (element) element.indeterminate = count > 0 && count < ids.length; }} disabled={busy}
                      onClick={event => event.stopPropagation()} onChange={event => setMany(ids, event.target.checked)} aria-label={`Select all versions of ${chapter.title}`}/>
                    <span className="min-w-0 flex-1 truncate font-medium text-[var(--app-fg)]">{chapter.title}</span>
                    <span className="shrink-0 text-[var(--app-muted)]">{count ? `${count} of ${ids.length}` : `${ids.length} ${ids.length === 1 ? "version" : "versions"}`}</span>
                    <ChevronDown className="delete-tree-chevron h-4 w-4 shrink-0 text-[var(--app-muted)]"/>
                  </summary>
                  <ul className="grid gap-1 border-t border-[var(--app-border)] p-2">{chapter.versions.map((version, index) => <li key={version.id}>
                    <label className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 text-xs hover:bg-[var(--app-soft)]">
                      <Checkbox checked={selectedSet.has(version.id)} disabled={busy} onChange={event => setMany([version.id], event.target.checked)}/>
                      <span className="font-medium text-[var(--app-fg)]">{new Date(version.savedAt).toLocaleString()}</span>
                      <span className="text-[var(--app-muted)]">· {version.reason} · {version.wordCount.toLocaleString()} words</span>
                      {index === 0 && <span className="version-newest-pill">Newest</span>}
                    </label>
                  </li>)}</ul>
                </details>;
              })}
            </div>
          </details>;
        })}</div>
        <div className="sticky bottom-3 z-10 flex justify-end">
          <Button type="button" variant="destructive" className="bg-red-600 text-white shadow-lg hover:bg-red-700" disabled={busy || !selected.length} onClick={() => void deleteSelected()}><Trash2 size={15}/> Delete selected ({selected.length})</Button>
        </div>
      </>)}
  </div>;
}
