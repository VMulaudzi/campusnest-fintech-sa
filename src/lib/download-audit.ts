/**
 * Download audit trail — test instrumentation for `saveBlob`.
 *
 * Every file the app hands to the browser is recorded on
 * `window.__growlinkDownloads` with its final filename, MIME type, size and the
 * first bytes of the payload (the "magic number"). Browser-side checks
 * (`bun run test:downloads`) read this to prove that reports and templates are
 * emitted with the correct MIME type *and* real file signature — a PDF that is
 * actually `%PDF-`, an XLSX that is actually a ZIP container, a CSV that is
 * actually UTF-8 text.
 *
 * Recording is off in production unless a test explicitly opts in by setting
 * `window.__growlinkDownloadAudit = true` before triggering a download.
 */

export type DownloadAuditEntry = {
  filename: string;
  mime: string;
  size: number;
  /** Lower-case hex of the first 8 bytes, filled in asynchronously. */
  signature: string | null;
  /** First 64 bytes decoded as UTF-8 (text formats only), filled in asynchronously. */
  head: string | null;
  at: string;
};

declare global {
  interface Window {
    __growlinkDownloads?: DownloadAuditEntry[];
    __growlinkDownloadAudit?: boolean;
  }
}

const MAX_ENTRIES = 50;

function auditEnabled() {
  if (typeof window === "undefined") return false;
  if (window.__growlinkDownloadAudit === true) return true;
  try {
    return Boolean(import.meta.env?.DEV);
  } catch {
    return false;
  }
}

export function recordDownload(blob: Blob, filename: string) {
  if (!auditEnabled()) return;
  const entry: DownloadAuditEntry = {
    filename,
    mime: blob.type || "",
    size: blob.size,
    signature: null,
    head: null,
    at: new Date().toISOString(),
  };
  const log = (window.__growlinkDownloads ??= []);
  log.push(entry);
  if (log.length > MAX_ENTRIES) log.splice(0, log.length - MAX_ENTRIES);

  // Reading the payload is async; fill the signature in once it resolves so the
  // checks can assert on real bytes rather than on the declared type alone.
  void blob
    .slice(0, 64)
    .arrayBuffer()
    .then((buf) => {
      const bytes = new Uint8Array(buf);
      entry.signature = Array.from(bytes.slice(0, 8))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
      try {
        entry.head = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
      } catch {
        entry.head = null;
      }
    })
    .catch(() => {
      entry.signature = "";
    });
}
