import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { coachReply } from "@/lib/nexus.functions";
import {
  AlertTriangle,
  Briefcase,
  CalendarDays,
  GraduationCap,
  ListChecks,
  RefreshCw,
  Target,
  Send,
  Sparkles,
} from "lucide-react";
import { logCoachError } from "@/lib/coach-error-log";
import { CoachHealthCheck } from "@/components/coach-health-check";

export const Route = createFileRoute("/portal/nexus/coach")({
  // ?mode=career|academic makes the selected mode shareable via the URL.
  validateSearch: (search: Record<string, unknown>) => ({
    mode:
      search.mode === "academic" || search.mode === "career"
        ? (search.mode as CoachMode)
        : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Career & Academic Coach — Grow-Link Nexus" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

type Msg = {
  id: string;
  role: string;
  content: string;
  created_at: string;
  mode?: CoachMode | null;
};
type CoachMode = "career" | "academic";
const MODE_KEY = "coach-mode";

function Page() {
  const { mode: modeParam } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const qc = useQueryClient();
  const reply = useServerFn(coachReply);
  const [text, setText] = useState("");
  const mode: CoachMode = modeParam ?? "career";
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // With no ?mode in the URL, fall back to the last mode used in this browser
  // and write it into the URL so the link stays shareable.
  useEffect(() => {
    if (modeParam) return;
    const saved = window.localStorage.getItem(MODE_KEY);
    if (saved === "career" || saved === "academic") {
      void navigate({ search: { mode: saved }, replace: true });
    }
  }, [modeParam, navigate]);

  useEffect(() => {
    if (modeParam) window.localStorage.setItem(MODE_KEY, modeParam);
  }, [modeParam]);

  const changeMode = (next: CoachMode) => {
    void navigate({ search: { mode: next }, replace: true });
  };

  const {
    data: conversationId,
    error: conversationError,
    isFetching: conversationLoading,
    refetch: refetchConversation,
  } = useQuery({
    queryKey: ["coach-conversation"],
    retry: false,
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) throw new Error("You need to sign in again before using the coach.");
      const { data: existing, error: readError } = await supabase
        .from("coach_conversations")
        .select("id")
        .eq("user_id", u.user.id)
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (readError) {
        void logCoachError({ stage: "load_conversation", error: readError });
        throw readError;
      }
      if (existing) return existing.id as string;
      const { data: created, error } = await supabase
        .from("coach_conversations")
        .insert({ user_id: u.user.id, title: "Career coaching" })
        .select("id")
        .single();
      if (error) {
        void logCoachError({ stage: "load_conversation", error });
        throw error;
      }
      return created.id as string;
    },
  });

  const {
    data: messages,
    error: messagesError,
    refetch: refetchMessages,
  } = useQuery({
    queryKey: ["coach-messages", conversationId],
    enabled: !!conversationId,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("coach_messages")
        .select("id, role, content, created_at, mode")
        .eq("conversation_id", conversationId!)
        .order("created_at", { ascending: true });
      if (error) {
        void logCoachError({ stage: "load_messages", error, conversationId });
        throw error;
      }
      return (data ?? []) as Msg[];
    },
  });

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);
  useEffect(() => {
    textareaRef.current?.focus();
  }, [conversationId]);

  const [failedMessage, setFailedMessage] = useState<string | null>(null);
  const [pendingMessage, setPendingMessage] = useState<string | null>(null);

  const send = useMutation({
    // The message is passed as an argument — reading it from `text` here would
    // race with the input being cleared below and send an empty message.
    mutationFn: async (message: string) => {
      if (!conversationId)
        throw new Error("No conversation is ready yet — reload the page and try again.");
      if (!message) return;
      await reply({ data: { conversationId, message, mode } });
    },
    onMutate: (message: string) => {
      setFailedMessage(null);
      setPendingMessage(message);
      setText("");
    },
    onSuccess: () => {
      setPendingMessage(null);
      qc.invalidateQueries({ queryKey: ["coach-messages", conversationId] });
      setTimeout(() => textareaRef.current?.focus(), 50);
    },
    onError: (e: Error, message: string) => {
      setPendingMessage(null);
      setFailedMessage(message);
      void logCoachError({
        stage: "send_message",
        error: e,
        conversationId,
        context: { messageLength: message.length },
      });
      toast.error(e.message);
      qc.invalidateQueries({ queryKey: ["coach-messages", conversationId] });
    },
  });

  const submit = () => {
    const message = text.trim();
    if (!message || send.isPending) return;
    send.mutate(message);
  };

  const errorText = (e: unknown) =>
    e instanceof Error ? e.message : typeof e === "string" ? e : "Something went wrong.";

  const MODE_LABEL: Record<CoachMode, string> = {
    career: "Career coaching",
    academic: "Academic support",
  };
  const modeOf = (m: Msg): CoachMode => (m.mode === "academic" ? "academic" : "career");

  const suggestions =
    mode === "academic"
      ? [
          "Build me a 4-week exam revision plan",
          "Explain hypothesis testing step by step",
          "How do I structure a research assignment?",
          "I got an at-risk warning — what should I do?",
        ]
      : [
          "Review my CV structure and give feedback",
          "Help me prepare for a graduate accounting interview",
          "Suggest career paths for a Social Work graduate",
          "How do I become a qualified electrician through a TVET college?",
          "Help me write my LinkedIn headline as a BEd student",
        ];

  return (
    <div className="flex flex-col h-[calc(100vh-8rem)]">
      <div className="mb-3">
        <h1 className="font-serif text-xl font-semibold tracking-tight break-words sm:text-2xl md:text-3xl flex flex-wrap items-center gap-2">
          <Sparkles className="h-5 w-5 shrink-0 text-violet" /> Career &amp; Academic Coach
          <Badge variant="secondary" className="gap-1 text-xs font-medium">
            {mode === "academic" ? (
              <GraduationCap className="h-3.5 w-3.5" />
            ) : (
              <Briefcase className="h-3.5 w-3.5" />
            )}
            {MODE_LABEL[mode]}
          </Badge>
        </h1>
        <p className="text-sm text-muted-foreground">
          CVs, interviews and career pathways — plus study skills, exam prep, assignment planning
          and academic support.
        </p>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-muted-foreground">Mode</span>
        <div role="group" aria-label="Coach mode" className="inline-flex rounded-lg border p-1">
          <Button
            size="sm"
            variant={mode === "career" ? "default" : "ghost"}
            aria-pressed={mode === "career"}
            onClick={() => changeMode("career")}
          >
            <Briefcase className="mr-1.5 h-3.5 w-3.5" /> Career coaching
          </Button>
          <Button
            size="sm"
            variant={mode === "academic" ? "default" : "ghost"}
            aria-pressed={mode === "academic"}
            onClick={() => changeMode("academic")}
          >
            <GraduationCap className="mr-1.5 h-3.5 w-3.5" /> Academic support
          </Button>
        </div>
        <span className="text-xs text-muted-foreground">
          {mode === "academic"
            ? "Answers focus on studying, coursework and academic progression."
            : "Answers focus on employability, applications and career growth."}
        </span>
        {mode === "academic" && (
          <Button asChild size="sm" variant="outline">
            <Link to="/portal/nexus/study-plan">
              <CalendarDays className="mr-1.5 h-3.5 w-3.5" /> Study plan generator
            </Link>
          </Button>
        )}
        {mode === "academic" && (
          <Button asChild size="sm" variant="outline">
            <Link to="/portal/nexus/assignment-help">
              <ListChecks className="mr-1.5 h-3.5 w-3.5" /> Assignment help
            </Link>
          </Button>
        )}
        {mode === "academic" && (
          <Button asChild size="sm" variant="outline">
            <Link to="/portal/nexus/academic-goals">
              <Target className="mr-1.5 h-3.5 w-3.5" /> Academic goals
            </Link>
          </Button>
        )}
      </div>

      <div className="mb-3">
        <CoachHealthCheck />
      </div>

      {(conversationError || messagesError) && (
        <div
          role="alert"
          className="mb-3 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="space-y-2">
              <p className="font-medium">We couldn't load your coaching conversation.</p>
              <p className="text-destructive/90">{errorText(conversationError ?? messagesError)}</p>
              <Button
                size="sm"
                variant="outline"
                onClick={() => (conversationError ? refetchConversation() : refetchMessages())}
              >
                <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Try again
              </Button>
            </div>
          </div>
        </div>
      )}

      <div className="flex-1 overflow-y-auto space-y-3 pb-4">
        {!conversationError &&
          !messagesError &&
          (!messages || messages.length === 0) &&
          !conversationLoading && (
            <Card>
              <CardContent className="p-4 space-y-3">
                <p className="text-sm">
                  Ask anything about your studies, career, applications, or skills. Try one of
                  these:
                </p>
                <div className="flex flex-wrap gap-2">
                  {suggestions.map((s) => (
                    <Button key={s} size="sm" variant="outline" onClick={() => setText(s)}>
                      {s}
                    </Button>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        {(messages ?? []).map((m) => (
          <div key={m.id} className={m.role === "user" ? "flex justify-end" : "flex justify-start"}>
            <div className="max-w-[85%] space-y-1">
              <div
                className={`flex items-center gap-1 text-[11px] text-muted-foreground ${m.role === "user" ? "justify-end" : "justify-start"}`}
              >
                {modeOf(m) === "academic" ? (
                  <GraduationCap className="h-3 w-3" />
                ) : (
                  <Briefcase className="h-3 w-3" />
                )}
                {MODE_LABEL[modeOf(m)]}
              </div>
              <div
                className={`rounded-lg px-3 py-2 text-sm whitespace-pre-wrap ${m.role === "user" ? "bg-primary text-primary-foreground" : "bg-muted"}`}
              >
                {m.content}
              </div>
            </div>
          </div>
        ))}
        {send.isPending && pendingMessage && (
          <div className="flex justify-end">
            <div className="max-w-[85%] space-y-1">
              <div className="flex items-center justify-end gap-1 text-[11px] text-muted-foreground">
                {mode === "academic" ? (
                  <GraduationCap className="h-3 w-3" />
                ) : (
                  <Briefcase className="h-3 w-3" />
                )}
                {MODE_LABEL[mode]}
              </div>
              <div className="rounded-lg bg-primary/70 px-3 py-2 text-sm text-primary-foreground whitespace-pre-wrap">
                {pendingMessage}
              </div>
            </div>
          </div>
        )}
        {send.isPending && (
          <div className="flex justify-start">
            <div className="max-w-[85%] rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
              Thinking…
            </div>
          </div>
        )}
        {send.isError && failedMessage && (
          <div
            role="alert"
            className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive space-y-2"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="space-y-1">
                <p className="font-medium">Your message wasn't sent.</p>
                <p className="text-destructive/90">{errorText(send.error)}</p>
                <p className="text-destructive/80 italic">"{failedMessage}"</p>
              </div>
            </div>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => send.mutate(failedMessage)}
                disabled={send.isPending}
              >
                <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Retry
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setText(failedMessage);
                  setFailedMessage(null);
                  send.reset();
                }}
              >
                Edit message
              </Button>
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      <div className="border-t pt-3">
        <div className="flex gap-2">
          <Textarea
            ref={textareaRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={
              mode === "academic"
                ? "Ask about your studies, assignments or exams…"
                : "Ask about your CV, interviews or career path…"
            }
            rows={2}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                submit();
              }
            }}
          />
          <Button onClick={submit} disabled={send.isPending || !text.trim()}>
            <Send className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}
