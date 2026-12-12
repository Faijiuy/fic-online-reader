// Text search over the project → volume → chapter tree used on the Manage pages.

/** Case- and accent-insensitive form of a string for matching ("Café" matches "cafe"). */
export const normalizeSearch = (value: string) => value.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();

type Named = { title: string; slug: string };
type TreeChapter = Named;
type TreeVolume = Named & { chapters?: TreeChapter[] };
type TreeProject = Named & { volumes: TreeVolume[] };

export type FilteredTree<P extends TreeProject> = {
  projects: P[];
  /** Groups to open so the matches inside them are visible (keys "project" | "project|volume"). */
  open: Set<string>;
  /** Number of projects, volumes and chapters whose own title or slug matched. */
  matches: number;
};

const hit = (item: Named, term: string) => normalizeSearch(item.title).includes(term) || item.slug.includes(term);

/**
 * Keeps what matches and the path down to it:
 * - a matching project is kept whole;
 * - otherwise a matching volume is kept whole, inside its project;
 * - otherwise only the matching chapters are kept, inside their volume and project.
 * An empty query returns the tree unchanged. With `projectsOnly`, only project titles and slugs are searched.
 */
export function filterContentTree<P extends TreeProject>(projects: P[], query: string, options: { projectsOnly?: boolean } = {}): FilteredTree<P> {
  const term = normalizeSearch(query.trim());
  const open = new Set<string>();
  if (!term) return { projects, open, matches: 0 };
  // Projects only: match project titles/slugs and keep each matching project whole (closed).
  if (options.projectsOnly) {
    const matched = projects.filter(project => hit(project, term));
    return { projects: matched, open, matches: matched.length };
  }
  let matches = 0;
  const result: P[] = [];
  for (const project of projects) {
    const projectHit = hit(project, term);
    if (projectHit) matches++;
    const volumes: TreeVolume[] = [];
    for (const volume of project.volumes) {
      const volumeHit = hit(volume, term);
      if (volumeHit) matches++;
      const chapters = (volume.chapters ?? []).filter(chapter => hit(chapter, term));
      matches += chapters.length;
      if (projectHit || volumeHit) volumes.push(volume);
      else if (chapters.length) volumes.push({ ...volume, chapters });
      if (volumeHit || chapters.length) open.add(project.slug);
      if (chapters.length) open.add(project.slug + "|" + volume.slug);
    }
    if (projectHit) result.push(project);
    else if (volumes.length) result.push({ ...project, volumes });
  }
  return { projects: result, open, matches };
}
