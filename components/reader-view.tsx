"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import { ArrowDown, ArrowLeft, ArrowUp, Bookmark, BookmarkCheck, BookOpen, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Languages, Layers, List, Menu, Pause, Play, Settings2 } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Components } from "react-markdown";
import { useReaderSettings, type ReaderTheme, type ReaderFont, type ReaderWidth } from "@/hooks/use-reader-settings";
import { chapterProgressOf, saveChapterProgress, setChapterBookmark, useReaderState } from "@/lib/reader-state-store";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Slider } from "@/components/ui/slider";
import { Separator } from "@/components/ui/separator";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Select } from "@/components/ui/select";
import { AUTO_SCROLL_MAX_SPEED, AUTO_SCROLL_MIN_SPEED, READER_THEMES, THAI_FONTS, thaiFontCss, type ThaiFont } from "@/lib/reader-preferences";
import { links as mainLinks } from "@/lib/nav-links";
import { countWords } from "@/lib/word-count";
import { MAX_CACHED_CHAPTERS, cachedTranslation, cachedTranslationCount, cacheTranslation, clearTranslations, detectLanguage, getThaiTranslator, NeedsUserGesture, thaiTranslationSupported, translateMarkdown, translateText } from "@/lib/thai-translation";

type Translation =
  | { status: "idle" | "needs-download" | "already-thai" }
  | { status: "downloading" | "translating"; fraction: number; markdown?: string }
  | { status: "done"; title: string; markdown: string }
  | { status: "error"; message: string };

type ChapterLink = { href: string; title: string };
type ChapterItem = { href: string; title: string; active?: boolean };
type VolumeItem = { title: string; active?: boolean; chapters: ChapterItem[] };
type Props = {
  markdown: string; projectSlug: string; volumeSlug: string; chapterSlug: string;
  projectTitle: string; volumeTitle: string; chapterTitle: string; chapterNumber: number; chapterTotal: number;
  chapters: ChapterItem[]; volumes?: VolumeItem[]; tags?: string[]; authorNotes?: string;
  previous?: ChapterLink; next?: ChapterLink;
};
const markdownComponents: Components = { h1: ({children}) => <h2>{children}</h2>, h2: ({children}) => <h2>{children}</h2>, h3: ({children}) => <h3>{children}</h3> };

export default function ReaderView(props: Props) {
  const { markdown, projectSlug, volumeSlug, chapterSlug, projectTitle, volumeTitle, chapterTitle, chapterNumber, chapterTotal, chapters, volumes = [], tags = [], authorNotes, previous, next } = props;
  const { settings, update, ready } = useReaderSettings();
  const [tocOpen, setTocOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [barHidden, setBarHidden] = useState(false);
  const [autoScrolling, setAutoScrolling] = useState(false);
  const autoScrollSpeedRef = useRef(settings.autoScrollSpeed);
  autoScrollSpeedRef.current = settings.autoScrollSpeed;
  const storyHref = "/projects/" + projectSlug;
  const [progress, setProgress] = useState(0);
  const chapterKey = projectSlug + ":" + volumeSlug + ":" + chapterSlug;
  const { progress: savedProgress } = useReaderState();
  const saved = chapterProgressOf(savedProgress, chapterKey);
  const bookmark = saved.bookmark;
  // Thai translation: on by default when the setting is on, and switchable per chapter with the ไทย button.
  const [translateSupported, setTranslateSupported] = useState(false);
  const [thai, setThai] = useState(false);
  const [translation, setTranslation] = useState<Translation>({ status: "idle" });
  const [translateAttempt, setTranslateAttempt] = useState(0);
  const [, setCacheVersion] = useState(0);
  useEffect(() => { setTranslateSupported(thaiTranslationSupported()); }, []);
  useEffect(() => { if (ready) setThai(settings.translateThai); }, [ready, settings.translateThai, chapterKey]);
  useEffect(() => {
    if (!thai || !translateSupported) { setTranslation({ status: "idle" }); return; }
    const cached = cachedTranslation(chapterKey);
    if (cached) { setTranslation({ status: "done", ...cached }); return; }
    const controller = new AbortController();
    const signal = controller.signal;
    (async () => {
      setTranslation({ status: "translating", fraction: 0 });
      const source = await detectLanguage(chapterTitle + "\n" + markdown);
      if (source === "th") { setTranslation({ status: "already-thai" }); return; }
      const translator = await getThaiTranslator(source, fraction => { if (!signal.aborted) setTranslation({ status: "downloading", fraction }); });
      signal.throwIfAborted();
      setTranslation({ status: "translating", fraction: 0 });
      const title = await translateText(chapterTitle, translator, signal);
      const translated = await translateMarkdown(markdown, translator, signal, (partial, fraction) => { if (!signal.aborted) setTranslation({ status: "translating", fraction, markdown: partial }); });
      cacheTranslation(chapterKey, { title, markdown: translated });
      if (!signal.aborted) setTranslation({ status: "done", title, markdown: translated });
    })().catch(error => {
      if (signal.aborted) return;
      if (error instanceof NeedsUserGesture) setTranslation({ status: "needs-download" });
      else setTranslation({ status: "error", message: error instanceof Error && error.message ? error.message : "Could not translate this chapter." });
    });
    return () => controller.abort();
  }, [thai, translateSupported, chapterKey, markdown, chapterTitle, translateAttempt]);
  const shownMarkdown = thai && (translation.status === "done" || translation.status === "translating") && translation.markdown ? translation.markdown : markdown;
  const shownTitle = thai && translation.status === "done" ? translation.title : chapterTitle;
  const translateBusy = translation.status === "downloading" || translation.status === "translating";

  const wordCount = useMemo(() => countWords(markdown.replace(/[#>*_~\[\]()!|-]/g, " ")), [markdown]);

  useEffect(() => {
    let timeout = 0;
    let dirty = false;
    const flush = () => {
      if (!dirty) return;
      dirty = false;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      saveChapterProgress(chapterKey, Math.round(window.scrollY), Math.round(max > 0 ? Math.min(100, window.scrollY / max * 100) : 0));
    };
    const update = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      setProgress(max > 0 ? Math.min(100, Math.max(0, window.scrollY / max * 100)) : 0);
    };
    const onScroll = () => {
      update();
      // Only persist real scrolling, so opening a chapter never overwrites the saved position with 0.
      dirty = true;
      window.clearTimeout(timeout);
      timeout = window.setTimeout(flush, 1000);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    update();
    return () => { window.clearTimeout(timeout); flush(); window.removeEventListener("scroll", onScroll); };
  }, [chapterKey]);

  // Pause while a panel is open, and stop entirely when the feature is switched off.
  const autoScrollPaused = tocOpen || menuOpen || settingsOpen;
  useEffect(() => { if (!settings.autoScroll) setAutoScrolling(false); }, [settings.autoScroll]);
  useEffect(() => { setAutoScrolling(false); }, [chapterKey]);

  useEffect(() => {
    if (!autoScrolling || autoScrollPaused) return;
    let frame = 0;
    let last = 0;
    let carry = 0;
    const step = (time: number) => {
      if (last) {
        // Speed 1–10 maps to roughly 12–120 px per second.
        carry += Math.min(100, time - last) / 1000 * autoScrollSpeedRef.current * 12;
        const px = Math.floor(carry);
        if (px >= 1) {
          carry -= px;
          window.scrollBy({ top: px, behavior: "instant" as ScrollBehavior });
        }
        const max = document.documentElement.scrollHeight - window.innerHeight;
        if (window.scrollY >= max - 1) { setAutoScrolling(false); return; }
      }
      last = time;
      frame = window.requestAnimationFrame(step);
    };
    frame = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(frame);
  }, [autoScrolling, autoScrollPaused]);

  useEffect(() => {
    if (!settings.autoScroll) return;
    // Shift+Space toggles auto scroll without clashing with normal Space paging.
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== "Space" || !event.shiftKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, button, [contenteditable='true']")) return;
      event.preventDefault();
      setAutoScrolling(value => !value);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [settings.autoScroll]);

  // One screen at a time, keeping a few lines of overlap (and room for the top bar) so the reading place is not lost.
  function pageScroll(direction: -1 | 1) {
    const distance = Math.max(120, window.innerHeight * 0.85 - (barHidden ? 0 : 60));
    window.scrollBy({ top: direction * distance, behavior: autoScrolling ? ("instant" as ScrollBehavior) : "smooth" });
  }

  // Tap ↑/↓ = jump one screen. Press and hold = scroll continuously (speeding up) until released.
  const holdRef = useRef<{ timer: number; frame: number; holding: boolean; stop: () => void } | null>(null);
  useEffect(() => () => holdRef.current?.stop(), []);
  function startHold(direction: -1 | 1, event: React.PointerEvent<HTMLButtonElement>) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.preventDefault();
    holdRef.current?.stop();
    const hold = { timer: 0, frame: 0, holding: false, stop: () => {} };
    const finish = (commit: boolean) => {
      hold.stop();
      if (commit && !hold.holding) pageScroll(direction);
    };
    const onUp = () => finish(true);
    const onCancel = () => finish(false);
    hold.stop = () => {
      window.clearTimeout(hold.timer);
      window.cancelAnimationFrame(hold.frame);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      if (holdRef.current === hold) holdRef.current = null;
    };
    hold.timer = window.setTimeout(() => {
      hold.holding = true;
      const started = performance.now();
      let last = 0;
      const step = (time: number) => {
        if (last) {
          // 140 px/s at first, rising gently to 420 px/s after about 2 s of holding.
          const speed = Math.min(420, 140 + (time - started) * 0.14);
          window.scrollBy({ top: direction * speed * Math.min(50, time - last) / 1000, behavior: "instant" as ScrollBehavior });
          const max = document.documentElement.scrollHeight - window.innerHeight;
          if ((direction < 0 && window.scrollY <= 0) || (direction > 0 && window.scrollY >= max - 1)) { hold.stop(); return; }
        }
        last = time;
        hold.frame = window.requestAnimationFrame(step);
      };
      hold.frame = window.requestAnimationFrame(step);
    }, 300);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    holdRef.current = hold;
  }
  // Keyboard "click" (Enter / Space) has no pointer events, so it still jumps one screen.
  const pageScrollButton = (direction: -1 | 1) => ({
    onPointerDown: (event: React.PointerEvent<HTMLButtonElement>) => startHold(direction, event),
    onClick: (event: React.MouseEvent<HTMLButtonElement>) => { if (event.detail === 0) pageScroll(direction); },
    onContextMenu: (event: React.MouseEvent<HTMLButtonElement>) => event.preventDefault()
  });

  function toggleBookmark() { setChapterBookmark(chapterKey, !bookmark); }
  function resume() { window.scrollTo({ top: saved.position, behavior: "smooth" }); }
  const canvasStyle = {
    maxWidth: settings.width === "narrow" ? "58ch" : settings.width === "wide" ? "75ch" : "65ch",
    fontSize: settings.fontSize,
    lineHeight: settings.lineHeight,
    "--reader-paragraph-gap": `${settings.paragraphSpace}em`,
    // Kanit comes after the Latin face so Thai characters (translations, Thai titles) use it instead of a system fallback.
    "--reader-thai-font": thaiFontCss(settings.thaiFont),
    // The Thai font comes first: it only covers Thai characters, so Latin text still falls through to Newsreader / Prompt.
    // (Prompt has Thai glyphs of its own, so listing it first would hide the chosen Thai font in sans mode.)
    fontFamily: settings.font === "serif" ? "var(--reader-thai-font), var(--font-newsreader), Georgia, serif" : "var(--reader-thai-font), var(--font-geist), Arial, sans-serif"
  } as CSSProperties & { "--reader-paragraph-gap": string; "--reader-thai-font": string };

  return <div className={"fic-reader theme-" + settings.theme} style={canvasStyle}>
    <div className="reader-progress-track"><div className="reader-progress-value" style={{ width: progress + "%" }} /></div>
    <div className={"reader-topbar" + (barHidden ? " is-hidden" : "")}>
      <div className="reader-topbar-start">
        <Button asChild variant="ghost" size="sm" className="reader-icon-button reader-back-button"><Link href={storyHref} title="Back to story details" aria-label={"Back to " + projectTitle + " story details"}><ArrowLeft size={17}/><span>Back</span></Link></Button>
        <Button type="button" variant="ghost" size="sm" className="reader-icon-button chapter-index-trigger" onClick={() => setTocOpen(true)} aria-label="Open chapters and volumes"><List size={16}/><span>Ch. {chapterNumber}<span className="reader-of-total"> of {chapterTotal}</span></span></Button>
      </div>
      <Link href={storyHref} className="reader-topbar-title" title="Back to story details" aria-label={"Back to " + projectTitle + " story details"}>{projectTitle}</Link>
      <div className="reader-topbar-actions">
        {translateSupported && <Button type="button" variant="ghost" size="sm" className={"reader-icon-button reader-translate-toggle reader-translate-in-bar" + (thai ? " is-active" : "")} onClick={() => setThai(value => !value)} aria-pressed={thai} aria-label={thai ? "Show the original text" : "Translate this chapter to Thai"} title={thai ? "Showing Thai · tap for the original" : "Translate to Thai"}><Languages size={16}/><span>{thai ? "ไทย" : "TH"}</span></Button>}
        <Button type="button" variant="ghost" size="icon" className="reader-icon-button" onClick={toggleBookmark} aria-pressed={bookmark} aria-label={bookmark ? "Remove bookmark" : "Bookmark this chapter"}>{bookmark ? <BookmarkCheck size={17}/> : <Bookmark size={17}/>}</Button>
        <Popover open={settingsOpen} onOpenChange={setSettingsOpen}>
          <PopoverTrigger asChild><Button type="button" variant="ghost" size="icon" className="reader-icon-button" aria-label="Reader settings"><Settings2 size={17}/></Button></PopoverTrigger>
          <PopoverContent align="end" sideOffset={8} className={`reader-settings-popover reader-settings-${settings.theme}`}>
            <div className="reader-settings-heading"><strong>Reading settings</strong></div>
            <fieldset><legend>Theme</legend><ToggleGroup type="single" value={settings.theme} onValueChange={value => { if (value) update("theme", value as ReaderTheme); }} variant="outline" size="sm" className="reader-segmented reader-theme-segmented w-full">{READER_THEMES.map(value => <ToggleGroupItem key={value} value={value} aria-label={value}>{value[0].toUpperCase()+value.slice(1)}</ToggleGroupItem>)}</ToggleGroup></fieldset>
            <fieldset><legend>Typeface</legend><ToggleGroup type="single" value={settings.font} onValueChange={value => { if (value) update("font", value as ReaderFont); }} variant="outline" size="sm" className="reader-segmented w-full">{(["serif","sans"] as ReaderFont[]).map(value => <ToggleGroupItem key={value} value={value}>{value === "serif" ? "Serif" : "Sans"}</ToggleGroupItem>)}</ToggleGroup></fieldset>
            <label className="reader-popover-select-label">Thai font<Select value={settings.thaiFont} onChange={event => update("thaiFont", event.target.value as ThaiFont)} className="reader-popover-select">{THAI_FONTS.map(font => <option key={font.value} value={font.value}>{font.label} — {font.note}</option>)}</Select></label>
            <div className="reader-slider-label"><span>Font size</span><span>{settings.fontSize}px</span></div>
            <Slider min={12} max={28} step={1} value={[settings.fontSize]} onValueChange={value => update("fontSize", value[0] ?? settings.fontSize)} aria-label="Font size" className="my-3"/>
            <fieldset><legend>Line width</legend><ToggleGroup type="single" value={settings.width} onValueChange={value => { if (value) update("width", value as ReaderWidth); }} variant="outline" size="sm" className="reader-segmented w-full">{([{value:"narrow",label:"Narrow"},{value:"standard",label:"Standard"},{value:"wide",label:"Wide"}] as {value:ReaderWidth;label:string}[]).map(item => <ToggleGroupItem key={item.value} value={item.value}>{item.label}</ToggleGroupItem>)}</ToggleGroup></fieldset>
            <label className="reader-popover-select-label">Line spacing<Select value={String(settings.lineHeight)} onChange={event => update("lineHeight", Number(event.target.value))} className="reader-popover-select"><option value="1.55">Compact</option><option value="1.7">Close</option><option value="1.85">Comfortable</option><option value="2">Relaxed</option><option value="2.1">Wide</option></Select></label>
            <label className="reader-popover-select-label">Paragraph spacing<Select value={String(settings.paragraphSpace)} onChange={event => update("paragraphSpace", Number(event.target.value))} className="reader-popover-select"><option value="1">Compact</option><option value="1.25">Close</option><option value="1.45">Comfortable</option><option value="1.7">Relaxed</option><option value="2">Wide</option></Select></label>
            <fieldset className="mt-4"><legend>Auto translate to Thai</legend><ToggleGroup type="single" value={settings.translateThai ? "on" : "off"} onValueChange={value => { if (value) update("translateThai", value === "on"); }} variant="outline" size="sm" className="reader-segmented w-full"><ToggleGroupItem value="off">Disabled</ToggleGroupItem><ToggleGroupItem value="on">Enabled</ToggleGroupItem></ToggleGroup></fieldset>
            {translateSupported && <div className="reader-translate-cache"><span>{cachedTranslationCount() ? `${cachedTranslationCount()} translated ${cachedTranslationCount() === 1 ? "chapter" : "chapters"} kept in memory (up to ${MAX_CACHED_CHAPTERS})` : "No translations kept in memory"}</span><button type="button" disabled={!cachedTranslationCount() || translateBusy} onClick={() => { clearTranslations(); setCacheVersion(value => value + 1); }} title={translateBusy ? "Wait for the current translation to finish" : undefined}>Clear</button></div>}
            {!translateSupported && <p className="reader-autoscroll-hint">This browser can’t translate on the device (needs desktop Chrome 138+). On iPhone, use Safari’s <strong>aA</strong> menu → <strong>Translate to Thai</strong>.</p>}
            <fieldset className="mt-4"><legend>Auto scroll</legend><ToggleGroup type="single" value={settings.autoScroll ? "on" : "off"} onValueChange={value => { if (value) update("autoScroll", value === "on"); }} variant="outline" size="sm" className="reader-segmented w-full"><ToggleGroupItem value="off">Disabled</ToggleGroupItem><ToggleGroupItem value="on">Enabled</ToggleGroupItem></ToggleGroup></fieldset>
            {settings.autoScroll && <>
              <div className="reader-slider-label"><span>Scroll speed</span><span>{settings.autoScrollSpeed}</span></div>
              <Slider min={AUTO_SCROLL_MIN_SPEED} max={AUTO_SCROLL_MAX_SPEED} step={1} value={[settings.autoScrollSpeed]} onValueChange={value => update("autoScrollSpeed", value[0] ?? settings.autoScrollSpeed)} aria-label="Auto scroll speed" className="my-3"/>
              <p className="reader-autoscroll-hint">Use the play button at the bottom of the page, or press Shift + Space.</p>
            </>}
          </PopoverContent>
        </Popover>
        <Button type="button" variant="ghost" size="icon" className="reader-icon-button" onClick={() => setMenuOpen(true)} aria-label="Open main menu" title="Main menu"><Menu size={18}/></Button>
      </div>
    </div>

    <button type="button" className={"reader-bar-toggle" + (barHidden ? " is-hidden" : "")} onClick={() => setBarHidden(value => !value)} aria-expanded={!barHidden} aria-label={barHidden ? "Show top bar" : "Hide top bar"} title={barHidden ? "Show top bar" : "Hide top bar"}>{barHidden ? <ChevronDown size={16}/> : <ChevronUp size={16}/>}</button>

    {/* One vertical pill, bottom right: page up/down, then (when enabled) auto scroll with its speed. */}
    <div className={"reader-float-controls reader-autoscroll" + (autoScrolling ? " is-active" : "")}>
      {translateSupported && <>
        {/* Phones: the top bar has no room, so the Thai switch lives here instead. */}
        <button type="button" className={"reader-translate-in-float" + (thai ? " is-active" : "")} onClick={() => setThai(value => !value)} aria-pressed={thai} aria-label={thai ? "Show the original text" : "Translate this chapter to Thai"} title={thai ? "Showing Thai · tap for the original" : "Translate to Thai"}>{thai ? "ไทย" : "TH"}</button>
        <span className="reader-float-separator reader-translate-in-float" aria-hidden="true"/>
      </>}
      <button type="button" className="reader-page-scroll-button" {...pageScrollButton(-1)} disabled={progress <= 0} aria-label="Scroll up one screen (hold to keep scrolling)" title="Scroll up · hold to keep scrolling"><ArrowUp size={16}/></button>
      <button type="button" className="reader-page-scroll-button" {...pageScrollButton(1)} disabled={progress >= 100} aria-label="Scroll down one screen (hold to keep scrolling)" title="Scroll down · hold to keep scrolling"><ArrowDown size={16}/></button>
      {settings.autoScroll && <>
        <span className="reader-float-separator" aria-hidden="true"/>
        {autoScrolling && <>
          <button type="button" onClick={() => update("autoScrollSpeed", Math.min(AUTO_SCROLL_MAX_SPEED, settings.autoScrollSpeed + 1))} disabled={settings.autoScrollSpeed >= AUTO_SCROLL_MAX_SPEED} aria-label="Faster auto scroll" title="Faster">+</button>
          <span className="reader-autoscroll-speed" aria-live="polite" title="Auto scroll speed">{settings.autoScrollSpeed}</span>
          <button type="button" onClick={() => update("autoScrollSpeed", Math.max(AUTO_SCROLL_MIN_SPEED, settings.autoScrollSpeed - 1))} disabled={settings.autoScrollSpeed <= AUTO_SCROLL_MIN_SPEED} aria-label="Slower auto scroll" title="Slower">−</button>
        </>}
        <button type="button" className="reader-autoscroll-toggle" onClick={() => setAutoScrolling(value => !value)} aria-pressed={autoScrolling} aria-label={autoScrolling ? "Pause auto scroll" : "Start auto scroll"} title={(autoScrolling ? "Pause" : "Start") + " auto scroll (Shift + Space)"}>{autoScrolling ? <Pause size={16}/> : <Play size={16}/>}</button>
      </>}
    </div>

    <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
      <SheetContent side="right" className={`reader-sheet reader-sheet-right reader-sheet-theme-${settings.theme}`} overlayClassName="reader-sheet-overlay">
        <SheetHeader className="reader-sheet-header"><div><span className="reader-eyebrow">FICTION LIBRARY</span><SheetTitle className="reader-sheet-title">Menu</SheetTitle></div></SheetHeader>
        <SheetDescription className="sr-only">Go to the story details, library, favorites, publishing or management pages.</SheetDescription>
        <nav aria-label="Main navigation" className="reader-sheet-chapters reader-menu-links">
          <SheetClose asChild><Link href={storyHref}><span className="reader-menu-item"><ArrowLeft size={16}/>Back to story details</span></Link></SheetClose>
          {mainLinks.map(({ href, label, icon: Icon }) => <SheetClose asChild key={href}><Link href={href}><span className="reader-menu-item"><Icon size={16}/>{label}</span></Link></SheetClose>)}
        </nav>
      </SheetContent>
    </Sheet>

    <Sheet open={tocOpen} onOpenChange={setTocOpen}>
      <SheetContent side="left" className={`reader-sheet reader-sheet-theme-${settings.theme}`} overlayClassName="reader-sheet-overlay">
        <SheetHeader className="reader-sheet-header"><div><span className="reader-eyebrow">STORY GUIDE</span><SheetTitle className="reader-sheet-title">{projectTitle}</SheetTitle></div></SheetHeader>
        <SheetDescription className="sr-only">Chapter list and story information for {projectTitle}.</SheetDescription>
        <div className="reader-sheet-info"><p>{volumeTitle}</p><span>{wordCount.toLocaleString()} words in this chapter</span>{tags.length > 0 && <div className="reader-tags">{tags.map(tag => <span key={tag}>{tag}</span>)}</div>}</div>
        <Button asChild variant="outline" className="reader-sheet-back"><Link href={storyHref} onClick={() => setTocOpen(false)}><ArrowLeft size={15}/> Back to story details</Link></Button>
        <Separator className="my-3"/>
        {volumes.length > 1 ? <>
          <h3 className="reader-sheet-section-title"><Layers size={11} className="inline"/> VOLUMES &amp; CHAPTERS</h3>
          <div className="reader-volume-list">{volumes.map(item => <details key={item.title} open={item.active} className={"reader-volume" + (item.active ? " active" : "")}>
            <summary><span className="reader-volume-name">{item.title}</span><span className="reader-volume-count">{item.chapters.length}</span><ChevronDown size={14} className="reader-volume-chevron" aria-hidden="true"/></summary>
            <nav aria-label={item.title + " chapters"} className="reader-sheet-chapters">{item.chapters.map(chapter => <Link key={chapter.href} href={chapter.href} onClick={() => setTocOpen(false)} aria-current={chapter.active ? "page" : undefined} className={chapter.active ? "active" : ""}><span>{chapter.title}</span>{chapter.active && <span>•</span>}</Link>)}</nav>
          </details>)}</div>
        </> : <>
          <h3 className="reader-sheet-section-title">TABLE OF CONTENTS</h3>
          <nav className="reader-sheet-chapters">{chapters.map(item => <Link key={item.href} href={item.href} onClick={() => setTocOpen(false)} className={item.active ? "active" : ""}><span>{item.title}</span>{item.active && <span>•</span>}</Link>)}</nav>
        </>}
        {authorNotes && <section className="reader-sheet-notes"><h3>AUTHOR’S NOTE</h3><p>{authorNotes}</p></section>}
        <Button type="button" variant="outline" className="reader-resume-button" onClick={() => { setTocOpen(false); resume(); }}><BookOpen size={15}/> Resume reading</Button>
      </SheetContent>
    </Sheet>

    <header className="reader-story-heading">
      <p className="reader-eyebrow">{volumeTitle} · CHAPTER {chapterNumber}</p>
      <h1 lang={shownTitle !== chapterTitle ? "th" : undefined}>{shownTitle}</h1>
      <div className="reader-story-meta"><span>{wordCount.toLocaleString()} words</span><span>·</span><span>{Math.max(1, Math.ceil(wordCount / 230))} min read</span></div>
      <div className="reader-heading-rule"/>
      {thai && translation.status !== "idle" && translation.status !== "already-thai" && <div className={"reader-translate-status" + (translation.status === "error" ? " is-error" : "")} role="status" aria-live="polite">
        {translation.status === "downloading" && <span>Downloading the Thai language model… {Math.round(translation.fraction * 100)}%</span>}
        {translation.status === "translating" && <span>กำลังแปล · Translating to Thai… {Math.round(translation.fraction * 100)}%</span>}
        {translation.status === "done" && <span>แปลอัตโนมัติ · Machine translated on this device</span>}
        {translation.status === "needs-download" && <><span>Thai needs a one-time language download.</span><button type="button" onClick={() => setTranslateAttempt(value => value + 1)}>Download</button></>}
        {translation.status === "error" && <><span>{translation.message}</span><button type="button" onClick={() => setTranslateAttempt(value => value + 1)}>Retry</button></>}
        <button type="button" onClick={() => setThai(false)}>{translateBusy ? "Cancel" : "Show original"}</button>
      </div>}
    </header>
    {authorNotes && <Accordion type="single" collapsible className="reader-author-note"><AccordionItem value="author-note"><AccordionTrigger className="reader-author-note-trigger">Author’s note</AccordionTrigger><AccordionContent className="reader-author-note-content">{authorNotes}</AccordionContent></AccordionItem></Accordion>}
    <article className={"reader-prose " + (settings.font === "sans" ? "reader-prose-sans" : "")} style={canvasStyle} lang={shownMarkdown !== markdown ? "th" : undefined}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>{shownMarkdown}</ReactMarkdown>
    </article>
    {authorNotes && <Accordion type="single" collapsible className="reader-author-note reader-author-note-bottom"><AccordionItem value="author-note"><AccordionTrigger className="reader-author-note-trigger">Author’s note · End of chapter</AccordionTrigger><AccordionContent className="reader-author-note-content">{authorNotes}</AccordionContent></AccordionItem></Accordion>}
    <footer className="reader-bottom">
      <div className="reader-bottom-progress"><span>{Math.round(progress)}% read</span><div><i style={{ width: progress + "%" }}/></div></div>
      <nav className="reader-chapter-nav" aria-label="Chapter navigation">
        {previous ? <Button asChild variant="ghost" className="reader-chapter-link"><Link href={previous.href}><ChevronLeft size={16}/><span><small>PREVIOUS</small><strong>{previous.title}</strong></span></Link></Button> : <span/>}
        {next ? <Button asChild variant="ghost" className="reader-chapter-link next"><Link href={next.href}><span><small>NEXT CHAPTER</small><strong>{next.title}</strong></span><ChevronRight size={16}/></Link></Button> : <Button asChild variant="ghost" className="reader-chapter-link next"><Link href={"/projects/" + projectSlug}><span><small>END OF VOLUME</small><strong>Back to story details</strong></span><ChevronRight size={16}/></Link></Button>}
      </nav>
    </footer>
  </div>;
}
