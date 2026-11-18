"use client";

import { Progress } from "@/components/ui/progress";
import { useReaderState } from "@/lib/reader-state-store";

export function ReadingProgress({ chapterKeys, label = "Reading progress" }: { chapterKeys: string[]; label?: string }) {
  const { progress: saved } = useReaderState();
  const progress = chapterKeys.length
    ? Math.round(chapterKeys.reduce((sum, key) => sum + Math.min(100, Math.max(0, saved[key]?.percent ?? 0)), 0) / chapterKeys.length)
    : 0;

  return <div className="mt-4 max-w-xs">
    <div className="mb-1.5 flex items-center justify-between text-[10px] text-[var(--app-muted)]"><span>{label}</span><span>{progress}%</span></div>
    <Progress value={progress} className="h-1"/>
  </div>;
}
