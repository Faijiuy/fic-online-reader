import type { Db } from "mongodb";

// The same story in another language is a separate project, linked both ways (project.linkedSlug), each with its own
// language (project.language: "en" | "th"). Chapters are NOT matched one to one: versions may be split differently
// or be at a different point, so switching opens where you left off in the other version (see LanguageSwitch).
export const LANGUAGES = { en: "English", th: "ไทย" } as const;
export type Language = keyof typeof LANGUAGES;
export const isLanguage = (value: unknown): value is Language => value === "en" || value === "th";
export type LinkedProject = { slug: string; title: string; language?: Language };

export async function getLinkedProject(db: Db, linkedSlug: unknown): Promise<LinkedProject | null> {
  if (typeof linkedSlug !== "string" || !linkedSlug) return null;
  const project = await db.collection<any>("projects").findOne({ slug: linkedSlug, disabled: { $ne: true } }, { projection: { slug: 1, title: 1, language: 1 } });
  return project ? { slug: project.slug, title: project.title, language: isLanguage(project.language) ? project.language : undefined } : null;
}
