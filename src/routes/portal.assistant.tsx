import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { useLiveVoice, type LiveEvent } from "@/hooks/use-live-voice";
import { Loader2, Mic, MicOff, Phone, PhoneOff, Play, Plus, MessageSquare, Wrench } from "lucide-react";

export const Route = createFileRoute("/portal/assistant")({
  head: () => ({
    meta: [
      { title: "AI Housing Officer — Grow-Link Student Portal" },
      { name: "description", content: "Talk to the Grow-Link AI housing officer about maintenance, your room and payments." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Grow-Link — AI Housing Officer" },
      { property: "og:description", content: "Talk to the Grow-Link AI housing officer about maintenance, your room and payments." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AssistantPage,
});

const LANGUAGES = [
  { code: "en", label: "English" },
  { code: "ve", label: "Tshivenda" },
  { code: "zu", label: "isiZulu" },
  { code: "st", label: "Sesotho" },
  { code: "ss", label: "siSwati (new)" },
  { code: "nr", label: "isiNdebele (new)" },
];

type Caption = { role: "user" | "assistant"; text: string };

type Thread = { id: string; title: string; language: string; updated_at: string };

function AssistantPage() {
  const queryClient = useQueryClient();
  const [language, setLanguage] = useState("en");
  const [threadId, setThreadId] = useState<string | null>(null);
  const [captions, setCaptions] = useState<Caption[]>([]);
  const [loggedJobs, setLoggedJobs] = useState<Array<{ title?: string; status?: string }>>([]);
  const [saving, setSaving] = useState(false);
  const captionsRef = useRef<Caption[]>([]);
  captionsRef.current = captions;

  const onEvent = useCallback(
    (event: LiveEvent) => {
      if (event.type === "session.input_transcript.delta" || event.type === "session.output_transcript.delta") {
        const role = event.type === "session.input_transcript.delta" ? "user" : "assistant";
        const delta = typeof event.delta === "string" ? event.delta : "";
        if (!delta.trim()) return;
        setCaptions((prev) => {
          const last = prev[prev.length - 1];
          if (last && last.role === role) {
            return [...prev.slice(0, -1), { role, text: last.text + delta }];
          }
          return [...prev, { role, text: delta }];
        });
      }
      if (event.type === "app.maintenance.logged") {
        const job = (event.job ?? {}) as { title?: string; status?: string };
        setLoggedJobs((prev) => [...prev, job]);
        toast.success(`Maintenance issue logged${job.title ? `: ${job.title}` : ""}`);
      }
      if (event.type === "app.closed") {
        void saveTranscript();
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [threadId],
  );

  const call = useLiveVoice({ onEvent });

  const threadsQ = useQuery({
    queryKey: ["voice-threads"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("voice_threads")
        .select("id, title, language, updated_at")
        .order("updated_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Thread[];
    },
  });

  const messagesQ = useQuery({
    enabled: !!threadId,
    queryKey: ["voice-messages", threadId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("voice_messages")
        .select("id, role, content, created_at")
        .eq("thread_id", threadId!)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
  });

  const startCall = async () => {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) {
      toast.error("Please sign in again before starting a call.");
      return;
    }
    setCaptions([]);
    setLoggedJobs([]);
    call.start({ token, language });
  };

  const saveTranscript = async () => {
    const turns = captionsRef.current.filter((c) => c.text.trim());
    if (!turns.length) return;
    setSaving(true);
    try {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) return;
      let id = threadId;
      if (!id) {
        const firstUserLine = turns.find((t) => t.role === "user")?.text ?? "Voice conversation";
        const { data: created, error } = await supabase
          .from("voice_threads")
          .insert({
            user_id: auth.user.id,
            language,
            title: firstUserLine.slice(0, 80) || "Voice conversation",
          })
          .select("id")
          .single();
        if (error) throw error;
        id = created.id;
        setThreadId(id);
      }
      const rows = turns.map((t) => ({
        thread_id: id!,
        user_id: auth.user!.id,
        role: t.role,
        content: t.text,
      }));
      const { error } = await supabase.from("voice_messages").insert(rows);
      if (error) throw error;
      await supabase.from("voice_threads").update({ updated_at: new Date().toISOString() }).eq("id", id!);
      toast.success("Conversation saved");
      queryClient.invalidateQueries({ queryKey: ["voice-threads"] });
      queryClient.invalidateQueries({ queryKey: ["voice-messages", id] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save the conversation");
    } finally {
      setSaving(false);
    }
  };

  const newThread = () => {
    setThreadId(null);
    setCaptions([]);
    setLoggedJobs([]);
  };

  const statusLabel = useMemo(() => {
    switch (call.status) {
      case "connecting":
        return "Connecting…";
      case "connected":
        return "On call";
      case "stopping":
        return "Ending…";
      case "closed":
        return "Call ended";
      default:
        return "Ready";
    }
  }, [call.status]);

  const inCall = call.status === "connecting" || call.status === "connected" || call.status === "stopping";

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-4">
      <div>
        <h1 className="font-serif text-2xl font-semibold">AI Housing Officer</h1>
        <p className="text-sm text-muted-foreground">
          Talk to Thandi, your Grow-Link housing officer. Ask about your maintenance jobs, your room, or payments — or
          report a new issue by voice.
        </p>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <div>
              <CardTitle className="text-lg">Voice call</CardTitle>
              <CardDescription>Choose your language, then start the call. The assistant greets you first.</CardDescription>
            </div>
            <Badge variant={call.status === "connected" ? "default" : "secondary"}>{statusLabel}</Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <Select value={language} onValueChange={setLanguage} disabled={inCall}>
              <SelectTrigger className="w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LANGUAGES.map((l) => (
                  <SelectItem key={l.code} value={l.code}>
                    {l.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {!inCall ? (
              <Button onClick={startCall} disabled={call.status === "connecting"}>
                {call.status === "connecting" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Phone className="mr-2 h-4 w-4" />}
                Start call
              </Button>
            ) : (
              <>
                <Button variant="destructive" onClick={call.stop}>
                  <PhoneOff className="mr-2 h-4 w-4" /> End call
                </Button>
                <Button variant="outline" onClick={() => call.setMuted(!call.muted)}>
                  {call.muted ? <MicOff className="mr-2 h-4 w-4" /> : <Mic className="mr-2 h-4 w-4" />}
                  {call.muted ? "Unmute" : "Mute"}
                </Button>
              </>
            )}
            {call.playbackBlocked && (
              <Button variant="outline" onClick={call.resumePlayback}>
                <Play className="mr-2 h-4 w-4" /> Play audio
              </Button>
            )}
            {saving && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
          </div>

          {call.error && <p className="text-sm text-destructive">{call.error}</p>}

          <audio ref={call.audioRef} controls className="w-full" />

          {loggedJobs.length > 0 && (
            <div className="rounded-md border p-3 text-sm space-y-1">
              {loggedJobs.map((j, i) => (
                <p key={i} className="flex items-center gap-2">
                  <Wrench className="h-4 w-4 text-muted-foreground" />
                  Logged: {j.title ?? "Maintenance issue"} — {j.status ?? "open"}. Track it on the{" "}
                  <Link to="/portal/maintenance" className="underline">
                    maintenance page
                  </Link>
                  .
                </p>
              ))}
            </div>
          )}

          {captions.length > 0 && (
            <div className="max-h-72 space-y-2 overflow-y-auto rounded-md border p-3">
              {captions.map((c, i) => (
                <p key={i} className="text-sm">
                  <span className="font-medium">{c.role === "user" ? "You" : "Thandi"}: </span>
                  {c.text}
                </p>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <div>
              <CardTitle className="text-lg">Saved conversations</CardTitle>
              <CardDescription>Your past calls are saved here. Pick one to read it, or start a new topic.</CardDescription>
            </div>
            <Button variant="outline" size="sm" onClick={newThread}>
              <Plus className="mr-1 h-4 w-4" /> New conversation
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {threadsQ.isLoading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (threadsQ.data ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No saved conversations yet — your first call will appear here.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {(threadsQ.data ?? []).map((t) => (
                <Button
                  key={t.id}
                  variant={t.id === threadId ? "default" : "outline"}
                  size="sm"
                  onClick={() => setThreadId(t.id)}
                >
                  <MessageSquare className="mr-1 h-3.5 w-3.5" />
                  {t.title}
                </Button>
              ))}
            </div>
          )}

          {threadId && (
            <div className="max-h-80 space-y-2 overflow-y-auto rounded-md border p-3">
              {messagesQ.isLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (messagesQ.data ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">No messages in this conversation yet.</p>
              ) : (
                (messagesQ.data ?? []).map((m) => (
                  <p key={m.id} className="text-sm">
                    <span className="font-medium">{m.role === "user" ? "You" : "Thandi"}: </span>
                    {m.content}
                  </p>
                ))
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
