import type { Db } from "mongodb";

export type HighlightEntry = { id: string; text: string; note: string; createdAt: string | null; href: string; chapterTitle: string; volumeTitle: string };
export type HighlightGroup = { projectSlug: string; projectTitle: string; entries: HighlightEntry[] };

/** Every highlight and note, newest first, grouped by story (stories ordered by their newest highlight). */
export async function getAllHighlights(db: Db, query = ""): Promise<HighlightGroup[]> {
  const records = await db.collection<any>("reader_state").find({ kind: "highlight" }).sort({ createdAt: -1 }).limit(2000).toArray();
  const term = query.trim().toLowerCase();
  const matching = term ? records.filter(record => String(record.text).toLowerCase().includes(term) || String(record.note ?? "").toLowerCase().includes(term)) : records;
  if (!matching.length) return [];
  const keys = matching.map(record => String(record.chapterKey).split(":"));
  const projects = await db.collection<any>("projects").find({ slug: { $in: [...new Set(keys.map(key => key[0]))] } }, { projection: { slug: 1, title: 1 } }).toArray();
  const projectBySlug = new Map(projects.map(project => [project.slug, project]));
  const volumes = await db.collection<any>("volumes").find({ projectId: { $in: projects.map(project => project._id) } }, { projection: { projectId: 1, slug: 1, title: 1 } }).toArray();
  const volumeByKey = new Map(volumes.map(volume => [String(volume.projectId) + ":" + volume.slug, volume]));
  const chapters = await db.collection<any>("chapters").find({ volumeId: { $in: volumes.map(volume => volume._id) } }, { projection: { volumeId: 1, chapterSlug: 1, title: 1 } }).toArray();
  const chapterByKey = new Map(chapters.map(chapter => [String(chapter.volumeId) + ":" + chapter.chapterSlug, chapter]));

  const groups = new Map<string, HighlightGroup>();
  matching.forEach((record, index) => {
    const [projectSlug, volumeSlug, chapterSlug] = keys[index];
    const project = projectBySlug.get(projectSlug);
    const volume = project && volumeByKey.get(String(project._id) + ":" + volumeSlug);
    const chapter = volume && chapterByKey.get(String(volume._id) + ":" + chapterSlug);
    if (!project || !volume || !chapter) return; // the chapter was deleted
    const group: HighlightGroup = groups.get(projectSlug) ?? { projectSlug, projectTitle: project.title, entries: [] };
    group.entries.push({
      // id: the short form the /api/highlights routes take (without "highlight:")
      id: String(record._id).replace(/^highlight:/, ""), text: record.text, note: record.note ?? "", createdAt: record.createdAt ? new Date(record.createdAt).toISOString() : null,
      href: `/read/${projectSlug}/${volumeSlug}/${chapterSlug}?find=${encodeURIComponent(String(record.text).slice(0, 80))}`,
      chapterTitle: chapter.title, volumeTitle: volume.title
    });
    groups.set(projectSlug, group);
  });
  return [...groups.values()];
}
