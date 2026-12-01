/**
 * Download status centre.
 *
 * Whenever a generated file fails to build, save or open, the failure is
 * recorded here with everything a user needs to recover: what was being
 * produced, which stage failed, the underlying error, and the actions that can
 * still work (retry, open in a new tab, copy the link).
 *
 * `DownloadStatusCenter` (mounted once in the root route) renders these.
 */

import { useSyncExternalStore } from "react";

import {
  deleteDownloadBlob,
  getAllDownloadBlobs,
  putDownloadBlob,
  pruneDownloadBlobs,
} from "@/lib/download-blob-store";


export type DownloadStage = "generate" | "save" | "open";

export type DownloadFailure = {
  id: string;
  /** Human label for the file, e.g. "asset-intake-report.pdf". */
  filename: string;
  stage: DownloadStage;
  message: string;
  /** Extra technical context shown under "Details". */
  detail?: string;
  mime?: string;
  size?: number;
  /** A URL that can still be opened / copied (blob URL or signed URL). */
  url?: string | null;
  at: string;
  retry?: () => void | Promise<void>;
  /**
   * True when the record was restored from a previous session. In-memory retry
   * handlers don't survive a reload, but the file itself does: the bytes are
   * kept in IndexedDB and a fresh object URL is rebuilt on hydrate.
   */
  restored?: boolean;
  /** Where the download was triggered from, so a restored failure can be re-tried by hand. */
  source?: string;
  /**
   * "ready" records aren't errors: the file was generated successfully but the
   * page is running inside an embedded preview, where browsers routinely block
   * silent downloads. The card gives the user a real link to open or save it.
   */
  kind?: "failure" | "ready";
};

export type DownloadFailureInput = Omit<DownloadFailure, "id" | "at" | "message" | "restored"> & {
  message?: string;
  error?: unknown;
  /** The generated file, kept so the link keeps working after a reload. */
  blob?: Blob | null;
};


const STAGE_MESSAGE: Record<DownloadStage, string> = {
  generate: "We couldn't generate this file.",
  save: "The file was generated but your browser didn't save it.",
  open: "The file was generated but your browser wouldn't open it.",
};

const STORAGE_KEY = "growlink.download-failures.v1";
const MAX_FAILURES = 10;
/** Restored records older than this are dropped. */
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

let failures: DownloadFailure[] = [];
const listeners = new Set<() => void>();
let hydrated = false;
/** Object URLs this module created, so we only revoke our own. */
const ownedUrls = new Map<string, string>();
/**
 * The actual bytes for each record, kept in memory for this page's lifetime.
 * This is what makes "Save file" reliable: no cross-tab or cross-context
 * transfer is involved, so partitioned storage can't break it.
 */
const liveBlobs = new Map<string, Blob>();

/** Bytes for a record — memory first, then the durable store after a reload. */
export async function getDownloadBlob(id: string): Promise<Blob | null> {
  const inMemory = liveBlobs.get(id);
  if (inMemory) return inMemory;
  try {
    const all = await getAllDownloadBlobs();
    return all.find((f) => f.id === id)?.blob ?? null;
  } catch {
    return null;
  }
}


/** Only persistable fields — functions and blob URLs are dropped on purpose. */
function serialise(list: DownloadFailure[]) {
  return list.map((f) => ({
    id: f.id,
    filename: f.filename,
    stage: f.stage,
    message: f.message,
    detail: f.detail,
    mime: f.mime,
    size: f.size,
    at: f.at,
    source: f.source,
    kind: f.kind,
    // A blob: URL is revoked/invalid after reload; keep only durable http(s)
    // links. Blob-backed records get a fresh URL rebuilt from IndexedDB.
    url: f.url && /^https?:/i.test(f.url) ? f.url : null,
  }));
}

function persist() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(serialise(failures)));
  } catch {
    /* storage full or blocked — persistence is best-effort */
  }
}

function emit() {
  failures = [...failures];
  persist();
  listeners.forEach((l) => l());
}

/** Reads any failures saved before the last reload. Safe to call repeatedly. */
export function hydrateDownloadFailures() {
  if (hydrated || typeof window === "undefined") return;
  hydrated = true;
  let restored: DownloadFailure[] = [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    const cutoff = Date.now() - MAX_AGE_MS;
    if (Array.isArray(parsed)) {
      restored = (parsed as DownloadFailure[])
        .filter((f) => f && typeof f.id === "string" && typeof f.at === "string")
        .filter((f) => new Date(f.at).getTime() > cutoff)
        .slice(0, MAX_FAILURES)
        .map((f) => ({ ...f, restored: true, retry: undefined }));
    }
  } catch {
    /* corrupt payload — ignore */
  }

  if (restored.length > 0) {
    const known = new Set(failures.map((f) => f.id));
    failures = [...failures, ...restored.filter((f) => !known.has(f.id))].slice(0, MAX_FAILURES);
    emit();
  }

  // Rebuild working links for restored records whose bytes we still hold.
  void (async () => {
    try {
      const stored = await getAllDownloadBlobs();
      if (stored.length > 0) {
        let touched = false;
        failures = failures.map((f) => {
          if (f.url) return f;
          const file = stored.find((s) => s.id === f.id);
          if (!file) return f;
          const url = URL.createObjectURL(file.blob);
          ownedUrls.set(f.id, url);
          touched = true;
          return { ...f, url, size: f.size ?? file.blob.size, mime: f.mime ?? file.blob.type };
        });
        if (touched) emit();
      }
      await pruneDownloadBlobs(new Set(failures.map((f) => f.id)), MAX_AGE_MS);
    } catch {
      /* storage unavailable — the card falls back to "re-run the export" */
    }
  })();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getDownloadFailures() {
  return failures;
}

/** Stable reference: a new array here would loop `useSyncExternalStore`. */
const EMPTY: DownloadFailure[] = [];

export function errorText(error: unknown) {
  if (!error) return "";
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

export function reportDownloadFailure(input: DownloadFailureInput): string {
  const id = `dl_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const detail = [input.detail, errorText(input.error)].filter(Boolean).join(" — ") || undefined;
  const { blob, error: _error, ...rest } = input;
  const failure: DownloadFailure = {
    source: typeof window === "undefined" ? undefined : window.location.pathname,
    ...rest,
    id,
    at: new Date().toISOString(),
    message: input.message || STAGE_MESSAGE[input.stage],
    detail,
    size: input.size ?? blob?.size,
    mime: input.mime ?? blob?.type,
  };
  // Keep the bytes in memory and hand the card a direct object URL for this
  // context. Earlier builds pointed the recovery action at `/download?id=`,
  // which needed the new tab to re-read the file from IndexedDB — mobile
  // Safari and in-app browsers partition that storage, so the tab reported
  // "File not found" even though the file existed. No handoff, no failure.
  if (blob && typeof window !== "undefined") {
    liveBlobs.set(id, blob);
    if (!failure.url) {
      try {
        const url = URL.createObjectURL(blob);
        ownedUrls.set(id, url);
        failure.url = url;
      } catch {
        /* object URLs unavailable — the Save file button still works */
      }
    }
  }
  failures = [failure, ...failures].slice(0, MAX_FAILURES);
  emit();
  if (blob) {
    void putDownloadBlob({ id, filename: failure.filename, blob, at: failure.at }).catch(() => {});
  }
  return id;
}

export function dismissDownloadFailure(id: string) {
  failures = failures.filter((f) => f.id !== id);
  const url = ownedUrls.get(id);
  if (url) {
    URL.revokeObjectURL(url);
    ownedUrls.delete(id);
  }
  liveBlobs.delete(id);
  void deleteDownloadBlob(id).catch(() => {});
  emit();
}


/**
 * Records a successfully generated file that the browser may not have saved
 * (embedded previews / in-app browsers). Shows an "open or save" link.
 */
export function reportDownloadReady(input: Omit<DownloadFailureInput, "stage">): string {
  return reportDownloadFailure({
    ...input,
    kind: "ready",
    stage: "save",
    message:
      input.message ||
      "Your file is ready. If it didn't save automatically, open it here.",
  });
}

export function clearDownloadFailures() {
  failures.forEach((f) => {
    const url = ownedUrls.get(f.id);
    if (url) URL.revokeObjectURL(url);
    ownedUrls.delete(f.id);
    liveBlobs.delete(f.id);
    void deleteDownloadBlob(f.id).catch(() => {});
  });
  failures = [];
  emit();
}

export function useDownloadFailures() {
  return useSyncExternalStore(subscribe, getDownloadFailures, () => EMPTY);
}


/**
 * Wrap a file-producing action so any generation error surfaces in the status
 * centre with a working retry, instead of a bare toast.
 */
export async function runDownload(options: {
  filename: string;
  produce: () => void | Promise<void>;
}): Promise<boolean> {
  try {
    await options.produce();
    return true;
  } catch (error) {
    reportDownloadFailure({
      filename: options.filename,
      stage: "generate",
      error,
      retry: async () => {
        await runDownload(options);
      },
    });
    return false;
  }
}
