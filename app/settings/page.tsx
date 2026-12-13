"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Check, Monitor, Moon, Palette, Sun } from "lucide-react";
import { useAppearance } from "@/components/theme-provider";
import { AUTO_SCROLL_MAX_SPEED, AUTO_SCROLL_MIN_SPEED, READER_FONTS, READER_THEMES, readerFontCss } from "@/lib/reader-preferences";
import { useReaderSettings, type ReaderFont, type ReaderTheme } from "@/hooks/use-reader-settings";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { HEX_COLOR } from "@/lib/accent-color";
import { Select } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Label } from "@/components/ui/label";

const accents = [
  { id: "gold", label: "Warm gold", color: "#b28a52" },
  { id: "rose", label: "Rose", color: "#c77f98" },
  { id: "blue", label: "Ocean blue", color: "#7c9ec5" },
  { id: "emerald", label: "Emerald", color: "#6eaa91" },
  { id: "violet", label: "Violet", color: "#9b86df" },
  { id: "coral", label: "Vibrant coral", color: "#f05a46" },
  { id: "tangerine", label: "Tangerine", color: "#f38b45" },
  { id: "teal", label: "Teal", color: "#36c9b0" },
  { id: "indigo", label: "Indigo", color: "#6158f5" },
  { id: "magenta", label: "Magenta", color: "#e34a99" },
  { id: "sky", label: "Sky blue", color: "#16a9e8" },
  { id: "cobalt", label: "Cobalt", color: "#3478f6" },
  { id: "yellow", label: "Sunshine yellow", color: "#f2c300" },
  { id: "orange", label: "Bright orange", color: "#ef7627" },
  { id: "lime", label: "Lime green", color: "#82c91e" },
  { id: "forest", label: "Forest green", color: "#25a765" },
  { id: "red", label: "Vivid red", color: "#e03a3a" },
  { id: "crimson", label: "Crimson", color: "#d11a4a" },
  { id: "ruby", label: "Ruby", color: "#b0275a" },
  { id: "pink", label: "Bright pink", color: "#ee4f8a" },
  { id: "blush", label: "Blush pink", color: "#ea8fa2" },
  { id: "brown", label: "Warm brown", color: "#9a6240" },
  { id: "chocolate", label: "Dark chocolate", color: "#6b4235" },
  { id: "caramel", label: "Caramel", color: "#c98a4b" },
  { id: "purple", label: "Royal purple", color: "#9a4fe0" },
  { id: "plum", label: "Plum", color: "#8c3a7a" },
  { id: "lavender", label: "Lavender", color: "#9a87dc" },
  { id: "lightblue", label: "Light blue", color: "#6db3f2" },
  { id: "darkblue", label: "Dark blue", color: "#2a4aa8" },
  { id: "vibrantblue", label: "Vibrant blue", color: "#0a63ff" }
] as const;
export default function SettingsPage() {
  const { mode, accent, customAccent, setMode, setAccent, setCustomAccent } = useAppearance();
  const [hexDraft, setHexDraft] = useState(customAccent);
  useEffect(() => { setHexDraft(customAccent); }, [customAccent]);
  const { settings: reader, update: updateReader, ready } = useReaderSettings();

  const modes = [{ id: "light", label: "Light", Icon: Sun }, { id: "dark", label: "Dark", Icon: Moon }, { id: "system", label: "System", Icon: Monitor }] as const;
  return <main className="collection-page settings-page">
    <div className="page-heading"><div><p className="section-eyebrow">YOUR READING ENVIRONMENT</p><h1>Preferences</h1><p>Set the atmosphere of the library, then fine-tune the page where your stories live. Preferences are saved in this browser.</p></div></div>

    <Card className="settings-card"><CardHeader><CardTitle>Application appearance</CardTitle><CardDescription>Control the look and feel of the library interface.</CardDescription></CardHeader><CardContent>
      <p className="text-[10px] uppercase tracking-[.2em] text-accent">01 · Application appearance</p>
      <h2 className="mt-2 font-editorial text-2xl">Library theme</h2>
      <p className="mt-2 text-sm text-[var(--app-muted)]">Controls the interface around your books.</p>
      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        {modes.map(item => <Button key={item.id} type="button" variant="outline" onClick={() => setMode(item.id)} aria-pressed={mode === item.id} className={`flex min-h-14 h-auto items-center justify-between px-4 py-3 text-sm !bg-[var(--app-panel)] ${mode === item.id ? "border-[var(--app-accent)] !bg-[var(--app-soft)] text-accent" : "border-[var(--app-border)] !text-[var(--app-muted)] hover:!bg-[var(--app-soft)] hover:!text-[var(--app-fg)]"}`}>
          <span className="flex items-center gap-2"><item.Icon size={17}/>{item.label}</span>{mode === item.id && <Check size={16}/>}
        </Button>)}
      </div>
      <h3 className="mt-8 text-sm font-medium">Accent color</h3>
      <p className="mt-1 text-xs text-[var(--app-muted)]">Used for links, active controls and small highlights.</p>
      <div className="mt-4 flex flex-wrap gap-3">
        {accents.map(item => <Button key={item.id} type="button" variant="outline" onClick={() => setAccent(item.id)} aria-label={item.label} aria-pressed={accent === item.id} title={item.label} className={`h-auto gap-2 px-3 py-2 text-xs !bg-[var(--app-panel)] ${accent === item.id ? "border-[var(--app-accent)] !text-[var(--app-fg)]" : "border-[var(--app-border)] !text-[var(--app-muted)] hover:!bg-[var(--app-soft)] hover:!text-[var(--app-fg)]"}`}>
          <span className="h-4 w-4 rounded-full" style={{ backgroundColor: item.color }}/>{item.label}{accent === item.id && <Check size={13}/>}
        </Button>)}
      </div>
      <div className="custom-accent" data-active={accent === "custom"}>
        <label className="custom-accent-picker btn-accent" title="Open the color palette">
          <input type="color" value={customAccent} onChange={event => setCustomAccent(event.target.value)} aria-label="Choose a custom accent color"/>
          <Palette size={18} aria-hidden="true"/>
        </label>
        <div className="min-w-0 flex-1">
          <p className="custom-accent-title">Custom color{accent === "custom" && <Check size={14} aria-hidden="true"/>}<span className="custom-accent-dot" style={{ backgroundColor: customAccent }} title={"Saved custom color " + customAccent}/></p>
          <p className="custom-accent-note">Open the palette to pick any color. It is adjusted automatically so text stays readable in light and dark mode.</p>
        </div>
        <Input value={hexDraft} onChange={event => { const value = event.target.value.startsWith("#") ? event.target.value : "#" + event.target.value; setHexDraft(value.slice(0, 7)); if (HEX_COLOR.test(value)) setCustomAccent(value); }} maxLength={7} spellCheck={false} aria-label="Custom color hex code" aria-invalid={!HEX_COLOR.test(hexDraft)} className="custom-accent-hex" placeholder="#8b5cf6"/>
      </div>
    </CardContent></Card><Card className="settings-card"><CardHeader><CardTitle>Your reading page</CardTitle><CardDescription>Fine-tune typography and page tone for long reading sessions.</CardDescription></CardHeader><CardContent>
      <p className="text-[10px] uppercase tracking-[.2em] text-accent">02 · Reading appearance</p>
      <h2 className="mt-2 font-editorial text-2xl">Your reading page</h2>
      <p className="mt-2 text-sm text-[var(--app-muted)]">These settings are shared with the controls inside every chapter.</p>
      <div className="mt-6 grid gap-5 sm:grid-cols-2">
        <label className="reader-setting-label sm:col-span-2">Reading font <span className="font-normal text-[var(--app-muted)]">· English and Thai · อังกฤษและไทย</span><Select value={reader.font} onChange={event => updateReader("font", event.target.value as ReaderFont)} className="reader-select mt-2">{READER_FONTS.map(font => <option key={font.value} value={font.value}>{font.label} ({font.note})</option>)}</Select><span className="thai-font-preview" style={{ fontFamily: readerFontCss(reader.font) }}>She whispered, “Come home.” · จงอินวางชามซุปสาหร่ายลงบนโต๊ะได้ทันก่อนแม่จะเห็น</span></label>
        <label className="reader-setting-label">Font size · {reader.fontSize}px<Slider min={12} max={28} step={1} value={[reader.fontSize]} onValueChange={value => updateReader("fontSize", value[0] ?? reader.fontSize)} className="mt-3"/></label>
        <label className="reader-setting-label">Line spacing<Select value={String(reader.lineHeight)} onChange={event => updateReader("lineHeight", Number(event.target.value))} className="reader-select mt-2"><option value="1.55">Compact</option><option value="1.7">Close</option><option value="1.85">Comfortable</option><option value="2">Relaxed</option><option value="2.1">Wide</option></Select></label>
        <label className="reader-setting-label">Paragraph spacing<Select value={String(reader.paragraphSpace)} onChange={event => updateReader("paragraphSpace", Number(event.target.value))} className="reader-select mt-2"><option value="1">Compact</option><option value="1.25">Close</option><option value="1.45">Comfortable</option><option value="1.7">Relaxed</option><option value="2">Wide</option></Select></label>
        <label className="reader-setting-label">Text alignment<Select value={reader.textAlign} onChange={event => updateReader("textAlign", event.target.value as "left" | "justify")} className="reader-select mt-2"><option value="left">Left</option><option value="justify">Justified (even right edge)</option></Select></label>
        <label className="reader-setting-label">Swipe for chapters (phones)<Select value={reader.swipeChapters ? "on" : "off"} onChange={event => updateReader("swipeChapters", event.target.value === "on")} className="reader-select mt-2"><option value="on">Enabled — swipe left / right on the text</option><option value="off">Disabled</option></Select></label>
        <label className="reader-setting-label">Tap page edges to scroll<Select value={reader.tapToScroll ? "on" : "off"} onChange={event => updateReader("tapToScroll", event.target.value === "on")} className="reader-select mt-2"><option value="off">Disabled</option><option value="on">Enabled — tap left / right third of the text</option></Select></label>
        <label className="reader-setting-label">Auto scroll<Select value={reader.autoScroll ? "on" : "off"} onChange={event => updateReader("autoScroll", event.target.value === "on")} className="reader-select mt-2"><option value="off">Disabled</option><option value="on">Enabled — show play button in chapters</option></Select></label>
        <label className="reader-setting-label">Auto scroll speed · {reader.autoScrollSpeed}<Slider min={AUTO_SCROLL_MIN_SPEED} max={AUTO_SCROLL_MAX_SPEED} step={1} value={[reader.autoScrollSpeed]} onValueChange={value => updateReader("autoScrollSpeed", value[0] ?? reader.autoScrollSpeed)} className="mt-3"/></label>
        <label className="reader-setting-label sm:col-span-2">Auto translate to Thai<Select value={reader.translateThai ? "on" : "off"} onChange={event => updateReader("translateThai", event.target.value === "on")} className="reader-select mt-2"><option value="off">Disabled — show the original text</option><option value="on">Enabled — open every chapter in Thai</option></Select><span className="mt-1 block text-xs font-normal text-[var(--app-muted)]">Translated on your device by the browser (desktop Chrome 138 or newer). You can switch any chapter back with the ไทย button in the reader.</span></label>
      </div>
      <h3 className="mt-7 text-sm font-medium">Reading page tone</h3>
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {READER_THEMES.map(theme => <Button key={theme} type="button" variant="outline" onClick={() => updateReader("theme", theme)} aria-pressed={reader.theme === theme} className={`reader-theme-choice reader-choice-${theme} h-12 ${reader.theme === theme ? "reader-choice-active" : ""}`}>{theme[0].toUpperCase() + theme.slice(1)}</Button>)}
      </div>
      <p className="mt-4 text-xs text-[var(--app-muted)]">{ready ? "Your reading preferences are saved." : "Loading saved preferences…"}</p>
    </CardContent></Card>
    <Button asChild variant="link" className="mt-7 px-0"><Link href="/projects">← Back to library</Link></Button>
  </main>;
}
