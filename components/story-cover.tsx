import { BookOpen } from "lucide-react";

export function StoryCover({ title, universe, slug, compact = false }: { title: string; universe?: string[]; slug: string; compact?: boolean }) {
  const tone = slug.split("").reduce((sum, char) => sum + char.charCodeAt(0), 0) % 4;
  return <div className={compact ? "story-cover story-cover-compact" : "story-cover"} data-tone={tone} role="img" aria-label={`Cover artwork for ${title}`}>
    <span className="cover-orbit cover-orbit-one" aria-hidden="true"/><span className="cover-orbit cover-orbit-two" aria-hidden="true"/>
    <span className="cover-kicker"><BookOpen size={12}/> A FICTION COLLECTION</span>
    <span className="cover-copy"><span className="cover-universe">{universe?.[0] || "AN ORIGINAL STORY"}</span><strong>{title}</strong><i/></span>
    <span className="cover-spine" aria-hidden="true"/>
  </div>;
}
