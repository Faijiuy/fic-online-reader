"use client";

import { Children, useEffect, useMemo, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";
import { Bookmark, BookmarkCheck, ChevronDown, ChevronLeft, ChevronRight, EyeOff, List, Maximize2, Settings2, Type } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Components } from "react-markdown";

type Theme = "dark" | "sepia" | "light";
type Font = "Georgia" | "Palatino Linotype" | "Arial" | "system-ui";
type Preferences = { fontSize: number; lineHeight: number; paragraphSpace: number; font: Font; theme: Theme };
type ChapterLink = { href: string; title: string };
type Props = { markdown: string; projectSlug: string; volumeSlug: string; chapterSlug: string; previous?: ChapterLink; next?: ChapterLink };

const DEFAULTS: Preferences = { fontSize: 19, lineHeight: 1.85, paragraphSpace: 1.45, font: "Georgia", theme: "sepia" };
const STORAGE_KEY = "fiction-reader-preferences-v2";

function headingId(children: ReactNode) {
  const text = Children.toArray(children).map(child => typeof child === "string" || typeof child === "number" ? String(child) : "").join("");
  return text.toLowerCase().replace(/[^a-z0-9\s-]/g, "").trim().replace(/\s+/g, "-");
}

const markdownComponents: Components = {
  h1: ({ children }) => <h1 id={headingId(children)}>{children}</h1>,
  h2: ({ children }) => <h2 id={headingId(children)}>{children}</h2>,
  h3: ({ children }) => <h3 id={headingId(children)}>{children}</h3>
};

export default function ReaderView({ markdown, projectSlug, volumeSlug, chapterSlug, previous, next }: Props) {
  const [preferences, setPreferences] = useState<Preferences>(DEFAULTS);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [progress, setProgress] = useState(0);
  const [lastPosition, setLastPosition] = useState(0);
  const [bookmarkPosition, setBookmarkPosition] = useState<number | null>(null);
  const chapterKey = `${projectSlug}:${volumeSlug}:${chapterSlug}`;
  const positionKey = `fic-reading-position:${chapterKey}`;
  const bookmarkKey = `fic-reading-bookmark:${chapterKey}`;

  const headings = useMemo(() => markdown.split(/\r?\n/).flatMap(line => {
    const match = line.match(/^(#{1,3})\s+(.+)$/);
    return match ? [{ level: match[1].length, title: match[2].replace(/\*|_/g, "").trim(), id: headingId(match[2].replace(/\*|_/g, "").trim()) }] : [];
  }), [markdown]);
  const wordCount = useMemo(() => markdown.replace(/[#>*_~`\[\]()!|-]/g, " ").trim().split(/\s+/).filter(Boolean).length, [markdown]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY) || localStorage.getItem("fiction-reader-preferences");
      if (saved) {
        const value = JSON.parse(saved) as Partial<Preferences>;
        setPreferences({
          fontSize: Math.min(27, Math.max(15, Number(value.fontSize) || DEFAULTS.fontSize)),
          lineHeight: [1.55, 1.7, 1.85, 2, 2.1].includes(Number(value.lineHeight)) ? Number(value.lineHeight) : DEFAULTS.lineHeight,
          paragraphSpace: [1, 1.25, 1.45, 1.7, 2].includes(Number(value.paragraphSpace)) ? Number(value.paragraphSpace) : DEFAULTS.paragraphSpace,
          font: ["Georgia", "Palatino Linotype", "Arial", "system-ui"].includes(value.font || "") ? value.font as Font : DEFAULTS.font,
          theme: ["dark", "sepia", "light"].includes(value.theme || "") ? value.theme as Theme : DEFAULTS.theme
        });
      }
      const savedPosition = Number(localStorage.getItem(positionKey) || 0);
      const savedBookmark = localStorage.getItem(bookmarkKey);
      setLastPosition(Number.isFinite(savedPosition) ? savedPosition : 0);
      setBookmarkPosition(savedBookmark === null ? null : Number(savedBookmark));
    } catch { /* Browser storage may be unavailable. */ }
  }, [positionKey, bookmarkKey]);

  useEffect(() => {
    const currentProgress = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      return max > 0 ? Math.min(100, Math.max(0, (window.scrollY / max) * 100)) : 0;
    };
    const updateProgress = () => setProgress(currentProgress());
    let timeout: number | undefined;
    const savePosition = () => {
      updateProgress();
      window.clearTimeout(timeout);
      timeout = window.setTimeout(() => {
        try {
          const position = Math.round(window.scrollY);
          localStorage.setItem(positionKey, String(position));
          localStorage.setItem(`fic-reading-progress:${chapterKey}`, String(Math.round(currentProgress())));
          setLastPosition(position);
        } catch { /* Continue reading if storage is unavailable. */ }
      }, 350);
    };
    updateProgress();
    window.addEventListener("scroll", savePosition, { passive: true });
    window.addEventListener("resize", updateProgress);
    return () => {
      window.clearTimeout(timeout);
      window.removeEventListener("scroll", savePosition);
      window.removeEventListener("resize", updateProgress);
    };
  }, [positionKey]);

  useEffect(() => {
    document.body.classList.toggle("reader-focus", focusMode);
    return () => document.body.classList.remove("reader-focus");
  }, [focusMode]);

  function update<K extends keyof Preferences>(key: K, value: Preferences[K]) {
    setPreferences(current => {
      const nextValue = { ...current, [key]: value };
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(nextValue)); } catch { /* Preferences remain active for this session. */ }
      return nextValue;
    });
  }
  function toggleBookmark() {
    if (bookmarkPosition === null) {
      const position = Math.round(window.scrollY);
      setBookmarkPosition(position);
      try { localStorage.setItem(bookmarkKey, String(position)); } catch { /* Ignore storage errors. */ }
    } else {
      setBookmarkPosition(null);
      try { localStorage.removeItem(bookmarkKey); } catch { /* Ignore storage errors. */ }
    }
  }
  function jumpTo(position: number) {
    window.scrollTo({ top: position, behavior: "smooth" });
  }

  return <div className="reader-shell">
    <div className="reader-progress-track" aria-label={`Reading progress ${Math.round(progress)} percent`}><div className="reader-progress-value" style={{ width: progress + "%" }}/></div>
    <div className="reader-toolbar">
      <button type="button" onClick={() => setSettingsOpen(value => !value)} aria-expanded={settingsOpen} className="reader-tool"><Settings2 size={16}/><span>Reading settings</span></button>
      <div className="flex flex-wrap items-center gap-2">
        {lastPosition > 0 && <button type="button" onClick={() => jumpTo(lastPosition)} className="reader-tool"><ChevronDown size={15}/><span>Resume</span></button>}
        <button type="button" onClick={toggleBookmark} aria-pressed={bookmarkPosition !== null} className="reader-tool">{bookmarkPosition === null ? <Bookmark size={15}/> : <BookmarkCheck size={15}/>}<span>{bookmarkPosition === null ? "Bookmark" : "Saved"}</span></button>
        {bookmarkPosition !== null && <button type="button" onClick={() => jumpTo(bookmarkPosition)} className="reader-tool"><span>Go to bookmark</span></button>}
        <button type="button" onClick={() => setFocusMode(value => !value)} aria-pressed={focusMode} className="reader-tool">{focusMode ? <Maximize2 size={15}/> : <EyeOff size={15}/>}<span>{focusMode ? "Exit focus" : "Focus mode"}</span></button>
      </div>
    </div>

    {settingsOpen && <section aria-label="Reading appearance" className="reader-settings">
      <div className="mb-4 flex items-center justify-between gap-3"><div className="flex items-center gap-2 text-sm font-medium"><Type size={16}/> Reading appearance</div><button type="button" onClick={() => { setPreferences(DEFAULTS); try { localStorage.setItem(STORAGE_KEY, JSON.stringify(DEFAULTS)); } catch {} }} className="text-xs text-accent hover:underline">Reset</button></div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <label className="reader-setting-label">Typeface<select value={preferences.font} onChange={event => update("font", event.target.value as Font)} className="reader-select"><option value="Georgia">Georgia</option><option value="Palatino Linotype">Palatino</option><option value="Arial">Sans serif</option><option value="system-ui">System</option></select></label>
        <label className="reader-setting-label">Font size · {preferences.fontSize}px<input type="range" min="15" max="27" value={preferences.fontSize} onChange={event => update("fontSize", Number(event.target.value))} className="mt-3 w-full accent-[var(--app-accent)]"/></label>
        <label className="reader-setting-label">Line spacing<select value={preferences.lineHeight} onChange={event => update("lineHeight", Number(event.target.value))} className="reader-select"><option value="1.55">Compact</option><option value="1.7">Close</option><option value="1.85">Comfortable</option><option value="2">Relaxed</option><option value="2.1">Wide</option></select></label>
        <label className="reader-setting-label">Paragraph spacing<select value={preferences.paragraphSpace} onChange={event => update("paragraphSpace", Number(event.target.value))} className="reader-select"><option value="1">Compact</option><option value="1.25">Close</option><option value="1.45">Comfortable</option><option value="1.7">Relaxed</option><option value="2">Wide</option></select></label>
        <label className="reader-setting-label sm:col-span-2 lg:col-span-1">Page tone<div className="mt-2 grid grid-cols-3 gap-2">{(["light", "sepia", "dark"] as Theme[]).map(theme => <button key={theme} type="button" onClick={() => update("theme", theme)} aria-pressed={preferences.theme === theme} className={`reader-theme-choice reader-choice-${theme} ${preferences.theme === theme ? "reader-choice-active" : ""}`}>{theme[0].toUpperCase() + theme.slice(1)}</button>)}</div></label>
      </div>
    </section>}

    <div className="reader-meta"><span>{wordCount.toLocaleString()} words</span><span>{Math.max(1, Math.ceil(wordCount / 230))} min read</span><span>{Math.round(progress)}% read</span></div>
    {headings.length > 0 && <details className="reader-toc"><summary><List size={15}/> In this chapter <ChevronDown size={14}/></summary><nav aria-label="Chapter contents" className="reader-toc-list">{headings.map((heading, index) => <a key={heading.id + index} href={"#" + heading.id} style={{ paddingLeft: (heading.level - 1) * 14 + 10 }}>{heading.title}</a>)}</nav></details>}
    <article className={`reader-content reader-theme-${preferences.theme}`} style={{ fontSize: preferences.fontSize + "px", lineHeight: preferences.lineHeight, fontFamily: preferences.font, maxWidth: "48rem", marginInline: "auto", padding: "clamp(22px, 5vw, 54px) clamp(18px, 5vw, 62px)", ["--reader-paragraph-gap" as `--${string}`]: preferences.paragraphSpace + "rem" } as CSSProperties}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>{markdown}</ReactMarkdown>
    </article>

    <nav aria-label="Chapter navigation" className="reader-chapter-nav">
      {previous ? <Link href={previous.href} className="reader-chapter-link"><ChevronLeft size={17}/><span><small>Previous chapter</small><strong>{previous.title}</strong></span></Link> : <span/>}
      {next ? <Link href={next.href} className="reader-chapter-link reader-chapter-next"><span><small>Next chapter</small><strong>{next.title}</strong></span><ChevronRight size={17}/></Link> : <Link href={"/projects/" + projectSlug} className="reader-chapter-link reader-chapter-next"><span><small>End of this volume</small><strong>Return to project</strong></span><ChevronRight size={17}/></Link>}
    </nav>
  </div>;
}
