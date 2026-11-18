"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import Link from "next/link";
import { Bookmark, BookmarkCheck, BookOpen, ChevronLeft, ChevronRight, List, Settings2 } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Components } from "react-markdown";
import { useReaderSettings, type ReaderTheme, type ReaderFont, type ReaderWidth } from "@/hooks/use-reader-settings";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Slider } from "@/components/ui/slider";
import { Separator } from "@/components/ui/separator";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Select } from "@/components/ui/select";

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
  const chapterKey = projectSlug + ":" + volumeSlug + ":" + chapterSlug;
  const bookmarkKey = "fic-reading-bookmark:" + chapterKey;
  const positionKey = "fic-reading-position:" + chapterKey;
  const wordCount = useMemo(() => markdown.replace(/[#>*_~\[\]()!|-]/g, " ").trim().split(/\s+/).filter(Boolean).length, [markdown]);

  useEffect(() => {
    try { setBookmark(localStorage.getItem(bookmarkKey) !== null); } catch {}
    let timeout = 0;
    const onScroll = () => {
      const y = window.scrollY;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      setProgress(max > 0 ? Math.min(100, Math.max(0, y / max * 100)) : 0);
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
    lineHeight: settings.lineHeight,
    "--reader-paragraph-gap": `${settings.paragraphSpace}em`,
    fontFamily: settings.font === "serif" ? "var(--font-newsreader), Georgia, serif" : "var(--font-geist), Arial, sans-serif"
  } as CSSProperties & { "--reader-paragraph-gap": string };

  return <div className={"fic-reader theme-" + settings.theme} style={canvasStyle}>
    <div className="reader-progress-track"><div className="reader-progress-value" style={{ width: progress + "%" }} /></div>
    <div className="reader-topbar">
      <Button type="button" variant="ghost" size="sm" className="reader-icon-button chapter-index-trigger" onClick={() => setTocOpen(true)} aria-label="Open table of contents"><List size={16}/><span>Ch. {chapterNumber} of {chapterTotal}</span></Button>
      <span className="reader-topbar-title">{projectTitle}</span>
      <div className="reader-topbar-actions">
        <Button type="button" variant="ghost" size="icon" className="reader-icon-button" onClick={toggleBookmark} aria-pressed={bookmark} aria-label={bookmark ? "Remove bookmark" : "Bookmark this chapter"}>{bookmark ? <BookmarkCheck size={17}/> : <Bookmark size={17}/>}</Button>
        <Popover open={settingsOpen} onOpenChange={setSettingsOpen}>
          <PopoverTrigger asChild><Button type="button" variant="ghost" size="icon" className="reader-icon-button" aria-label="Reader settings"><Settings2 size={17}/></Button></PopoverTrigger>
          <PopoverContent align="end" sideOffset={8} className={`reader-settings-popover reader-settings-${settings.theme}`}>
            <div className="reader-settings-heading"><strong>Reading settings</strong></div>
            <fieldset><legend>Theme</legend><ToggleGroup type="single" value={settings.theme} onValueChange={value => { if (value) update("theme", value as ReaderTheme); }} variant="outline" size="sm" className="reader-segmented w-full">{(["auto","paper","sepia","night"] as ReaderTheme[]).map(value => <ToggleGroupItem key={value} value={value} aria-label={value}>{value[0].toUpperCase()+value.slice(1)}</ToggleGroupItem>)}</ToggleGroup></fieldset>
            <fieldset><legend>Typeface</legend><ToggleGroup type="single" value={settings.font} onValueChange={value => { if (value) update("font", value as ReaderFont); }} variant="outline" size="sm" className="reader-segmented w-full">{(["serif","sans"] as ReaderFont[]).map(value => <ToggleGroupItem key={value} value={value}>{value === "serif" ? "Serif" : "Sans"}</ToggleGroupItem>)}</ToggleGroup></fieldset>
            <div className="reader-slider-label"><span>Font size</span><span>{settings.fontSize}px</span></div>
            <Slider min={16} max={28} step={1} value={[settings.fontSize]} onValueChange={value => update("fontSize", value[0] ?? settings.fontSize)} aria-label="Font size" className="my-3"/>
            <fieldset><legend>Line width</legend><ToggleGroup type="single" value={settings.width} onValueChange={value => { if (value) update("width", value as ReaderWidth); }} variant="outline" size="sm" className="reader-segmented w-full">{([{value:"narrow",label:"Narrow"},{value:"standard",label:"Standard"},{value:"wide",label:"Wide"}] as {value:ReaderWidth;label:string}[]).map(item => <ToggleGroupItem key={item.value} value={item.value}>{item.label}</ToggleGroupItem>)}</ToggleGroup></fieldset>
            <label className="reader-popover-select-label">Line spacing<Select value={String(settings.lineHeight)} onChange={event => update("lineHeight", Number(event.target.value))} className="reader-popover-select"><option value="1.55">Compact</option><option value="1.7">Close</option><option value="1.85">Comfortable</option><option value="2">Relaxed</option><option value="2.1">Wide</option></Select></label>
            <label className="reader-popover-select-label">Paragraph spacing<Select value={String(settings.paragraphSpace)} onChange={event => update("paragraphSpace", Number(event.target.value))} className="reader-popover-select"><option value="1">Compact</option><option value="1.25">Close</option><option value="1.45">Comfortable</option><option value="1.7">Relaxed</option><option value="2">Wide</option></Select></label>
          </PopoverContent>
        </Popover>
      </div>
    </div>

    <Sheet open={tocOpen} onOpenChange={setTocOpen}>
      <SheetContent side="left" className="reader-sheet" overlayClassName="reader-sheet-overlay" style={{ backgroundColor: settings.theme === "night" ? "#11110f" : settings.theme === "sepia" ? "#F2EBD9" : "#FAF8F5", color: settings.theme === "night" ? "#e5e1d8" : settings.theme === "sepia" ? "#2C241B" : "#1C1B18", borderColor: settings.theme === "night" ? "#25241f" : settings.theme === "sepia" ? "#DFD5BE" : "#E6E2D8" }}>
        <SheetHeader className="reader-sheet-header"><div><span className="reader-eyebrow">STORY GUIDE</span><SheetTitle className="reader-sheet-title">{projectTitle}</SheetTitle></div></SheetHeader>
        <SheetDescription className="sr-only">Chapter list and story information for {projectTitle}.</SheetDescription>
        <div className="reader-sheet-info"><p>{volumeTitle}</p><span>{wordCount.toLocaleString()} words in this chapter</span>{tags.length > 0 && <div className="reader-tags">{tags.map(tag => <span key={tag}>{tag}</span>)}</div>}</div>
        <Separator className="my-3"/>
        <h3 className="reader-sheet-section-title">TABLE OF CONTENTS</h3>
        <nav className="reader-sheet-chapters">{chapters.map(item => <Link key={item.href} href={item.href} onClick={() => setTocOpen(false)} className={item.active ? "active" : ""}><span>{item.title}</span>{item.active && <span>•</span>}</Link>)}</nav>
        {authorNotes && <section className="reader-sheet-notes"><h3>AUTHOR’S NOTE</h3><p>{authorNotes}</p></section>}
        <Button type="button" variant="outline" className="reader-resume-button" onClick={() => { setTocOpen(false); resume(); }}><BookOpen size={15}/> Resume reading</Button>
      </SheetContent>
    </Sheet>

    <header className="reader-story-heading">
      <p className="reader-eyebrow">{volumeTitle} · CHAPTER {chapterNumber}</p>
      <h1>{chapterTitle}</h1>
      <div className="reader-story-meta"><span>{wordCount.toLocaleString()} words</span><span>·</span><span>{Math.max(1, Math.ceil(wordCount / 230))} min read</span></div>
      <div className="reader-heading-rule"/>
    </header>
    {authorNotes && <Accordion type="single" collapsible className="reader-author-note"><AccordionItem value="author-note"><AccordionTrigger className="reader-author-note-trigger">Author’s note</AccordionTrigger><AccordionContent className="reader-author-note-content">{authorNotes}</AccordionContent></AccordionItem></Accordion>}
    <article className={"reader-prose " + (settings.font === "sans" ? "reader-prose-sans" : "")} style={canvasStyle}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>{markdown}</ReactMarkdown>
    </article>
    {authorNotes && <Accordion type="single" collapsible className="reader-author-note reader-author-note-bottom"><AccordionItem value="author-note"><AccordionTrigger className="reader-author-note-trigger">Author’s note · End of chapter</AccordionTrigger><AccordionContent className="reader-author-note-content">{authorNotes}</AccordionContent></AccordionItem></Accordion>}
    <footer className="reader-bottom">
      <div className="reader-bottom-progress"><span>{Math.round(progress)}% read</span><div><i style={{ width: progress + "%" }}/></div></div>
      <nav className="reader-chapter-nav" aria-label="Chapter navigation">
        {previous ? <Button asChild variant="ghost" className="reader-chapter-link"><Link href={previous.href}><ChevronLeft size={16}/><span><small>PREVIOUS</small><strong>{previous.title}</strong></span></Link></Button> : <span/>}
        {next ? <Button asChild variant="ghost" className="reader-chapter-link next"><Link href={next.href}><span><small>NEXT CHAPTER</small><strong>{next.title}</strong></span><ChevronRight size={16}/></Link></Button> : <Button asChild variant="ghost" className="reader-chapter-link next"><Link href={"/projects/" + projectSlug}><span><small>END OF VOLUME</small><strong>Return to story</strong></span><ChevronRight size={16}/></Link></Button>}
      </nav>
    </footer>
  </div>;
}
