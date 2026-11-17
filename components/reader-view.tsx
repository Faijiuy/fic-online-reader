"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Bookmark, BookmarkCheck, BookOpen, ChevronDown, ChevronLeft, ChevronRight, List, Settings2, X } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Components } from "react-markdown";
import { useReaderSettings, type ReaderTheme, type ReaderFont, type ReaderWidth } from "@/hooks/use-reader-settings";

type ChapterLink = { href: string; title: string };
type ChapterItem = { href: string; title: string; active?: boolean };
type Props = {
  markdown: string; projectSlug: string; volumeSlug: string; chapterSlug: string;
  projectTitle: string; volumeTitle: string; chapterTitle: string; chapterNumber: number; chapterTotal: number;
  chapters: ChapterItem[]; tags?: string[]; authorNotes?: string;
  previous?: ChapterLink; next?: ChapterLink;
};
const markdownComponents: Components = { h1: ({children}) => <h2>{children}</h2>, h2: ({children}) => <h2>{children}</h2>, h3: ({children}) => <h3>{children}</h3> };

export default function ReaderView(props: Props) {
  const { markdown, projectSlug, volumeSlug, chapterSlug, projectTitle, volumeTitle, chapterTitle, chapterNumber, chapterTotal, chapters, tags = [], authorNotes, previous, next } = props;
  const { settings, update } = useReaderSettings();
  const [tocOpen, setTocOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [bookmark, setBookmark] = useState(false);
  const [progress, setProgress] = useState(0);
  const [headerVisible, setHeaderVisible] = useState(true);
  const chapterKey = projectSlug + ":" + volumeSlug + ":" + chapterSlug;
  const bookmarkKey = "fic-reading-bookmark:" + chapterKey;
  const positionKey = "fic-reading-position:" + chapterKey;
  const headings = useMemo(() => markdown.split(/\r?\n/).flatMap(line => {
    const match = line.match(/^(#{1,3})\s+(.+)$/);
    return match ? [{ level: match[1].length, title: match[2].replace(/[*_]/g, "").trim(), id: match[2].toLowerCase().replace(/[^a-z0-9\s-]/g, "").trim().replace(/\s+/g, "-") }] : [];
  }), [markdown]);
  const wordCount = useMemo(() => markdown.replace(/[#>*_~\[\]()!|-]/g, " ").trim().split(/\s+/).filter(Boolean).length, [markdown]);

  useEffect(() => {
    try { setBookmark(localStorage.getItem(bookmarkKey) !== null); } catch {}
    let previousY = window.scrollY;
    let timeout = 0;
    const onScroll = () => {
      const y = window.scrollY;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      setProgress(max > 0 ? Math.min(100, Math.max(0, y / max * 100)) : 0);
      if (y < 48 || y < previousY - 4) setHeaderVisible(true);
      else if (y > previousY + 4) setHeaderVisible(false);
      previousY = y;
      window.clearTimeout(timeout);
      timeout = window.setTimeout(() => {
        try {
          localStorage.setItem(positionKey, String(Math.round(window.scrollY)));
          localStorage.setItem("fic-reading-progress:" + chapterKey, String(Math.round(max > 0 ? window.scrollY / max * 100 : 0)));
        } catch {}
      }, 250);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => { window.clearTimeout(timeout); window.removeEventListener("scroll", onScroll); };
  }, [bookmarkKey, chapterKey, positionKey]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") { setTocOpen(false); setSettingsOpen(false); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function toggleBookmark() {
    try { if (bookmark) localStorage.removeItem(bookmarkKey); else localStorage.setItem(bookmarkKey, String(Math.round(window.scrollY))); } catch {}
    setBookmark(value => !value);
  }
  function resume() {
    try { window.scrollTo({ top: Number(localStorage.getItem(positionKey) || 0), behavior: "smooth" }); } catch {}
  }
  const canvasStyle = {
    maxWidth: settings.width === "narrow" ? "58ch" : settings.width === "wide" ? "75ch" : "65ch",
    fontSize: settings.fontSize,
    fontFamily: settings.font === "serif" ? "var(--font-newsreader), Georgia, serif" : "var(--font-geist), Arial, sans-serif"
  } as const;

  return <div className={"fic-reader theme-" + settings.theme} style={canvasStyle}>
    <div className="reader-progress-track"><div className="reader-progress-value" style={{ width: progress + "%" }} /></div>
    <div className={"reader-topbar " + (headerVisible ? "" : "reader-topbar-hidden")}>
      <button type="button" className="reader-icon-button chapter-index-trigger" onClick={() => setTocOpen(true)} aria-label="Open table of contents"><List size={16}/><span>Ch. {chapterNumber} of {chapterTotal}</span></button>
      <span className="reader-topbar-title">{projectTitle}</span>
      <div className="reader-topbar-actions">
        <button type="button" className="reader-icon-button" onClick={toggleBookmark} aria-pressed={bookmark} aria-label={bookmark ? "Remove bookmark" : "Bookmark this chapter"}>{bookmark ? <BookmarkCheck size={17}/> : <Bookmark size={17}/>}</button>
        <div className="reader-popover-wrap">
          <button type="button" className="reader-icon-button" onClick={() => setSettingsOpen(value => !value)} aria-expanded={settingsOpen} aria-label="Reader settings"><Settings2 size={17}/></button>
          {settingsOpen && <section className="reader-settings-popover" aria-label="Reader settings">
            <div className="reader-settings-heading"><strong>Reading settings</strong><button type="button" onClick={() => setSettingsOpen(false)} aria-label="Close settings"><X size={15}/></button></div>
            <fieldset><legend>Theme</legend><div className="reader-segmented">{(["paper","sepia","night"] as ReaderTheme[]).map(value => <button key={value} type="button" aria-pressed={settings.theme === value} onClick={() => update("theme", value)}>{value[0].toUpperCase()+value.slice(1)}</button>)}</div></fieldset>
            <fieldset><legend>Typeface</legend><div className="reader-segmented">{(["serif","sans"] as ReaderFont[]).map(value => <button key={value} type="button" aria-pressed={settings.font === value} onClick={() => update("font", value)}>{value === "serif" ? "Serif" : "Sans"}</button>)}</div></fieldset>
            <label className="reader-slider-label">Font size <span>{settings.fontSize}px</span><input type="range" min="16" max="24" value={settings.fontSize} onChange={event => update("fontSize", Number(event.target.value))}/></label>
            <fieldset><legend>Line width</legend><div className="reader-segmented">{([{value:"narrow",label:"Narrow"},{value:"standard",label:"Standard"},{value:"wide",label:"Wide"}] as {value:ReaderWidth;label:string}[]).map(item => <button key={item.value} type="button" aria-pressed={settings.width === item.value} onClick={() => update("width", item.value)}>{item.label}</button>)}</div></fieldset>
          </section>}
        </div>
      </div>
    </div>

    {tocOpen && <div className="reader-sheet-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setTocOpen(false); }}>
      <aside className="reader-sheet" role="dialog" aria-modal="true" aria-label="Table of contents and story information">
        <div className="reader-sheet-header"><div><span className="reader-eyebrow">STORY GUIDE</span><h2>{projectTitle}</h2></div><button type="button" className="reader-icon-button" onClick={() => setTocOpen(false)} aria-label="Close table of contents"><X size={18}/></button></div>
        <div className="reader-sheet-info"><p>{volumeTitle}</p><span>{wordCount.toLocaleString()} words in this chapter</span>{tags.length > 0 && <div className="reader-tags">{tags.map(tag => <span key={tag}>{tag}</span>)}</div>}</div>
        <h3 className="reader-sheet-section-title">TABLE OF CONTENTS</h3>
        <nav className="reader-sheet-chapters">{chapters.map(item => <Link key={item.href} href={item.href} onClick={() => setTocOpen(false)} className={item.active ? "active" : ""}><span>{item.title}</span>{item.active && <span>•</span>}</Link>)}</nav>
        {authorNotes && <section className="reader-sheet-notes"><h3>AUTHOR’S NOTE</h3><p>{authorNotes}</p></section>}
        <button type="button" className="reader-resume-button" onClick={() => { setTocOpen(false); resume(); }}><BookOpen size={15}/> Resume reading</button>
      </aside>
    </div>}

    <header className="reader-story-heading">
      <p className="reader-eyebrow">{volumeTitle} · CHAPTER {chapterNumber}</p>
      <h1>{chapterTitle}</h1>
      <div className="reader-story-meta"><span>{wordCount.toLocaleString()} words</span><span>·</span><span>{Math.max(1, Math.ceil(wordCount / 230))} min read</span></div>
      <div className="reader-heading-rule"/>
    </header>
    {authorNotes && <details className="reader-author-note"><summary>Author’s note <ChevronDown size={14}/></summary><p>{authorNotes}</p></details>}
    <article className={"reader-prose " + (settings.font === "sans" ? "reader-prose-sans" : "")} style={canvasStyle}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>{markdown}</ReactMarkdown>
    </article>
    {authorNotes && <details className="reader-author-note reader-author-note-bottom"><summary>Author’s note · End of chapter <ChevronDown size={14}/></summary><p>{authorNotes}</p></details>}
    <footer className="reader-bottom">
      <div className="reader-bottom-progress"><span>{Math.round(progress)}% read</span><div><i style={{ width: progress + "%" }}/></div></div>
      <nav className="reader-chapter-nav" aria-label="Chapter navigation">
        {previous ? <Link href={previous.href}><ChevronLeft size={16}/><span><small>PREVIOUS</small><strong>{previous.title}</strong></span></Link> : <span/>}
        {next ? <Link href={next.href} className="next"><span><small>NEXT CHAPTER</small><strong>{next.title}</strong></span><ChevronRight size={16}/></Link> : <Link href={"/projects/" + projectSlug} className="next"><span><small>END OF VOLUME</small><strong>Return to story</strong></span><ChevronRight size={16}/></Link>}
      </nav>
    </footer>
  </div>;
}
