"use client";

import { useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

type Theme = "dark" | "sepia" | "light";
type Font = "Georgia" | "Arial" | "Palatino Linotype" | "system-ui";
type Width = "narrow" | "medium" | "wide";
type Preferences = { fontSize: number; lineHeight: number; font: Font; theme: Theme; width: Width };
const DEFAULTS: Preferences = { fontSize: 18, lineHeight: 1.9, font: "Georgia", theme: "dark", width: "medium" };
const STORAGE_KEY = "fiction-reader-preferences";

export default function ReaderView({ markdown }: { markdown: string }) {
  const [preferences, setPreferences] = useState<Preferences>(DEFAULTS);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const value = JSON.parse(saved) as Partial<Preferences>;
        setPreferences({
          fontSize: Math.min(26, Math.max(14, Number(value.fontSize) || DEFAULTS.fontSize)),
          lineHeight: [1.6, 1.8, 1.9, 2.05].includes(Number(value.lineHeight)) ? Number(value.lineHeight) : DEFAULTS.lineHeight,
          font: ["Georgia", "Arial", "Palatino Linotype", "system-ui"].includes(value.font || "") ? value.font as Font : DEFAULTS.font,
          theme: ["dark", "sepia", "light"].includes(value.theme || "") ? value.theme as Theme : DEFAULTS.theme,
          width: ["narrow", "medium", "wide"].includes(value.width || "") ? value.width as Width : DEFAULTS.width
        });
      }
    } catch { /* Use defaults if saved preferences are unavailable. */ }
    setReady(true);
  }, []);

  function update<K extends keyof Preferences>(key: K, value: Preferences[K]) {
    setPreferences(current => {
      const next = { ...current, [key]: value };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  }

  const selectClass = "min-h-10 rounded-lg border border-white/15 bg-[#111114] px-3 text-sm text-zinc-200 outline-none focus:border-accent";
  const width = preferences.width === "narrow" ? "42rem" : preferences.width === "wide" ? "68rem" : "54rem";

  return <>
    <section aria-label="Reading settings" className="mb-8 rounded-2xl border border-white/10 bg-panel p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-zinc-200">Reading settings</h2>
        <button type="button" onClick={() => { setPreferences(DEFAULTS); window.localStorage.setItem(STORAGE_KEY, JSON.stringify(DEFAULTS)); }} className="text-xs text-accent hover:underline">Reset to default</button>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <label className="flex flex-col gap-1.5 text-xs text-zinc-400">Font family
          <select className={selectClass} value={preferences.font} onChange={e=>update("font",e.target.value as Font)}>
            <option value="Georgia">Georgia</option><option value="Palatino Linotype">Palatino</option><option value="Arial">Arial</option><option value="system-ui">System</option>
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-xs text-zinc-400">Font size · {preferences.fontSize}px
          <input aria-label="Reading font size" type="range" min="14" max="26" step="1" value={preferences.fontSize} onChange={e=>update("fontSize",Number(e.target.value))} className="mt-3 w-full accent-[#d6b887]"/>
        </label>
        <label className="flex flex-col gap-1.5 text-xs text-zinc-400">Line spacing
          <select className={selectClass} value={preferences.lineHeight} onChange={e=>update("lineHeight",Number(e.target.value))}>
            <option value="1.6">Compact</option><option value="1.8">Comfortable</option><option value="1.9">Relaxed</option><option value="2.05">Wide</option>
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-xs text-zinc-400">Reading width
          <select className={selectClass} value={preferences.width} onChange={e=>update("width",e.target.value as Width)}>
            <option value="narrow">Narrow</option><option value="medium">Medium</option><option value="wide">Wide</option>
          </select>
        </label>
        <label className="col-span-2 flex flex-col gap-1.5 text-xs text-zinc-400 sm:col-span-1">Page theme
          <select className={selectClass} value={preferences.theme} onChange={e=>update("theme",e.target.value as Theme)}>
            <option value="dark">Night</option><option value="sepia">Sepia</option><option value="light">Light</option>
          </select>
        </label>
      </div>
    </section>
    <article className={`reader-content reader-theme-${preferences.theme}`} style={{ fontSize: `${preferences.fontSize}px`, lineHeight: preferences.lineHeight, fontFamily: preferences.font, maxWidth: width, marginInline: "auto" }}>
      {ready ? <ReactMarkdown remarkPlugins={[remarkGfm]}>{markdown}</ReactMarkdown> : <ReactMarkdown remarkPlugins={[remarkGfm]}>{markdown}</ReactMarkdown>}
    </article>
  </>;
}
