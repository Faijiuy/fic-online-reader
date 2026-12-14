"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, BookOpen, CheckCircle2, ChevronDown, ChevronUp, FileText, Layers3, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { StoryCover } from "@/components/story-cover";
import { statusPillClass } from "@/lib/project-status";
import { FavoriteButton } from "@/components/favorite-button";

type Props = { slug: string; title: string; description?: string; status?: string; disabled?: boolean; aiGenerated?: boolean; originalWorkAuthor?: string; originalWorkLink?: string; originalWorkThroughChapter?: string; universe?: string[]; volumeCount?: number; chapterCount?: number; readingStatus?: "not-started" | "reading" | "finished"; readChapters?: number; newChapters?: number; coverVersion?: number; language?: string; linkedSlug?: string };

export function ProjectCard({ slug, title, description, status, disabled = false, aiGenerated = false, originalWorkAuthor, universe = [], volumeCount, chapterCount, readingStatus, readChapters = 0, newChapters = 0, coverVersion, language, linkedSlug }: Props) {
  const [expanded, setExpanded] = useState(false);
  const hasDescription = Boolean(description?.trim());

  return <Card className="project-card group flex h-full flex-col overflow-hidden">
    {disabled ? <div className="project-card-cover"><StoryCover title={title} universe={universe} slug={slug} coverVersion={coverVersion}/></div> : <Link href={`/projects/${slug}`} aria-label={`Open ${title}`} className="project-card-cover"><StoryCover title={title} universe={universe} slug={slug} coverVersion={coverVersion}/></Link>}
    <CardContent className="project-card-content flex flex-1 flex-col p-5 sm:p-6">
      {universe.length > 0 && <div className="mb-3 flex flex-wrap gap-1.5">{universe.map(value => <Badge key={value} variant="outline" className="pill-accent font-normal">{value}</Badge>)}</div>}
      <div className="flex min-w-0 items-start gap-2">
        {disabled ? <h2 className="min-w-0 flex-1 font-editorial text-xl leading-tight sm:text-2xl">{title}</h2> : <Link href={`/projects/${slug}`} className="group/title flex min-w-0 flex-1 items-start justify-between gap-3"><h2 className="font-editorial text-xl leading-tight transition-colors group-hover/title:text-primary sm:text-2xl">{title}</h2><ArrowUpRight size={17} className="mt-1 shrink-0 text-muted-foreground transition-transform group-hover/title:-translate-y-0.5 group-hover/title:translate-x-0.5"/></Link>}
        <FavoriteButton slug={slug}/>
      </div>
      {(volumeCount !== undefined || chapterCount !== undefined) && <p className="project-card-counts" aria-label={`${volumeCount ?? 0} ${volumeCount === 1 ? "volume" : "volumes"}, ${chapterCount ?? 0} ${chapterCount === 1 ? "chapter" : "chapters"}`}>
        <span><Layers3 size={13} aria-hidden="true"/>{(volumeCount ?? 0).toLocaleString()} {volumeCount === 1 ? "volume" : "volumes"}</span>
        <span><FileText size={13} aria-hidden="true"/>{(chapterCount ?? 0).toLocaleString()} {chapterCount === 1 ? "chapter" : "chapters"}</span>
        {(language || linkedSlug) && <span className="project-card-language" title={linkedSlug ? "Also in another language" : undefined}>{language === "th" ? "ไทย" : language === "en" ? "EN" : ""}{linkedSlug ? (language ? " · " : "") + (language === "th" ? "EN" : language === "en" ? "ไทย" : "2 languages") : ""}</span>}
        {newChapters > 0 && <span className="project-card-new" title={`${newChapters} ${newChapters === 1 ? "chapter was" : "chapters were"} added since you last read this story`}>{newChapters} new</span>}
      </p>}
      {readingStatus && readingStatus !== "not-started" && <p className={"project-card-reading is-" + readingStatus}>{readingStatus === "finished" ? <><CheckCircle2 size={13} aria-hidden="true"/>Finished</> : <>Reading · {readChapters}/{chapterCount ?? 0} chapters read</>}</p>}
      {originalWorkAuthor && <p className="mt-2 flex items-center gap-1.5 text-xs text-[var(--app-muted)]"><BookOpen size={13} aria-hidden="true"/><span>Original work by {originalWorkAuthor}</span></p>}
      {hasDescription ? <>
        <p className={`mt-3 whitespace-pre-line text-sm leading-6 text-muted-foreground ${expanded ? "" : "line-clamp-3"}`}>{description}</p>
        {description!.length > 180 && <Button type="button" variant="link" size="sm" onClick={() => setExpanded(value => !value)} aria-expanded={expanded} className="mt-2 h-auto w-fit justify-start p-0 text-xs">{expanded ? "Show less" : "Read synopsis"}{expanded ? <ChevronUp size={13}/> : <ChevronDown size={13}/>}</Button>}
      </> : <p className="mt-3 text-sm text-muted-foreground">A new story waiting to be explored.</p>}
      <CardFooter className="project-card-footer mt-auto flex items-center justify-between gap-3 border-t p-0 pt-4 mt-5">
        <div className="flex flex-wrap items-center gap-1.5"><Badge variant="outline" className={statusPillClass(status)}>{status || "To read"}</Badge>{aiGenerated && <Badge variant="secondary" title="This work uses AI-generated content" className="gap-1 font-normal"><Sparkles size={11} aria-hidden="true"/>AI-generated</Badge>}</div>
        {disabled ? <span className="text-xs text-muted-foreground">Hidden from reading</span> : <Button asChild variant="ghost" size="sm"><Link href={`/projects/${slug}`}>Story details <ArrowUpRight size={14}/></Link></Button>}
      </CardFooter>
    </CardContent>
  </Card>;
}
