"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Check, Monitor, Moon, Sun } from "lucide-react";
import { useAppearance } from "@/components/theme-provider";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Label } from "@/components/ui/label";

const accents = [
  { id: "gold", label: "Warm gold", color: "#98794d" },
  { id: "rose", label: "Rose", color: "#c77f88" },
  { id: "blue", label: "Ocean blue", color: "#7898b7" },
  { id: "emerald", label: "Emerald", color: "#719b83" },
  { id: "violet", label: "Violet", color: "#9b8bb7" }
] as const;
type ReaderTheme = "light" | "dark" | "sepia";
type ReaderFont = "Georgia" | "Palatino Linotype" | "Arial" | "system-ui";
type ReaderPreferences = { fontSize: number; lineHeight: number; paragraphSpace: number; font: ReaderFont; theme: ReaderTheme };
const READER_KEY = "fiction-reader-preferences-v2";
const READER_DEFAULTS: ReaderPreferences = { fontSize: 19, lineHeight: 1.85, paragraphSpace: 1.45, font: "Georgia", theme: "sepia" };

export default function SettingsPage() {
  const { mode, accent, setMode, setAccent } = useAppearance();
  const [reader, setReader] = useState<ReaderPreferences>(READER_DEFAULTS);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(READER_KEY) || localStorage.getItem("fiction-reader-preferences");
      if (saved) {
        const value = JSON.parse(saved) as Partial<ReaderPreferences>;
        setReader({
          fontSize: Math.min(27, Math.max(15, Number(value.fontSize) || 19)),
          lineHeight: [1.55, 1.7, 1.85, 2, 2.1].includes(Number(value.lineHeight)) ? Number(value.lineHeight) : 1.85,
          paragraphSpace: [1, 1.25, 1.45, 1.7, 2].includes(Number(value.paragraphSpace)) ? Number(value.paragraphSpace) : 1.45,
          font: ["Georgia", "Palatino Linotype", "Arial", "system-ui"].includes(value.font || "") ? value.font as ReaderFont : "Georgia",
          theme: ["light", "dark", "sepia"].includes(value.theme || "") ? value.theme as ReaderTheme : "sepia"
        });
      }
    } catch { /* Use default reading preferences. */ }
    setReady(true);
  }, []);

  function updateReader<K extends keyof ReaderPreferences>(key: K, value: ReaderPreferences[K]) {
    setReader(current => {
      const next = { ...current, [key]: value };
      try { localStorage.setItem(READER_KEY, JSON.stringify(next)); } catch { /* Keep the current session preference. */ }
      return next;
    });
  }

  const modes = [{ id: "light", label: "Light", Icon: Sun }, { id: "dark", label: "Dark", Icon: Moon }, { id: "system", label: "System", Icon: Monitor }] as const;
  return <main className="mx-auto min-h-[65vh] max-w-4xl px-5 py-12 sm:px-8 sm:py-16">
    <p className="text-[10px] uppercase tracking-[.24em] text-accent">Your reading environment</p>
    <h1 className="mt-3 font-editorial text-4xl sm:text-5xl">Preferences</h1>
    <p className="mt-4 max-w-2xl text-sm leading-7 text-[var(--app-muted)]">Set the atmosphere of the library, then fine-tune the page where your stories live. Preferences are saved in this browser.</p>

    <Card className="mt-10"><CardHeader><CardTitle>Application appearance</CardTitle><CardDescription>Control the look and feel of the library interface.</CardDescription></CardHeader><CardContent>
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
    </section>

    </CardContent></Card><Card className="mt-5"><CardHeader><CardTitle>Your reading page</CardTitle><CardDescription>Fine-tune typography and page tone for long reading sessions.</CardDescription></CardHeader><CardContent>
      <p className="text-[10px] uppercase tracking-[.2em] text-accent">02 · Reading appearance</p>
      <h2 className="mt-2 font-editorial text-2xl">Your reading page</h2>
      <p className="mt-2 text-sm text-[var(--app-muted)]">These settings are shared with the controls inside every chapter.</p>
      <div className="mt-6 grid gap-5 sm:grid-cols-2">
        <label className="reader-setting-label">Reading typeface<Select value={reader.font} onChange={event => updateReader("font", event.target.value as ReaderFont)} className="reader-select mt-2"><option value="Georgia">Georgia</option><option value="Palatino Linotype">Palatino</option><option value="Arial">Sans serif</option><option value="system-ui">System</option></Select></label>
        <label className="reader-setting-label">Font size · {reader.fontSize}px<Slider min={15} max={27} step={1} value={[reader.fontSize]} onValueChange={value => updateReader("fontSize", value[0] ?? reader.fontSize)} className="mt-3"/></label>
        <label className="reader-setting-label">Line spacing<Select value={String(reader.lineHeight)} onChange={event => updateReader("lineHeight", Number(event.target.value))} className="reader-select mt-2"><option value="1.55">Compact</option><option value="1.7">Close</option><option value="1.85">Comfortable</option><option value="2">Relaxed</option><option value="2.1">Wide</option></Select></label>
        <label className="reader-setting-label">Paragraph spacing<Select value={String(reader.paragraphSpace)} onChange={event => updateReader("paragraphSpace", Number(event.target.value))} className="reader-select mt-2"><option value="1">Compact</option><option value="1.25">Close</option><option value="1.45">Comfortable</option><option value="1.7">Relaxed</option><option value="2">Wide</option></Select></label>
      </div>
      <h3 className="mt-7 text-sm font-medium">Reading page tone</h3>
      <div className="mt-3 grid grid-cols-3 gap-3">
        {(["light", "sepia", "dark"] as ReaderTheme[]).map(theme => <Button key={theme} type="button" variant="outline" onClick={() => updateReader("theme", theme)} aria-pressed={reader.theme === theme} className={`reader-theme-choice reader-choice-${theme} h-12 ${reader.theme === theme ? "reader-choice-active" : ""}`}>{theme[0].toUpperCase() + theme.slice(1)}</Button>)}
      </div>
      <p className="mt-4 text-xs text-[var(--app-muted)]">{ready ? "Your reading preferences are saved." : "Loading saved preferences…"}</p>
    </CardContent></Card>
    <Button asChild variant="link" className="mt-7 px-0"><Link href="/projects">← Return to library</Link></Button>
  </main>;
}
