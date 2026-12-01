import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Bus, History, MessageCircle, Trash2, UserCheck } from "lucide-react";

export const Route = createFileRoute("/admin/transport")({
  validateSearch: (search: Record<string, unknown>): { b?: string } => ({
    b: typeof search['b'] === "string" && search['b'] ? search['b'] : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Bus schedules & student reps — Grow-Link" },
      { name: "description", content: "Residence managers set bus times to campus and appoint student representatives." },
      { property: "og:title", content: "Bus schedules & student reps — Grow-Link" },
      { property: "og:description", content: "Residence managers set bus times to campus and appoint student representatives." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: TransportPage,
});

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const db = supabase as any;

function TransportPage() {
  const { b: requestedResidence } = Route.useSearch();
  const [acc, setAcc] = useState<string>(requestedResidence ?? "");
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
    if (requestedResidence && residences.data.some((r) => r.id === requestedResidence)) {
      setAcc(requestedResidence);
      return;
    }
    if (!acc || !residences.data.some((r) => r.id === acc)) setAcc(residences.data[0].id);
  }, [residences.data, acc, requestedResidence]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-serif text-2xl font-semibold">Bus schedules & student reps</h1>
        <p className="text-sm text-muted-foreground">
          Set the bus times to campus and back. Every new or changed time is announced to all residents and student reps.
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
      {acc && <Schedules accId={acc} accName={residences.data?.find((r) => r.id === acc)?.name ?? "our residence"} />}
      {acc && <DeliveryHistory accId={acc} />}
      {acc && <Reps accId={acc} />}
    </div>
  );
}

function scheduleText(accName: string, rows: any[]) {
  const active = rows.filter((r) => r.active);
  const fmt = (r: any) => `• ${String(r.departure_time).slice(0, 5)} ${r.title} (${(r.days ?? []).join(", ")})${r.pickup_point ? ` from ${r.pickup_point}` : ""}${r.destination ? ` → ${r.destination}` : ""}`;
  const to = active.filter((r) => r.direction === "to_campus").map(fmt);
  const back = active.filter((r) => r.direction !== "to_campus").map(fmt);
  return [`🚌 *Bus schedule — ${accName}*`, "", "*To campus*", ...(to.length ? to : ["No trips"]), "", "*Back to residence*", ...(back.length ? back : ["No trips"]),
    "", "Full schedule: https://campusnest-fintech-sa.lovable.app/portal/transport"].join("\n");
}

function DeliveryHistory({ accId }: { accId: string }) {
  const q = useQuery({
    queryKey: ["transport-delivery", accId],
    queryFn: async () => {
      const { data, error } = await db.rpc("transport_delivery_history", { _accommodation_id: accId });
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });
  const groups = new Map<string, { title: string; body: string; sent_at: string; items: any[] }>();
  for (const n of q.data ?? []) {
    const key = `${n.schedule_id}|${String(n.sent_at).slice(0, 19)}`;
    if (!groups.has(key)) groups.set(key, { title: n.title, body: n.body, sent_at: n.sent_at, items: [] });
    groups.get(key)!.items.push(n);
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base"><History className="h-4 w-4" /> Announcement delivery history</CardTitle>
        <CardDescription>Every bus announcement and which residents and student reps received it.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {q.isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
        {q.error && <p className="text-sm text-destructive">{(q.error as Error).message}</p>}
        {!q.isLoading && groups.size === 0 && <p className="text-sm text-muted-foreground">No announcements sent yet (none of the residents or reps have a sign-in, or no times saved).</p>}
        {[...groups.values()].map((g, i) => {
          const read = g.items.filter((x) => x.read_at).length;
          return (
            <details key={i} className="rounded-md border p-3 text-sm">
              <summary className="cursor-pointer">
                <span className="font-medium">{g.title}</span>
                <span className="ml-2 text-muted-foreground">{new Date(g.sent_at).toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg" })}</span>
                <Badge variant="secondary" className="ml-2">{g.items.length} notified · {read} read</Badge>
              </summary>
              <p className="mt-2 text-muted-foreground">{g.body}</p>
              <div className="mt-2 divide-y rounded border">
                {g.items.map((x) => (
                  <div key={x.notification_id} className="flex flex-wrap items-center gap-2 p-2">
                    <span className="font-medium">{x.recipient_name}</span>
                    <Badge variant="outline">{x.recipient_role}</Badge>
                    <span className="text-muted-foreground">{x.recipient_email}</span>
                    <span className="ml-auto text-xs text-muted-foreground">{x.read_at ? "Read" : "Not read yet"}</span>
                  </div>
                ))}
              </div>
            </details>
          );
        })}
      </CardContent>
    </Card>
  );
}

function Schedules({ accId, accName }: { accId: string; accName: string }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["transport", accId],
    queryFn: async () => {
      const { data, error } = await db.from("transport_schedules").select("*").eq("accommodation_id", accId).order("departure_time");
      if (error) throw error;
      return data as any[];
    },
  });
  const [form, setForm] = useState({ title: "Campus shuttle", direction: "to_campus", departure_time: "07:00", pickup_point: "", destination: "", notes: "" });
  const [extraTimes, setExtraTimes] = useState("");
  const [days, setDays] = useState<string[]>(DAYS.slice(0, 5));
  const [busy, setBusy] = useState(false);

  const add = async () => {
    if (!form.title || !form.departure_time || days.length === 0) return toast.error("Add a title, time and at least one day.");
    const extras = extraTimes.split(/[,\s]+/).map((t) => t.trim()).filter(Boolean);
    const bad = extras.find((t) => !/^\d{1,2}:\d{2}$/.test(t));
    if (bad) return toast.error(`"${bad}" is not a valid time. Use 24-hour times like 13:30.`);
    const times = [form.departure_time, ...extras];
    setBusy(true);
    const rows = times.map((t) => ({ ...form, departure_time: t, days, accommodation_id: accId,
      pickup_point: form.pickup_point || null, destination: form.destination || null, notes: form.notes || null }));
    const { error } = await db.from("transport_schedules").insert(rows);
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success(times.length > 1 ? `${times.length} bus times saved and announced to residents and reps` : "Bus time saved and announced to residents and reps");
    setExtraTimes("");
    qc.invalidateQueries({ queryKey: ["transport", accId] });
  };
  const toggle = async (row: any) => {
    const { error } = await db.from("transport_schedules").update({ active: !row.active }).eq("id", row.id);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["transport", accId] });
  };
  const remove = async (id: string) => {
    const { error } = await db.from("transport_schedules").delete().eq("id", id);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["transport", accId] });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base"><Bus className="h-4 w-4" /> Bus schedule</CardTitle>
        <CardDescription>Only the residence manager and their team can change these.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <div><Label>Title</Label><Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
          <div>
            <Label>Direction</Label>
            <Select value={form.direction} onValueChange={(v) => setForm({ ...form, direction: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="to_campus">To campus</SelectItem>
                <SelectItem value="from_campus">Back to residence</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div><Label>Departure time</Label><Input type="time" value={form.departure_time} onChange={(e) => setForm({ ...form, departure_time: e.target.value })} /></div>
          <div className="sm:col-span-2"><Label>More times the same day (optional)</Label><Input value={extraTimes} onChange={(e) => setExtraTimes(e.target.value)} placeholder="e.g. 09:00, 11:30, 15:00 — one slot is created for each" /></div>
          <div><Label>Pickup point</Label><Input value={form.pickup_point} onChange={(e) => setForm({ ...form, pickup_point: e.target.value })} placeholder="Main gate" /></div>
          <div><Label>Destination</Label><Input value={form.destination} onChange={(e) => setForm({ ...form, destination: e.target.value })} placeholder="Campus main entrance" /></div>
          <div><Label>Notes</Label><Input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Days">
          {DAYS.map((d) => (
            <Button key={d} type="button" size="sm" variant={days.includes(d) ? "default" : "outline"}
              onClick={() => setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d])}>{d}</Button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={add} disabled={busy}>Save and announce</Button>
          <Button variant="outline" disabled={!(q.data ?? []).some((r) => r.active)}
            onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(scheduleText(accName, q.data ?? []))}`, "_blank", "noopener")}>
            <MessageCircle className="mr-1 h-4 w-4" /> Post on WhatsApp
          </Button>
          <Button variant="ghost" disabled={!(q.data ?? []).length}
            onClick={async () => { await navigator.clipboard.writeText(scheduleText(accName, q.data ?? [])); toast.success("Schedule copied"); }}>
            Copy text
          </Button>
        </div>

        <div className="divide-y rounded-md border">
          {(q.data ?? []).length === 0 && <p className="p-3 text-sm text-muted-foreground">No bus times yet.</p>}
          {(q.data ?? []).map((r) => (
            <div key={r.id} className="flex flex-wrap items-center gap-2 p-3 text-sm">
              <span className="font-medium">{String(r.departure_time).slice(0, 5)}</span>
              <Badge variant="secondary">{r.direction === "to_campus" ? "To campus" : "Back to residence"}</Badge>
              <span>{r.title}</span>
              <span className="text-muted-foreground">{(r.days ?? []).join(", ")}{r.pickup_point ? ` · from ${r.pickup_point}` : ""}</span>
              {!r.active && <Badge variant="outline">Paused</Badge>}
              <div className="ml-auto flex gap-1">
                <Button size="sm" variant="outline" onClick={() => toggle(r)}>{r.active ? "Pause" : "Resume"}</Button>
                <Button size="icon" variant="ghost" aria-label="Delete" onClick={() => remove(r.id)}><Trash2 className="h-4 w-4" /></Button>
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function Reps({ accId }: { accId: string }) {
  const qc = useQueryClient();
  const [changingRepId, setChangingRepId] = useState<string | null>(null);
  const reps = useQuery({
    queryKey: ["reps", accId],
    queryFn: async () => {
      const { data, error } = await db.from("residence_reps").select("*").eq("accommodation_id", accId).order("full_name");
      if (error) throw error;
      return data as any[];
    },
  });
  const residents = useQuery({
    queryKey: ["residents-for-reps", accId],
    queryFn: async () => {
      const cols = "id,user_id,first_name,last_name,email,phone";
      const [al, inv, fp] = await Promise.all([
        db.from("allocations").select(`students(${cols}), rooms!inner(accommodation_id)`)
          .eq("rooms.accommodation_id", accId).in("status", ["pending", "active"]),
        db.from("invoices").select(`students(${cols})`).eq("accommodation_id", accId).limit(5000),
        db.from("pay_student_funding_profiles").select(`students(${cols})`).eq("accommodation_id", accId).limit(5000),
      ]);
      const err = al.error ?? inv.error ?? fp.error;
      if (err) throw err;
      const seen = new Map<string, any>();
      for (const a of [...(al.data ?? []), ...(inv.data ?? []), ...(fp.data ?? [])] as any[])
        if (a.students?.id) seen.set(a.students.id, a.students);
      const name = (s: any) => `${s.first_name ?? ""} ${s.last_name ?? ""}`.trim() || s.email || "";
      return [...seen.values()].sort((a, b) => name(a).localeCompare(name(b)));
    },
  });
  const [pick, setPick] = useState("");
  const activeReps = (reps.data ?? []).filter((r) => r.active);
  const appointedIds = new Set(activeReps.map((r) => r.student_id));
  const availableResidents = (residents.data ?? []).filter((s) => !appointedIds.has(s.id));
  const atLimit = activeReps.length >= 2;

  const appoint = async () => {
    if (atLimit) return toast.error("This residence already has two active student reps.");
    const s = residents.data?.find((x) => x.id === pick);
    if (!s) return;
    const { error } = await db.from("residence_reps").upsert({ accommodation_id: accId, student_id: s.id, user_id: s.user_id ?? null,
      full_name: `${s.first_name ?? ""} ${s.last_name ?? ""}`.trim() || s.email, email: s.email, phone: s.phone, active: true },
      { onConflict: "accommodation_id,student_id" });
    if (error) return toast.error(error.message);
    toast.success("Student rep appointed");
    setPick("");
    qc.invalidateQueries({ queryKey: ["reps", accId] });
  };
  const toggle = async (r: any) => {
    setChangingRepId(r.id);
    const { error } = await db.from("residence_reps").update({ active: !r.active }).eq("id", r.id);
    if (error) {
      toast.error(error.message);
      setChangingRepId(null);
      return;
    }
    toast.success(r.active ? "Student rep stood down" : "Student rep reinstated");
    await qc.invalidateQueries({ queryKey: ["reps", accId] });
    setChangingRepId(null);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base"><UserCheck className="h-4 w-4" /> Student representatives</CardTitle>
        <CardDescription>Reps can report maintenance issues for this residence and receive every bus announcement.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 text-sm">
          <span className="min-w-0 text-muted-foreground">Choose from students currently allocated to this residence.</span>
          <Badge className="shrink-0" variant={atLimit ? "secondary" : "outline"}>{activeReps.length} of 2 active</Badge>
        </div>
        <div className="grid gap-2 sm:grid-cols-[minmax(0,18rem)_auto] sm:items-center">
          <Select value={pick} onValueChange={setPick} disabled={atLimit}>
            <SelectTrigger className="w-full min-w-0"><SelectValue placeholder={atLimit ? "Two reps already appointed" : availableResidents.length ? "Choose an allocated resident" : "No eligible residents available"} /></SelectTrigger>
            <SelectContent>
              {availableResidents.map((s) => (
                <SelectItem key={s.id} value={s.id}>{`${s.first_name ?? ""} ${s.last_name ?? ""}`.trim() || s.email}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button className="w-full sm:w-auto" onClick={appoint} disabled={!pick || atLimit}>Appoint as rep</Button>
        </div>
        <div className="min-w-0 divide-y rounded-md border">
          {(reps.data ?? []).length === 0 && <p className="p-3 text-sm text-muted-foreground">No student reps yet.</p>}
          {(reps.data ?? []).map((r) => (
            <div key={r.id} className="grid min-w-0 gap-3 p-3 text-sm sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
              <div className="min-w-0">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="font-medium">{r.full_name}</span>
                  {!r.active && <Badge className="shrink-0" variant="outline">Stood down</Badge>}
                </div>
                {r.email && <p className="break-all text-muted-foreground">{r.email}</p>}
              </div>
              <Button
                className="w-full sm:w-auto"
                size="sm"
                variant="outline"
                disabled={changingRepId !== null}
                onClick={() => toggle(r)}
              >
                {changingRepId === r.id ? "Saving…" : r.active ? "Stand down" : "Reinstate"}
              </Button>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
