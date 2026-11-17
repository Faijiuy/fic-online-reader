import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowUpRight, BookOpen, Settings2 } from "lucide-react";
import { readGitHubTextFile } from "@/lib/github-content";
import { ReadingProgress } from "@/components/reading-progress";

export const dynamic = "force-dynamic";
type Chapter = { slug: string; title: string; wordCount?: number; published?: boolean };
type Volume = { slug: string; title: string; description?: string; chapters: Chapter[] };
type Project = { slug: string; title: string; description: string; universe?: string[]; status?: string; volumes: Volume[] };

export default async function ProjectPage({ params }: { params: { slug: string } }) {
  const slug = params.slug.replace(/[^a-z0-9-]/gi, "");
  const raw = await readGitHubTextFile(`content/projects/${slug}/project.json`);
  if (!raw) notFound();
  const project = JSON.parse(raw) as Project;
  const published = project.volumes.reduce((total, volume) => total + volume.chapters.filter(chapter => chapter.published).length, 0);
  const words = project.volumes.reduce((total, volume) => total + volume.chapters.filter(chapter => chapter.published).reduce((sum, chapter) => sum + (chapter.wordCount ?? 0), 0), 0);

  return <main className="mx-auto min-h-[65vh] max-w-6xl px-5 py-10 sm:px-8 sm:py-14">
    <Link href="/projects" className="inline-flex items-center gap-2 text-xs text-[var(--app-muted)] transition hover:text-accent">← Back to library</Link>
    <header className="relative mt-8 overflow-hidden border-y border-[var(--app-border)] py-9 sm:mt-10 sm:py-14">
      <div aria-hidden="true" className="pointer-events-none absolute -right-8 -top-20 h-64 w-64 rounded-full border border-[var(--app-accent)]/20"/>
      <div aria-hidden="true" className="pointer-events-none absolute right-10 top-[-54px] h-44 w-44 rounded-full border border-[var(--app-accent)]/20"/>
      <div className="relative max-w-3xl">
        <p className="text-[10px] uppercase tracking-[.22em] text-accent">{project.universe?.join(" × ") || "Fiction project"}</p>
        <h1 className="mt-4 break-words font-editorial text-4xl leading-tight sm:text-6xl">{project.title}</h1>
        <p className="mt-6 whitespace-pre-line text-sm leading-7 text-[var(--app-muted)] sm:text-base sm:leading-8">{project.description}</p>
        <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-[var(--app-border)] pt-5 text-xs text-[var(--app-muted)]">
          <span>{project.status || "In collection"}</span><span>{project.volumes.length} volumes</span><span>{published} published chapters</span>{words > 0 && <span>{words.toLocaleString()} words</span>}
        </div>
        <Link href={`/upload?mode=settings&project=${encodeURIComponent(slug)}`} className="mt-6 inline-flex min-h-10 items-center gap-2 border border-[var(--app-border)] px-4 text-xs font-medium transition hover:border-[var(--app-accent)] hover:text-accent"><Settings2 size={15}/> Edit project settings</Link>
      </div>
    </header>

    <section className="mt-12 sm:mt-16">
      <div className="mb-7 flex items-end justify-between gap-4"><div><p className="text-[10px] uppercase tracking-[.22em] text-accent">Reading order</p><h2 className="mt-2 font-editorial text-3xl sm:text-4xl">Volumes & chapters</h2></div><BookOpen className="text-accent" size={23}/></div>
      <div className="space-y-8">
        {project.volumes.map((volume, index) => {
          const chapters = volume.chapters.filter(chapter => chapter.published);
          return <section key={volume.slug} className="border-t border-[var(--app-border)] pt-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><p className="text-[10px] uppercase tracking-[.18em] text-[var(--app-muted)]">Volume {String(index + 1).padStart(2, "0")}</p><h3 className="mt-2 font-editorial text-2xl sm:text-3xl">{volume.title}</h3>{volume.description && <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--app-muted)]">{volume.description}</p>}</div>
              <div className="min-w-[150px]"><span className="block pt-1 text-xs text-[var(--app-muted)]">{chapters.length} {chapters.length === 1 ? "chapter" : "chapters"}</span><ReadingProgress chapterKeys={chapters.map(chapter => `${slug}:${volume.slug}:${chapter.slug}`)} label="Volume reading progress"/></div>
            </div>
            {chapters.length ? <div className="mt-5 divide-y divide-[var(--app-border)] border-y border-[var(--app-border)]">
              {chapters.map((chapter, chapterIndex) => <Link key={chapter.slug} href={`/read/${slug}/${volume.slug}/${chapter.slug}`} className="group flex min-h-[58px] items-center gap-4 py-3 transition-colors hover:text-accent">
                <span className="w-8 shrink-0 font-editorial text-sm text-[var(--app-muted)]">{String(chapterIndex + 1).padStart(2, "0")}</span>
                <span className="min-w-0 flex-1 text-sm">{chapter.title}</span>
                {chapter.wordCount ? <span className="hidden shrink-0 text-[11px] text-[var(--app-muted)] sm:block">{chapter.wordCount.toLocaleString()} words</span> : null}
                <ArrowUpRight size={15} className="shrink-0 text-[var(--app-muted)] transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5"/>
              </Link>)}
            </div> : <p className="mt-4 text-sm text-[var(--app-muted)]">No published chapters in this volume yet.</p>}
          </section>;
        })}
      </div>
    </section>
  </main>;
}
