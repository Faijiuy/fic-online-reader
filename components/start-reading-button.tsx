"use client";

import Link from "next/link";
import { BookOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useReaderState } from "@/lib/reader-state-store";

// Same as ChapterReadMarker and the home page's Continue reading: a chapter read this far counts as finished.
const FINISHED_PERCENT = 95;

/**
 * The story page's main button: the chapter you read most recently in this story (or the one after it, once that one
 * is finished), or the first chapter if you have not started. `chapters` are the readable chapters in reading order.
 */
export function StartReadingButton({ chapters }: { chapters: { key: string; href: string }[] }) {
  const { progress } = useReaderState();
  let latest = -1, latestTime = -1;
  chapters.forEach((chapter, index) => {
    const saved = progress[chapter.key];
    if (!saved || !(saved.percent > 0)) return;
    // Older records have no time: the furthest chapter wins among those.
    const time = saved.updatedAt ?? 0;
    if (time >= latestTime) { latest = index; latestTime = time; }
  });
  if (!chapters.length) return null;
  let target = latest < 0 ? 0 : latest;
  if (latest >= 0 && progress[chapters[latest].key].percent >= FINISHED_PERCENT && latest + 1 < chapters.length) target = latest + 1;
  return <Button asChild size="lg"><Link href={chapters[target].href}><BookOpen size={16}/> {latest < 0 ? "Start reading" : "Continue reading"}</Link></Button>;
}
