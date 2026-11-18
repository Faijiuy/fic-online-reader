export const PROJECT_STATUSES = ["To read", "Planning", "In progress", "On hiatus", "Completed", "Disabled"] as const;

// CSS class for a status pill (colors live in globals.css). Custom statuses get the neutral default.
export function statusPillClass(status: unknown): string {
  const slug = normalizeProjectStatus(status).toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return "pill-status" + ((PROJECT_STATUSES as readonly string[]).some(value => value.toLowerCase().replace(/[^a-z0-9]+/g, "-") === slug) ? " pill-status-" + slug : "");
}

export function normalizeProjectStatus(status: unknown): string {
  return typeof status === "string" && status.trim() ? status.trim().slice(0, 80) : "To read";
}
