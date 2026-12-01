import { createFileRoute, useSearch } from "@tanstack/react-router";
import { AlertTriangle, CheckCircle2, Loader2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/download-bridge")({
  validateSearch: (search: Record<string, unknown>) => ({
    u: typeof search.u === "string" ? search.u : "",
    n: typeof search.n === "string" ? search.n : "grow-link-download",
  }),
  head: () => ({
    meta: [
      { title: "Saving your file | Grow-Link" },
      {
        name: "description",
        content:
          "Grow-Link saves your report, statement or export to this device from a full browser tab.",
      },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Saving your file | Grow-Link" },
      {
        property: "og:description",
        content: "Grow-Link saves your report or export to this device.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: DownloadBridge,
});

type State = "saving" | "saved" | "failed";

function DownloadBridge() {
  const { u, n } = useSearch({ from: "/download-bridge" });
  const [state, setState] = useState<State>("saving");
  const started = useRef(false);

  const save = useCallback(async () => {
    setState("saving");
    try {
      const response = await fetch(u);
      if (!response.ok) throw new Error(`Fetch failed: ${response.status}`);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = n;
      a.style.display = "none";
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        a.remove();
        URL.revokeObjectURL(url);
      }, 60000);
      setState("saved");
    } catch {
      setState("failed");
    }
  }, [u, n]);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (!u) {
      setState("failed");
      return;
    }
    void save();
  }, [u, save]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-6">
      <div className="w-full max-w-md rounded-xl border border-border bg-card p-8 text-center shadow-lg">
        {state === "saved" ? (
          <CheckCircle2 className="mx-auto h-10 w-10 text-primary" aria-hidden="true" />
        ) : state === "failed" ? (
          <AlertTriangle className="mx-auto h-10 w-10 text-destructive" aria-hidden="true" />
        ) : (
          <Loader2 className="mx-auto h-10 w-10 animate-spin text-primary" aria-hidden="true" />
        )}
        <h1 className="mt-4 text-lg font-semibold text-foreground">
          {state === "saved"
            ? "Your file has been saved"
            : state === "failed"
              ? "We couldn't save this file"
              : "Saving your file…"}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground" aria-live="polite">
          {state === "saved" ? (
            <>
              {n} is now in your downloads. You can close this tab and carry on where you left off.
            </>
          ) : state === "failed" ? (
            <>The link has expired. Go back to the previous tab and press “Save file” again.</>
          ) : (
            <>Hold on a moment while {n} transfers across.</>
          )}
        </p>
        {u && (
          <p className="mt-4 break-all text-xs text-muted-foreground">
            If nothing happened, copy this link into a new browser tab:
            <br />
            <a href={u} download={n} className="text-primary underline underline-offset-2">
              {u.slice(0, 90)}…
            </a>
          </p>
        )}
        {state !== "saving" && (
          <div className="mt-5 flex justify-center gap-2">
            {state === "failed" && u && (
              <Button size="sm" onClick={() => void save()}>
                Try again
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={() => window.close()}>
              Close tab
            </Button>
          </div>
        )}
      </div>
    </main>
  );
}
