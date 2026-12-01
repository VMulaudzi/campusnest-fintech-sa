import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { RequireModule } from "@/components/require-module";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

export const Route = createFileRoute("/admin/student-linking")({
  head: () => ({
    meta: [
      { title: "Link & add students — Grow-Link Admin" },
      { name: "description", content: "Link applicants to existing student records, or add new students and place them in a room." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => (
    <RequireModule module="allocations">
      <Page />
    </RequireModule>
  ),
});

type Stu = { id: string; first_name: string; last_name: string; email: string | null; student_number: string | null; id_number: string | null; user_id: string | null };
const label = (s: Stu) => `${s.first_name} ${s.last_name} · ${s.student_number ?? s.id_number ?? s.email ?? "no ref"}${s.user_id ? " · has account" : ""}`;
const errMsg = (e: unknown) => (e instanceof Error ? e.message : (e as { message?: string })?.message ?? "Something went wrong");

function Page() {
  return (
    <div className="space-y-6">
      <PageHeader title="Link & add students" description="Applications are not matched automatically. Link them here, or add students who aren't in the system yet." />
      <SelfLinkSetting />
      <LinkCard />
      <AddAndPlaceCard />
    </div>
  );
}

function SelfLinkSetting() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["student-self-link-enabled"],
    queryFn: async () => {
      const { data } = await supabase.from("student_link_settings").select("self_link_enabled").maybeSingle();
      return Boolean(data?.self_link_enabled);
    },
  });
  const m = useMutation({
    mutationFn: async (v: boolean) => {
      const { error } = await supabase.rpc("admin_set_student_self_link", { _enabled: v });
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["student-self-link-enabled"] }); toast.success("Setting saved"); },
    onError: (e) => toast.error(errMsg(e)),
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Let students link themselves</CardTitle>
        <CardDescription>When on, signed-in students can connect to a university-uploaded record using their student or ID number plus matching email. Off by default.</CardDescription>
      </CardHeader>
      <CardContent className="flex items-center gap-3">
        <Switch checked={!!q.data} disabled={q.isLoading || m.isPending} onCheckedChange={(v) => m.mutate(v)} aria-label="Allow student self-linking" />
        <span className="text-sm">{q.data ? "On" : "Off"}</span>
      </CardContent>
    </Card>
  );
}

function StudentSearch({ title, value, onPick }: { title: string; value: Stu | null; onPick: (s: Stu | null) => void }) {
  const [term, setTerm] = useState("");
  const q = useQuery({
    queryKey: ["student-link-search", term],
    enabled: term.trim().length >= 2,
    queryFn: async () => {
      const t = term.trim().replace(/[%,()]/g, "");
      const { data, error } = await supabase
        .from("students")
        .select("id, first_name, last_name, email, student_number, id_number, user_id")
        .or(`first_name.ilike.%${t}%,last_name.ilike.%${t}%,email.ilike.%${t}%,student_number.ilike.%${t}%,id_number.ilike.%${t}%`)
        .limit(15);
      if (error) throw error;
      return (data ?? []) as Stu[];
    },
  });
  return (
    <div className="space-y-2 min-w-0">
      <Label>{title}</Label>
      {value ? (
        <div className="flex items-center justify-between gap-2 rounded-md border p-2 text-sm">
          <span className="break-words">{label(value)}</span>
          <Button size="sm" variant="ghost" onClick={() => onPick(null)}>Change</Button>
        </div>
      ) : (
        <>
          <Input placeholder="Search name, email, student or ID number" value={term} onChange={(e) => setTerm(e.target.value)} />
          <div className="max-h-56 overflow-auto rounded-md border">
            {(q.data ?? []).map((s) => (
              <button key={s.id} type="button" className="block w-full px-3 py-2 text-left text-sm hover:bg-muted" onClick={() => onPick(s)}>{label(s)}</button>
            ))}
            {term.trim().length >= 2 && q.data?.length === 0 ? <p className="p-3 text-sm text-muted-foreground">No matches.</p> : null}
          </div>
        </>
      )}
    </div>
  );
}

function LinkCard() {
  const qc = useQueryClient();
  const [a, setA] = useState<Stu | null>(null);
  const [b, setB] = useState<Stu | null>(null);
  const m = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("admin_link_applicant_to_student", { _applicant_student_id: a!.id, _target_student_id: b!.id });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Linked — applications and account moved to the student record"); setA(null); setB(null); qc.invalidateQueries(); },
    onError: (e) => toast.error(errMsg(e)),
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Link an applicant to an existing student record</CardTitle>
        <CardDescription>Moves the applicant's applications, placements and sign-in onto the chosen record (for example, one uploaded by the university).</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 md:grid-cols-2">
          <StudentSearch title="Applicant" value={a} onPick={setA} />
          <StudentSearch title="Existing student record" value={b} onPick={setB} />
        </div>
        <Button disabled={!a || !b || a.id === b.id || m.isPending} onClick={() => m.mutate()}>{m.isPending ? "Linking…" : "Link records"}</Button>
      </CardContent>
    </Card>
  );
}

function AddAndPlaceCard() {
  const qc = useQueryClient();
  const today = new Date().toISOString().slice(0, 10);
  const [f, setF] = useState({ first: "", last: "", email: "", phone: "", idn: "", sn: "", acc: "", room: "", start: today, end: `${new Date().getFullYear()}-11-30`, bed: "" });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((p) => ({ ...p, [k]: e.target.value, ...(k === "acc" ? { room: "" } : {}) }));

  const accs = useQuery({
    queryKey: ["link-accs"],
    queryFn: async () => (await supabase.from("accommodations").select("id, name").order("name")).data ?? [],
  });
  const rooms = useQuery({
    queryKey: ["link-rooms", f.acc],
    enabled: !!f.acc,
    queryFn: async () => (await supabase.from("rooms").select("id, room_number, capacity").eq("accommodation_id", f.acc).order("room_number")).data ?? [],
  });
  const m = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("admin_add_student_and_place", {
        _first_name: f.first, _last_name: f.last, _room_id: f.room, _lease_start: f.start, _lease_end: f.end,
        _email: f.email || undefined, _phone: f.phone || undefined, _id_number: f.idn || undefined,
        _student_number: f.sn || undefined, _bed_label: f.bed || undefined,
      });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Student added and placed"); setF((p) => ({ ...p, first: "", last: "", email: "", phone: "", idn: "", sn: "", bed: "" })); qc.invalidateQueries(); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const shared = ((rooms.data ?? []).find((r) => r.id === f.room)?.capacity ?? 1) > 1;
  const sel = "h-9 w-full rounded-md border border-input bg-background px-3 text-sm";
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Add a student and place them in a room</CardTitle>
        <CardDescription>For students who aren't in the system yet. Full rooms are blocked.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div><Label>First name *</Label><Input value={f.first} onChange={set("first")} /></div>
          <div><Label>Last name *</Label><Input value={f.last} onChange={set("last")} /></div>
          <div><Label>Email</Label><Input type="email" value={f.email} onChange={set("email")} /></div>
          <div><Label>Phone</Label><Input value={f.phone} onChange={set("phone")} /></div>
          <div><Label>ID / passport number</Label><Input value={f.idn} onChange={set("idn")} /></div>
          <div><Label>Student number</Label><Input value={f.sn} onChange={set("sn")} /></div>
          <div><Label>Residence *</Label>
            <select className={sel} value={f.acc} onChange={set("acc")}>
              <option value="">Choose…</option>
              {(accs.data ?? []).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
          <div><Label>Room *</Label>
            <select className={sel} value={f.room} onChange={set("room")} disabled={!f.acc}>
              <option value="">Choose…</option>
              {(rooms.data ?? []).map((r) => <option key={r.id} value={r.id}>{r.room_number} (sleeps {r.capacity})</option>)}
            </select>
          </div>
          <div><Label>Lease start *</Label><Input type="date" value={f.start} onChange={set("start")} /></div>
          <div><Label>Lease end *</Label><Input type="date" value={f.end} onChange={set("end")} /></div>
          <div><Label>Bed {shared ? "*" : "(optional)"}</Label><Input value={f.bed} onChange={set("bed")} placeholder="e.g. A" /></div>
        </div>
        <Button disabled={!f.first.trim() || !f.last.trim() || !f.room || (shared && !f.bed.trim()) || !f.start || !f.end || m.isPending} onClick={() => m.mutate()}>
          {m.isPending ? "Saving…" : "Add & place student"}
        </Button>
      </CardContent>
    </Card>
  );
}
