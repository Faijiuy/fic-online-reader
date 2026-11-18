"use client";

import { Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useFavorites } from "@/lib/favorites-store";

export function FavoriteButton({ slug, className = "" }: { slug: string; className?: string }) {
  const { hasFavorite, toggleFavorite } = useFavorites();
  const favorite = hasFavorite(slug);
  return <Button
    type="button"
    variant="ghost"
    size="icon"
    aria-label={favorite ? "Remove from favorites" : "Add to favorites"}
    aria-pressed={favorite}
    title={favorite ? "Remove from favorites" : "Add to favorites"}
    onClick={event => { event.preventDefault(); event.stopPropagation(); toggleFavorite(slug); }}
    className={`shrink-0 rounded-full ${favorite ? "text-[var(--app-accent)]" : "text-[var(--app-muted)]"} ${className}`}
  ><Star size={18} fill={favorite ? "currentColor" : "none"}/></Button>;
}
