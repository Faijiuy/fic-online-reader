import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowUpRight, BookOpen, ChevronDown, ExternalLink, Settings2, Sparkles } from "lucide-react";
import { readContentResource } from "@/lib/content-reader";
import { ReadingProgress } from "@/components/reading-progress";
import { ChapterBookmarkMarker, ChapterReadMarker, ProjectBookmarks, VolumeBookmarkCount } from "@/components/bookmark-indicators";
import { StoryCover } from "@/components/story-cover";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { OriginalWorkDisclaimer } from "@/components/original-work-disclaimer";
import { FavoriteButton } from "@/components/favorite-button";
import { ShelfButton } from "@/components/shelf-button";
import { LanguageSwitch } from "@/components/language-switch";
import { getDatabase } from "@/lib/mongodb";
import { getLinkedProject } from "@/lib/linked-project";
import { MarkProjectCompleteButton } from "@/components/mark-project-complete-button";

export const dynamic = "force-dynamic";
type Chapter = { slug: string; title: string; wordCount?: number; published?: boolean; disabled?: boolean };
type Volume = { slug: string; title: string; description?: string; disabled?: boolean; chapters: Chapter[] };
type Project = { slug: string; title: string; description: string; universe?: string[]; status?: string; aiGenerated?: boolean; originalWorkAuthor?: string; originalWorkLink?: string; originalWorkThroughChapter?: string; volumes: Volume[] };

export default async function ProjectPage({ params }: { params: { slug: string } }) {
  const slug = params.slug.replace(/[^a-z0-9-]/gi, "");
  const raw = await readContentResource(`content/projects/${slug}/project.json`);
  if (!raw) notFound();
  const project = JSON.parse(raw) as Project & { linkedSlug?: string };
  const linked = await getDatabase().then(db => getLinkedProject(db, project.linkedSlug)).catch(() => null);
  const published = project.volumes.reduce((total, volume) => total + volume.chapters.filter(chapter => chapter.published).length, 0);
  const words = project.volumes.reduce((total, volume) => total + volume.chapters.filter(chapter => chapter.published).reduce((sum, chapter) => sum + (chapter.wordCount ?? 0), 0), 0);
  const firstVolume = project.volumes.find(volume => volume.chapters.some(chapter => chapter.published));
  const firstChapter = firstVolume?.chapters.find(chapter => chapter.published);
  const bookmarkable = project.volumes.flatMap(volume => volume.disabled ? [] : volume.chapters.filter(chapter => chapter.published && !chapter.disabled).map(chapter => ({ key: `${slug}:${volume.slug}:${chapter.slug}`, href: `/read/${slug}/${volume.slug}/${chapter.slug}`, title: chapter.title, volumeTitle: volume.title })));

  return <main className="detail-page">
    <Button asChild variant="ghost" size="sm" className="detail-back"><Link href="/projects"><ArrowLeft size={15}/> Back to library</Link></Button>
    <section className="detail-hero">
      <div className="detail-cover-wrap"><StoryCover title={project.title} universe={project.universe} slug={slug} coverVersion={(project as { coverVersion?: number }).coverVersion}/></div>
      <div className="detail-intro">
        <p className="section-eyebrow">STORY DETAILS</p>
        <h1>{project.title}</h1>
        <div className="detail-tags">{project.universe?.map(value => <Badge key={value} variant="secondary">{value}</Badge>)}<Badge variant="outline">{project.status || "To read"}</Badge>{project.aiGenerated && <Badge variant="secondary" className="gap-1"><Sparkles size={12} aria-hidden="true"/>AI-generated</Badge>}</div>
        <p className="detail-synopsis">{project.description}</p>
        {project.aiGenerated && <p role="note" className="mt-4 flex items-start gap-2 rounded-xl border border-[var(--app-border)] bg-[var(--app-panel)] p-4 text-sm text-[var(--app-muted)]"><Sparkles size={16} className="mt-0.5 shrink-0 text-primary" aria-hidden="true"/><span><strong className="font-semibold text-[var(--app-fg)]">Note:</strong> This work uses AI-generated content.</span></p>}
        {project.originalWorkAuthor && <details className="delete-tree-group mt-4 rounded-xl border border-[var(--app-border)] bg-[var(--app-panel)] text-sm text-[var(--app-muted)]">
          <summary className="flex cursor-pointer items-center gap-2 p-4 font-medium text-[var(--app-fg)]"><BookOpen size={16} className="shrink-0 text-primary"/><span className="min-w-0 flex-1"><span className="block">Fan-work attribution</span><span className="mt-0.5 block truncate text-xs font-normal text-[var(--app-muted)]">Original work by {project.originalWorkAuthor}</span></span><ChevronDown className="delete-tree-chevron h-4 w-4 shrink-0 text-[var(--app-muted)]"/></summary>
          <div className="border-t border-[var(--app-border)] px-4 pb-4 pt-3">
            {project.originalWorkLink && <a href={project.originalWorkLink} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline">Visit the original work <ExternalLink size={13}/></a>}
            {project.originalWorkThroughChapter && <p className="mt-2">Original story elements used through <strong className="font-semibold text-[var(--app-fg)]">{project.originalWorkThroughChapter}</strong>.</p>}
            <p className="mt-2">This version also includes new plotlines and details.</p>
            <OriginalWorkDisclaimer/>
          </div>
        </details>}
        <ProjectBookmarks chapters={bookmarkable}/>
        <div className="detail-stats"><span><strong>{project.volumes.length}</strong> volumes</span><span><strong>{published}</strong> chapters</span>{words > 0 && <span><strong>{words.toLocaleString()}</strong> words</span>}</div>
        <div className="detail-actions">
          <FavoriteButton slug={slug} className="h-11 w-11 border border-[var(--app-border)]"/>
          <ShelfButton slug={slug}/>
          {linked && <LanguageSwitch linked={linked}/>}
          <MarkProjectCompleteButton slug={slug} initialStatus={project.status}/>
          {firstVolume && firstChapter && <Button asChild size="lg"><Link href={`/read/${slug}/${firstVolume.slug}/${firstChapter.slug}`}><BookOpen size={16}/> Start reading</Link></Button>}
          <Button asChild variant="outline" size="lg"><Link href={`/upload?mode=settings&project=${encodeURIComponent(slug)}`}><Settings2 size={16}/> Edit story</Link></Button>
        </div>
      </div>
    </section>

    <section className="volume-section">
      <div className="section-heading-row"><div><p className="section-eyebrow">READING ORDER</p><h2>Volumes & chapters</h2><p>Pick up where you left off or begin at the beginning.</p></div><BookOpen size={21} className="text-primary"/></div>
      <div className="volume-list">
        {project.volumes.map((volume, index) => {
          const chapters = volume.chapters.filter(chapter => chapter.published || chapter.disabled);
          const readableChapters = volume.disabled ? [] : chapters.filter(chapter => chapter.published && !chapter.disabled);
          return <Card key={volume.slug} className="volume-card"><details className="delete-tree-group" open>
            <summary className="volume-heading cursor-pointer p-5 sm:p-6"><div><p className="section-eyebrow">VOLUME {String(index + 1).padStart(2, "0")}{volume.disabled && <span className="ml-2 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold normal-case tracking-normal text-amber-700">Disabled</span>}</p><h3>{volume.title}</h3>{volume.description && <p className="volume-description">{volume.description}</p>}</div><div className="volume-summary"><div className="volume-summary-top"><Badge variant="secondary" className="volume-chapter-count">{chapters.length} {chapters.length === 1 ? "chapter" : "chapters"}</Badge><VolumeBookmarkCount chapterKeys={readableChapters.map(chapter => `${slug}:${volume.slug}:${chapter.slug}`)}/><span className="volume-collapse-indicator" aria-hidden="true"><ChevronDown className="delete-tree-chevron h-5 w-5"/></span></div><ReadingProgress chapterKeys={readableChapters.map(chapter => `${slug}:${volume.slug}:${chapter.slug}`)} label="Reading progress"/></div></summary>
            <div className="px-5 pb-5 sm:px-6 sm:pb-6">
            {chapters.length ? <div className="chapter-list">{chapters.map((chapter, chapterIndex) => {
              const disabled = volume.disabled || chapter.disabled || !chapter.published;
              const contents = <><span className="chapter-number">{String(chapterIndex + 1).padStart(2, "0")}</span><span className="chapter-label">{!disabled && <ChapterBookmarkMarker chapterKey={`${slug}:${volume.slug}:${chapter.slug}`}/>}{!disabled && <ChapterReadMarker chapterKey={`${slug}:${volume.slug}:${chapter.slug}`}/>}<span className="chapter-title">{chapter.title}</span>{disabled && <span className="chapter-disabled-label">Disabled</span>}</span>{chapter.wordCount ? <span className="chapter-word-count">{chapter.wordCount.toLocaleString()} words</span> : null}{!disabled && <ArrowUpRight size={16} className="chapter-arrow"/>}</>;
              return disabled ? <div key={chapter.slug} aria-disabled="true" className="chapter-row chapter-row-disabled">{contents}</div> : <Button key={chapter.slug} asChild variant="ghost" className="chapter-row group"><Link href={`/read/${slug}/${volume.slug}/${chapter.slug}`}>{contents}</Link></Button>;
            })}</div> : <p className="empty-volume">No published chapters in this volume yet.</p>}
            </div>
          </details></Card>;
        })}
      </div>
    </section>
  </main>;
}
