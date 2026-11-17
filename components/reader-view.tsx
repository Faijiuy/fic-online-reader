"use client";

import { useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

const DEFAULT_SIZE = 18;
const STORAGE_KEY = "fiction-reader-font-size";

export default function ReaderView({ markdown }: { markdown: string }) {
  const [fontSize, setFontSize] = useState(DEFAULT_SIZE);

  useEffect(() => {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = Number(saved);
      if (Number.isFinite(parsed)) setFontSize(Math.min(24, Math.max(14, parsed)));
    }
  }, []);

  function updateSize(value: number) {
    const next = Math.min(24, Math.max(14, value));
    setFontSize(next);
    window.localStorage.setItem(STORAGE_KEY, String(next));
  }

  return <>
    <div className="mb-7 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-panel px-4 py-3">
      <span className="text-sm text-zinc-300">Reading text size</span>
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => updateSize(fontSize - 1)} aria-label="Decrease font size" className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 text-lg text-zinc-300 hover:border-accent hover:text-accent">A−</button>
        <input aria-label="Reading font size" type="range" min="14" max="24" step="1" value={fontSize} onChange={event => updateSize(Number(event.target.value))} className="w-28 accent-[#d6b887] sm:w-36"/>
        <button type="button" onClick={() => updateSize(fontSize + 1)} aria-label="Increase font size" className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 text-lg text-zinc-300 hover:border-accent hover:text-accent">A+</button>
        <span className="w-10 text-right text-xs tabular-nums text-zinc-500">{fontSize}px</span>
      </div>
    </div>
    <article className="reader-content" style={{ fontSize: `${fontSize}px` }}><ReactMarkdown remarkPlugins={[remarkGfm]}>{markdown}</ReactMarkdown></article>
  </>;
}
