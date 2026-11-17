"use client";
import Link from "next/link";
import {useState} from "react";
import {ArrowUpRight,ChevronDown,ChevronUp,Library} from "lucide-react";
import {Button} from "@/components/ui/button";
import {Card,CardContent,CardFooter} from "@/components/ui/card";
import {Badge} from "@/components/ui/badge";
type Props={slug:string;title:string;description?:string;status?:string;universe?:string[]};
export function ProjectCard({slug,title,description,status,universe=[]}:Props){
 const [expanded,setExpanded]=useState(false);
 const hasDescription=Boolean(description?.trim());
 const initials=title.split(/\s+/).filter(Boolean).slice(0,2).map(part=>part[0]).join("").toUpperCase();
 return <Card className="group flex h-full flex-col overflow-hidden transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg">
  <Link href={"/projects/"+slug} aria-label={"Open "+title} className="block">
   <div className="relative flex aspect-[16/8] items-end overflow-hidden border-b bg-muted px-6 py-5">
    <div aria-hidden="true" className="absolute -right-8 -top-16 h-52 w-52 rounded-full border border-primary/20"/>
    <div aria-hidden="true" className="absolute -right-1 top-5 h-36 w-36 rounded-full border border-primary/20"/>
    <div className="relative flex w-full items-end justify-between"><span className="font-editorial text-5xl text-primary/80">{initials||<Library size={38}/>}</span><span className="text-[10px] uppercase tracking-[.22em] text-muted-foreground">Fiction collection</span></div>
   </div>
  </Link>
  <CardContent className="flex flex-1 flex-col p-5 sm:p-6">
   {universe.length>0&&<div className="mb-2 flex flex-wrap gap-1.5">{universe.map(value=><Badge key={value} variant="secondary">{value}</Badge>)}</div>}
   <div className="flex items-start justify-between gap-3"><Link href={"/projects/"+slug} className="min-w-0"><h2 className="font-editorial text-2xl leading-tight group-hover:text-primary">{title}</h2></Link><ArrowUpRight size={17} className="mt-1 shrink-0 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5"/></div>
   {hasDescription?<><p className={`mt-3 whitespace-pre-line text-sm leading-6 text-muted-foreground ${expanded?"":"line-clamp-3"}`}>{description}</p>{description!.length>180&&<Button type="button" variant="link" size="sm" onClick={()=>setExpanded(v=>!v)} aria-expanded={expanded} className="mt-2 h-auto w-fit justify-start p-0 text-xs">{expanded?"Show less":"Show more"} {expanded?<ChevronUp size={13}/>:<ChevronDown size={13}/>}</Button>}</>:<p className="mt-3 text-sm text-muted-foreground">A new story waiting to be explored.</p>}
   <CardFooter className="mt-auto flex items-center justify-between gap-3 border-t p-0 pt-4 mt-5"><Badge variant="outline">{status||"In collection"}</Badge><Button asChild variant="ghost" size="sm"><Link href={"/projects/"+slug}>Explore story <ArrowUpRight size={14}/></Link></Button></CardFooter>
  </CardContent>
 </Card>;
}