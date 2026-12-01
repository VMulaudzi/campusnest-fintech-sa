/** In-memory log of institution list reads, so the portal can show what happened. */
export type LoadLogEntry = {
  at: string;
  table: string;
  outcome: "ok" | "empty" | "error";
  rows: number;
  ms: number;
  code?: string | null;
  message?: string | null;
  hint?: string | null;
};

const entries: LoadLogEntry[] = [];
const listeners = new Set<() => void>();

export function recordLoad(entry: LoadLogEntry) {
  entries.unshift(entry);
  if (entries.length > 20) entries.length = 20;
  listeners.forEach((l) => l());
}

export function getLoadLog(): LoadLogEntry[] {
  return entries;
}

export function subscribeLoadLog(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** True when the failure looks like a missing Data API grant rather than a network blip. */
export function isPermissionProblem(entry?: LoadLogEntry | null) {
  if (!entry) return false;
  if (entry.outcome !== "error") return false;
  const text = `${entry.code ?? ""} ${entry.message ?? ""}`.toLowerCase();
  return text.includes("permission denied") || text.includes("42501") || text.includes("not authorized");
}
