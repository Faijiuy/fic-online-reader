"use client";

import Link from "next/link";
import { Bookmark, BookmarkCheck, Check, ChevronDown } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useReaderState } from "@/lib/reader-state-store";

// Bookmarks are saved per chapter (key "project:volume:chapter"). These
// components roll them up to the chapter row, the volume and the project.

export type BookmarkableChapter = { key: string; href: string; title: string; volumeTitle: string };

export function ChapterBookmarkMarker({ chapterKey }: { chapterKey: string }) {
  const { progress } = useReaderState();
  if (!progress[chapterKey]?.bookmark) return null;
  return <span className="chapter-bookmark" title="Bookmarked" role="img" aria-label="Bookmarked"><BookmarkCheck size={15}/></span>;
}

/** ✓ for a chapter read to the end (95% or more). */
export function ChapterReadMarker({ chapterKey }: { chapterKey: string }) {
  const { progress } = useReaderState();
  const percent = Math.round(progress[chapterKey]?.percent ?? 0);
  if (percent >= 95) return <span className="chapter-read-mark" title="Read" role="img" aria-label="Read"><Check size={14}/></span>;
  // Started but not finished: how far in.
  if (percent > 0) return <span className="chapter-percent-mark" title={`${percent}% read`}>{percent}%</span>;
  return null;
}

export function VolumeBookmarkCount({ chapterKeys }: { chapterKeys: string[] }) {
  const { progress } = useReaderState();
  const count = chapterKeys.filter(key => progress[key]?.bookmark).length;
  if (!count) return null;
  return <Badge variant="outline" className="gap-1 font-normal" title={`${count} bookmarked ${count === 1 ? "chapter" : "chapters"} in this volume`}><Bookmark size={11} aria-hidden="true"/>{count} bookmarked</Badge>;
}

export function ProjectBookmarks({ chapters }: { chapters: BookmarkableChapter[] }) {
  const { progress } = useReaderState();
  const bookmarked = chapters.filter(chapter => progress[chapter.key]?.bookmark);
  if (!bookmarked.length) return null;
  return <details className="delete-tree-group mt-4 rounded-xl border border-[var(--app-border)] bg-[var(--app-panel)] text-sm text-[var(--app-muted)]">
    <summary className="flex cursor-pointer items-center gap-2 p-4 font-medium text-[var(--app-fg)]">
      <BookmarkCheck size={16} className="shrink-0 text-primary" aria-hidden="true"/>
      <span className="min-w-0 flex-1">Bookmarked chapters<span className="mt-0.5 block text-xs font-normal text-[var(--app-muted)]">{bookmarked.length} saved in this story</span></span>
      <ChevronDown className="delete-tree-chevron h-4 w-4 shrink-0 text-[var(--app-muted)]"/>
    </summary>
    <ul className="grid gap-1 border-t border-[var(--app-border)] px-2 pb-2 pt-2">
      {bookmarked.map(chapter => <li key={chapter.key}><Link href={chapter.href} className="flex min-w-0 flex-col rounded-lg px-2 py-2 hover:bg-[var(--app-soft)]"><span className="truncate font-medium text-[var(--app-fg)]">{chapter.title}</span><span className="truncate text-xs">{chapter.volumeTitle}</span></Link></li>)}
    </ul>
  </details>;
}
