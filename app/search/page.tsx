import Link from "next/link";
import { Search } from "lucide-react";
import { getDatabase } from "@/lib/mongodb";
import { MAX_RESULTS, MIN_QUERY, searchChapters, type SearchHit } from "@/lib/chapter-search";

export const dynamic = "force-dynamic";
export const metadata = { title: "Search" };

export default async function SearchPage({ searchParams }: { searchParams: { q?: string } }) {
  const query = typeof searchParams.q === "string" ? searchParams.q.trim().slice(0, 100) : "";
  let result: { hits: SearchHit[]; more: boolean } = { hits: [], more: false };
  let failed = false;
  if (query.length >= MIN_QUERY) {
    try { result = await searchChapters(await getDatabase(), query); } catch { failed = true; }
  }
  return <main className="collection-page search-page">
    <div className="page-heading"><div><p className="section-eyebrow">SEARCH</p><h1>Find a passage</h1><p>Search the text of every chapter in your library: names, lines you remember, Thai or English.</p></div></div>
    <form action="/search" className="search-form" role="search">
      <div className="search-field">
        <Search size={17} aria-hidden="true"/>
        <input type="search" name="q" defaultValue={query} placeholder="ค้นหา · Search chapters…" aria-label="Search chapters" minLength={MIN_QUERY} maxLength={100} autoFocus/>
      </div>
      <button type="submit">Search</button>
    </form>
    {failed && <p className="search-status">Search is unavailable right now. Try again in a moment.</p>}
    {query && query.length < MIN_QUERY && <p className="search-status">Type at least {MIN_QUERY} characters.</p>}
    {query.length >= MIN_QUERY && !failed && <p className="search-status">{result.hits.length ? `${result.hits.length}${result.more ? "+" : ""} ${result.hits.length === 1 ? "chapter" : "chapters"} found${result.more ? ` (showing the first ${MAX_RESULTS})` : ""}` : `Nothing found for “${query}”.`}</p>}
    <ol className="search-results">{result.hits.map(hit => <li key={hit.href}>
      <Link href={hit.href + "?find=" + encodeURIComponent(query)} className="search-hit">
        <span className="search-hit-where">{hit.projectTitle} · {hit.volumeTitle}</span>
        <span className="search-hit-title">{hit.chapterTitle}</span>
        <span className="search-hit-text">{hit.before}{hit.match && <mark>{hit.match}</mark>}{hit.after}</span>
        {hit.count > 1 && <span className="search-hit-count">{hit.count} matches in this chapter</span>}
      </Link>
    </li>)}</ol>
  </main>;
}
