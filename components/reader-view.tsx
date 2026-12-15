"use client";

import { confirmDialog, promptDialog } from "@/lib/dialog";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowLeft, ArrowUp, Bookmark, BookmarkCheck, BookOpen, ChevronDown, ChevronLeft, ChevronRight, Check, ChevronUp, Highlighter, Languages, Layers, List, Menu, NotebookPen, Pause, Play, Settings2, Trash2, Eraser } from "lucide-react";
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
import { AUTO_SCROLL_MAX_SPEED, AUTO_SCROLL_MIN_SPEED, READER_FONTS, READER_THEMES, readerFontCss } from "@/lib/reader-preferences";
import { links as mainLinks } from "@/lib/nav-links";
import { countWords } from "@/lib/word-count";
import { withoutRepeatedTitle } from "@/lib/chapter-text";
import { rangeForHighlight, rangeForSearch, selectionInside, useHighlights, type Highlight as SavedHighlight } from "@/hooks/use-highlights";
import { keepThaiNamesTogether } from "@/lib/thai-line-breaks";
import { remarkInlineFormatting } from "@/lib/inline-formatting";

// A chapter written in Thai is marked lang="th": the browser then uses Thai line-breaking rules (see globals.css).
const THAI_TEXT = /[\u0E00-\u0E7F]/;
import { rehypeGlossary } from "@/lib/glossary";
import { LanguageSwitch } from "@/components/language-switch";
import type { LinkedProject } from "@/lib/linked-project";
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
  /** Thai character names never broken across lines (Manage → Edit story). */
  characterNames?: string[];
  /** Names with a short note, shown when the name is tapped in the text. */
  characterNotes?: { name: string; note: string }[];
  /** The same story in another language (a separate, linked project). */
  linked?: LinkedProject | null;
  /** Words in the chapters after this one in the same volume, for "time left in this volume". */
  laterWordsInVolume?: number;
};
const markdownComponents: Components = { h1: ({children}) => <h2>{children}</h2>, h2: ({children}) => <h2>{children}</h2>, h3: ({children}) => <h3>{children}</h3> };

export default function ReaderView(props: Props) {
  const { markdown: rawMarkdown, projectSlug, volumeSlug, chapterSlug, projectTitle, volumeTitle, chapterTitle, chapterNumber, chapterTotal, chapters, volumes = [], tags = [], authorNotes, previous, next } = props;
  // The page title already shows the chapter title; drop the same heading at the top of the text (DOCX uploads have it).
  const markdown = useMemo(() => withoutRepeatedTitle(rawMarkdown, props.chapterTitle), [rawMarkdown, props.chapterTitle]);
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
  const articleRef = useRef<HTMLElement>(null);
  const { highlights, add: addHighlight, saveNote, remove: removeHighlight } = useHighlights(chapterKey);
  // Text selected in the chapter, shown with a small Highlight / Add note bar underneath.
  const [selectionTool, setSelectionTool] = useState<{ text: string; occurrence: number; top: number; left: number } | null>(null);
  const [noteDraft, setNoteDraft] = useState<string | null>(null);
  const { progress: savedProgress } = useReaderState();
  const saved = chapterProgressOf(savedProgress, chapterKey);
  const bookmark = saved.bookmark;
  // ✓ in the chapter list for chapters read to the end ("/read/p/v/c" → key "p:v:c").
  const isRead = (href: string) => (savedProgress[href.replace(/^\/read\//, "").split(/[?#]/)[0].split("/").join(":")]?.percent ?? 0) >= 95;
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
  // Thai: stop lines breaking inside names the browser's word dictionary does not know (display only).
  const characterNames = props.characterNames;
  const characterNotes = props.characterNotes;
  const rehypePlugins = useMemo(() => characterNotes?.length ? [[rehypeGlossary, { entries: characterNotes }]] as any : [], [characterNotes]);
  const [glossaryPopup, setGlossaryPopup] = useState<{ name: string; note: string; top: number; left: number } | null>(null);
  useEffect(() => { setGlossaryPopup(null); }, [chapterKey]);
  const displayMarkdown = useMemo(() => keepThaiNamesTogether(shownMarkdown, characterNames), [shownMarkdown, characterNames]);
  const translatedView = shownMarkdown !== markdown;

  // Paint saved highlights with the CSS Custom Highlight API (no change to the chapter's DOM). Not on a translation,
  // whose words differ from the saved ones.
  useEffect(() => {
    const article = articleRef.current;
    if (!article || typeof CSS === "undefined" || !("highlights" in CSS) || translatedView) return;
    const plain: Range[] = [], noted: Range[] = [];
    for (const highlight of highlights) {
      const range = rangeForHighlight(article, highlight);
      if (range) (highlight.note ? noted : plain).push(range);
    }
    CSS.highlights.set("reader-highlight", new Highlight(...plain));
    CSS.highlights.set("reader-note", new Highlight(...noted));
    return () => { CSS.highlights.delete("reader-highlight"); CSS.highlights.delete("reader-note"); };
  }, [highlights, displayMarkdown, translatedView]);

  useEffect(() => {
    let timer = 0;
    const onChange = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const article = articleRef.current;
        const picked = article && !translatedView ? selectionInside(article) : null;
        if (!picked) { setSelectionTool(current => noteDraft !== null ? current : null); return; }
        setNoteDraft(null);
        setSelectionTool({ text: picked.text, occurrence: picked.occurrence, top: Math.min(window.innerHeight - 60, picked.rect.bottom + 10), left: Math.min(window.innerWidth - 120, Math.max(120, picked.rect.left + picked.rect.width / 2)) });
      }, 250);
    };
    document.addEventListener("selectionchange", onChange);
    return () => { document.removeEventListener("selectionchange", onChange); window.clearTimeout(timer); };
  }, [translatedView, noteDraft]);
  useEffect(() => { setSelectionTool(null); setNoteDraft(null); }, [chapterKey]);

  // Opened from the Search page (?find=words): scroll to the first match and mark it.
  useEffect(() => {
    const find = new URLSearchParams(window.location.search).get("find");
    const article = articleRef.current;
    if (!find || !article || translatedView) return;
    const range = rangeForSearch(article, find);
    if (!range) return;
    if (typeof CSS !== "undefined" && "highlights" in CSS) CSS.highlights.set("reader-find", new Highlight(range));
    const timer = window.setTimeout(() => window.scrollTo({ top: window.scrollY + range.getBoundingClientRect().top - window.innerHeight / 3, behavior: "smooth" }), 150);
    return () => { window.clearTimeout(timer); if (typeof CSS !== "undefined" && "highlights" in CSS) CSS.highlights.delete("reader-find"); };
  }, [displayMarkdown, translatedView]);

  async function saveSelection(note?: string) {
    if (!selectionTool) return;
    if (await addHighlight(selectionTool.text, selectionTool.occurrence, note)) {
      window.getSelection()?.removeAllRanges();
      setSelectionTool(null); setNoteDraft(null);
    }
  }
  function jumpTo(highlight: SavedHighlight) {
    const range = articleRef.current ? rangeForHighlight(articleRef.current, highlight) : null;
    setTocOpen(false);
    if (range) window.setTimeout(() => window.scrollBy({ top: range.getBoundingClientRect().top - window.innerHeight / 3, behavior: "smooth" }), 250);
  }
  const shownTitle = thai && translation.status === "done" ? translation.title : chapterTitle;
  const translateBusy = translation.status === "downloading" || translation.status === "translating";

  const wordCount = useMemo(() => countWords(markdown.replace(/[#>*_~\[\]()!|-]/g, " ")), [markdown]);
  // Time left at about 230 words a minute: in this chapter (from how far you have scrolled) and in the volume.
  const formatMinutes = (minutes: number) => minutes < 1 ? "under a minute" : minutes < 60 ? `${Math.round(minutes)} min` : `${Math.floor(minutes / 60)} h${Math.round(minutes % 60) ? " " + Math.round(minutes % 60) + " min" : ""}`;
  const minutesLeftInChapter = wordCount * (1 - progress / 100) / 230;
  const laterWords = props.laterWordsInVolume ?? 0;
  const timeLeft = `${formatMinutes(minutesLeftInChapter)} left in chapter` + (laterWords > 0 ? ` · ${formatMinutes(minutesLeftInChapter + laterWords / 230)} left in volume` : "");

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

  // ← / → open the previous / next chapter (not while typing, or while a panel is open).
  const router = useRouter();
  const panelOpen = tocOpen || menuOpen || settingsOpen;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (panelOpen || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true'], [role='slider']")) return;
      const link = event.key === "ArrowLeft" ? previous : next;
      if (!link) return;
      event.preventDefault();
      router.push(link.href);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [panelOpen, previous, next, router]);

  // The tap zones are invisible, so they light up for a moment when the setting is turned on.
  const [tapZonesVisible, setTapZonesVisible] = useState(false);
  const tapZonesTimer = useRef(0);
  function flashTapZones() {
    window.clearTimeout(tapZonesTimer.current);
    setTapZonesVisible(true);
    tapZonesTimer.current = window.setTimeout(() => setTapZonesVisible(false), 2200);
  }
  useEffect(() => () => window.clearTimeout(tapZonesTimer.current), []);

  // Phones: a quick horizontal swipe on the text opens the previous (swipe right) / next (swipe left) chapter.
  const swipeStart = useRef<{ x: number; y: number; time: number } | null>(null);
  function onTouchStart(event: React.TouchEvent) {
    swipeStart.current = settings.swipeChapters && event.touches.length === 1 ? { x: event.touches[0].clientX, y: event.touches[0].clientY, time: Date.now() } : null;
  }
  function onTouchEnd(event: React.TouchEvent) {
    const start = swipeStart.current;
    swipeStart.current = null;
    if (!start || window.getSelection()?.toString()) return;
    const dx = event.changedTouches[0].clientX - start.x, dy = event.changedTouches[0].clientY - start.y;
    if (Date.now() - start.time > 600 || Math.abs(dx) < 90 || Math.abs(dy) > Math.abs(dx) * 0.5) return;
    const link = dx > 0 ? previous : next;
    if (link) router.push(link.href);
  }

  // Optional tap zones: tapping the left or right edge of the text scrolls one screen up / down.
  function onTextClick(event: React.MouseEvent<HTMLElement>) {
    // A character name with a note (see lib/glossary.ts): show the note instead of scrolling.
    const term = (event.target as HTMLElement).closest<HTMLElement>(".glossary-term");
    if (term && !window.getSelection()?.toString()) {
      const rect = term.getBoundingClientRect();
      setGlossaryPopup(current => current?.name === term.dataset.name ? null : { name: term.dataset.name ?? "", note: term.dataset.note ?? "", top: Math.min(window.innerHeight - 120, rect.bottom + 8), left: Math.min(window.innerWidth - 150, Math.max(150, rect.left + rect.width / 2)) });
      return;
    }
    if (glossaryPopup) { setGlossaryPopup(null); return; }
    if (!settings.tapToScroll || event.button !== 0) return;
    if ((event.target as HTMLElement).closest("a, button, summary, input")) return;
    if (window.getSelection()?.toString()) return; // selecting text, not tapping
    const x = event.clientX / window.innerWidth;
    if (x < 0.3) pageScroll(-1);
    else if (x > 0.7) pageScroll(1);
  }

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
    // One font for English and Thai (Reader settings → Font).
    fontFamily: readerFontCss(settings.font)
  } as CSSProperties & { "--reader-paragraph-gap": string };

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
            <label className="reader-popover-select-label reader-font-select">Font <span className="reader-font-hint">· English and Thai · อังกฤษและไทย</span><Select value={settings.font} onChange={event => update("font", event.target.value as ReaderFont)} className="reader-popover-select">{READER_FONTS.map(font => <option key={font.value} value={font.value}>{font.label} ({font.note})</option>)}</Select></label>
            <p className="reader-font-preview" style={{ fontFamily: canvasStyle.fontFamily }}>Aa Bb 123 · ภาษาไทยอ่านสบายตา</p>
            <div className="reader-slider-label"><span>Font size</span><span>{settings.fontSize}px</span></div>
            <Slider min={12} max={28} step={1} value={[settings.fontSize]} onValueChange={value => update("fontSize", value[0] ?? settings.fontSize)} aria-label="Font size" className="my-3"/>
            <fieldset><legend>Line width</legend><ToggleGroup type="single" value={settings.width} onValueChange={value => { if (value) update("width", value as ReaderWidth); }} variant="outline" size="sm" className="reader-segmented w-full">{([{value:"narrow",label:"Narrow"},{value:"standard",label:"Standard"},{value:"wide",label:"Wide"}] as {value:ReaderWidth;label:string}[]).map(item => <ToggleGroupItem key={item.value} value={item.value}>{item.label}</ToggleGroupItem>)}</ToggleGroup></fieldset>
            <label className="reader-popover-select-label">Line spacing<Select value={String(settings.lineHeight)} onChange={event => update("lineHeight", Number(event.target.value))} className="reader-popover-select"><option value="1.55">Compact</option><option value="1.7">Close</option><option value="1.85">Comfortable</option><option value="2">Relaxed</option><option value="2.1">Wide</option></Select></label>
            <label className="reader-popover-select-label">Paragraph spacing<Select value={String(settings.paragraphSpace)} onChange={event => update("paragraphSpace", Number(event.target.value))} className="reader-popover-select"><option value="1">Compact</option><option value="1.25">Close</option><option value="1.45">Comfortable</option><option value="1.7">Relaxed</option><option value="2">Wide</option></Select></label>
            <fieldset className="mt-4"><legend>Auto translate to Thai</legend><ToggleGroup type="single" value={settings.translateThai ? "on" : "off"} onValueChange={value => { if (value) update("translateThai", value === "on"); }} variant="outline" size="sm" className="reader-segmented w-full"><ToggleGroupItem value="off">Disabled</ToggleGroupItem><ToggleGroupItem value="on">Enabled</ToggleGroupItem></ToggleGroup></fieldset>
            {translateSupported && <div className="reader-translate-cache"><span>{cachedTranslationCount() ? `${cachedTranslationCount()} translated ${cachedTranslationCount() === 1 ? "chapter" : "chapters"} kept in memory (up to ${MAX_CACHED_CHAPTERS})` : "No translations kept in memory"}</span><button type="button" disabled={!cachedTranslationCount() || translateBusy} onClick={() => { clearTranslations(); setCacheVersion(value => value + 1); }} title={translateBusy ? "Wait for the current translation to finish" : undefined}>Clear</button></div>}
            {!translateSupported && <p className="reader-autoscroll-hint">This browser can’t translate on the device (needs desktop Chrome 138+). On iPhone, use Safari’s <strong>aA</strong> menu → <strong>Translate to Thai</strong>.</p>}
            <fieldset className="mt-4"><legend>Text alignment</legend><ToggleGroup type="single" value={settings.textAlign} onValueChange={value => { if (value) update("textAlign", value as "left" | "justify"); }} variant="outline" size="sm" className="reader-segmented w-full"><ToggleGroupItem value="left">Left</ToggleGroupItem><ToggleGroupItem value="justify">Justified</ToggleGroupItem></ToggleGroup></fieldset>
            <fieldset className="mt-4"><legend>Swipe for chapters (phones)</legend><ToggleGroup type="single" value={settings.swipeChapters ? "on" : "off"} onValueChange={value => { if (value) update("swipeChapters", value === "on"); }} variant="outline" size="sm" className="reader-segmented w-full"><ToggleGroupItem value="off">Disabled</ToggleGroupItem><ToggleGroupItem value="on">Enabled</ToggleGroupItem></ToggleGroup></fieldset>
            <p className="reader-autoscroll-hint">Swipe left on the text for the next chapter, right for the previous one.</p>
            <fieldset className="mt-4"><legend>Tap page edges to scroll</legend><ToggleGroup type="single" value={settings.tapToScroll ? "on" : "off"} onValueChange={value => { if (value) { update("tapToScroll", value === "on"); if (value === "on") flashTapZones(); } }} variant="outline" size="sm" className="reader-segmented w-full"><ToggleGroupItem value="off">Disabled</ToggleGroupItem><ToggleGroupItem value="on">Enabled</ToggleGroupItem></ToggleGroup></fieldset>
            <p className="reader-autoscroll-hint">{settings.tapToScroll ? <>Tap the left third of the text to go up a screen, the right third to go down. <button type="button" className="reader-hint-link" onClick={flashTapZones}>Show the zones</button><br/></> : ""}Keyboard: ← / → for the previous / next chapter.</p>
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
        {props.linked && <LanguageSwitch linked={props.linked} className="reader-sheet-language" onNavigate={() => setTocOpen(false)}/>}
        <Button asChild variant="outline" className="reader-sheet-back"><Link href={storyHref} onClick={() => setTocOpen(false)}><ArrowLeft size={15}/> Back to story details</Link></Button>
        <Separator className="my-3"/>
        {volumes.length > 1 ? <>
          <h3 className="reader-sheet-section-title"><Layers size={11} className="inline"/> VOLUMES &amp; CHAPTERS</h3>
          <div className="reader-volume-list">{volumes.map(item => <details key={item.title} open={item.active} className={"reader-volume" + (item.active ? " active" : "")}>
            <summary><span className="reader-volume-name">{item.title}</span><span className="reader-volume-count">{item.chapters.length}</span><ChevronDown size={14} className="reader-volume-chevron" aria-hidden="true"/></summary>
            <nav aria-label={item.title + " chapters"} className="reader-sheet-chapters">{item.chapters.map(chapter => <Link key={chapter.href} href={chapter.href} onClick={() => setTocOpen(false)} aria-current={chapter.active ? "page" : undefined} className={chapter.active ? "active" : ""}><span>{chapter.title}</span>{chapter.active ? <span>•</span> : isRead(chapter.href) && <Check size={14} className="reader-chapter-read" aria-label="Read"/>}</Link>)}</nav>
          </details>)}</div>
        </> : <>
          <h3 className="reader-sheet-section-title">TABLE OF CONTENTS</h3>
          <nav className="reader-sheet-chapters">{chapters.map(item => <Link key={item.href} href={item.href} onClick={() => setTocOpen(false)} className={item.active ? "active" : ""}><span>{item.title}</span>{item.active && <span>•</span>}</Link>)}</nav>
        </>}
        {authorNotes && <section className="reader-sheet-notes"><h3>AUTHOR’S NOTE</h3><p>{authorNotes}</p></section>}
        <section className="reader-highlights">
          <h3 className="reader-sheet-section-title"><Highlighter size={11} className="inline"/> HIGHLIGHTS &amp; NOTES {highlights.length > 0 && `(${highlights.length})`}</h3>
          {highlights.length ? <ul>{highlights.map(item => <li key={item.id}>
            <button type="button" className="reader-highlight-quote" onClick={() => jumpTo(item)} title="Show in the chapter">“{item.text}”</button>
            {item.note && <p className="reader-highlight-note">{item.note}</p>}
            <div className="reader-highlight-actions">
              <button type="button" onClick={async () => { const note = await promptDialog({ title: item.note ? "Edit note" : "Add note", message: `“${item.text.length > 120 ? item.text.slice(0, 120) + "…" : item.text}”`, defaultValue: item.note, multiline: true, maxLength: 2000, placeholder: "Your note…", confirmLabel: "Save note" }); if (note !== null) void saveNote(item.id, note); }}><NotebookPen size={13}/>{item.note ? "Edit note" : "Add note"}</button>
              {item.note && <button type="button" onClick={async () => { if (await confirmDialog({ title: "Delete this note?", message: "The highlight stays.", confirmLabel: "Delete note", danger: true })) void saveNote(item.id, ""); }}><Eraser size={13}/>Delete note</button>}
              <button type="button" onClick={() => void removeHighlight(item.id)}><Trash2 size={13}/>Delete highlight</button>
            </div>
          </li>)}</ul> : <p className="reader-highlight-empty">Select text in the chapter to highlight it or add a note.</p>}
          <Link href="/highlights" className="reader-highlight-all" onClick={() => setTocOpen(false)}>All highlights &amp; notes →</Link>
        </section>
        <Button type="button" variant="outline" className="reader-resume-button" onClick={() => { setTocOpen(false); resume(); }}><BookOpen size={15}/> Resume reading</Button>
      </SheetContent>
    </Sheet>

    <header className="reader-story-heading" lang={THAI_TEXT.test(props.chapterTitle) ? "th" : undefined}>
      <p className="reader-eyebrow">{volumeTitle} · CHAPTER {chapterNumber}</p>
      <h1>{shownTitle}</h1>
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
    <article ref={articleRef} className="reader-prose" style={{ ...canvasStyle, textAlign: settings.textAlign, hyphens: settings.textAlign === "justify" ? "auto" : "manual" }} onClick={onTextClick} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} lang={shownMarkdown !== markdown || THAI_TEXT.test(markdown) ? "th" : undefined} onCopy={event => {
      const selected = window.getSelection()?.toString() ?? "";
      if (!selected.includes("\u2060")) return;
      event.preventDefault();
      event.clipboardData.setData("text/plain", selected.replaceAll("\u2060", ""));
    }}>
      <ReactMarkdown remarkPlugins={[remarkGfm, remarkInlineFormatting]} rehypePlugins={rehypePlugins} components={markdownComponents}>{displayMarkdown}</ReactMarkdown>
    </article>
    {authorNotes && <Accordion type="single" collapsible className="reader-author-note reader-author-note-bottom"><AccordionItem value="author-note"><AccordionTrigger className="reader-author-note-trigger">Author’s note · End of chapter</AccordionTrigger><AccordionContent className="reader-author-note-content">{authorNotes}</AccordionContent></AccordionItem></Accordion>}
    {glossaryPopup && <div className="reader-glossary-popup" role="dialog" aria-label={glossaryPopup.name} style={{ top: glossaryPopup.top, left: glossaryPopup.left }}>
      <strong>{glossaryPopup.name}</strong><p>{glossaryPopup.note}</p>
      <button type="button" onClick={() => setGlossaryPopup(null)} aria-label="Close">×</button>
    </div>}
    {tapZonesVisible && <div className="reader-tap-zones" aria-hidden="true"><span><ArrowUp size={28}/>Tap: up a screen</span><span/><span><ArrowDown size={28}/>Tap: down a screen</span></div>}
    {selectionTool && <div className="reader-selection-tool" style={{ top: selectionTool.top, left: selectionTool.left }} onMouseDown={event => { if (!(event.target as HTMLElement).closest("textarea")) event.preventDefault(); }}>
      {noteDraft === null ? <>
        <button type="button" onClick={() => void saveSelection()}><Highlighter size={14}/>Highlight</button>
        <button type="button" onClick={() => setNoteDraft("")}><NotebookPen size={14}/>Add note</button>
      </> : <form className="reader-selection-note" onSubmit={event => { event.preventDefault(); void saveSelection(noteDraft); }}>
        <textarea autoFocus value={noteDraft} onChange={event => setNoteDraft(event.target.value)} maxLength={4000} rows={3} placeholder="Your note"/>
        <div><button type="button" onClick={() => { setNoteDraft(null); setSelectionTool(null); }}>Cancel</button><button type="submit">Save note</button></div>
      </form>}
    </div>}
    <footer className="reader-bottom">
      <div className="reader-bottom-progress"><span>{Math.round(progress)}% read · {timeLeft}</span><div><i style={{ width: progress + "%" }}/></div></div>
      <nav className="reader-chapter-nav" aria-label="Chapter navigation">
        {previous ? <Button asChild variant="ghost" className="reader-chapter-link"><Link href={previous.href}><ChevronLeft size={16}/><span><small>PREVIOUS</small><strong>{previous.title}</strong></span></Link></Button> : <span/>}
        {next ? <Button asChild variant="ghost" className="reader-chapter-link next"><Link href={next.href}><span><small>NEXT CHAPTER</small><strong>{next.title}</strong></span><ChevronRight size={16}/></Link></Button> : <Button asChild variant="ghost" className="reader-chapter-link next"><Link href={"/projects/" + projectSlug}><span><small>END OF VOLUME</small><strong>Back to story details</strong></span><ChevronRight size={16}/></Link></Button>}
      </nav>
    </footer>
  </div>;
}
