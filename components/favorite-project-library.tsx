"use client";

import { Star } from "lucide-react";
import { ProjectLibrary } from "@/components/project-library";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { useFavorites } from "@/lib/favorites-store";

type Project = { slug: string; title: string; description?: string; status?: string; disabled?: boolean; originalWorkAuthor?: string; originalWorkLink?: string; originalWorkThroughChapter?: string; universe?: string[]; createdAt?: string | Date; volumeCount?: number; chapterCount?: number };

export function FavoriteProjectLibrary({ projects }: { projects: Project[] }) {
  const { favorites } = useFavorites();
  const favoriteProjects = projects.filter(project => favorites.includes(project.slug));

  return favoriteProjects.length ? <ProjectLibrary projects={favoriteProjects}/> : <Card className="mt-7 border-dashed"><div className="grid justify-items-center px-5 py-14 text-center"><Badge variant="secondary" className="gap-1.5"><Star size={13}/> Favorites</Badge><p className="mt-4 font-editorial text-xl">No favorite stories yet</p><p className="mt-2 max-w-sm text-sm text-muted-foreground">Tap the star on a project card or story page to save it here.</p></div></Card>;
}
