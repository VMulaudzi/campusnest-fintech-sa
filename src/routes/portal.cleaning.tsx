import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, Sparkles, Star } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CleaningPhotos } from "@/components/cleaning-photos";
import {
  CLEANING_DAYS, TODAY_STATUS_LABEL, areaTodayStatus, areaTypeLabel, saToday, shortTime, validateRating,
} from "@/lib/cleaning";

export const Route = createFileRoute("/portal/cleaning")({
  head: () => ({
    meta: [
      { title: "Cleaning — Grow-Link student portal" },
      { name: "description", content: "See when shared areas at your residence are cleaned, rate a clean or report a missed one." },
      { property: "og:title", content: "Cleaning — Grow-Link student portal" },
      { property: "og:description", content: "See when shared areas at your residence are cleaned, rate a clean or report a missed one." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: StudentCleaning,
});

const db = supabase as any;

function StudentCleaning() {
  const qc = useQueryClient();
  const today = saToday();
  const me = useQuery({
    queryKey: ["current-student-id"],
    queryFn: async () => {
      const { data, error } = await db.rpc("current_student_id");
      if (error) throw error;
      return (data ?? null) as string | null;
    },
  });
  const areas = useQuery({
    queryKey: ["my-cleaning-areas"],
    queryFn: async () => {
      const { data, error } = await db.from("cleaning_areas").select("*, accommodations(name)").eq("active", true).order("clean_time");
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });
  const logs = useQuery({
    queryKey: ["my-cleaning-logs"],
    queryFn: async () => {
      const since = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
      const { data, error } = await db.from("cleaning_logs").select("*").gte("cleaned_on", since).order("completed_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });
  const notes = useQuery({
    queryKey: ["my-tidiness-notes"],
    queryFn: async () => {
      const { data, error } = await db.from("room_tidiness_notes").select("*, rooms(room_number), accommodations(name)").order("created_at", { ascending: false }).limit(20);
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });
  const mine = useQuery({
    queryKey: ["my-cleaning-feedback"],
    queryFn: async () => {
      const { data, error } = await db.from("cleaning_feedback").select("*, cleaning_areas(name)").order("created_at", { ascending: false }).limit(20);
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });
  const [feedbackFor, setFeedbackFor] = useState<{ area: any; kind: "rating" | "missed"; log?: any } | null>(null);
  const [replies, setReplies] = useState<Record<string, string>>({});

  const tidied = async (n: any) => {
    const { error } = await db.rpc("mark_room_tidied", { _note_id: n.id, _reply: replies[n.id] ?? null });
    if (error) return toast.error(error.message);
    toast.success("Thanks — your residence team has been told");
    qc.invalidateQueries({ queryKey: ["my-tidiness-notes"] });
  };

  const byResidence = new Map<string, { name: string; areas: any[] }>();
  for (const a of areas.data ?? []) {
    const g = byResidence.get(a.accommodation_id) ?? { name: a.accommodations?.name ?? "Your residence", areas: [] as any[] };
    g.areas.push(a);
    byResidence.set(a.accommodation_id, g);
  }
  const openNotes = (notes.data ?? []).filter((n) => n.status === "sent");

  return (
    <div className="space-y-4">
      {openNotes.length > 0 && (
        <Card className="border-destructive/40">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base"><AlertTriangle className="h-4 w-4 text-destructive" /> Please tidy your room</CardTitle>
            <CardDescription>Your residence cleaners left you a message. Let them know once it's done.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {openNotes.map((n) => (
              <div key={n.id} className="space-y-2 rounded-md border p-3 text-sm">
                <p className="text-xs text-muted-foreground">
                  Room {n.rooms?.room_number} · {new Date(n.created_at).toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg" })}
                </p>
                <p>{n.note}</p>
                <CleaningPhotos paths={n.photo_paths ?? []} size="h-14 w-14" />
                <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
                  <Input placeholder="Short reply (optional)" value={replies[n.id] ?? ""} onChange={(e) => setReplies({ ...replies, [n.id]: e.target.value })} />
                  <Button onClick={() => tidied(n)}><CheckCircle2 className="mr-1 h-4 w-4" /> I've tidied up</Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Sparkles className="h-5 w-5" /> Cleaning schedule</CardTitle>
          <CardDescription>When shared areas and grounds are cleaned. Rate a clean, or tell your residence if one was missed.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {areas.isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
          {!areas.isLoading && byResidence.size === 0 && <p className="text-sm text-muted-foreground">Your residence hasn't published a cleaning schedule yet.</p>}
          {[...byResidence.entries()].map(([accId, g]) => (
            <div key={accId} className="space-y-2">
              <h2 className="text-sm font-semibold">{g.name} — today ({today.day})</h2>
              <div className="divide-y rounded-md border">
                {g.areas.map((a) => {
                  const todays = (logs.data ?? []).filter((l) => l.area_id === a.id && l.cleaned_on === today.date);
                  const last = (logs.data ?? []).find((l) => l.area_id === a.id);
                  const status = areaTodayStatus(a, todays);
                  return (
                    <div key={a.id} className="space-y-2 p-3 text-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{a.name}</span>
                        <Badge variant={status === "done" ? "default" : status === "overdue" ? "destructive" : "outline"}>{TODAY_STATUS_LABEL[status]}</Badge>
                      </div>
                      <p className="text-muted-foreground">
                        {areaTypeLabel(a.area_type)} · {shortTime(a.clean_time)} · {CLEANING_DAYS.filter((d) => (a.days ?? []).includes(d)).join(", ")}
                      </p>
                      {last && (
                        <p className="text-xs text-muted-foreground">
                          Last cleaned {new Date(last.completed_at).toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg", weekday: "short", hour: "2-digit", minute: "2-digit" })}
                        </p>
                      )}
                      <div className="flex flex-wrap gap-2">
                        <Button size="sm" variant="outline" disabled={!last} onClick={() => setFeedbackFor({ area: a, kind: "rating", log: last })}>
                          <Star className="mr-1 h-4 w-4" /> Rate clean
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => setFeedbackFor({ area: a, kind: "missed" })}>Report missed clean</Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      {(mine.data ?? []).length > 0 && (
        <Card>
          <CardHeader><CardTitle className="text-base">My cleaning feedback</CardTitle></CardHeader>
          <CardContent className="divide-y rounded-md border p-0">
            {(mine.data ?? []).map((f) => (
              <div key={f.id} className="space-y-1 p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={f.kind === "missed" ? "destructive" : "secondary"}>{f.kind === "missed" ? "Missed clean" : `${f.rating} / 5`}</Badge>
                  <span className="font-medium">{f.cleaning_areas?.name ?? "General"}</span>
                  <Badge variant="outline">{f.status === "resolved" ? "Resolved" : "Sent"}</Badge>
                </div>
                {f.comment && <p className="text-muted-foreground">{f.comment}</p>}
                {f.response && <p className="text-xs">Residence reply: {f.response}</p>}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {(notes.data ?? []).some((n) => n.status !== "sent") && (
        <Card>
          <CardHeader><CardTitle className="text-base">Earlier room messages</CardTitle></CardHeader>
          <CardContent className="divide-y rounded-md border p-0">
            {(notes.data ?? []).filter((n) => n.status !== "sent").map((n) => (
              <div key={n.id} className="p-3 text-sm">
                <p className="text-xs text-muted-foreground">Room {n.rooms?.room_number} · {new Date(n.created_at).toLocaleDateString("en-ZA")} · {n.status === "resolved" ? "Resolved" : "You said tidied"}</p>
                <p>{n.note}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {feedbackFor && (
        <FeedbackDialog
          studentId={me.data ?? null}
          target={feedbackFor}
          onClose={() => setFeedbackFor(null)}
          onSaved={() => qc.invalidateQueries({ queryKey: ["my-cleaning-feedback"] })}
        />
      )}
    </div>
  );
}

function FeedbackDialog({ studentId, target, onClose, onSaved }: {
  studentId: string | null; target: { area: any; kind: "rating" | "missed"; log?: any }; onClose: () => void; onSaved: () => void;
}) {
  const [rating, setRating] = useState<number | null>(null);
  const [comment, setComment] = useState("");
  const [day, setDay] = useState(saToday().date);
  const [busy, setBusy] = useState(false);
  const isRating = target.kind === "rating";

  const send = async () => {
    if (!studentId) return toast.error("Your student record isn't linked yet — ask your residence office.");
    if (isRating) {
      const problem = validateRating(rating);
      if (problem) return toast.error(problem);
    } else if (!comment.trim()) {
      return toast.error("Say briefly what wasn't cleaned.");
    }
    setBusy(true);
    const { data: u } = await supabase.auth.getUser();
    const { error } = await db.from("cleaning_feedback").insert({
      accommodation_id: target.area.accommodation_id, area_id: target.area.id, log_id: isRating ? target.log?.id ?? null : null,
      student_id: studentId, user_id: u.user?.id, kind: target.kind, rating: isRating ? rating : null,
      missed_on: isRating ? null : day, comment: comment.trim() || null,
    });
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success(isRating ? "Thanks for rating the clean" : "Missed clean reported to your residence");
    onSaved();
    onClose();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{isRating ? `Rate the clean — ${target.area.name}` : `Report a missed clean — ${target.area.name}`}</DialogTitle>
          <DialogDescription>Your residence team will see this with your name.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {isRating ? (
            <div className="flex gap-1" role="radiogroup" aria-label="Rating">
              {[1, 2, 3, 4, 5].map((n) => (
                <Button key={n} type="button" size="icon" variant={rating != null && n <= rating ? "default" : "outline"}
                  role="radio" aria-checked={rating === n} aria-label={`${n} star${n === 1 ? "" : "s"}`} onClick={() => setRating(n)}>
                  <Star className="h-4 w-4" />
                </Button>
              ))}
            </div>
          ) : (
            <div><Label htmlFor="missed-day">Day</Label><Input id="missed-day" type="date" value={day} max={saToday().date} onChange={(e) => setDay(e.target.value)} /></div>
          )}
          <div>
            <Label htmlFor="fb-comment">{isRating ? "Comment (optional)" : "What wasn't cleaned?"}</Label>
            <Textarea id="fb-comment" value={comment} onChange={(e) => setComment(e.target.value)} />
          </div>
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button onClick={send} disabled={busy}>{busy ? "Sending…" : "Send"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
