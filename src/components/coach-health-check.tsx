import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { CheckCircle2, Loader2, Stethoscope, XCircle } from "lucide-react";
import { describeCoachError, logCoachError } from "@/lib/coach-error-log";

type CheckState = "pass" | "fail" | "running" | "idle";
type Check = { key: string; label: string; state: CheckState; detail?: string };

const STEPS: { key: string; label: string }[] = [
  { key: "session", label: "Signed-in session" },
  { key: "read", label: "Read your conversations" },
  { key: "write", label: "Create a test conversation" },
  { key: "message", label: "Write and read back a test message" },
  { key: "cleanup", label: "Clean up the test data" },
];

export function CoachHealthCheck() {
  const [checks, setChecks] = useState<Check[]>(STEPS.map((s) => ({ ...s, state: "idle" })));
  const [running, setRunning] = useState(false);
  const [hasRun, setHasRun] = useState(false);

  const set = (key: string, state: CheckState, detail?: string) =>
    setChecks((prev) => prev.map((c) => (c.key === key ? { ...c, state, detail } : c)));

  const fail = (
    key: string,
    error: unknown,
    stage: "load_conversation" | "load_messages" | "send_message",
  ) => {
    const info = describeCoachError(error);
    const detail = [info.message, info.code ? `(code ${info.code})` : null, info.hint]
      .filter(Boolean)
      .join(" ");
    set(key, "fail", detail || "Unknown error");
    void logCoachError({ stage, error, context: { healthCheck: key } });
    return false;
  };

  const run = async () => {
    setRunning(true);
    setHasRun(true);
    setChecks(STEPS.map((s) => ({ ...s, state: "idle" })));

    let conversationId: string | null = null;
    try {
      // 1. Session
      set("session", "running");
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || !auth.user) {
        fail(
          "session",
          authError ?? new Error("You are not signed in. Sign in again and retry."),
          "load_conversation",
        );
        return;
      }
      set("session", "pass", auth.user.email ?? auth.user.id);

      // 2. Read
      set("read", "running");
      const { data: convos, error: readError } = await supabase
        .from("coach_conversations")
        .select("id")
        .eq("user_id", auth.user.id)
        .limit(5);
      if (readError) return void fail("read", readError, "load_conversation");
      set("read", "pass", `${convos?.length ?? 0} conversation(s) visible`);

      // 3. Write conversation
      set("write", "running");
      const { data: created, error: writeError } = await supabase
        .from("coach_conversations")
        .insert({ user_id: auth.user.id, title: "Coach health check" })
        .select("id")
        .single();
      if (writeError) return void fail("write", writeError, "load_conversation");
      conversationId = created.id as string;
      set("write", "pass", "Write allowed");

      // 4. Message round trip
      set("message", "running");
      const { data: msg, error: msgError } = await supabase
        .from("coach_messages")
        .insert({
          conversation_id: conversationId,
          user_id: auth.user.id,
          role: "user",
          content: "Health check probe — safe to ignore.",
        })
        .select("id")
        .single();
      if (msgError) return void fail("message", msgError, "send_message");
      const { data: readBack, error: readBackError } = await supabase
        .from("coach_messages")
        .select("id, content")
        .eq("id", msg.id)
        .maybeSingle();
      if (readBackError) return void fail("message", readBackError, "load_messages");
      if (!readBack)
        return void fail(
          "message",
          new Error("The message saved but could not be read back."),
          "load_messages",
        );
      set("message", "pass", "Message saved and read back");
    } finally {
      if (conversationId) {
        set("cleanup", "running");
        const { error: delError } = await supabase
          .from("coach_conversations")
          .delete()
          .eq("id", conversationId);
        if (delError) fail("cleanup", delError, "load_conversation");
        else set("cleanup", "pass", "Test data removed");
      }
      setRunning(false);
    }
  };

  const failures = checks.filter((c) => c.state === "fail");
  const allPass =
    hasRun && !running && failures.length === 0 && checks.every((c) => c.state === "pass");

  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="flex items-center gap-2 text-sm font-medium">
              <Stethoscope className="h-4 w-4 text-primary" /> Coach health check
            </p>
            <p className="text-xs text-muted-foreground">
              Verifies that your account can read and write coach chat data, and shows any API error
              in plain text.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {allPass && <Badge variant="secondary">All checks passed</Badge>}
            {failures.length > 0 && <Badge variant="destructive">{failures.length} failed</Badge>}
            <Button size="sm" variant="outline" onClick={run} disabled={running}>
              {running ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
              {running ? "Running…" : hasRun ? "Run again" : "Run check"}
            </Button>
          </div>
        </div>

        {hasRun && (
          <ul className="space-y-1.5">
            {checks.map((c) => (
              <li key={c.key} className="flex items-start gap-2 text-sm">
                {c.state === "pass" ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success-ink" />
                ) : c.state === "fail" ? (
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                ) : c.state === "running" ? (
                  <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-muted-foreground" />
                ) : (
                  <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-muted-foreground/40" />
                )}
                <span className="space-y-0.5">
                  <span className={c.state === "fail" ? "font-medium text-destructive" : ""}>
                    {c.label}
                  </span>
                  {c.detail && (
                    <span
                      className={`block break-words text-xs ${c.state === "fail" ? "text-destructive/90" : "text-muted-foreground"}`}
                    >
                      {c.detail}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}

        {failures.length > 0 && (
          <p className="rounded-md border border-destructive/30 bg-destructive/5 p-2 text-xs text-destructive">
            An alert with this error excerpt was sent to the admin team. They can review the full
            details in the coach error log.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
