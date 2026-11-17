import fs from "node:fs";
import path from "node:path";
import Link from "next/link";
import { notFound } from "next/navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
type P = { title: string; volumes: { slug: string; title: string; chapters: { slug: string; title: string; wordCount?: number; published?: boolean }[] }[] };
export default function Reader({ params }: { params: { project: string; volume: string; chapter: string } }) {
 const clean=(s:string)=>s.replace(/[^a-z0-9-]/gi,"");
 const pslug=clean(params.project),vslug=clean(params.volume),cslug=clean(params.chapter);
 const base=path.join(process.cwd(),"content/projects",pslug);
 const meta=path.join(base,"project.json"),chapterFile=path.join(base,"volumes",vslug,"chapters",cslug+".md");
 if(!fs.existsSync(meta)||!fs.existsSync(chapterFile)) notFound();
 const project=JSON.parse(fs.readFileSync(meta,"utf8")) as P;
 const volume=project.volumes.find(v=>v.slug===vslug);
 const chapter=volume?.chapters.find(c=>c.slug===cslug&&c.published);
 if(!volume||!chapter) notFound();
 const markdown=fs.readFileSync(chapterFile,"utf8");
 return <main className="mx-auto min-h-screen max-w-4xl px-5 py-8 sm:px-6 sm:py-12">
  <div className="mb-8 break-words text-xs leading-5 text-zinc-500 sm:mb-12"><Link href={"/projects/"+pslug} className="hover:text-accent">{project.title}</Link><span className="px-1.5">/</span>{volume.title}</div>
  <header className="mb-8 border-b border-white/10 pb-6 text-center sm:mb-12 sm:pb-8"><p className="text-xs uppercase tracking-[.2em] text-accent sm:tracking-[.25em]">{volume.title}</p><h1 className="mt-4 break-words font-display text-3xl leading-tight sm:text-4xl md:text-5xl">{chapter.title}</h1>{chapter.wordCount&&<p className="mt-4 text-xs text-zinc-500">{chapter.wordCount.toLocaleString()} words</p>}</header>
  <article className="reader-content"><ReactMarkdown remarkPlugins={[remarkGfm]}>{markdown}</ReactMarkdown></article>
  <div className="mt-12 border-t border-white/10 pt-6 sm:mt-16 sm:pt-8"><Link href={"/projects/"+pslug} className="inline-block py-2 text-sm text-accent">← Back to project</Link></div>
 </main>;
}
