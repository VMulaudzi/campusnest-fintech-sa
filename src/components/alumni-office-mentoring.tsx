import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { HeartHandshake, Megaphone, Sparkles } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { needsMentorHelp, rankMentors } from "@/lib/alumni-office";
import type { Alumnus } from "@/components/university-alumni-tab";
import type { ComposeDraft } from "@/components/alumni-office-messages";

export type MentorRequest = {
  id: string;
  alumni_id: string;
  student_user_id: string;
  student_name: string;
  student_email: string | null;
  topic: string | null;
  message: string;
  status: string;
  created_at: string;
};

export function useMentorRequests(universityId: string) {
  return useQuery({
    queryKey: ["ao-mentor-requests", universityId],
    enabled: !!universityId,
    queryFn: async (): Promise<MentorRequest[]> => {
      const { data, error } = await supabase
        .from("alumni_mentorship_requests")
        .select("id, alumni_id, student_user_id, student_name, student_email, topic, message, status, created_at, alumni!inner(university_id)")
        .eq("alumni.university_id", universityId)
        .order("created_at", { ascending: false })
        .limit(500);
      if (error) throw error;
      return (data ?? []) as unknown as MentorRequest[];
    },
  });
}

export function MentorMatchingPanel({
  universityId,
  alumni,
  onCompose,
}: {
  universityId: string;
  alumni: Alumnus[];
  onCompose: (d: ComposeDraft) => void;
}) {
  const qc = useQueryClient();
  const requests = useMentorRequests(universityId);
  const suggestions = useQuery({
    queryKey: ["ao-mentor-suggestions", universityId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("alumni_mentor_suggestions")
        .select("request_id, alumni_id, created_at")
        .eq("university_id", universityId);
      if (error) throw error;
      return data ?? [];
    },
  });
  const [notes, setNotes] = useState<Record<string, string>>({});

  const mentors = useMemo(() => alumni.filter((a) => a.open_to_mentor && a.verified && a.user_id), [alumni]);
  const byId = useMemo(() => new Map(alumni.map((a) => [a.id, a])), [alumni]);
  const suggested = useMemo(
    () => new Set((suggestions.data ?? []).map((s) => `${s.request_id}:${s.alumni_id}`)),
    [suggestions.data],
  );
  const rows = requests.data ?? [];
  const needHelp = rows.filter((r) => needsMentorHelp(r));
  const count = (s: string) => rows.filter((r) => r.status === s).length;

  // Mentors per field, so the office sees where the pool is thin.
  const byField = useMemo(() => {
    const m = new Map<string, number>();
    for (const a of mentors) {
      const k = (a.industry || a.field_of_study || "Not stated").trim();
      m.set(k, (m.get(k) ?? 0) + 1);
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  }, [mentors]);

  const suggest = useMutation({
    mutationFn: async ({ requestId, alumniId }: { requestId: string; alumniId: string }) => {
      const { error } = await supabase.rpc("suggest_alumni_mentor", {
        _request_id: requestId,
        _alumni_id: alumniId,
        _note: notes[requestId]?.trim() ?? "",
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Suggestion sent to the student");
      void qc.invalidateQueries({ queryKey: ["ao-mentor-suggestions", universityId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Mini label="Mentors available" value={mentors.length} />
        <Mini label="Requests waiting" value={count("pending")} />
        <Mini label="Accepted" value={count("accepted")} />
        <Mini label="Need a match" value={needHelp.length} highlight={needHelp.length > 0} />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base"><Sparkles className="h-4 w-4 text-primary" aria-hidden /> Students who need a mentor match</CardTitle>
            <CardDescription>
              Requests that were declined or have waited a week. We suggest mentors from your alumni by field, job and help topics — the student decides whether to ask them, and contact details stay private until a mentor accepts.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {requests.isLoading ? (
              <Skeleton className="h-32 w-full" />
            ) : !needHelp.length ? (
              <p className="py-6 text-center text-sm text-muted-foreground">Every student request is moving — nothing to match right now.</p>
            ) : (
              needHelp.map((r) => {
                const asked = byId.get(r.alumni_id);
                const pool = mentors.filter((m) => m.id !== r.alumni_id && m.user_id !== r.student_user_id);
                const ranked = rankMentors({ topic: r.topic, message: r.message }, pool, 3);
                const days = Math.floor((Date.now() - new Date(r.created_at).getTime()) / 86_400_000);
                return (
                  <div key={r.id} className="rounded-md border p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{r.student_name}</span>
                      <Badge variant={r.status === "declined" ? "destructive" : "secondary"} className="capitalize">
                        {r.status === "declined" ? "Declined" : `Waiting ${days} days`}
                      </Badge>
                      {r.topic && <Badge variant="outline">{r.topic}</Badge>}
                    </div>
                    <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{r.message}</p>
                    <p className="text-xs text-muted-foreground">Asked: {asked?.full_name ?? "a mentor"}</p>
                    <div className="mt-3 space-y-2">
                      {!ranked.length ? (
                        <p className="text-xs text-muted-foreground">No other mentor matches this request yet — invite more alumni to mentor.</p>
                      ) : (
                        ranked.map((m) => {
                          const done = suggested.has(`${r.id}:${m.id}`);
                          return (
                            <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 rounded bg-muted/40 px-3 py-2">
                              <div className="min-w-0 text-sm">
                                <span className="font-medium">{m.full_name}</span>
                                <span className="ml-2 text-xs text-muted-foreground">
                                  {[m.job_title, m.employer_name, m.field_of_study].filter(Boolean).join(" · ")}
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                <Badge variant="outline">{m.score}% match</Badge>
                                <Button
                                  size="sm"
                                  variant={done ? "secondary" : "default"}
                                  disabled={done || suggest.isPending}
                                  onClick={() => suggest.mutate({ requestId: r.id, alumniId: m.id })}
                                >
                                  {done ? "Suggested" : "Suggest"}
                                </Button>
                              </div>
                            </div>
                          );
                        })
                      )}
                      {ranked.length > 0 && (
                        <Input
                          placeholder="Optional note to the student"
                          maxLength={500}
                          value={notes[r.id] ?? ""}
                          onChange={(e) => setNotes({ ...notes, [r.id]: e.target.value })}
                        />
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base"><HeartHandshake className="h-4 w-4 text-primary" aria-hidden /> Mentor pool</CardTitle>
            <CardDescription>Confirmed graduates who are open to mentoring, by field.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {!byField.length ? (
              <p className="text-sm text-muted-foreground">No mentors yet.</p>
            ) : (
              <ul className="space-y-1 text-sm">
                {byField.map(([k, n]) => (
                  <li key={k} className="flex justify-between gap-2"><span className="truncate">{k}</span><span className="font-medium">{n}</span></li>
                ))}
              </ul>
            )}
            <Button
              variant="outline"
              className="w-full"
              onClick={() =>
                onCompose({
                  kind: "mentorship",
                  subject: "Help a student find their way — become a mentor",
                  body: "Current students are asking for guidance in your field. Turn on 'Open to mentor' on your Alumni & mentors page — it takes one minute and you choose how much time you give.",
                  audience: { mentors: "not" },
                })
              }
            >
              <Megaphone className="mr-1 h-4 w-4" /> Invite more alumni to mentor
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Mini({ label, value, highlight }: { label: string; value: number; highlight?: boolean }) {
  return (
    <Card className={highlight ? "border-primary" : undefined}>
      <CardContent className="p-4">
        <p className="text-xs uppercase tracking-wider text-muted-foreground">{label}</p>
        <p className="mt-1 font-serif text-2xl font-semibold">{value}</p>
      </CardContent>
    </Card>
  );
}
