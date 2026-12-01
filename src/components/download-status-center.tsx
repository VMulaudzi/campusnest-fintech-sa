import { AlertTriangle, Copy, Download, ExternalLink, History, RefreshCw, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { isEmbedded, openBridge, prepareHandoff } from "@/lib/download-bridge";
import {
  clearDownloadFailures,
  dismissDownloadFailure,
  getDownloadBlob,
  hydrateDownloadFailures,
  useDownloadFailures,
  type DownloadFailure,
} from "@/lib/download-status";

function bytes(size?: number) {
  if (!size && size !== 0) return null;
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
}

function FailureCard({ failure, autoFocus }: { failure: DownloadFailure; autoFocus?: boolean }) {
  const [showDetail, setShowDetail] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    if (autoFocus) cardRef.current?.focus();
  }, [autoFocus]);


  const meta = [
    failure.mime,
    bytes(failure.size),
    failure.restored
      ? new Date(failure.at).toLocaleString()
      : new Date(failure.at).toLocaleTimeString(),
  ].filter(Boolean) as string[];


  const copyLink = async () => {
    const link = bridgeUrl ?? failure.url;
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Link copied to your clipboard");
    } catch {
      toast.error("Your browser blocked clipboard access. Use “Open in new tab” instead.");
    }
  };

  /**
   * Save straight from this page using the bytes we still hold. Runs inside
   * the user's click, in the same context that generated the file, so there is
   * no cross-tab storage involved and nothing can report the file as missing.
   */
  const [saving, setSaving] = useState(false);
  const embedded = isEmbedded();
  // Inside an embedded preview the browser blocks saving outright, so the file
  // is parked ahead of time and handed to a full browser tab on click.
  const [bridgeUrl, setBridgeUrl] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);

  useEffect(() => {
    if (!embedded || bridgeUrl || preparing) return;
    let cancelled = false;
    setPreparing(true);
    void (async () => {
      try {
        const blob = await getDownloadBlob(failure.id);
        if (!blob || cancelled) return;
        const url = await prepareHandoff(blob, failure.filename);
        if (!cancelled && url) setBridgeUrl(url);
      } finally {
        if (!cancelled) setPreparing(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [embedded, failure.id]);

  const saveFile = async () => {
    setSaving(true);
    try {
      if (embedded) {
        if (bridgeUrl) {
          openBridge(bridgeUrl);
          return;
        }
        toast.error(
          preparing
            ? "Still preparing this file — try again in a moment."
            : "This file couldn't be prepared for saving. Please re-run the export.",
        );
        return;
      }
      const blob = await getDownloadBlob(failure.id);
      if (!blob) {
        toast.error("This file is no longer held in memory — please re-run the export.");
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = failure.filename;
      a.style.display = "none";
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        a.remove();
        URL.revokeObjectURL(url);
      }, 60000);
      toast.success(`Saving ${failure.filename}`);
    } finally {
      setSaving(false);
    }
  };

  // A restored record still counts as "ready" when we rebuilt a working link
  // from the file we kept in storage.
  const ready = failure.kind === "ready" && (!failure.restored || Boolean(failure.url));

  return (
    <div
      ref={cardRef}
      tabIndex={-1}
      role="group"
      aria-labelledby={titleId}
      aria-describedby={descId}
      className={`rounded-lg border bg-card p-4 shadow-lg outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${failure.restored || ready ? "border-border" : "border-destructive/40"}`}
    >
      <div className="flex items-start gap-3">
        {ready ? (
          <Download className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        ) : failure.restored ? (
          <History className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        ) : (
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
        )}
        <div className="min-w-0 flex-1">
          <p id={titleId} className="truncate text-sm font-semibold text-foreground">
            <span className="sr-only">{ready ? "File ready: " : failure.restored ? "Earlier download problem: " : "Download failed: "}</span>
            {failure.filename}
          </p>

          {failure.restored && (
            <p className="mt-0.5 text-xs font-medium text-muted-foreground">
              Saved from an earlier session
            </p>
          )}
          <p id={descId} className="mt-1 text-sm text-muted-foreground">{failure.message}</p>
          {meta.length > 0 && (
            <p className="mt-1 text-xs text-muted-foreground">{meta.join(" · ")}</p>
          )}
          {failure.restored && !failure.retry && !failure.url && (
            <p className="mt-1 text-xs text-muted-foreground">
              This file is no longer available after a reload
              {failure.source ? <> — re-run the export from <span className="font-medium">{failure.source}</span></> : null}.
            </p>
          )}


          {failure.detail && (
            <>
              <button
                type="button"
                onClick={() => setShowDetail((v) => !v)}
                aria-expanded={showDetail}
                className="mt-2 text-xs font-medium text-primary underline underline-offset-2"
              >
                {showDetail ? "Hide details" : "Show details"}
              </button>
              {showDetail && (
                <pre className="mt-2 max-h-32 overflow-auto whitespace-pre-wrap break-words rounded-md bg-muted p-2 text-xs text-muted-foreground">
                  {failure.detail}
                </pre>
              )}
            </>
          )}

          <div className="mt-3 flex flex-wrap gap-2">
            {failure.retry && (
              <Button
                size="sm"
                disabled={retrying}
                aria-busy={retrying}
                aria-label={`Retry download of ${failure.filename}`}
                onClick={async () => {
                  setRetrying(true);
                  try {
                    await failure.retry?.();
                    dismissDownloadFailure(failure.id);
                  } finally {
                    setRetrying(false);
                  }
                }}
              >
                <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${retrying ? "animate-spin" : ""}`} aria-hidden="true" />
                {retrying ? "Retrying…" : "Retry"}
              </Button>
            )}
            {/* Primary action: saves from this page using the bytes we hold,
                so it works even where automatic downloads are blocked. */}
            <Button
              size="sm"
              variant={ready ? "default" : "outline"}
              disabled={saving}
              aria-busy={saving}
              aria-label={`Save ${failure.filename}`}
              onClick={saveFile}
            >
              <Download className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              {saving ? "Saving…" : "Save file"}
            </Button>
            {(failure.url || bridgeUrl) && (
              <>
                {/* A real link, not window.open: pop-up blockers and embedded
                    previews still honour a user-clicked anchor. */}
                <Button asChild size="sm" variant="outline">
                  <a
                    href={bridgeUrl ?? failure.url ?? "#"}
                    download={bridgeUrl ? undefined : failure.filename}
                    target="_blank"
                    rel="noopener"
                    aria-label={`Open ${failure.filename} in a new tab`}
                  >
                    <ExternalLink className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                    Open in new tab
                  </a>
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  aria-label={`Copy link to ${failure.filename}`}
                  onClick={copyLink}
                >
                  <Copy className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                  Copy link
                </Button>
              </>
            )}
            <Button
              size="sm"
              variant="ghost"
              aria-label={ready ? `Dismiss ready file ${failure.filename}` : `Dismiss download problem for ${failure.filename}`}
              onClick={() => dismissDownloadFailure(failure.id)}
            >
              Dismiss
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Mounted once in the root route — shows recovery actions for failed downloads. */
export function DownloadStatusCenter() {
  const failures = useDownloadFailures();
  const [announcement, setAnnouncement] = useState("");
  const [focusId, setFocusId] = useState<string | null>(null);
  const seenIds = useRef<Set<string>>(new Set());
  const returnFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    hydrateDownloadFailures();
  }, []);

  useEffect(() => {
    const fresh = failures.filter((f) => !seenIds.current.has(f.id) && !f.restored);
    const ids = new Set(failures.map((f) => f.id));
    seenIds.current = new Set([...seenIds.current].filter((id) => ids.has(id)));
    failures.forEach((f) => seenIds.current.add(f.id));

    if (fresh.length === 0) return;
    const latest = fresh[0];
    setAnnouncement(
      latest.kind === "ready"
        ? `File ready: ${latest.filename}. ${latest.message}`
        : `Download failed: ${latest.filename}. ${latest.message} Recovery actions are available in the download problems panel.`,
    );
    const active = document.activeElement;
    returnFocusRef.current =
      active instanceof HTMLElement && active !== document.body ? active : null;
    setFocusId(latest.id);
  }, [failures]);

  useEffect(() => {
    if (failures.length === 0 && returnFocusRef.current) {
      const el = returnFocusRef.current;
      returnFocusRef.current = null;
      setFocusId(null);
      if (el.isConnected) el.focus();
    }
  }, [failures.length]);

  return (
    <>
      <div aria-live="assertive" aria-atomic="true" className="sr-only" role="status">
        {announcement}
      </div>
      {failures.length > 0 && (
        <div
          role="region"
          aria-label={`Downloads (${failures.length})`}
          className="pointer-events-none fixed inset-x-3 bottom-3 z-[60] flex flex-col gap-2 sm:inset-x-auto sm:right-4 sm:w-[26rem]"
        >
          {failures.length > 1 && (
            <div className="pointer-events-auto flex justify-end">
              <Button
                size="sm"
                variant="secondary"
                aria-label={`Dismiss all ${failures.length} download problems`}
                onClick={() => {
                  clearDownloadFailures();
                  setAnnouncement("All download problems dismissed.");
                }}
              >
                <X className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                Dismiss all
              </Button>
            </div>
          )}
          {failures.map((f) => (
            <div key={f.id} className="pointer-events-auto">
              <FailureCard failure={f} autoFocus={f.id === focusId} />
            </div>
          ))}
        </div>
      )}
    </>
  );
}

