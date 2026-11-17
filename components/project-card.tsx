"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, ChevronDown, ChevronUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { StoryCover } from "@/components/story-cover";

type Props = { slug: string; title: string; description?: string; status?: string; universe?: string[] };

export function ProjectCard({ slug, title, description, status, universe = [] }: Props) {
  const [expanded, setExpanded] = useState(false);
  const hasDescription = Boolean(description?.trim());

  return <Card className="project-card group flex h-full flex-col overflow-hidden">
    <Link href={`/projects/${slug}`} aria-label={`Open ${title}`} className="project-card-cover">
      <StoryCover title={title} universe={universe} slug={slug}/>
    </Link>
    <CardContent className="project-card-content flex flex-1 flex-col p-5 sm:p-6">
      {universe.length > 0 && <div className="mb-3 flex flex-wrap gap-1.5">{universe.map(value => <Badge key={value} variant="secondary" className="font-normal">{value}</Badge>)}</div>}
      <Link href={`/projects/${slug}`} className="group/title flex items-start justify-between gap-3">
        <h2 className="font-editorial text-xl leading-tight transition-colors group-hover/title:text-primary sm:text-2xl">{title}</h2>
        <ArrowUpRight size={17} className="mt-1 shrink-0 text-muted-foreground transition-transform group-hover/title:-translate-y-0.5 group-hover/title:translate-x-0.5"/>
      </Link>
      {hasDescription ? <>
        <p className={`mt-3 whitespace-pre-line text-sm leading-6 text-muted-foreground ${expanded ? "" : "line-clamp-3"}`}>{description}</p>
        {description!.length > 180 && <Button type="button" variant="link" size="sm" onClick={() => setExpanded(value => !value)} aria-expanded={expanded} className="mt-2 h-auto w-fit justify-start p-0 text-xs">{expanded ? "Show less" : "Read synopsis"}{expanded ? <ChevronUp size={13}/> : <ChevronDown size={13}/>}</Button>}
      </> : <p className="mt-3 text-sm text-muted-foreground">A new story waiting to be explored.</p>}
      <CardFooter className="project-card-footer mt-auto flex items-center justify-between gap-3 border-t p-0 pt-4 mt-5">
        <Badge variant="outline">{status || "In collection"}</Badge>
        <Button asChild variant="ghost" size="sm"><Link href={`/projects/${slug}`}>Story details <ArrowUpRight size={14}/></Link></Button>
      </CardFooter>
    </CardContent>
  </Card>;
}
