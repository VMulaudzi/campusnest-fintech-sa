import { recordDownload } from "@/lib/download-audit";
import { reportDownloadFailure, reportDownloadReady } from "@/lib/download-status";

/**
 * Robust cross-browser blob download.
 *
 * Failure modes this handles:
 * - blob URL revoked before the browser reads it (file never lands / lands empty)
 * - anchor never attached to the DOM
 * - missing or wrong file extension, so the OS refuses to open the file
 * - a generic/absent MIME type (Supabase storage often returns octet-stream)
 * - embedded previews (iframes) where Chrome silently blocks anchor downloads:
 *   we surface an "Open file" fallback that opens the blob in a top-level tab.
 */

const MIME_BY_EXT: Record<string, string> = {
  csv: "text/csv;charset=utf-8;",
  pdf: "application/pdf",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xls: "application/vnd.ms-excel",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  txt: "text/plain;charset=utf-8;",
  json: "application/json",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  zip: "application/zip",
};

const EXT_BY_MIME: Record<string, string> = {
  "text/csv": "csv",
  "application/pdf": "pdf",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.ms-excel": "xls",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "text/plain": "txt",
  "application/json": "json",
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "application/zip": "zip",
};

function extensionOf(name: string) {
  const m = /\.([a-z0-9]{1,5})$/i.exec(name.trim());
  return m ? m[1].toLowerCase() : "";
}

/** Give the file a sensible name + extension so the OS knows how to open it. */
export function normalizeDownloadName(blob: Blob, filename: string) {
  const safe = filename.trim().replace(/[\\/:*?"<>|]+/g, "-") || "download";
  if (extensionOf(safe)) return safe;
  const base = (blob.type || "").split(";")[0].trim().toLowerCase();
  const ext = EXT_BY_MIME[base];
  return ext ? `${safe}.${ext}` : safe;
}

/** Re-tag blobs that arrive as octet-stream so viewers open them natively. */
function withCorrectType(blob: Blob, filename: string) {
  const ext = extensionOf(filename);
  const wanted = MIME_BY_EXT[ext];
  const current = (blob.type || "").split(";")[0].trim().toLowerCase();
  if (!wanted) return blob;
  if (current && current !== "application/octet-stream" && current !== "binary/octet-stream") return blob;
  return new Blob([blob], { type: wanted });
}

function isEmbedded() {
  try {
    return window.self !== window.top;
  } catch {
    return true; // cross-origin frame
  }
}

export function saveBlob(blob: Blob, filename: string) {
  if (!(blob instanceof Blob) || blob.size === 0) {
    reportDownloadFailure({
      filename,
      stage: "generate",
      message: "The generated file is empty, so there was nothing to save.",
      detail: "The export produced 0 bytes. Retrying usually regenerates it correctly.",
    });
    throw new Error("The generated file is empty. Please try again.");
  }
  if (typeof document === "undefined" || typeof URL.createObjectURL !== "function") {
    throw new Error("Downloads are only available in your browser.");
  }

  const safeFilename = normalizeDownloadName(blob, filename);
  const typedBlob = withCorrectType(blob, safeFilename);
  recordDownload(typedBlob, safeFilename);

  const nav = navigator as Navigator & { msSaveOrOpenBlob?: (b: Blob, f: string) => void };
  if (typeof nav.msSaveOrOpenBlob === "function") {
    nav.msSaveOrOpenBlob(typedBlob, safeFilename);
    return;
  }

  const url = URL.createObjectURL(typedBlob);
  const a = document.createElement("a");
  const supportsDownload = "download" in a;
  const embedded = isEmbedded();

  const failureBase = {
    filename: safeFilename,
    mime: typedBlob.type || "unknown",
    size: typedBlob.size,
    url,
    blob: typedBlob,
    retry: () => {
      saveBlob(typedBlob, safeFilename);
    },
  };

  /**
   * Attempt the save in THIS browsing context.
   *
   * Everything happens inside the page that generated the bytes: no second
   * tab, no IndexedDB read from another context, no postMessage handoff.
   * Those handoffs were the source of the "This download link has expired"
   * page, because mobile Safari and in-app browsers partition storage between
   * the embedded app and the tab it opens.
   */
  let started = false;
  try {
    if (supportsDownload) {
      a.href = url;
      a.download = safeFilename;
      a.rel = "noopener";
      a.style.display = "none";
      document.body.appendChild(a);
      a.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window }));
      setTimeout(() => a.remove(), 1000);
      started = true;
    }
  } catch (error) {
    reportDownloadFailure({ ...failureBase, stage: "save", error });
    return;
  }

  if (!started) {
    // No `download` support at all — the card below is the only route, and it
    // keeps a live link plus a Save button the user can press directly.
    reportDownloadFailure({
      ...failureBase,
      stage: "save",
      message: "Your browser can't save files automatically.",
      detail: "Use “Save file” below to store it, or open it and save from the viewer.",
    });
    return;
  }

  // Embedded previews and in-app browsers frequently ignore the click above
  // without raising an error, so always leave a card with a working Save
  // action. It holds the bytes in memory, so pressing it always works.
  if (embedded) {
    reportDownloadReady({
      ...failureBase,
      detail:
        "Embedded previews often block automatic saving. “Save file” stores it directly from this page — no extra tab needed.",
    });
  }

  // The card owns the object URL for the rest of the session; it is revoked
  // when the card is dismissed. Non-embedded saves release it on a timer.
  if (!embedded) {
    setTimeout(() => URL.revokeObjectURL(url), 120000);
  }
}



