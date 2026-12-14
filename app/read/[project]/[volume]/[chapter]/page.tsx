import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import ReaderView from "@/components/reader-view";
import { getDatabase } from "@/lib/mongodb";
import { getLinkedProject } from "@/lib/linked-project";
import { readContentResource } from "@/lib/content-reader";

export const dynamic = "force-dynamic";
type Chapter = { slug: string; title: string; wordCount?: number; published?: boolean; disabled?: boolean; authorNotes?: string; tags?: string[] };
type Volume = { slug: string; title: string; disabled?: boolean; chapters: Chapter[] };
type Project = { title: string; linkedSlug?: string; volumes: Volume[]; characterNames?: string[]; characterNotes?: { name: string; note: string }[] };

export default async function Reader({ params }: { params: { project: string; volume: string; chapter: string } }) {
  const clean = (value: string) => value.replace(/[^a-z0-9-]/gi, "");
  const projectSlug = clean(params.project);
  const volumeSlug = clean(params.volume);
  const chapterSlug = clean(params.chapter);
  const [meta, markdown] = await Promise.all([
    readContentResource("content/projects/" + projectSlug + "/project.json"),
    readContentResource("content/projects/" + projectSlug + "/volumes/" + volumeSlug + "/chapters/" + chapterSlug + ".md")
  ]);
  if (!meta || !markdown) notFound();
  const project = JSON.parse(meta) as Project;
  const linked = await getDatabase().then(db => getLinkedProject(db, project.linkedSlug)).catch(() => null);
  const volume = project.volumes.find(item => item.slug === volumeSlug);
  const chapter = volume?.chapters.find(item => item.slug === chapterSlug && item.published);
  if (!volume || !chapter) notFound();

  const volumeChapters = volume.chapters.filter(entry => entry.published);
  const chapterIndex = volumeChapters.findIndex(item => item.slug === chapterSlug);
  const readingOrder = project.volumes.flatMap(item => item.chapters.filter(entry => entry.published).map(entry => ({ ...entry, volumeSlug: item.slug })));
  const currentIndex = readingOrder.findIndex(item => item.slug === chapterSlug && item.volumeSlug === volumeSlug);
  const previousChapter = currentIndex > 0 ? readingOrder[currentIndex - 1] : undefined;
  const nextChapter = currentIndex >= 0 && currentIndex < readingOrder.length - 1 ? readingOrder[currentIndex + 1] : undefined;
  const previous = previousChapter ? { href: "/read/" + projectSlug + "/" + previousChapter.volumeSlug + "/" + previousChapter.slug, title: previousChapter.title } : undefined;
  const next = nextChapter ? { href: "/read/" + projectSlug + "/" + nextChapter.volumeSlug + "/" + nextChapter.slug, title: nextChapter.title } : undefined;
  const chapters = volumeChapters.map((item, index) => ({
    href: "/read/" + projectSlug + "/" + volumeSlug + "/" + item.slug,
    title: item.title,
    active: item.slug === chapterSlug
  }));
  const volumes = project.volumes.flatMap(item => {
    if (item.disabled) return [];
    const entries = item.chapters.filter(entry => entry.published && !entry.disabled).map(entry => ({ href: "/read/" + projectSlug + "/" + item.slug + "/" + entry.slug, title: entry.title, active: item.slug === volumeSlug && entry.slug === chapterSlug }));
    return entries.length ? [{ title: item.title, active: item.slug === volumeSlug, chapters: entries }] : [];
  });
  const chapterNumberMatch = chapter.slug.match(/chapter-(\d+)/i);
  const chapterNumber = chapterNumberMatch ? Number(chapterNumberMatch[1]) : chapterIndex + 1;

  return <main className="reader-page">
    <ReaderView
      markdown={markdown}
      projectSlug={projectSlug}
      volumeSlug={volumeSlug}
      chapterSlug={chapterSlug}
      projectTitle={project.title}
      characterNames={project.characterNames ?? []}
      characterNotes={project.characterNotes ?? []}
      linked={linked}
      volumeTitle={volume.title}
      chapterTitle={chapter.title}
      chapterNumber={chapterNumber}
      chapterTotal={volumeChapters.length}
      chapters={chapters}
      volumes={volumes}
      tags={chapter.tags}
      authorNotes={chapter.authorNotes}
      previous={previous}
      next={next}
      laterWordsInVolume={volumeChapters.slice(chapterIndex + 1).reduce((sum, entry) => sum + (entry.wordCount ?? 0), 0)}
    />
    <div className="reader-return-link"><Link href={"/projects/" + projectSlug}><ArrowLeft size={14}/> Back to story details</Link></div>
  </main>;
}
