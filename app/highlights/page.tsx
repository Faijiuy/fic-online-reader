import Link from "next/link";
import { Highlighter, Search } from "lucide-react";
import { getDatabase } from "@/lib/mongodb";
import { getAllHighlights, type HighlightGroup } from "@/lib/all-highlights";
import { DeleteHighlightButton } from "@/components/delete-highlight-button";

export const dynamic = "force-dynamic";
export const metadata = { title: "Highlights & notes" };

export default async function HighlightsPage({ searchParams }: { searchParams: { q?: string } }) {
  const query = typeof searchParams.q === "string" ? searchParams.q.trim().slice(0, 100) : "";
  let groups: HighlightGroup[] = [];
  let failed = false;
  try { groups = await getAllHighlights(await getDatabase(), query); } catch { failed = true; }
  const total = groups.reduce((sum, group) => sum + group.entries.length, 0);
  return <main className="collection-page highlights-page">
    <div className="page-heading"><div><p className="section-eyebrow">YOUR READING NOTES</p><h1>Highlights &amp; notes</h1><p>Every passage you highlighted, across all stories. Select text in any chapter to add one.</p></div></div>
    <form action="/highlights" className="search-form" role="search">
      <div className="search-field"><Search size={17} aria-hidden="true"/><input type="search" name="q" defaultValue={query} placeholder="Search highlights and notes…" aria-label="Search highlights and notes" maxLength={100}/></div>
      <button type="submit">Search</button>
    </form>
    {failed && <p className="search-status">Highlights are unavailable right now. Try again in a moment.</p>}
    {!failed && <p className="search-status">{total ? `${total} ${total === 1 ? "highlight" : "highlights"}${query ? ` matching “${query}”` : ""} in ${groups.length} ${groups.length === 1 ? "story" : "stories"}` : query ? `Nothing matches “${query}”.` : "No highlights yet. Select text in a chapter and choose Highlight."}</p>}
    {groups.map(group => <section key={group.projectSlug} className="highlights-group">
      <h2><Highlighter size={16} aria-hidden="true"/>{group.projectTitle}<span>{group.entries.length}</span></h2>
      <ol>{group.entries.map(entry => <li key={entry.id}><Link href={entry.href} className="highlight-entry">
        <span className="highlight-entry-text">“{entry.text}”</span>
        {entry.note && <span className="highlight-entry-note">{entry.note}</span>}
        <span className="highlight-entry-where">{entry.chapterTitle} · {entry.volumeTitle}{entry.createdAt ? " · " + new Date(entry.createdAt).toLocaleDateString() : ""}</span>
      </Link><DeleteHighlightButton id={entry.id} hasNote={Boolean(entry.note)}/></li>)}</ol>
    </section>)}
  </main>;
}
