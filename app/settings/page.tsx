"use client";

import Link from "next/link";
import { Check, Monitor, Moon, Sun } from "lucide-react";
import { useAppearance } from "@/components/theme-provider";

const accents = [
  { id: "gold", label: "Warm gold", color: "#d6b887" },
  { id: "rose", label: "Rose", color: "#e58b9b" },
  { id: "blue", label: "Ocean blue", color: "#79aee8" },
  { id: "emerald", label: "Emerald", color: "#70c5a1" },
  { id: "violet", label: "Violet", color: "#ad97e8" },
] as const;

export default function SettingsPage() {
  const { mode, accent, setMode, setAccent } = useAppearance();
  return (
    <main className="mx-auto min-h-[65vh] max-w-3xl px-5 py-12 sm:px-6 sm:py-16">
      <p className="text-xs uppercase tracking-[.25em] text-accent">Personalize your library</p>
      <h1 className="mt-3 font-display text-4xl sm:text-5xl">Appearance</h1>
      <p className="mt-4 text-sm leading-6 text-zinc-400">Choose how the library and reading experience look on this device. Your preferences are saved automatically in this browser.</p>
      <section className="mt-9 rounded-2xl border border-white/10 bg-panel p-5 sm:p-7">
        <h2 className="font-display text-xl">Color mode</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {([{id:"light",label:"Light",Icon:Sun},{id:"dark",label:"Dark",Icon:Moon},{id:"system",label:"System",Icon:Monitor}] as const).map(item => (
            <button key={item.id} type="button" onClick={() => setMode(item.id)} aria-pressed={mode === item.id} className={`flex min-h-14 items-center justify-between rounded-xl border px-4 py-3 text-sm ${mode === item.id ? "border-accent bg-accent/10 text-accent" : "border-white/10 hover:border-accent/60"}`}>
              <span className="flex items-center gap-2"><item.Icon size={17}/>{item.label}</span>{mode === item.id && <Check size={17}/>}
            </button>
          ))}
        </div>
      </section>
      <section className="mt-5 rounded-2xl border border-white/10 bg-panel p-5 sm:p-7">
        <h2 className="font-display text-xl">Accent color</h2>
        <p className="mt-2 text-sm text-zinc-400">Used for highlights, links, and important actions.</p>
        <div className="mt-5 flex flex-wrap gap-3">
          {accents.map(item => (
            <button key={item.id} type="button" onClick={() => setAccent(item.id)} aria-label={item.label} aria-pressed={accent === item.id} title={item.label} className={`flex items-center gap-2 rounded-full border px-3 py-2 text-xs ${accent === item.id ? "border-accent" : "border-white/10"}`}>
              <span className="h-5 w-5 rounded-full" style={{backgroundColor:item.color}} />{item.label}{accent === item.id && <Check size={14}/>}
            </button>
          ))}
        </div>
      </section>
      <Link href="/" className="mt-8 inline-flex text-sm text-accent hover:underline">← Back to library</Link>
    </main>
  );
}
