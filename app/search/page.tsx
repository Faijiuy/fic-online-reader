"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import data from "@/content/projects.json";
type P = { slug: string; title: string; description: string; universe?: string[] };
export default function SearchPage() {
 const [q,setQ]=useState("");
 const projects=data.projects as P[];
 const found=useMemo(()=>projects.filter(p=>(p.title+" "+p.description+" "+(p.universe??[]).join(" ")).toLowerCase().includes(q.toLowerCase())),[q,projects]);
 return <main className="mx-auto min-h-[65vh] max-w-4xl px-5 py-12 sm:px-6 sm:py-16">
  <p className="text-xs uppercase tracking-[.25em] text-accent">Find a story</p><h1 className="mt-3 font-display text-4xl sm:text-5xl">Search library</h1>
  <input value={q} onChange={e=>setQ(e.target.value)} placeholder="Search projects, descriptions, universes…" aria-label="Search fiction library" className="mt-7 min-h-12 w-full rounded-xl border border-white/15 bg-panel px-4 py-3 text-base outline-none focus:border-accent sm:mt-8 sm:px-5"/>
  <div className="mt-7 space-y-3">{q&&found.map(p=><Link key={p.slug} href={"/projects/"+p.slug} className="block rounded-xl border border-white/10 bg-panel p-4 sm:p-5"><h2 className="break-words font-display text-lg sm:text-xl">{p.title}</h2><p className="mt-2 text-sm text-zinc-400">{p.description}</p></Link>)}{q&&!found.length&&<p className="text-center text-sm text-zinc-500">No matching projects found.</p>}</div>
 </main>;
}
