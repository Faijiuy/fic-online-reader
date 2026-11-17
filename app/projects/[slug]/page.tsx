import Link from "next/link";
import { notFound } from "next/navigation";
import { Settings2 } from "lucide-react";
import { readGitHubTextFile } from "@/lib/github-content";

export const dynamic = "force-dynamic";
type C = { slug: string; title: string; wordCount?: number; published?: boolean };
type V = { slug: string; title: string; description?: string; chapters: C[] };
type P = { slug: string; title: string; description: string; universe?: string[]; status?: string; volumes: V[] };
export default async function ProjectPage({ params }: { params: { slug: string } }) {
 const slug=params.slug.replace(/[^a-z0-9-]/gi,"");
 const raw=await readGitHubTextFile(`content/projects/${slug}/project.json`);
 if(!raw) notFound();
 const p=JSON.parse(raw) as P;
 return <main className="mx-auto min-h-[65vh] max-w-4xl px-5 py-12 sm:px-6 sm:py-16">
  <Link href="/projects" className="inline-block py-2 text-sm text-zinc-500">← All projects</Link>
  <p className="mt-8 text-xs uppercase tracking-[.2em] text-accent sm:mt-10 sm:tracking-[.25em]">{p.universe?.join(" × ")||"Fiction project"}</p>
  <h1 className="mt-3 break-words font-display text-3xl leading-tight sm:text-5xl">{p.title}</h1>
  <p className="mt-5 text-sm leading-7 text-zinc-400 sm:text-base">{p.description}</p>
  <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
   <div className="text-xs text-zinc-500">{p.status??"In collection"}</div>
   <Link href={`/upload?mode=settings&project=${encodeURIComponent(slug)}`} className="inline-flex min-h-10 items-center gap-2 rounded-full border border-white/15 px-4 py-2 text-sm font-medium text-zinc-300 transition hover:border-accent hover:text-accent"><Settings2 size={16}/> Edit project settings</Link>
  </div>
  <section className="mt-10 space-y-4 sm:mt-14 sm:space-y-5">{p.volumes.map(v=><div key={v.slug} className="rounded-2xl border border-white/10 bg-panel p-4 sm:p-6">
   <h2 className="break-words font-display text-xl sm:text-2xl">{v.title}</h2>
   {v.description && <p className="mt-2 text-sm leading-6 text-zinc-400">{v.description}</p>}
   <p className="mt-1 text-xs text-zinc-500">{v.chapters.filter(c=>c.published).length} published chapters</p>
   <div className="mt-4 divide-y divide-white/10">{v.chapters.filter(c=>c.published).map(c=><Link key={c.slug} href={"/read/"+slug+"/"+v.slug+"/"+c.slug} className="flex min-h-12 items-center justify-between gap-3 py-3 text-sm hover:text-accent sm:py-4"><span className="min-w-0 break-words">{c.title}</span><span className="shrink-0 text-right text-xs text-zinc-500">{c.wordCount?c.wordCount.toLocaleString()+" words":""}</span></Link>)}</div>
  </div>)}</section>
 </main>;
}
