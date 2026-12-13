// Shelves: the reader's own named groups of stories ("Re-read", "Thai translations").
export type Shelf = { id: string; name: string; projectSlugs: string[] };
export const MAX_SHELVES = 30;

export function sanitizeShelves(value: unknown): Shelf[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value.flatMap(item => {
    const shelf = item as Partial<Shelf>;
    const id = typeof shelf.id === "string" && /^[a-z0-9-]{1,40}$/.test(shelf.id) ? shelf.id : "";
    const name = typeof shelf.name === "string" ? shelf.name.trim().slice(0, 40) : "";
    if (!id || !name || seen.has(id)) return [];
    seen.add(id);
    const projectSlugs = Array.isArray(shelf.projectSlugs) ? [...new Set(shelf.projectSlugs.filter((slug): slug is string => typeof slug === "string" && /^[a-z0-9-]{1,70}$/.test(slug)))].slice(0, 1000) : [];
    return [{ id, name, projectSlugs }];
  }).slice(0, MAX_SHELVES);
}
