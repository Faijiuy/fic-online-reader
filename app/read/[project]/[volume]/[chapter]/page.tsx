import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, BookOpen } from "lucide-react";
import ReaderView from "@/components/reader-view";
import { readGitHubTextFile } from "@/lib/github-content";

export const dynamic = "force-dynamic";
type Chapter = { slug: string; title: string; wordCount?: number; published?: boolean };
type Volume = { slug: string; title: string; chapters: Chapter[] };
type Project = { title: string; volumes: Volume[] };

export default async function Reader({ params }: { params: { project: string; volume: string; chapter: string } }) {
  const clean = (value: string) => value.replace(/[^a-z0-9-]/gi, "");
  const projectSlug = clean(params.project);
  const volumeSlug = clean(params.volume);
  const chapterSlug = clean(params.chapter);
  const [meta, markdown] = await Promise.all([
    readGitHubTextFile(`content/projects/${projectSlug}/project.json`),
    readGitHubTextFile(`content/projects/${projectSlug}/volumes/${volumeSlug}/chapters/${chapterSlug}.md`)
  ]);
  if (!meta || !markdown) notFound();
  const project = JSON.parse(meta) as Project;
  const volume = project.volumes.find(item => item.slug === volumeSlug);
  const chapter = volume?.chapters.find(item => item.slug === chapterSlug && item.published);
  if (!volume || !chapter) notFound();

  const readingOrder = project.volumes.flatMap(item => item.chapters.filter(entry => entry.published).map(entry => ({
    ...entry, volumeSlug: item.slug, volumeTitle: item.title
  })));
  const currentIndex = readingOrder.findIndex(item => item.slug === chapterSlug && item.volumeSlug === volumeSlug);
  const previousChapter = currentIndex > 0 ? readingOrder[currentIndex - 1] : undefined;
  const nextChapter = currentIndex >= 0 && currentIndex < readingOrder.length - 1 ? readingOrder[currentIndex + 1] : undefined;
  const previous = previousChapter ? { href: `/read/${projectSlug}/${previousChapter.volumeSlug}/${previousChapter.slug}`, title: previousChapter.title } : undefined;
  const next = nextChapter ? { href: `/read/${projectSlug}/${nextChapter.volumeSlug}/${nextChapter.slug}`, title: nextChapter.title } : undefined;

  return <main className="mx-auto min-h-screen max-w-5xl px-4 py-6 sm:px-7 sm:py-10">
    <div className="reader-breadcrumb">
      <Link href={`/projects/${projectSlug}`}><ArrowLeft size={14}/> <span>{project.title}</span></Link>
      <span aria-hidden="true">/</span><span>{volume.title}</span>
    </div>
    <header className="reader-chapter-heading">
      <p className="text-[10px] uppercase tracking-[.22em] text-accent">{volume.title}</p>
      <h1 className="mt-4 break-words font-editorial text-3xl leading-tight sm:text-5xl">{chapter.title}</h1>
      <div className="mt-5 flex items-center justify-center gap-3 text-[11px] text-[var(--app-muted)]"><span>{chapter.wordCount ? chapter.wordCount.toLocaleString() + " words" : "Chapter"}</span><span>·</span><span>{project.title}</span></div>
    </header>
    <ReaderView markdown={markdown} projectSlug={projectSlug} volumeSlug={volumeSlug} chapterSlug={chapterSlug} previous={previous} next={next}/>
    <div className="mt-10 border-t border-[var(--app-border)] pt-5"><Link href={`/projects/${projectSlug}`} className="inline-flex items-center gap-2 text-xs text-[var(--app-muted)] hover:text-accent"><BookOpen size={14}/> Return to project contents</Link></div>
  </main>;
}
