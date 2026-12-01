import { useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, Copy, Download, ExternalLink, Pencil, Plus, Trash2, Upload, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  EMPLOYMENT_STATUSES,
  alumniInviteLink,
  alumniInviteMessage,
  employmentLabel,
  parseAlumniCsv,
  summariseOutcomes,
  type AlumniImportRow,
  type ImportError,
} from "@/lib/alumni";
import { downloadCSV } from "@/lib/table-export";
import { opportunityTypeLabel } from "@/lib/nexus-fields";

type Alumnus = Database["public"]["Tables"]["alumni"]["Row"];
type AlumniEvent = Database["public"]["Tables"]["alumni_events"]["Row"];

const fmtDate = (v: string | null | undefined) => (v ? new Date(v).toLocaleDateString("en-ZA") : "—");

async function copy(text: string, ok: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(ok);
  } catch {
    toast.error("Could not copy — select the text and copy it manually.");
  }
}

export type { Alumnus };

/** Every alumni record for one institution (paged past the 1000-row limit). */
export function useUniversityAlumni(universityId: string) {
  return useQuery({
    queryKey: ["up-alumni", universityId],
    queryFn: async (): Promise<Alumnus[]> => {
      const all: Alumnus[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase
          .from("alumni")
          .select("*")
          .eq("university_id", universityId)
          .order("graduation_year", { ascending: false, nullsFirst: false })
          .order("full_name")
          .range(from, from + 999);
        if (error) throw error;
        all.push(...(data ?? []));
        if (!data || data.length < 1000) break;
      }
      return all;
    },
    enabled: !!universityId,
  });
}

export function UniversityAlumniTab({ universityId, universityName }: { universityId: string; universityName: string }) {
  const alumni = useUniversityAlumni(universityId);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Alumni management</CardTitle>
          <CardDescription>
            Track where {universityName} graduates end up, keep in touch, connect them with current students as
            mentors, and let them post jobs for students. Graduates join by signing up as a "Graduate" — their
            record links automatically once they confirm the email you hold for them.
          </CardDescription>
          <div className="pt-2">
            <Button asChild size="sm">
              <Link to="/admin/alumni-office" search={{ u: universityId }}>
                Open the Graduate &amp; Alumni Office — partners, messages and mentor matching
              </Link>
            </Button>
          </div>
        </CardHeader>
      </Card>

      <Tabs defaultValue="outcomes">
        <TabsList className="flex h-auto flex-wrap justify-start">
          <TabsTrigger value="outcomes">Graduate outcomes</TabsTrigger>
          <TabsTrigger value="directory">Directory</TabsTrigger>
          <TabsTrigger value="mentorship">Mentorship</TabsTrigger>
          <TabsTrigger value="events">Events &amp; news</TabsTrigger>
          <TabsTrigger value="jobs">Alumni job posts</TabsTrigger>
        </TabsList>
        <TabsContent value="outcomes" className="mt-4">
          {alumni.isLoading ? <Skeleton className="h-40 w-full" /> : <Outcomes rows={alumni.data ?? []} />}
        </TabsContent>
        <TabsContent value="directory" className="mt-4">
          <Directory
            universityId={universityId}
            universityName={universityName}
            rows={alumni.data ?? []}
            loading={alumni.isLoading}
          />
        </TabsContent>
        <TabsContent value="mentorship" className="mt-4">
          <Mentorship universityId={universityId} />
        </TabsContent>
        <TabsContent value="events" className="mt-4">
          <Events universityId={universityId} />
        </TabsContent>
        <TabsContent value="jobs" className="mt-4">
          <JobPosts universityId={universityId} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

/* ---------------- Outcomes ---------------- */

export function Outcomes({ rows }: { rows: Alumnus[] }) {
  const s = useMemo(() => summariseOutcomes(rows), [rows]);
  if (!rows.length) {
    return (
      <Card>
        <CardContent className="py-8 text-center text-sm text-muted-foreground">
          No alumni yet. Upload your graduate list in the Directory tab, or graduates can add themselves from
          their student portal.
        </CardContent>
      </Card>
    );
  }
  const stat = (label: string, value: string, hint?: string) => (
    <Card>
      <CardContent className="p-4">
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className="mt-1 text-2xl font-semibold">{value}</div>
        {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
      </CardContent>
    </Card>
  );
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stat("Alumni on record", String(s.total), `${s.joined} have joined Grow-Link`)}
        {stat("In work", `${s.employmentRate}%`, `${s.inWork} of ${s.reported} who reported`)}
        {stat("Further study", String(s.furtherStudy))}
        {stat("Still looking for work", String(s.seeking), `${s.responseRate}% have reported a status`)}
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Status breakdown</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {EMPLOYMENT_STATUSES.map((st) => {
              const n = s.byStatus[st.id] ?? 0;
              const w = s.total ? Math.round((n / s.total) * 100) : 0;
              return (
                <div key={st.id} className="text-sm">
                  <div className="flex justify-between">
                    <span>{st.label}</span>
                    <span className="text-muted-foreground">{n}</span>
                  </div>
                  <div className="mt-1 h-2 rounded bg-muted">
                    <div className="h-2 rounded bg-primary" style={{ width: `${w}%` }} />
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">By graduation year</CardTitle>
            <CardDescription>{s.mentors} alumni are open to mentoring students.</CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Year</TableHead>
                  <TableHead className="text-right">Alumni</TableHead>
                  <TableHead className="text-right">In work</TableHead>
                  <TableHead className="text-right">Studying</TableHead>
                  <TableHead className="text-right">Looking</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {s.byYear.map((y) => (
                  <TableRow key={String(y.year)}>
                    <TableCell>{y.year ?? "Unknown"}</TableCell>
                    <TableCell className="text-right">{y.total}</TableCell>
                    <TableCell className="text-right">{y.inWork}</TableCell>
                    <TableCell className="text-right">{y.furtherStudy}</TableCell>
                    <TableCell className="text-right">{y.seeking}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

/* ---------------- Directory ---------------- */

export function Directory({
  universityId,
  universityName,
  rows,
  loading,
}: {
  universityId: string;
  universityName: string;
  rows: Alumnus[];
  loading: boolean;
}) {
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [year, setYear] = useState("all");
  const [status, setStatus] = useState("all");
  const [editing, setEditing] = useState<Partial<Alumnus> | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);

  const years = useMemo(
    () => [...new Set(rows.map((r) => r.graduation_year).filter((y): y is number => !!y))].sort((a, b) => b - a),
    [rows],
  );
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (year === "all" || String(r.graduation_year) === year) &&
        (status === "all" || (status === "unconfirmed" ? !r.verified : r.employment_status === status)) &&
        (!needle ||
          [r.full_name, r.email, r.student_number, r.qualification, r.field_of_study, r.employer_name, r.job_title]
            .filter(Boolean)
            .some((v) => String(v).toLowerCase().includes(needle))),
    );
  }, [rows, q, year, status]);

  const markInvited = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("alumni").update({ invited_at: new Date().toISOString() }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["up-alumni", universityId] }),
  });

  const confirmGrad = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("alumni").update({ verified: true }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Graduate confirmed — they can now mentor students, post jobs and see alumni events");
      qc.invalidateQueries({ queryKey: ["up-alumni", universityId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("alumni").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Alumni record removed");
      qc.invalidateQueries({ queryKey: ["up-alumni", universityId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const origin = typeof window !== "undefined" ? window.location.origin : "https://www.grow-link.co.za";

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 pb-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <CardTitle className="text-base">Alumni directory</CardTitle>
          <CardDescription>
            {filtered.length} of {rows.length} shown
            {rows.some((r) => !r.verified) && (
              <> · <button type="button" className="underline" onClick={() => setStatus("unconfirmed")}>{rows.filter((r) => !r.verified).length} self-registered graduates to confirm</button></>
            )}
          </CardDescription>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => setEditing({ employment_status: "unknown", mentor_topics: [] })}>
            <Plus className="mr-1 h-4 w-4" /> Add alumnus
          </Button>
          <Button size="sm" variant="outline" onClick={() => setUploadOpen(true)}>
            <Upload className="mr-1 h-4 w-4" /> Upload list
          </Button>
          <Button size="sm" variant="outline" onClick={() => copy(alumniInviteLink(origin), "Sign-up link copied")}>
            <Copy className="mr-1 h-4 w-4" /> Copy sign-up link
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={!filtered.length}
            onClick={() =>
              downloadCSV(`alumni-${new Date().toISOString().slice(0, 10)}`, filtered, [
                { header: "Full name", value: (r) => r.full_name },
                { header: "Email", value: (r) => r.email },
                { header: "Phone", value: (r) => r.phone },
                { header: "Student number", value: (r) => r.student_number },
                { header: "Qualification", value: (r) => r.qualification },
                { header: "Faculty", value: (r) => r.faculty },
                { header: "Field of study", value: (r) => r.field_of_study },
                { header: "Graduation year", value: (r) => r.graduation_year },
                { header: "Employment status", value: (r) => employmentLabel(r.employment_status) },
                { header: "Employer", value: (r) => r.employer_name },
                { header: "Job title", value: (r) => r.job_title },
                { header: "Industry", value: (r) => r.industry },
                { header: "Work location", value: (r) => r.work_location },
                { header: "LinkedIn", value: (r) => r.linkedin_url },
                { header: "Open to mentor", value: (r) => (r.open_to_mentor ? "Yes" : "No") },
                { header: "Joined Grow-Link", value: (r) => (r.user_id ? "Yes" : "No") },
                { header: "Status updated", value: (r) => fmtDate(r.status_updated_at) },
              ])
            }
          >
            <Download className="mr-1 h-4 w-4" /> Export
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid gap-2 sm:grid-cols-3">
          <Input placeholder="Search name, email, employer…" value={q} onChange={(e) => setQ(e.target.value)} />
          <Select value={year} onValueChange={setYear}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All graduation years</SelectItem>
              {years.map((y) => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="unconfirmed">Awaiting confirmation</SelectItem>
              {EMPLOYMENT_STATUSES.map((s) => <SelectItem key={s.id} value={s.id}>{s.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>

        {loading ? (
          <Skeleton className="h-40 w-full" />
        ) : !filtered.length ? (
          <p className="py-6 text-center text-sm text-muted-foreground">No alumni match these filters.</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Graduate</TableHead>
                  <TableHead>Qualification</TableHead>
                  <TableHead>Year</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Works at</TableHead>
                  <TableHead>Account</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.slice(0, 500).map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>
                      <div className="font-medium">{r.full_name}</div>
                      <div className="text-xs text-muted-foreground">{[r.email, r.phone].filter(Boolean).join(" · ") || "No contact details"}</div>
                      {r.student_number && <div className="text-xs text-muted-foreground">No. {r.student_number}</div>}
                    </TableCell>
                    <TableCell className="text-sm">
                      {r.qualification ?? "—"}
                      {r.field_of_study && <div className="text-xs text-muted-foreground">{r.field_of_study}</div>}
                    </TableCell>
                    <TableCell>{r.graduation_year ?? "—"}</TableCell>
                    <TableCell>
                      <Badge variant={r.employment_status === "unknown" ? "outline" : "secondary"}>{employmentLabel(r.employment_status)}</Badge>
                      {r.open_to_mentor && <Badge variant="outline" className="ml-1">Mentor</Badge>}
                    </TableCell>
                    <TableCell className="text-sm">
                      {r.employer_name ?? "—"}
                      {r.job_title && <div className="text-xs text-muted-foreground">{r.job_title}</div>}
                    </TableCell>
                    <TableCell className="text-xs">
                      {!r.verified ? (
                        <div className="space-y-1">
                          <Badge variant="destructive">Awaiting confirmation</Badge>
                          <Button size="sm" variant="outline" className="h-7" onClick={() => confirmGrad.mutate(r.id)} disabled={confirmGrad.isPending}>
                            <Check className="mr-1 h-3 w-3" /> Confirm graduate
                          </Button>
                        </div>
                      ) : r.user_id ? (
                        <Badge>Joined</Badge>
                      ) : r.invited_at ? (
                        <span className="text-muted-foreground">Invited {fmtDate(r.invited_at)}</span>
                      ) : (
                        <span className="text-muted-foreground">Not invited</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      {!r.user_id && (
                        <Button
                          size="sm"
                          variant="ghost"
                          title="Copy invitation message"
                          onClick={async () => {
                            await copy(alumniInviteMessage(origin, universityName, r.full_name, r.email), "Invitation copied — paste it into an email or WhatsApp");
                            markInvited.mutate(r.id);
                          }}
                        >
                          <Copy className="h-4 w-4" />
                        </Button>
                      )}
                      <Button size="sm" variant="ghost" title="Edit" onClick={() => setEditing(r)}>
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        title="Remove"
                        onClick={() => {
                          if (confirm(`Remove ${r.full_name} from your alumni list?`)) remove.mutate(r.id);
                        }}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {filtered.length > 500 && (
              <p className="pt-2 text-xs text-muted-foreground">Showing the first 500 — use search or Export for the rest.</p>
            )}
          </div>
        )}
      </CardContent>

      {editing && (
        <AlumnusDialog universityId={universityId} value={editing} onClose={() => setEditing(null)} />
      )}
      {uploadOpen && (
        <UploadDialog universityId={universityId} existing={rows} onClose={() => setUploadOpen(false)} />
      )}
    </Card>
  );
}

function AlumnusDialog({ universityId, value, onClose }: { universityId: string; value: Partial<Alumnus>; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState<Partial<Alumnus>>(value);
  const set = (k: keyof Alumnus, v: unknown) => setF((p) => ({ ...p, [k]: v }));
  const text = (k: keyof Alumnus) => (f[k] as string | null | undefined) ?? "";
  const save = useMutation({
    mutationFn: async () => {
      const name = text("full_name").trim();
      if (name.length < 2) throw new Error("Please enter the graduate's full name.");
      const email = text("email").trim().toLowerCase() || null;
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new Error("That email address is not valid.");
      const year = f.graduation_year ? Number(f.graduation_year) : null;
      if (year && (year < 1950 || year > new Date().getFullYear() + 1)) throw new Error("Check the graduation year.");
      const payload = {
        full_name: name,
        email,
        phone: text("phone").trim() || null,
        student_number: text("student_number").trim() || null,
        qualification: text("qualification").trim() || null,
        faculty: text("faculty").trim() || null,
        field_of_study: text("field_of_study").trim() || null,
        graduation_year: year,
        employment_status: f.employment_status ?? "unknown",
        employer_name: text("employer_name").trim() || null,
        job_title: text("job_title").trim() || null,
        industry: text("industry").trim() || null,
        work_location: text("work_location").trim() || null,
        linkedin_url: text("linkedin_url").trim() || null,
        notes: text("notes").trim() || null,
      };
      const { error } = f.id
        ? await supabase.from("alumni").update(payload).eq("id", f.id)
        : await supabase.from("alumni").insert({ ...payload, university_id: universityId, source: "staff" });
      if (error) {
        if (error.code === "23505") throw new Error("An alumnus with this email is already on your list.");
        throw error;
      }
    },
    onSuccess: () => {
      toast.success(f.id ? "Alumni record updated" : "Alumnus added");
      qc.invalidateQueries({ queryKey: ["up-alumni", universityId] });
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const field = (k: keyof Alumnus, label: string, type = "text") => (
    <div className="space-y-1">
      <Label>{label}</Label>
      <Input type={type} value={text(k) || (type === "number" && f[k] ? String(f[k]) : "")} onChange={(e) => set(k, e.target.value)} />
    </div>
  );

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{f.id ? "Edit alumnus" : "Add alumnus"}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          {field("full_name", "Full name")}
          {field("email", "Email", "email")}
          {field("phone", "Phone")}
          {field("student_number", "Student number")}
          {field("qualification", "Qualification")}
          {field("faculty", "Faculty")}
          {field("field_of_study", "Field of study")}
          <div className="space-y-1">
            <Label>Graduation year</Label>
            <Input type="number" value={f.graduation_year ?? ""} onChange={(e) => set("graduation_year", e.target.value ? Number(e.target.value) : null)} />
          </div>
          <div className="space-y-1">
            <Label>Employment status</Label>
            <Select value={f.employment_status ?? "unknown"} onValueChange={(v) => set("employment_status", v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {EMPLOYMENT_STATUSES.map((s) => <SelectItem key={s.id} value={s.id}>{s.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {field("employer_name", "Employer")}
          {field("job_title", "Job title")}
          {field("industry", "Industry")}
          {field("work_location", "Work location")}
          {field("linkedin_url", "LinkedIn link")}
          <div className="space-y-1 sm:col-span-2">
            <Label>Staff notes (not shown to the graduate)</Label>
            <Textarea rows={2} value={text("notes")} onChange={(e) => set("notes", e.target.value)} />
          </div>
        </div>
        {f.user_id && (
          <p className="text-xs text-muted-foreground">
            This graduate has joined Grow-Link and can update their own career details.
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => save.mutate()} disabled={save.isPending}>{save.isPending ? "Saving…" : "Save"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const TEMPLATE =
  "Full name,Email,Phone,Student number,Qualification,Faculty,Field of study,Graduation year,Employment status,Employer,Job title\n" +
  "Thandi Mokoena,thandi@example.com,0821234567,21900001,BEd Foundation Phase,Education,Teaching,2025,Employed,Dept of Education,Grade R teacher\n";

function UploadDialog({ universityId, existing, onClose }: { universityId: string; existing: Alumnus[]; onClose: () => void }) {
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [parsed, setParsed] = useState<{ rows: AlumniImportRow[]; errors: ImportError[]; name: string } | null>(null);

  const plan = useMemo(() => {
    if (!parsed) return null;
    const byEmail = new Map(existing.filter((e) => e.email).map((e) => [e.email!.toLowerCase(), e.id]));
    const byNumber = new Map(existing.filter((e) => e.student_number).map((e) => [e.student_number!, e.id]));
    const inserts: AlumniImportRow[] = [];
    const updates: Array<{ id: string; row: AlumniImportRow }> = [];
    for (const r of parsed.rows) {
      const id = (r.email && byEmail.get(r.email)) || (r.student_number && byNumber.get(r.student_number));
      if (id) updates.push({ id, row: r });
      else inserts.push(r);
    }
    return { inserts, updates };
  }, [parsed, existing]);

  const run = useMutation({
    mutationFn: async () => {
      if (!plan) return { added: 0, updated: 0 };
      for (let i = 0; i < plan.inserts.length; i += 500) {
        const chunk = plan.inserts.slice(i, i + 500).map((r) => ({ ...r, university_id: universityId, source: "upload" }));
        const { error } = await supabase.from("alumni").insert(chunk);
        if (error) throw new Error(error.code === "23505" ? "Some emails already exist — refresh and try again." : error.message);
      }
      for (let i = 0; i < plan.updates.length; i += 20) {
        await Promise.all(
          plan.updates.slice(i, i + 20).map(async ({ id, row }) => {
            // Only fill in what the file provides; never blank out details a graduate updated themselves.
            const patch: Partial<AlumniImportRow> = Object.fromEntries(
              Object.entries(row).filter(([k, v]) => v !== null && !(k === "employment_status" && v === "unknown")),
            );
            const { error } = await supabase.from("alumni").update(patch).eq("id", id);
            if (error) throw error;
          }),
        );
      }
      return { added: plan.inserts.length, updated: plan.updates.length };
    },
    onSuccess: (r) => {
      toast.success(`${r.added} alumni added, ${r.updated} updated`);
      qc.invalidateQueries({ queryKey: ["up-alumni", universityId] });
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Upload graduate list</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 text-sm">
          <p className="text-muted-foreground">
            Upload a CSV with at least a <strong>Full name</strong> column. Email, phone, student number,
            qualification, faculty, field, graduation year, employment status, employer and job title are optional.
            Graduates already on your list (same email or student number) are updated, not duplicated.
          </p>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              const url = URL.createObjectURL(new Blob([TEMPLATE], { type: "text/csv" }));
              const a = document.createElement("a");
              a.href = url;
              a.download = "alumni-template.csv";
              a.click();
              URL.revokeObjectURL(url);
            }}
          >
            <Download className="mr-1 h-4 w-4" /> Download template
          </Button>
          <Input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const res = parseAlumniCsv(await file.text());
              setParsed({ ...res, name: file.name });
            }}
          />
          {parsed && plan && (
            <div className="space-y-2 rounded-md border p-3">
              <div className="font-medium">{parsed.name}</div>
              <div className="flex flex-wrap gap-2">
                <Badge variant="secondary">{plan.inserts.length} new</Badge>
                <Badge variant="secondary">{plan.updates.length} to update</Badge>
                {parsed.errors.length > 0 && <Badge variant="destructive">{parsed.errors.length} {parsed.errors.length === 1 ? "row" : "rows"} skipped</Badge>}
              </div>
              {parsed.errors.length > 0 && (
                <ul className="max-h-40 space-y-1 overflow-y-auto text-xs text-destructive">
                  {parsed.errors.map((er) => (
                    <li key={er.line}>Line {er.line}: {er.message}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={!plan || (!plan.inserts.length && !plan.updates.length) || run.isPending} onClick={() => run.mutate()}>
            {run.isPending ? "Importing…" : "Import"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ---------------- Mentorship ---------------- */

export function Mentorship({ universityId }: { universityId: string }) {
  const q = useQuery({
    queryKey: ["up-alumni-mentorship", universityId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("alumni_mentorship_requests")
        .select("id, student_name, student_email, topic, message, status, created_at, responded_at, alumni!inner(full_name, university_id, job_title, employer_name)")
        .eq("alumni.university_id", universityId)
        .order("created_at", { ascending: false })
        .limit(300);
      if (error) throw error;
      return data ?? [];
    },
  });
  const rows = q.data ?? [];
  const count = (s: string) => rows.filter((r) => r.status === s).length;
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Mentorship connections</CardTitle>
        <CardDescription>
          Students ask alumni who opted in to mentor them. {count("pending")} waiting · {count("accepted")} accepted · {count("declined")} declined
        </CardDescription>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        {q.isLoading ? (
          <Skeleton className="h-32 w-full" />
        ) : !rows.length ? (
          <p className="py-6 text-center text-sm text-muted-foreground">No mentorship requests yet.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Student</TableHead>
                <TableHead>Mentor</TableHead>
                <TableHead>Topic</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Requested</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => {
                const a = r.alumni as unknown as { full_name: string; job_title: string | null; employer_name: string | null };
                return (
                  <TableRow key={r.id}>
                    <TableCell>
                      <div className="font-medium">{r.student_name}</div>
                      <div className="text-xs text-muted-foreground">{r.student_email}</div>
                    </TableCell>
                    <TableCell>
                      <div>{a.full_name}</div>
                      <div className="text-xs text-muted-foreground">{[a.job_title, a.employer_name].filter(Boolean).join(", ")}</div>
                    </TableCell>
                    <TableCell className="max-w-xs text-sm">
                      {r.topic ?? "—"}
                      <div className="line-clamp-2 text-xs text-muted-foreground">{r.message}</div>
                    </TableCell>
                    <TableCell><Badge variant={r.status === "accepted" ? "default" : "outline"} className="capitalize">{r.status}</Badge></TableCell>
                    <TableCell className="text-sm">{fmtDate(r.created_at)}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

/* ---------------- Events & news ---------------- */

export function Events({ universityId }: { universityId: string }) {
  const qc = useQueryClient();
  const empty = { kind: "event", title: "", body: "", starts_at: "", location: "", link_url: "" };
  const [f, setF] = useState(empty);
  const key = ["up-alumni-events", universityId];
  const q = useQuery({
    queryKey: key,
    queryFn: async (): Promise<AlumniEvent[]> => {
      const { data, error } = await supabase
        .from("alumni_events")
        .select("*")
        .eq("university_id", universityId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
  const create = useMutation({
    mutationFn: async (publish: boolean) => {
      if (f.title.trim().length < 3) throw new Error("Please add a title.");
      const link = f.link_url.trim();
      if (link && !/^https?:\/\//i.test(link)) throw new Error("Links must start with https://");
      const { error } = await supabase.from("alumni_events").insert({
        university_id: universityId,
        kind: f.kind,
        title: f.title.trim(),
        body: f.body.trim() || null,
        starts_at: f.kind === "event" && f.starts_at ? new Date(f.starts_at).toISOString() : null,
        location: f.location.trim() || null,
        link_url: link || null,
        is_published: publish,
      });
      if (error) throw error;
      return publish;
    },
    onSuccess: (publish) => {
      toast.success(publish ? "Published — alumni who have joined were notified" : "Saved as draft");
      setF(empty);
      qc.invalidateQueries({ queryKey: key });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const toggle = useMutation({
    mutationFn: async (ev: AlumniEvent) => {
      const { error } = await supabase.from("alumni_events").update({ is_published: !ev.is_published }).eq("id", ev.id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
    onError: (e: Error) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("alumni_events").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">New event or news post</CardTitle>
          <CardDescription>Published posts appear on your alumni's Nexus page and send them a notification.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Select value={f.kind} onValueChange={(v) => setF({ ...f, kind: v })}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="event">Event (reunion, careers day, webinar…)</SelectItem>
              <SelectItem value="news">News update</SelectItem>
            </SelectContent>
          </Select>
          <Input placeholder="Title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
          <Textarea rows={4} placeholder="Details" value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} />
          {f.kind === "event" && (
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Date and time</Label>
                <Input type="datetime-local" value={f.starts_at} onChange={(e) => setF({ ...f, starts_at: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label>Venue or online</Label>
                <Input value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} />
              </div>
            </div>
          )}
          <Input placeholder="RSVP or info link (optional)" value={f.link_url} onChange={(e) => setF({ ...f, link_url: e.target.value })} />
          <div className="flex gap-2">
            <Button onClick={() => create.mutate(true)} disabled={create.isPending}>Publish</Button>
            <Button variant="outline" onClick={() => create.mutate(false)} disabled={create.isPending}>Save draft</Button>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Posts</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {q.isLoading ? (
            <Skeleton className="h-24 w-full" />
          ) : !(q.data ?? []).length ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No events or news yet.</p>
          ) : (
            (q.data ?? []).map((ev) => (
              <div key={ev.id} className="rounded-md border p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline" className="capitalize">{ev.kind}</Badge>
                      <Badge variant={ev.is_published ? "default" : "secondary"}>{ev.is_published ? "Published" : "Draft"}</Badge>
                    </div>
                    <div className="mt-1 font-medium">{ev.title}</div>
                    {ev.starts_at && (
                      <div className="text-xs text-muted-foreground">
                        {new Date(ev.starts_at).toLocaleString("en-ZA", { dateStyle: "medium", timeStyle: "short" })}
                        {ev.location ? ` · ${ev.location}` : ""}
                      </div>
                    )}
                    {ev.body && <p className="mt-1 line-clamp-3 text-sm text-muted-foreground">{ev.body}</p>}
                  </div>
                  <div className="flex gap-1">
                    <Button size="sm" variant="outline" onClick={() => toggle.mutate(ev)}>{ev.is_published ? "Unpublish" : "Publish"}</Button>
                    <Button size="sm" variant="ghost" title="Delete" onClick={() => confirm("Delete this post?") && remove.mutate(ev.id)}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/* ---------------- Alumni job posts ---------------- */

export function JobPosts({ universityId }: { universityId: string }) {
  const qc = useQueryClient();
  const key = ["up-alumni-jobs", universityId];
  const q = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("opportunities")
        .select("id, title, type, provider_org, location, closes_at, application_url, description, is_active, created_at, alumni!inner(full_name, university_id, job_title)")
        .eq("alumni.university_id", universityId)
        .order("is_active")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
  const decide = useMutation({
    mutationFn: async ({ id, approve }: { id: string; approve: boolean }) => {
      const { error } = approve
        ? await supabase.from("opportunities").update({ is_active: true }).eq("id", id)
        : await supabase.from("opportunities").delete().eq("id", id);
      if (error) throw error;
      return approve;
    },
    onSuccess: (approve) => {
      toast.success(approve ? "Approved — students can now see this listing" : "Post removed");
      qc.invalidateQueries({ queryKey: key });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const rows = q.data ?? [];
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Jobs posted by alumni</CardTitle>
        <CardDescription>
          Alumni can offer jobs, internships and learnerships at their workplace. Posts stay hidden from students until you approve them.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {q.isLoading ? (
          <Skeleton className="h-24 w-full" />
        ) : !rows.length ? (
          <p className="py-6 text-center text-sm text-muted-foreground">No alumni job posts yet.</p>
        ) : (
          rows.map((o) => {
            const a = o.alumni as unknown as { full_name: string; job_title: string | null };
            return (
              <div key={o.id} className="rounded-md border p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline">{opportunityTypeLabel(o.type)}</Badge>
                      <Badge variant={o.is_active ? "default" : "secondary"}>{o.is_active ? "Live" : "Waiting for approval"}</Badge>
                    </div>
                    <div className="mt-1 font-medium">{o.title}</div>
                    <div className="text-xs text-muted-foreground">
                      {[o.provider_org, o.location, o.closes_at ? `Closes ${fmtDate(o.closes_at)}` : null].filter(Boolean).join(" · ")}
                    </div>
                    <div className="text-xs text-muted-foreground">Posted by {a.full_name}{a.job_title ? `, ${a.job_title}` : ""}</div>
                    {o.description && <p className="mt-1 line-clamp-3 text-sm text-muted-foreground">{o.description}</p>}
                    {o.application_url && (
                      <a href={o.application_url} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs text-primary underline">
                        Apply link <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                  <div className="flex gap-1">
                    {!o.is_active && (
                      <Button size="sm" onClick={() => decide.mutate({ id: o.id, approve: true })} disabled={decide.isPending}>
                        <Check className="mr-1 h-4 w-4" /> Approve
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => confirm(o.is_active ? "Take this listing down?" : "Reject and remove this post?") && decide.mutate({ id: o.id, approve: false })}
                      disabled={decide.isPending}
                    >
                      <X className="mr-1 h-4 w-4" /> {o.is_active ? "Remove" : "Reject"}
                    </Button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}
