export const PROJECT_STATUSES = ["To read", "Planning", "In progress", "On hiatus", "Completed", "Disabled"] as const;

export function normalizeProjectStatus(status: unknown): string {
  return typeof status === "string" && status.trim() ? status.trim().slice(0, 80) : "To read";
}
