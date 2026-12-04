import { slugOrThrow } from "@/lib/api-guard";

export class ReorderError extends Error {
  readonly status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}

/**
 * Applies a reorder request to the current list and returns the new sequence.
 * - `{ order: string[] }` (drag and drop): the full list of slugs in their new order. It must contain every
 *   current item exactly once, so a stale page cannot drop or duplicate items.
 * - `{ slug, direction: -1 | 1 }` (arrow buttons): swaps one item with its neighbour.
 */
export function applyReorder<T>(current: T[], slugOf: (item: T) => string, body: { order?: unknown; slug?: unknown; direction?: unknown }, label: string): T[] {
  if (Array.isArray(body.order)) {
    const order = body.order.map(value => slugOrThrow(value, label + " slug"));
    const bySlug = new Map(current.map(item => [slugOf(item), item]));
    if (order.length !== current.length || new Set(order).size !== order.length || order.some(slug => !bySlug.has(slug))) {
      throw new ReorderError(`The ${label.toLowerCase()} list has changed. Refresh the page and try again.`, 409);
    }
    return order.map(slug => bySlug.get(slug)!);
  }
  const slug = slugOrThrow(body.slug, label + " slug");
  if (body.direction !== -1 && body.direction !== 1) throw new ReorderError(`Invalid ${label.toLowerCase()} move direction.`, 400);
  const index = current.findIndex(item => slugOf(item) === slug);
  if (index < 0) throw new ReorderError(`${label} not found.`, 404);
  const target = index + body.direction;
  if (target < 0 || target >= current.length) throw new ReorderError(`${label} is already at that end of the list.`, 400);
  const next = [...current];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}
