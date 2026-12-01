import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { saveBlob } from "@/lib/download";
import { reportDownloadFailure } from "@/lib/download-status";
import { toast } from "sonner";
import { AlertTriangle, Download, ExternalLink, FileText, Loader2 } from "lucide-react";

/**
 * In-app preview for documents stored in Lovable Cloud storage or served from a URL.
 *
 * Supported inline: PDF, CSV, plain text/JSON/Markdown and images.
 * Everything else — and any case where the browser refuses to render a PDF inline
 * (no built-in viewer, sandboxed/embedded frame, blocked plugin) — degrades to a
 * safe download or "open in new tab" instead of showing a blank frame.
 */

export type PreviewSource =
  | { kind: "storage"; bucket: string; path: string; filename?: string }
  | { kind: "url"; url: string; filename?: string };

type Loaded = {
  blobUrl: string | null;
  blob: Blob | null;
  filename: string;
  ext: string;
  text: string | null;
  /** Set when we could not fetch the bytes but do have a URL we can hand to the browser. */
  externalUrl: string | null;
  error: string | null;
};

const TEXTUAL = new Set(["csv", "txt", "json", "md", "log"]);
const IMAGES = new Set(["png", "jpg", "jpeg", "webp", "gif", "svg"]);

function extensionOf(name: string) {
  const m = /\.([a-z0-9]{1,5})(?:\?|$)/i.exec(name.trim());
  return m ? m[1]!.toLowerCase() : "";
}

function nameFromSource(source: PreviewSource) {
  if (source.filename) return source.filename;
  const raw = source.kind === "storage" ? source.path : source.url;
  const last = raw.split("?")[0]!.split("/").pop() ?? "document";
  return decodeURIComponent(last) || "document";
}

/** Minimal RFC4180-ish CSV parser (handles quoted fields, escaped quotes, CRLF). */
export function parseCsv(text: string, maxRows = 200): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 1; } else quoted = false;
      } else field += c;
      continue;
    }
    if (c === '"') { quoted = true; continue; }
    if (c === ",") { row.push(field); field = ""; continue; }
    if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i += 1;
      row.push(field); field = "";
      rows.push(row); row = [];
      if (rows.length >= maxRows) return rows;
      continue;
    }
    field += c;
  }
  if (field.length > 0 || row.length > 0) { row.push(field); rows.push(row); }
  return rows;
}

/** True when the browser has no built-in PDF viewer, so an inline frame would be blank. */
function browserCanRenderPdf() {
  if (typeof navigator === "undefined") return false;
  const flag = (navigator as Navigator & { pdfViewerEnabled?: boolean }).pdfViewerEnabled;
  // Older browsers don't expose the flag; assume yes and rely on the load timeout.
  return flag !== false;
}

export function DocumentPreviewDialog({
  source,
  onClose,
}: {
  source: PreviewSource | null;
  onClose: () => void;
}) {
  const [state, setState] = useState<Loaded | null>(null);
  const [loading, setLoading] = useState(false);
  const [frameFailed, setFrameFailed] = useState(false);
  const frameLoaded = useRef(false);

  useEffect(() => {
    if (!source) { setState(null); return; }
    let cancelled = false;
    let objectUrl: string | null = null;
    setLoading(true);
    setFrameFailed(false);
    frameLoaded.current = false;

    (async () => {
      const filename = nameFromSource(source);
      const ext = extensionOf(filename);
      let blob: Blob | null = null;
      let externalUrl: string | null = null;
      let error: string | null = null;

      try {
        if (source.kind === "storage") {
          const dl = await supabase.storage.from(source.bucket).download(source.path);
          if (dl.error) throw dl.error;
          blob = dl.data;
          // Keep a signed URL around for the "open in new tab" fallback.
          const signed = await supabase.storage.from(source.bucket).createSignedUrl(source.path, 600);
          externalUrl = signed.data?.signedUrl ?? null;
        } else {
          externalUrl = source.url;
          const res = await fetch(source.url);
          if (res.ok) blob = await res.blob();
        }
      } catch (e) {
        error = e instanceof Error ? e.message : "Could not load this document.";
      }

      if (cancelled) return;
      let text: string | null = null;
      if (blob && (TEXTUAL.has(ext) || (blob.type || "").startsWith("text/"))) {
        try { text = await blob.text(); } catch { text = null; }
      }
      if (cancelled) return;
      if (blob) objectUrl = URL.createObjectURL(blob);
      setState({ blobUrl: objectUrl, blob, filename, ext, text, externalUrl, error: blob ? null : error ?? "Preview is not available for this file." });
      setLoading(false);
    })();

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [source]);

  // A PDF frame that never fires `load` means the browser blocked inline viewing.
  useEffect(() => {
    if (!state || state.ext !== "pdf" || !state.blobUrl) return;
    const t = setTimeout(() => { if (!frameLoaded.current) setFrameFailed(true); }, 3500);
    return () => clearTimeout(t);
  }, [state]);

  const download = useCallback(() => {
    if (state?.blob) {
      try { saveBlob(state.blob, state.filename); return; } catch (e) {
        reportDownloadFailure({
          filename: state.filename,
          stage: "save",
          error: e,
          mime: state.blob.type || undefined,
          size: state.blob.size,
          url: state.externalUrl ?? state.blobUrl,
          retry: () => { saveBlob(state.blob!, state.filename); },
        });
        return;
      }
    }
    if (state?.externalUrl) {
      window.open(state.externalUrl, "_blank", "noopener,noreferrer");
      return;
    }
    reportDownloadFailure({
      filename: state?.filename ?? "document",
      stage: "generate",
      message: "This document couldn't be loaded, so there's nothing to download.",
      detail: state?.error ?? undefined,
      url: state?.externalUrl ?? null,
    });
  }, [state]);

  const openTab = useCallback(() => {
    const url = state?.externalUrl ?? state?.blobUrl;
    if (!url) return;
    const w = window.open(url, "_blank", "noopener,noreferrer");
    if (!w) {
      reportDownloadFailure({
        filename: state?.filename ?? "document",
        stage: "open",
        message: "Your browser blocked the tab that would open this document.",
        detail: "Allow pop-ups for this site, or copy the link and paste it into a new tab.",
        url,
      });
    }
  }, [state]);


  const csvRows = useMemo(
    () => (state && state.ext === "csv" && state.text ? parseCsv(state.text) : null),
    [state],
  );

  const inlineBlocked = state ? state.ext === "pdf" && (frameFailed || !browserCanRenderPdf()) : false;
  const previewable = state
    ? state.ext === "pdf" || TEXTUAL.has(state.ext) || IMAGES.has(state.ext)
    : false;

  return (
    <Dialog open={!!source} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="flex max-h-[90vh] w-[calc(100vw-1.5rem)] max-w-4xl flex-col gap-4 overflow-hidden" aria-describedby="doc-preview-desc">
        <DialogHeader className="pr-8">
          <DialogTitle className="flex items-center gap-2 text-base">
            <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">{state?.filename ?? "Document"}</span>
          </DialogTitle>
          <DialogDescription id="doc-preview-desc">
            {loading
              ? "Loading the document preview."
              : previewable && !inlineBlocked
                ? "Preview of the document. Use the buttons below to download it or open it in a new tab."
                : "This document cannot be shown inside the app. Download it or open it in a new tab."}
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-[240px] flex-1 overflow-auto rounded-md border bg-muted/30" aria-busy={loading}>
          {loading ? (
            <div className="flex h-full min-h-[240px] items-center justify-center">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-hidden="true" />
              <span className="sr-only">Loading preview</span>
            </div>
          ) : !state ? null : state.error && !state.blobUrl ? (
            <FallbackNotice message={state.error} />
          ) : inlineBlocked ? (
            <FallbackNotice message="Your browser blocked the built-in PDF viewer. Download the file or open it in a new tab to read it." />
          ) : state.ext === "pdf" && state.blobUrl ? (
            <iframe
              title={`Preview of ${state.filename}`}
              src={state.blobUrl}
              className="h-[65vh] w-full bg-background"
              onLoad={() => { frameLoaded.current = true; }}
            />
          ) : csvRows ? (
            <div className="overflow-auto">
              <table className="w-full border-collapse text-xs">
                <caption className="sr-only">Preview of {state.filename}</caption>
                <tbody>
                  {csvRows.map((r, ri) => (
                    <tr key={ri} className={ri === 0 ? "bg-muted font-medium" : "odd:bg-background/60"}>
                      {r.map((cell, ci) =>
                        ri === 0 ? (
                          <th key={ci} scope="col" className="whitespace-nowrap border px-2 py-1 text-left">{cell}</th>
                        ) : (
                          <td key={ci} className="whitespace-nowrap border px-2 py-1">{cell}</td>
                        ),
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="p-2 text-xs text-muted-foreground">Showing the first {csvRows.length} rows. Download for the full file.</p>
            </div>
          ) : state.text !== null ? (
            <pre className="max-h-[65vh] overflow-auto whitespace-pre-wrap p-4 text-xs">{state.text}</pre>
          ) : IMAGES.has(state.ext) && state.blobUrl ? (
            <div className="flex justify-center p-3">
              <img src={state.blobUrl} alt={`Preview of ${state.filename}`} className="max-h-[65vh] w-auto rounded" />
            </div>
          ) : (
            <FallbackNotice message="This file type can't be previewed in the browser. Download it to open it on your device." />
          )}
        </div>

        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={openTab} disabled={loading || (!state?.externalUrl && !state?.blobUrl)}>
            <ExternalLink className="mr-1 h-4 w-4" aria-hidden="true" />Open in new tab
          </Button>
          <Button onClick={download} disabled={loading || (!state?.blob && !state?.externalUrl)}>
            <Download className="mr-1 h-4 w-4" aria-hidden="true" />Download
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function FallbackNotice({ message }: { message: string }) {
  return (
    <div className="flex h-full min-h-[240px] flex-col items-center justify-center gap-3 p-6 text-center">
      <AlertTriangle className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
      <p className="max-w-sm text-sm text-muted-foreground">{message}</p>
    </div>
  );
}

/**
 * Convenience hook: `const { preview, previewDialog } = useDocumentPreview();`
 * Render `{previewDialog}` once, call `preview({ kind: "storage", bucket, path })`.
 */
export function useDocumentPreview() {
  const [source, setSource] = useState<PreviewSource | null>(null);
  const preview = useCallback((next: PreviewSource) => setSource(next), []);
  const close = useCallback(() => setSource(null), []);
  const previewDialog = <DocumentPreviewDialog source={source} onClose={close} />;
  return { preview, close, previewDialog };
}

/** Escape hatch for call sites that cannot render the dialog in their own tree. */
export function DocumentPreviewPortal(props: { source: PreviewSource | null; onClose: () => void }) {
  if (typeof document === "undefined") return null;
  return createPortal(<DocumentPreviewDialog {...props} />, document.body);
}
