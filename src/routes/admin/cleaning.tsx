import { StampedCameraButton } from "@/components/stamped-camera";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Camera, CheckCircle2, ClipboardList, MessageCircle, Pencil, Sparkles, Star, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CleaningPhotos, uploadCleaningPhotos } from "@/components/cleaning-photos";
import {
  AREA_TYPES, CLEANING_DAYS, TIDY_ISSUES, TODAY_STATUS_LABEL, areaTodayStatus, areaTypeLabel,
  cleaningPhotoPath, defaultChecklist, parseChecklist, saToday, shortTime, tidyMessage, validateCleanLog,
  type TodayStatus,
} from "@/lib/cleaning";

export const Route = createFileRoute("/admin/cleaning")({
  validateSearch: (search: Record<string, unknown>): { b?: string } => ({
    b: typeof search["b"] === "string" && search["b"] ? search["b"] : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Residence cleaning — Grow-Link" },
      { name: "description", content: "Plan cleaning of shared areas, record each clean with a checklist and photos, and message students about untidy rooms." },
      { property: "og:title", content: "Residence cleaning — Grow-Link" },
      { property: "og:description", content: "Plan cleaning of shared areas, record each clean with a checklist and photos, and message students about untidy rooms." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CleaningPage,
});

const db = supabase as any;

const STATUS_VARIANT: Record<TodayStatus, "default" | "secondary" | "outline" | "destructive"> = {
  done: "default", partly_done: "secondary", due: "outline", overdue: "destructive", not_scheduled: "outline",
};

async function myDisplayName(): Promise<string> {
  const { data } = await supabase.auth.getUser();
  const m = (data.user?.user_metadata ?? {}) as Record<string, unknown>;
  return String(m["full_name"] ?? m["name"] ?? data.user?.email ?? "Cleaner");
}

function CleaningPage() {
  const { b: requested } = Route.useSearch();
  const [acc, setAcc] = useState<string>(requested ?? "");
  const residences = useQuery({
    queryKey: ["maint-acc-options"],
    queryFn: async () => {
      const { data, error } = await db.rpc("get_maintenance_accommodation_options");
      if (error) throw error;
      return (data ?? []) as { id: string; name: string }[];
    },
  });
  useEffect(() => {
    if (!residences.data?.length) return;
    if (requested && residences.data.some((r) => r.id === requested)) { setAcc(requested); return; }
    if (!acc || !residences.data.some((r) => r.id === acc)) setAcc(residences.data[0].id);
  }, [residences.data, acc, requested]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="flex items-center gap-2 font-serif text-2xl font-semibold"><Sparkles className="h-6 w-6" /> Residence cleaning</h1>
        <p className="text-sm text-muted-foreground">
          Plan the cleaning of shared areas and grounds, record every clean with a checklist and photos, and let students know when their room needs tidying.
        </p>
      </div>
      <div className="max-w-sm">
        <Label>Residence</Label>
        <Select value={acc} onValueChange={setAcc}>
          <SelectTrigger><SelectValue placeholder="Choose a residence" /></SelectTrigger>
          <SelectContent>
            {(residences.data ?? []).map((r) => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      {residences.isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
      {!residences.isLoading && !(residences.data ?? []).length && (
        <p className="text-sm text-muted-foreground">You don't manage any residences yet.</p>
      )}
      {acc && <CleaningWorkspace key={acc} accId={acc} />}
    </div>
  );
}

function useAreas(accId: string) {
  return useQuery({
    queryKey: ["cleaning-areas", accId],
    queryFn: async () => {
      const { data, error } = await db.from("cleaning_areas").select("*").eq("accommodation_id", accId).order("clean_time").order("name");
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });
}

function useLogs(accId: string, sinceDays = 30) {
  return useQuery({
    queryKey: ["cleaning-logs", accId, sinceDays],
    queryFn: async () => {
      const since = new Date(Date.now() - sinceDays * 86400000).toISOString().slice(0, 10);
      const { data, error } = await db.from("cleaning_logs").select("*").eq("accommodation_id", accId)
        .gte("cleaned_on", since).order("completed_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });
}

function CleaningWorkspace({ accId }: { accId: string }) {
  const feedback = useQuery({
    queryKey: ["cleaning-feedback", accId],
    queryFn: async () => {
      const { data, error } = await db.from("cleaning_feedback").select("*, cleaning_areas(name), students(first_name,last_name)")
        .eq("accommodation_id", accId).order("created_at", { ascending: false }).limit(200);
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });
  const openFeedback = (feedback.data ?? []).filter((f) => f.status === "open" && f.kind === "missed").length;
  return (
    <Tabs defaultValue="today" className="space-y-4">
      <div className="overflow-x-auto">
        <TabsList>
          <TabsTrigger value="today">Today</TabsTrigger>
          <TabsTrigger value="schedule">Schedule</TabsTrigger>
          <TabsTrigger value="rooms">Untidy rooms</TabsTrigger>
          <TabsTrigger value="feedback">Student feedback{openFeedback ? ` (${openFeedback})` : ""}</TabsTrigger>
          <TabsTrigger value="history">History</TabsTrigger>
        </TabsList>
      </div>
      <TabsContent value="today"><TodayTab accId={accId} /></TabsContent>
      <TabsContent value="schedule"><ScheduleTab accId={accId} /></TabsContent>
      <TabsContent value="rooms"><RoomsTab accId={accId} /></TabsContent>
      <TabsContent value="feedback"><FeedbackTab accId={accId} rows={feedback.data ?? []} loading={feedback.isLoading} /></TabsContent>
      <TabsContent value="history"><HistoryTab accId={accId} /></TabsContent>
    </Tabs>
  );
}

/* ---------------- Today ---------------- */

function TodayTab({ accId }: { accId: string }) {
  const areas = useAreas(accId);
  const logs = useLogs(accId, 2);
  const [recording, setRecording] = useState<any | null>(null);
  const today = saToday();
  const active = (areas.data ?? []).filter((a) => a.active);
  const rows = active.map((a) => {
    const todays = (logs.data ?? []).filter((l) => l.area_id === a.id && l.cleaned_on === today.date);
    return { area: a, todays, status: areaTodayStatus(a, todays) };
  });
  const scheduled = rows.filter((r) => r.status !== "not_scheduled");
  const done = scheduled.filter((r) => r.status === "done").length;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base"><ClipboardList className="h-4 w-4" /> Today's cleaning — {today.day}</CardTitle>
        <CardDescription>
          {scheduled.length ? `${done} of ${scheduled.length} scheduled areas cleaned.` : "Nothing scheduled today."} Each clean needs the checklist and at least one photo.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {areas.isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
        {!areas.isLoading && !active.length && <p className="text-sm text-muted-foreground">No areas yet — add them on the Schedule tab.</p>}
        <div className="divide-y rounded-md border">
          {rows.map(({ area, todays, status }) => (
            <div key={area.id} className="grid gap-2 p-3 text-sm sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{area.name}</span>
                  <Badge variant={STATUS_VARIANT[status]}>{TODAY_STATUS_LABEL[status]}</Badge>
                </div>
                <p className="text-muted-foreground">
                  {areaTypeLabel(area.area_type)} · {shortTime(area.clean_time)} · {(area.days ?? []).join(", ")}
                  {area.assigned_cleaner ? ` · ${area.assigned_cleaner}` : ""}
                </p>
                {todays[0] && (
                  <p className="text-xs text-muted-foreground">
                    Done {new Date(todays[0].completed_at).toLocaleTimeString("en-ZA", { timeZone: "Africa/Johannesburg", hour: "2-digit", minute: "2-digit" })}
                    {" "}by {todays[0].cleaner_name ?? "cleaner"} · {todays[0].tasks_done}/{todays[0].tasks_total} tasks · {todays[0].photo_paths.length} photo{todays[0].photo_paths.length === 1 ? "" : "s"}
                  </p>
                )}
              </div>
              <Button className="w-full sm:w-auto" size="sm" variant={status === "done" ? "outline" : "default"} onClick={() => setRecording(area)}>
                <Camera className="mr-1 h-4 w-4" /> {status === "done" ? "Record again" : "Record clean"}
              </Button>
            </div>
          ))}
        </div>
      </CardContent>
      {recording && <RecordCleanDialog accId={accId} area={recording} onClose={() => setRecording(null)} />}
    </Card>
  );
}

function RecordCleanDialog({ accId, area, onClose }: { accId: string; area: any; onClose: () => void }) {
  const qc = useQueryClient();
  const tasks: string[] = area.checklist?.length ? area.checklist : defaultChecklist(area.area_type);
  const [ticked, setTicked] = useState<boolean[]>(() => tasks.map(() => false));
  const [files, setFiles] = useState<File[]>([]);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const doneCount = ticked.filter(Boolean).length;

  const save = async () => {
    const problem = validateCleanLog({ photoCount: files.length, tasksDone: doneCount, tasksTotal: tasks.length });
    if (problem) return toast.error(problem);
    setBusy(true);
    let paths: string[] = [];
    try {
      paths = await uploadCleaningPhotos(files, (f) => cleaningPhotoPath(accId, "clean", f.name));
      const { error } = await db.from("cleaning_logs").insert({
        area_id: area.id, accommodation_id: accId, cleaned_on: saToday().date,
        checklist: tasks.map((t, i) => ({ task: t, done: ticked[i] })),
        tasks_done: doneCount, tasks_total: tasks.length, photo_paths: paths,
        notes: notes.trim() || null, cleaner_name: await myDisplayName(),
      });
      if (error) throw error;
      toast.success(`${area.name} recorded as cleaned`);
      qc.invalidateQueries({ queryKey: ["cleaning-logs", accId] });
      onClose();
    } catch (e) {
      if (paths.length) void supabase.storage.from("cleaning-photos").remove(paths);
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Record clean — {area.name}</DialogTitle>
          <DialogDescription>Tick what you did and take at least one photo of the finished area.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            {tasks.map((t, i) => (
              <label key={t} className="flex items-center gap-3 rounded-md border p-2 text-sm">
                <Checkbox checked={ticked[i]} onCheckedChange={(v) => setTicked((s) => s.map((x, j) => (j === i ? v === true : x)))} />
                <span>{t}</span>
              </label>
            ))}
            <Button type="button" size="sm" variant="ghost" onClick={() => setTicked(tasks.map(() => true))}>Tick all</Button>
          </div>
          <div>
            <Label>Photos (required)</Label>
            <div className="mt-1">
              <StampedCameraButton multiple context="Cleaning" accommodationId={accId} onCapture={(f) => setFiles((prev) => [...prev, ...f].slice(0, 6))} />
            </div>
            {files.length > 0 && (
              <p className="mt-1 text-xs text-muted-foreground">
                {files.length} photo{files.length === 1 ? "" : "s"} ready ·{" "}
                <button type="button" className="underline" onClick={() => setFiles([])}>clear</button>
              </p>
            )}
          </div>
          <div>
            <Label htmlFor="clean-notes">Notes (optional)</Label>
            <Textarea id="clean-notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Stove needs repair, out of floor cleaner" />
          </div>
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button onClick={save} disabled={busy}>{busy ? "Saving…" : `Save clean (${doneCount}/${tasks.length})`}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ---------------- Schedule ---------------- */

const EMPTY_FORM = { name: "", area_type: "kitchen", clean_time: "08:00", assigned_cleaner: "", checklist: defaultChecklist("kitchen").join("\n") };

function ScheduleTab({ accId }: { accId: string }) {
  const qc = useQueryClient();
  const areas = useAreas(accId);
  const [form, setForm] = useState(EMPTY_FORM);
  const [days, setDays] = useState<string[]>(CLEANING_DAYS.slice(0, 5));
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: ["cleaning-areas", accId] });

  const reset = () => { setForm(EMPTY_FORM); setDays(CLEANING_DAYS.slice(0, 5)); setEditing(null); };
  const save = async () => {
    const checklist = parseChecklist(form.checklist);
    if (!form.name.trim()) return toast.error("Give the area a name, e.g. Ground floor kitchen.");
    if (!days.length) return toast.error("Choose at least one cleaning day.");
    if (!checklist.length) return toast.error("Add at least one checklist task.");
    setBusy(true);
    const row = {
      accommodation_id: accId, name: form.name.trim(), area_type: form.area_type, clean_time: form.clean_time,
      assigned_cleaner: form.assigned_cleaner.trim() || null, checklist, days,
    };
    const { error } = editing
      ? await db.from("cleaning_areas").update(row).eq("id", editing)
      : await db.from("cleaning_areas").insert(row);
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success(editing ? "Area updated" : "Area added to the cleaning schedule");
    reset();
    refresh();
  };
  const edit = (a: any) => {
    setEditing(a.id);
    setForm({ name: a.name, area_type: a.area_type, clean_time: shortTime(a.clean_time), assigned_cleaner: a.assigned_cleaner ?? "", checklist: (a.checklist ?? []).join("\n") });
    setDays(a.days ?? []);
  };
  const toggle = async (a: any) => {
    const { error } = await db.from("cleaning_areas").update({ active: !a.active }).eq("id", a.id);
    if (error) return toast.error(error.message);
    refresh();
  };
  const remove = async (a: any) => {
    if (!window.confirm(`Remove ${a.name} and its cleaning history?`)) return;
    const { error } = await db.from("cleaning_areas").delete().eq("id", a.id);
    if (error) return toast.error(error.message);
    refresh();
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Cleaning schedule</CardTitle>
        <CardDescription>Shared areas and grounds your cleaners look after. Residents and reps can see this schedule.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div><Label>Area name</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Ground floor kitchen" /></div>
          <div>
            <Label>Type</Label>
            <Select value={form.area_type} onValueChange={(v) => setForm({ ...form, area_type: v, checklist: editing ? form.checklist : defaultChecklist(v).join("\n") })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{AREA_TYPES.map((t) => <SelectItem key={t.id} value={t.id}>{t.label}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div><Label>Time</Label><Input type="time" value={form.clean_time} onChange={(e) => setForm({ ...form, clean_time: e.target.value })} /></div>
          <div><Label>Cleaner (optional)</Label><Input value={form.assigned_cleaner} onChange={(e) => setForm({ ...form, assigned_cleaner: e.target.value })} placeholder="e.g. Thandi" /></div>
          <div className="sm:col-span-2 lg:col-span-4">
            <Label>Checklist — one task per line</Label>
            <Textarea rows={4} value={form.checklist} onChange={(e) => setForm({ ...form, checklist: e.target.value })} />
          </div>
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Cleaning days">
          {CLEANING_DAYS.map((d) => (
            <Button key={d} type="button" size="sm" variant={days.includes(d) ? "default" : "outline"}
              onClick={() => setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d])}>{d}</Button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={save} disabled={busy}>{editing ? "Save changes" : "Add area"}</Button>
          {editing && <Button variant="ghost" onClick={reset}>Cancel edit</Button>}
        </div>

        <div className="divide-y rounded-md border">
          {!(areas.data ?? []).length && <p className="p-3 text-sm text-muted-foreground">No areas yet.</p>}
          {(areas.data ?? []).map((a) => (
            <div key={a.id} className="grid gap-2 p-3 text-sm sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{a.name}</span>
                  <Badge variant="secondary">{areaTypeLabel(a.area_type)}</Badge>
                  {!a.active && <Badge variant="outline">Paused</Badge>}
                </div>
                <p className="text-muted-foreground">{shortTime(a.clean_time)} · {(a.days ?? []).join(", ")}{a.assigned_cleaner ? ` · ${a.assigned_cleaner}` : ""}</p>
                <p className="text-xs text-muted-foreground">{(a.checklist ?? []).join(" · ")}</p>
              </div>
              <div className="flex gap-1">
                <Button size="sm" variant="outline" onClick={() => edit(a)}><Pencil className="mr-1 h-3.5 w-3.5" /> Edit</Button>
                <Button size="sm" variant="outline" onClick={() => toggle(a)}>{a.active ? "Pause" : "Resume"}</Button>
                <Button size="icon" variant="ghost" aria-label={`Remove ${a.name}`} onClick={() => remove(a)}><Trash2 className="h-4 w-4" /></Button>
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

/* ---------------- Untidy rooms ---------------- */

function RoomsTab({ accId }: { accId: string }) {
  const qc = useQueryClient();
  const occupants = useQuery({
    queryKey: ["cleaning-occupants", accId],
    queryFn: async () => {
      const { data, error } = await db.from("allocations")
        .select("room_id, students(id,first_name,last_name,phone,user_id), rooms!inner(id,room_number,accommodation_id)")
        .eq("rooms.accommodation_id", accId).in("status", ["pending", "active"]);
      if (error) throw error;
      const byRoom = new Map<string, { id: string; number: string; students: any[] }>();
      for (const a of (data ?? []) as any[]) {
        if (!a.rooms || !a.students) continue;
        const r = byRoom.get(a.rooms.id) ?? { id: a.rooms.id, number: a.rooms.room_number, students: [] as any[] };
        if (!r.students.some((s) => s.id === a.students.id)) r.students.push(a.students);
        byRoom.set(a.rooms.id, r);
      }
      return [...byRoom.values()].sort((x, y) => String(x.number).localeCompare(String(y.number), undefined, { numeric: true }));
    },
  });
  const notes = useQuery({
    queryKey: ["tidiness-notes", accId],
    queryFn: async () => {
      const { data, error } = await db.from("room_tidiness_notes")
        .select("*, rooms(room_number), students(first_name,last_name,phone,user_id)")
        .eq("accommodation_id", accId).order("created_at", { ascending: false }).limit(100);
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });

  const [roomId, setRoomId] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [issue, setIssue] = useState<string>(TIDY_ISSUES[0]);
  const [message, setMessage] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const room = (occupants.data ?? []).find((r) => r.id === roomId);

  useEffect(() => {
    if (!room) return;
    setPicked(room.students.map((s) => s.id));
  }, [roomId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const first = room?.students.find((s) => picked.includes(s.id));
    setMessage(tidyMessage(picked.length === 1 ? first?.first_name : null, room?.number, issue));
  }, [roomId, picked, issue]); // eslint-disable-line react-hooks/exhaustive-deps

  const send = async () => {
    if (!room || !picked.length) return toast.error("Choose the room and at least one student.");
    if (!message.trim()) return toast.error("Write a short message to the student.");
    setBusy(true);
    let paths: string[] = [];
    try {
      if (file) paths = await uploadCleaningPhotos([file], (f) => cleaningPhotoPath(accId, "room", f.name));
      const by = await myDisplayName();
      const { error } = await db.from("room_tidiness_notes").insert(picked.map((sid) => ({
        accommodation_id: accId, room_id: room.id, student_id: sid, note: message.trim(), photo_paths: paths, noted_by_name: by,
      })));
      if (error) throw error;
      const noSignIn = room.students.filter((s) => picked.includes(s.id) && !s.user_id).length;
      toast.success(noSignIn ? `Saved. ${noSignIn} student${noSignIn === 1 ? " has" : "s have"} no sign-in yet — use WhatsApp below.` : "Message sent to the student");
      setRoomId(""); setPicked([]); setFile(null);
      qc.invalidateQueries({ queryKey: ["tidiness-notes", accId] });
    } catch (e) {
      if (paths.length) void supabase.storage.from("cleaning-photos").remove(paths);
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const resolve = async (n: any) => {
    const { error } = await db.from("room_tidiness_notes").update({ status: "resolved", resolved_at: new Date().toISOString() }).eq("id", n.id);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["tidiness-notes", accId] });
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Note an untidy room</CardTitle>
          <CardDescription>The student gets the message in their portal. Only they and your team can see it.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>Room</Label>
              <Select value={roomId} onValueChange={setRoomId}>
                <SelectTrigger><SelectValue placeholder={occupants.isLoading ? "Loading rooms…" : "Choose a room"} /></SelectTrigger>
                <SelectContent>
                  {(occupants.data ?? []).map((r) => <SelectItem key={r.id} value={r.id}>Room {r.number} · {r.students.length} resident{r.students.length === 1 ? "" : "s"}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>What did you notice?</Label>
              <Select value={issue} onValueChange={setIssue}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{TIDY_ISSUES.map((t) => <SelectItem key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          {room && (
            <div className="space-y-1">
              <Label>Send to</Label>
              {room.students.map((s) => (
                <label key={s.id} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={picked.includes(s.id)} onCheckedChange={(v) => setPicked((p) => (v === true ? [...p, s.id] : p.filter((x) => x !== s.id)))} />
                  {`${s.first_name ?? ""} ${s.last_name ?? ""}`.trim() || "Resident"}
                  {!s.user_id && <Badge variant="outline">No sign-in yet</Badge>}
                </label>
              ))}
            </div>
          )}
          <div><Label>Message</Label><Textarea rows={3} value={message} onChange={(e) => setMessage(e.target.value)} /></div>
          <div>
            <Label>Photo (optional)</Label>
            <div className="mt-1 flex items-center gap-2">
              <StampedCameraButton context="Room tidiness" label={file ? "Retake photo" : "Take photo"} onCapture={(f) => setFile(f[0] ?? null)} />
              {file && <span className="text-xs text-muted-foreground">Photo ready</span>}
            </div>
          </div>
          <Button onClick={send} disabled={busy || !room}>{busy ? "Sending…" : "Send to student"}</Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Room messages sent</CardTitle></CardHeader>
        <CardContent>
          <div className="divide-y rounded-md border">
            {!(notes.data ?? []).length && <p className="p-3 text-sm text-muted-foreground">No room messages yet.</p>}
            {(notes.data ?? []).map((n) => {
              const name = `${n.students?.first_name ?? ""} ${n.students?.last_name ?? ""}`.trim() || "Resident";
              const phone = String(n.students?.phone ?? "").replace(/\D/g, "").replace(/^0/, "27");
              return (
                <div key={n.id} className="space-y-1 p-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">Room {n.rooms?.room_number} · {name}</span>
                    <Badge variant={n.status === "sent" ? "outline" : n.status === "tidied" ? "secondary" : "default"}>
                      {n.status === "sent" ? "Waiting for student" : n.status === "tidied" ? "Student says tidied" : "Resolved"}
                    </Badge>
                    <span className="text-xs text-muted-foreground">{new Date(n.created_at).toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg" })}</span>
                  </div>
                  <p className="text-muted-foreground">{n.note}</p>
                  {n.student_reply && <p className="text-xs">Student: “{n.student_reply}”</p>}
                  <CleaningPhotos paths={n.photo_paths ?? []} size="h-12 w-12" />
                  <div className="flex flex-wrap gap-2 pt-1">
                    {phone && (
                      <Button size="sm" variant="outline" onClick={() => window.open(`https://wa.me/${phone}?text=${encodeURIComponent(n.note)}`, "_blank", "noopener")}>
                        <MessageCircle className="mr-1 h-4 w-4" /> WhatsApp
                      </Button>
                    )}
                    {n.status !== "resolved" && (
                      <Button size="sm" variant="outline" onClick={() => resolve(n)}><CheckCircle2 className="mr-1 h-4 w-4" /> Room checked — resolve</Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

/* ---------------- Feedback ---------------- */

function FeedbackTab({ accId, rows, loading }: { accId: string; rows: any[]; loading: boolean }) {
  const qc = useQueryClient();
  const [replies, setReplies] = useState<Record<string, string>>({});
  const ratings = rows.filter((r) => r.kind === "rating");
  const avg = ratings.length ? ratings.reduce((s, r) => s + r.rating, 0) / ratings.length : null;
  const resolve = async (r: any) => {
    const { error } = await db.from("cleaning_feedback").update({
      status: "resolved", response: (replies[r.id] ?? "").trim() || null, resolved_at: new Date().toISOString(),
    }).eq("id", r.id);
    if (error) return toast.error(error.message);
    toast.success("Marked as resolved");
    qc.invalidateQueries({ queryKey: ["cleaning-feedback", accId] });
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base"><Star className="h-4 w-4" /> Student feedback</CardTitle>
        <CardDescription>
          {avg != null ? `Average rating ${avg.toFixed(1)} / 5 from ${ratings.length} rating${ratings.length === 1 ? "" : "s"}.` : "No ratings yet."} Missed-clean reports also notify you.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {loading && <p className="text-sm text-muted-foreground">Loading…</p>}
        <div className="divide-y rounded-md border">
          {!loading && !rows.length && <p className="p-3 text-sm text-muted-foreground">No feedback yet.</p>}
          {rows.map((r) => (
            <div key={r.id} className="space-y-2 p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={r.kind === "missed" ? "destructive" : "secondary"}>{r.kind === "missed" ? "Missed clean" : `${r.rating} / 5`}</Badge>
                <span className="font-medium">{r.cleaning_areas?.name ?? "General"}</span>
                <span className="text-muted-foreground">{`${r.students?.first_name ?? ""} ${r.students?.last_name ?? ""}`.trim()}</span>
                <span className="text-xs text-muted-foreground">{new Date(r.created_at).toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg" })}</span>
                {r.status === "resolved" && <Badge variant="outline">Resolved</Badge>}
              </div>
              {r.missed_on && <p className="text-xs text-muted-foreground">Day: {r.missed_on}</p>}
              {r.comment && <p>{r.comment}</p>}
              {r.response && <p className="text-xs text-muted-foreground">Your reply: {r.response}</p>}
              {r.status === "open" && (
                <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
                  <Input placeholder="Reply to the student (optional)" value={replies[r.id] ?? ""} onChange={(e) => setReplies({ ...replies, [r.id]: e.target.value })} />
                  <Button size="sm" onClick={() => resolve(r)}>Resolve</Button>
                </div>
              )}
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

/* ---------------- History ---------------- */

function HistoryTab({ accId }: { accId: string }) {
  const areas = useAreas(accId);
  const logs = useLogs(accId, 30);
  const names = useMemo(() => new Map((areas.data ?? []).map((a) => [a.id, a.name])), [areas.data]);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Last 30 days</CardTitle>
        <CardDescription>{(logs.data ?? []).length} cleans recorded.</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="divide-y rounded-md border">
          {!(logs.data ?? []).length && <p className="p-3 text-sm text-muted-foreground">No cleans recorded yet.</p>}
          {(logs.data ?? []).map((l) => (
            <details key={l.id} className="p-3 text-sm">
              <summary className="cursor-pointer">
                <span className="font-medium">{names.get(l.area_id) ?? "Area"}</span>
                <span className="ml-2 text-muted-foreground">
                  {new Date(l.completed_at).toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg" })} · {l.cleaner_name ?? "cleaner"} · {l.tasks_done}/{l.tasks_total} tasks
                </span>
              </summary>
              <ul className="mt-2 space-y-0.5">
                {(l.checklist ?? []).map((c: any, i: number) => (
                  <li key={i} className={c.done ? "" : "text-muted-foreground line-through"}>{c.done ? "✓" : "✗"} {c.task}</li>
                ))}
              </ul>
              {l.notes && <p className="mt-1 text-muted-foreground">Note: {l.notes}</p>}
              <div className="mt-2"><CleaningPhotos paths={l.photo_paths ?? []} /></div>
            </details>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
