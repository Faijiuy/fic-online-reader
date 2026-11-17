"use client";

import { useEffect, useState } from "react";

export function ReadingProgress({ chapterKeys, label = "Reading progress" }: { chapterKeys: string[]; label?: string }) {
  const [progress, setProgress] = useState(0);
  const keyList = chapterKeys.join("|");

  useEffect(() => {
    const keys = keyList ? keyList.split("|") : [];
    if (!keys.length) { setProgress(0); return; }
    try {
      const values = keys.map(key => Math.min(100, Math.max(0, Number(localStorage.getItem("fic-reading-progress:" + key) || 0))));
      setProgress(Math.round(values.reduce((sum, value) => sum + value, 0) / keys.length));
    } catch { setProgress(0); }
  }, [keyList]);

  return <div className="mt-4 max-w-xs">
    <div className="mb-1.5 flex items-center justify-between text-[10px] text-[var(--app-muted)]"><span>{label}</span><span>{progress}%</span></div>
    <div className="h-1 w-full bg-[var(--app-soft)]"><div className="h-1 bg-[var(--app-accent)] transition-all" style={{ width: progress + "%" }}/></div>
  </div>;
}
