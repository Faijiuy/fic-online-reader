import Link from "next/link";
import { ArrowRight, BookOpen, BookMarked, Sparkles } from "lucide-react";
import { readContentResource } from "@/lib/content-reader";
import { getDatabase } from "@/lib/mongodb";
import { getContinueReading, type ContinueItem } from "@/lib/continue-reading";
import { ProjectCard } from "@/components/project-card";
import { StoryCover } from "@/components/story-cover";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

type Project = { slug: string; title: string; description?: string; status?: string; originalWorkAuthor?: string; originalWorkLink?: string; universe?: string[]; volumeCount?: number; chapterCount?: number; coverVersion?: number };
export const dynamic = "force-dynamic";

export default async function HomePage() {
  const raw = await readContentResource("content/projects.json");
  const data = raw ? JSON.parse(raw) as { projects: Project[] } : { projects: [] };
  const projects = data.projects ?? [];
  const featured = projects[0];
  // Reading progress is optional on this page: if it cannot be loaded, the rest still renders.
  const continueReading: ContinueItem[] = await getDatabase().then(db => getContinueReading(db)).catch(() => []);

  return <main className="home-page">
    <section className="home-hero">
      <div className="home-hero-copy">
        <Badge variant="secondary" className="home-kicker"><Sparkles size={13}/> YOUR PERSONAL STORY SHELF</Badge>
        <h1>Find a world.<br/><em>Stay awhile.</em></h1>
        <p>A thoughtful home for the stories you love, the chapters you return to, and the next place your imagination takes you.</p>
        <div className="home-hero-actions">
          <Button asChild size="lg"><Link href="/projects">Explore the library <ArrowRight size={16}/></Link></Button>
        </div>
        <div className="home-hero-meta"><span><strong>{String(projects.length).padStart(2, "0")}</strong> stories</span><span className="home-meta-dot"/><span>Made for long reads</span></div>
      </div>
      {featured ? <Link href={`/projects/${featured.slug}`} className="home-featured-book" aria-label={`Open ${featured.title}`}>
        <StoryCover title={featured.title} universe={featured.universe} slug={featured.slug} coverVersion={featured.coverVersion}/>
        <div className="featured-book-caption"><span>START HERE</span><strong>{featured.title}</strong><small>{featured.universe?.[0] || "Featured story"}</small></div>
      </Link> : <Card className="home-empty-feature"><CardContent className="grid justify-items-center p-10 text-center"><BookOpen size={32} className="text-primary"/><p className="mt-4 font-editorial text-2xl">Your next favorite starts here</p><p className="mt-2 max-w-xs text-sm text-muted-foreground">Stories will appear on your shelf as they are added.</p></CardContent></Card>}
      <span aria-hidden="true" className="home-hero-glow"/>
    </section>

    {continueReading.length > 0 && <section className="home-library-section continue-reading-section">
      <div className="section-heading-row">
        <div><p className="section-eyebrow">PICK UP WHERE YOU LEFT OFF</p><h2>Continue reading</h2></div>
      </div>
      <div className="continue-grid">{continueReading.map(item => <Link key={item.projectSlug} href={item.href} className="continue-card">
        <span className="continue-card-icon" aria-hidden="true"><BookMarked size={18}/></span>
        <span className="continue-card-body">
          <span className="continue-card-project">{item.projectTitle}</span>
          <span className="continue-card-chapter">{item.next ? "Next: " : ""}{item.chapterTitle}</span>
          <span className="continue-card-meta">{item.volumeTitle}{item.next ? " · Up next" : ` · ${item.percent}% read`}</span>
          {!item.next && <span className="continue-card-bar" aria-hidden="true"><i style={{ width: item.percent + "%" }}/></span>}
        </span>
        <ArrowRight size={16} className="continue-card-arrow" aria-hidden="true"/>
      </Link>)}</div>
    </section>}

    <section className="home-library-section">
      <div className="section-heading-row">
        <div><p className="section-eyebrow">YOUR COLLECTION</p><h2>Stories to step into</h2><p>Browse your shelf and pick up where curiosity takes you.</p></div>
        <Button asChild variant="ghost" className="section-view-all"><Link href="/projects">View all stories <ArrowRight size={15}/></Link></Button>
      </div>
      {projects.length ? <div className="project-grid">{projects.slice(0, 3).map(project => <ProjectCard key={project.slug} {...project}/>)}</div> : <Card className="border-dashed"><CardContent className="px-6 py-14 text-center"><BookOpen className="mx-auto text-primary" size={25}/><h3 className="mt-4 font-editorial text-2xl">Your library is ready</h3><p className="mt-2 text-sm text-muted-foreground">Add your first project to start building your collection.</p></CardContent></Card>}
    </section>
  </main>;
}
