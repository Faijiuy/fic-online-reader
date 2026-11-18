import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowUpRight, BookOpen, Settings2 } from "lucide-react";
import { readContentResource } from "@/lib/content-reader";
import { ReadingProgress } from "@/components/reading-progress";
import { StoryCover } from "@/components/story-cover";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export const dynamic = "force-dynamic";
type Chapter = { slug: string; title: string; wordCount?: number; published?: boolean };
type Volume = { slug: string; title: string; description?: string; chapters: Chapter[] };
type Project = { slug: string; title: string; description: string; universe?: string[]; status?: string; originalWorkAuthor?: string; volumes: Volume[] };

export default async function ProjectPage({ params }: { params: { slug: string } }) {
  const slug = params.slug.replace(/[^a-z0-9-]/gi, "");
  const raw = await readContentResource(`content/projects/${slug}/project.json`);
  if (!raw) notFound();
  const project = JSON.parse(raw) as Project;
  const published = project.volumes.reduce((total, volume) => total + volume.chapters.filter(chapter => chapter.published).length, 0);
  const words = project.volumes.reduce((total, volume) => total + volume.chapters.filter(chapter => chapter.published).reduce((sum, chapter) => sum + (chapter.wordCount ?? 0), 0), 0);
  const firstVolume = project.volumes.find(volume => volume.chapters.some(chapter => chapter.published));
  const firstChapter = firstVolume?.chapters.find(chapter => chapter.published);

  return <main className="detail-page">
    <Button asChild variant="ghost" size="sm" className="detail-back"><Link href="/projects"><ArrowLeft size={15}/> Back to library</Link></Button>
    <section className="detail-hero">
      <div className="detail-cover-wrap"><StoryCover title={project.title} universe={project.universe} slug={slug}/></div>
      <div className="detail-intro">
        <p className="section-eyebrow">STORY DETAILS</p>
        <h1>{project.title}</h1>
        <div className="detail-tags">{project.universe?.map(value => <Badge key={value} variant="secondary">{value}</Badge>)}<Badge variant="outline">{project.status || "In collection"}</Badge></div>
        <p className="detail-synopsis">{project.description}</p>
        {project.originalWorkAuthor && <p className="mt-3 text-xs text-[var(--app-muted)]">Original work by {project.originalWorkAuthor}</p>}
        <div className="detail-stats"><span><strong>{project.volumes.length}</strong> volumes</span><span><strong>{published}</strong> chapters</span>{words > 0 && <span><strong>{words.toLocaleString()}</strong> words</span>}</div>
        <div className="detail-actions">
          {firstVolume && firstChapter && <Button asChild size="lg"><Link href={`/read/${slug}/${firstVolume.slug}/${firstChapter.slug}`}><BookOpen size={16}/> Start reading</Link></Button>}
          <Button asChild variant="outline" size="lg"><Link href={`/upload?mode=settings&project=${encodeURIComponent(slug)}`}><Settings2 size={16}/> Edit story</Link></Button>
        </div>
      </div>
    </section>

    <section className="volume-section">
      <div className="section-heading-row"><div><p className="section-eyebrow">READING ORDER</p><h2>Volumes & chapters</h2><p>Pick up where you left off or begin at the beginning.</p></div><BookOpen size={21} className="text-primary"/></div>
      <div className="volume-list">
        {project.volumes.map((volume, index) => {
          const chapters = volume.chapters.filter(chapter => chapter.published);
          return <Card key={volume.slug} className="volume-card"><CardContent className="p-5 sm:p-6">
            <div className="volume-heading"><div><p className="section-eyebrow">VOLUME {String(index + 1).padStart(2, "0")}</p><h3>{volume.title}</h3>{volume.description && <p className="volume-description">{volume.description}</p>}</div><div className="volume-summary"><Badge variant="secondary">{chapters.length} {chapters.length === 1 ? "chapter" : "chapters"}</Badge><ReadingProgress chapterKeys={chapters.map(chapter => `${slug}:${volume.slug}:${chapter.slug}`)} label="Reading progress"/></div></div>
            {chapters.length ? <div className="chapter-list">{chapters.map((chapter, chapterIndex) => <Button key={chapter.slug} asChild variant="ghost" className="chapter-row group"><Link href={`/read/${slug}/${volume.slug}/${chapter.slug}`}>
              <span className="chapter-number">{String(chapterIndex + 1).padStart(2, "0")}</span><span className="chapter-title">{chapter.title}</span>{chapter.wordCount ? <span className="chapter-word-count">{chapter.wordCount.toLocaleString()} words</span> : null}<ArrowUpRight size={16} className="chapter-arrow"/>
            </Link></Button>)}</div> : <p className="empty-volume">No published chapters in this volume yet.</p>}
          </CardContent></Card>;
        })}
      </div>
    </section>
  </main>;
}
