import type { Db, ObjectId } from "mongodb";

export type StoredChapter = {
  _id?: ObjectId;
  volumeId: ObjectId;
  chapterSlug: string;
  title: string;
  markdown: string;
  wordCount?: number;
  published?: boolean;
  sortOrder?: number;
  authorNotes?: string;
  tags?: string[];
};

export async function getProjectWithVolumes(db: Db, slug: string) {
  const project = await db.collection<any>("projects").findOne({ slug });
  if (!project) return null;
  const volumes = await db.collection<any>("volumes").find({ projectId: project._id }).sort({ sortOrder: 1, _id: 1 }).toArray();
  const hydratedVolumes = await Promise.all(volumes.map(async (volume: any) => {
    const chapters = await db.collection<StoredChapter>("chapters").find({ volumeId: volume._id }, {
      projection: { chapterSlug: 1, title: 1, wordCount: 1, published: 1, sortOrder: 1, authorNotes: 1, tags: 1 }
    }).sort({ sortOrder: 1, _id: 1 }).toArray();
    const { _id, projectId, ...publicVolume } = volume;
    return {
      ...publicVolume,
      chapters: chapters.map(chapter => ({ slug: chapter.chapterSlug, title: chapter.title, wordCount: chapter.wordCount, published: chapter.published, sortOrder: chapter.sortOrder, authorNotes: chapter.authorNotes, tags: chapter.tags }))
    };
  }));
  const { _id, ...publicProject } = project;
  return { ...publicProject, volumes: hydratedVolumes };
}

export async function getProjectsWithVolumes(db: Db) {
  const projects = await db.collection<any>("projects").find({}).sort({ _id: 1 }).toArray();
  return Promise.all(projects.map(project => getProjectWithVolumes(db, project.slug)));
}

export async function getVolume(db: Db, projectId: ObjectId, slug: string) {
  return db.collection<any>("volumes").findOne({ projectId, slug });
}
