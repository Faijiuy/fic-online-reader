import type { Db, ObjectId } from "mongodb";

export type StoredChapter = {
  _id?: ObjectId;
  volumeId: ObjectId;
  chapterSlug: string;
  title: string;
  markdown: string;
  wordCount?: number;
  published?: boolean;
  disabled?: boolean;
  sortOrder?: number;
  authorNotes?: string;
  tags?: string[];
};

const OUTLINE_PROJECTION = { volumeId: 1, chapterSlug: 1, title: 1, wordCount: 1, published: 1, sortOrder: 1, authorNotes: 1, tags: 1, disabled: 1 };

// Attaches volumes and chapters to projects with 2 queries in total (volumes, then chapters),
// instead of one chapters query per volume per project.
export async function attachVolumes(db: Db, projects: any[], includeDisabled = false) {
  if (!projects.length) return [];
  const visibility = includeDisabled ? {} : { disabled: { $ne: true } };
  const volumes = await db.collection<any>("volumes").find({ projectId: { $in: projects.map(project => project._id) }, ...visibility }).sort({ sortOrder: 1, _id: 1 }).toArray();
  const chapters = volumes.length
    ? await db.collection<StoredChapter>("chapters").find({ volumeId: { $in: volumes.map((volume: any) => volume._id) }, ...visibility }, { projection: OUTLINE_PROJECTION }).sort({ sortOrder: 1, _id: 1 }).toArray()
    : [];
  const chaptersByVolume = new Map<string, any[]>();
  for (const chapter of chapters) {
    const key = String(chapter.volumeId);
    const list = chaptersByVolume.get(key);
    if (list) list.push(chapter); else chaptersByVolume.set(key, [chapter]);
  }
  const volumesByProject = new Map<string, any[]>();
  for (const volume of volumes) {
    const key = String(volume.projectId);
    const list = volumesByProject.get(key);
    if (list) list.push(volume); else volumesByProject.set(key, [volume]);
  }
  return projects.map(project => {
    const { _id, ...publicProject } = project;
    return {
      ...publicProject,
      volumes: (volumesByProject.get(String(_id)) ?? []).map((volume: any) => {
        const { _id: volumeId, projectId, ...publicVolume } = volume;
        return {
          ...publicVolume,
          chapters: (chaptersByVolume.get(String(volumeId)) ?? []).map((chapter: any) => ({ slug: chapter.chapterSlug, title: chapter.title, wordCount: chapter.wordCount, published: chapter.published, sortOrder: chapter.sortOrder, authorNotes: chapter.authorNotes, tags: chapter.tags, disabled: chapter.disabled === true }))
        };
      })
    };
  });
}

export async function getProjectWithVolumes(db: Db, slug: string, includeDisabled = false) {
  const project = await db.collection<any>("projects").findOne({ slug, ...(includeDisabled ? {} : { disabled: { $ne: true } }) });
  if (!project) return null;
  return (await attachVolumes(db, [project], includeDisabled))[0];
}

export async function getProjectsWithVolumes(db: Db, includeDisabled = false) {
  const projects = await db.collection<any>("projects").find(includeDisabled ? {} : { disabled: { $ne: true } }).sort({ _id: 1 }).toArray();
  return attachVolumes(db, projects, includeDisabled);
}

export async function getVolume(db: Db, projectId: ObjectId, slug: string) {
  return db.collection<any>("volumes").findOne({ projectId, slug });
}
