import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import {
  School, MapPin, Building2, ShieldCheck, UserCog, ArrowLeft, ArrowRight, Check, Sparkles, Lock,
} from "lucide-react";
import { STANDARD_CERTIFICATES } from "@/lib/accreditation-standard";

export const Route = createFileRoute("/admin/onboarding")({
  head: () => ({ meta: [{ title: "Onboarding wizard — Grow-Link Admin" }, { name: "robots", content: "noindex" }] }),
  component: Wizard,
});

type Role = "super_admin" | "campus_admin" | "finance_officer" | "manager" | "student" | "funder";

const STEPS = [
  { key: "university", label: "Institution", icon: School },
  { key: "campus", label: "Campus", icon: MapPin },
  { key: "checklist", label: "Accreditation checklist", icon: ShieldCheck },
  { key: "accommodation", label: "Accommodation", icon: Building2 },
  { key: "role", label: "User role", icon: UserCog },
] as const;

const PROVINCES = [
  "Eastern Cape", "Free State", "Gauteng", "KwaZulu-Natal", "Limpopo",
  "Mpumalanga", "North West", "Northern Cape", "Western Cape",
];


function Wizard() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const [step, setStep] = useState(0);

  // shared wizard state
  const [uniId, setUniId] = useState<string | null>(null);
  const [campusId, setCampusId] = useState<string | null>(null);

  // step 1: university
  const [uni, setUni] = useState({ name: "", short_code: "", province: "", institution_type: "university", website: "" });
  const existingUnis = useQuery({
    queryKey: ["wiz-unis"],
    queryFn: async () => {
      const { data, error } = await supabase.from("universities").select("id,name").order("name").limit(50);
      if (error) throw error;
      return data ?? [];
    },
  });

  // step 2: campus
  const [campus, setCampus] = useState({ name: "", city: "", province: "", address: "" });

  // step 3: checklist (locked standard certificates + this university's own additions)
  const [custom, setCustom] = useState<Array<{ code: string; title: string; category: string }>>([]);
  const [newReq, setNewReq] = useState({ code: "", title: "", category: "Compliance" });

  // step 4: accommodation
  const [acc, setAcc] = useState({ name: "", address: "", total_rooms: "", nsfas_reg_number: "" });

  // step 5: user role
  const [roleEmail, setRoleEmail] = useState("");
  const [role, setRole] = useState<Role>("manager");

  const saveUni = useMutation({
    mutationFn: async () => {
      if (uniId) return uniId;
      if (!uni.name.trim()) throw new Error("Institution name is required");
      const { data, error } = await supabase.from("universities").insert({
        name: uni.name.trim(),
        short_code: uni.short_code || null,
        province: uni.province || null,
        institution_type: uni.institution_type,
        website: uni.website || null,
      }).select("id").single();
      if (error) throw error;
      return data.id;
    },
    onSuccess: (id) => { setUniId(id); qc.invalidateQueries({ queryKey: ["wiz-unis"] }); setStep(1); },
    onError: (e: Error) => toast.error(e.message),
  });

  const saveCampus = useMutation({
    mutationFn: async () => {
      if (!uniId) throw new Error("Institution missing");
      if (!campus.name.trim()) throw new Error("Campus name is required");
      const { data: u } = await supabase.from("universities").select("name").eq("id", uniId).single();
      const { data, error } = await supabase.from("campuses").insert({
        name: campus.name.trim(),
        university_id: uniId,
        institution: u?.name ?? uni.name.trim(),
        city: campus.city || null,
        province: campus.province || null,
      }).select("id").single();
      if (error) throw error;
      return data.id;
    },
    onSuccess: (id) => { setCampusId(id); setStep(2); toast.success("Campus created"); },
    onError: (e: Error) => toast.error(e.message),
  });

  const saveChecklist = useMutation({
    mutationFn: async () => {
      // Standard certificates are already on every checklist; only this university's additions are saved here.
      if (custom.length === 0) return 0;
      if (!uniId) throw new Error("Institution missing");
      const rows = custom.map((r, i) => ({
        code: r.code, title: r.title, category: r.category, university_id: uniId,
        active: true, requires_document: true, is_mandatory: false, sort_order: 1000 + i,
      }));
      const { error } = await supabase.from("accreditation_requirements").insert(rows as never);
      if (error) throw error;
      return rows.length;
    },
    onSuccess: (n) => { toast.success(n ? `${n} university item${n === 1 ? "" : "s"} added` : "Standard checklist confirmed"); setStep(3); },
    onError: (e: Error) => toast.error(e.message),
  });

  const saveAcc = useMutation({
    mutationFn: async () => {
      if (!campusId) throw new Error("Campus missing");
      if (!acc.name.trim()) throw new Error("Accommodation name is required");
      const { error } = await supabase.from("accommodations").insert({
        name: acc.name.trim(),
        campus_id: campusId,
        address: acc.address || null,
        total_rooms: acc.total_rooms ? Number(acc.total_rooms) : null,
        nsfas_reg_number: acc.nsfas_reg_number || null,
        accreditation_status: "draft",
      });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Accommodation created"); setStep(4); },
    onError: (e: Error) => toast.error(e.message),
  });

  const saveRole = useMutation({
    mutationFn: async () => {
      if (!roleEmail.trim()) throw new Error("Email is required");
      const { data: profile, error: pErr } = await supabase
        .from("profiles").select("id,email").ilike("email", roleEmail.trim()).maybeSingle();
      if (pErr) throw pErr;
      if (!profile) throw new Error("No user found with that email. They must sign up first.");
      const { error } = await supabase.from("user_roles").insert({ user_id: profile.id, role });
      if (error && !error.message.toLowerCase().includes("duplicate")) throw error;
    },
    onSuccess: () => { toast.success("Role granted"); setStep(5); },
    onError: (e: Error) => toast.error(e.message),
  });

  const pct = Math.round(((step) / STEPS.length) * 100);

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Onboarding wizard"
        description="Set up your first institution, campus, accreditation checklist, accommodation, and team roles."
      />

      <Card className="shadow-soft">
        <CardContent className="p-6">
          {/* Stepper */}
          <div className="mb-6">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              {STEPS.map((s, i) => {
                const done = i < step;
                const current = i === step;
                const Icon = s.icon;
                return (
                  <div key={s.key} className="flex items-center gap-2">
                    <span className={`grid h-8 w-8 place-items-center rounded-full text-xs font-medium ${
                      done ? "bg-primary text-primary-foreground" :
                      current ? "bg-primary/15 text-primary ring-2 ring-primary" :
                      "bg-muted text-muted-foreground"
                    }`}>
                      {done ? <Check className="h-4 w-4" /> : <Icon className="h-4 w-4" />}
                    </span>
                    <span className={`hidden text-xs sm:inline ${current ? "font-medium" : "text-muted-foreground"}`}>
                      {s.label}
                    </span>
                    {i < STEPS.length - 1 && <span className="hidden h-px w-6 bg-border sm:inline-block" />}
                  </div>
                );
              })}
            </div>
            <Progress value={pct} className="h-1.5" />
          </div>

          {step === 0 && (
            <StepShell title="Add your institution" hint="Universities and colleges are the top of your data hierarchy.">
              {existingUnis.data && existingUnis.data.length > 0 && (
                <div className="rounded-md border border-border bg-muted/30 p-3 text-sm">
                  <p className="mb-2 text-muted-foreground">Or use an existing institution:</p>
                  <Select onValueChange={(v) => setUniId(v)} value={uniId ?? undefined}>
                    <SelectTrigger><SelectValue placeholder="Select institution" /></SelectTrigger>
                    <SelectContent>
                      {existingUnis.data.map((u) => (
                        <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {uniId && <Badge variant="secondary" className="mt-2">Using selected institution</Badge>}
                </div>
              )}
              <Field label="Institution name" required>
                <Input value={uni.name} onChange={(e) => setUni({ ...uni, name: e.target.value })}
                  disabled={!!uniId} placeholder="e.g. University of Cape Town" />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Short code">
                  <Input value={uni.short_code} onChange={(e) => setUni({ ...uni, short_code: e.target.value })}
                    disabled={!!uniId} placeholder="UCT" />
                </Field>
                <Field label="Type">
                  <Select value={uni.institution_type} onValueChange={(v) => setUni({ ...uni, institution_type: v })} disabled={!!uniId}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="university">University</SelectItem>
                      <SelectItem value="university_of_technology">University of Technology</SelectItem>
                      <SelectItem value="tvet_college">TVET College</SelectItem>
                      <SelectItem value="private">Private Institution</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Province">
                  <Select value={uni.province} onValueChange={(v) => setUni({ ...uni, province: v })} disabled={!!uniId}>
                    <SelectTrigger><SelectValue placeholder="Select province" /></SelectTrigger>
                    <SelectContent>
                      {PROVINCES.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Website">
                  <Input value={uni.website} onChange={(e) => setUni({ ...uni, website: e.target.value })}
                    disabled={!!uniId} placeholder="https://" />
                </Field>
              </div>
            </StepShell>
          )}

          {step === 1 && (
            <StepShell title="Create a campus" hint="Campuses group accommodations by location for a single institution.">
              <Field label="Campus name" required>
                <Input value={campus.name} onChange={(e) => setCampus({ ...campus, name: e.target.value })}
                  placeholder="e.g. Upper Campus" />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="City">
                  <Input value={campus.city} onChange={(e) => setCampus({ ...campus, city: e.target.value })} />
                </Field>
                <Field label="Province">
                  <Select value={campus.province} onValueChange={(v) => setCampus({ ...campus, province: v })}>
                    <SelectTrigger><SelectValue placeholder="Select province" /></SelectTrigger>
                    <SelectContent>
                      {PROVINCES.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </Field>
              </div>
            </StepShell>
          )}

          {step === 2 && (
            <StepShell title="Accreditation checklist" hint="These certificates are mandatory for every university. Add your institution's own items below.">
              <div className="space-y-2">
                {STANDARD_CERTIFICATES.map((r) => (
                  <div key={r.code} className="flex items-start gap-3 rounded-md border border-border p-3">
                    <Lock className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{r.title}</span>
                        <Badge variant="destructive" className="text-[10px]">Mandatory</Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">Building Compliance · {r.group}</p>
                    </div>
                  </div>
                ))}
              </div>

              {custom.length > 0 && (
                <div className="rounded-md border border-dashed border-border p-3">
                  <p className="mb-2 text-xs font-medium text-muted-foreground">Custom items</p>
                  <ul className="space-y-1 text-sm">
                    {custom.map((c) => (
                      <li key={c.code} className="flex items-center justify-between">
                        <span>{c.title} <Badge variant="outline" className="ml-2 text-[10px]">{c.code}</Badge></span>
                        <Button variant="ghost" size="sm"
                          onClick={() => setCustom(custom.filter((x) => x.code !== c.code))}>Remove</Button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="rounded-md border border-border p-3">
                <p className="mb-3 text-xs font-medium text-muted-foreground">Add an item for this institution only</p>
                <div className="grid gap-2 sm:grid-cols-[110px_1fr_140px_auto]">
                  <Input placeholder="Code" value={newReq.code}
                    onChange={(e) => setNewReq({ ...newReq, code: e.target.value.toUpperCase() })} />
                  <Input placeholder="Title" value={newReq.title}
                    onChange={(e) => setNewReq({ ...newReq, title: e.target.value })} />
                  <Input placeholder="Category" value={newReq.category}
                    onChange={(e) => setNewReq({ ...newReq, category: e.target.value })} />
                  <Button type="button" variant="secondary"
                    onClick={() => {
                      if (!newReq.code || !newReq.title) return toast.error("Code and title required");
                      if (custom.some((c) => c.code === newReq.code))
                        return toast.error("Code already used");
                      setCustom([...custom, newReq]);
                      setNewReq({ code: "", title: "", category: "Compliance" });
                    }}>Add</Button>
                </div>
              </div>
            </StepShell>
          )}

          {step === 3 && (
            <StepShell title="Add your first accommodation" hint="Link a residence to the campus you just created.">
              <Field label="Accommodation name" required>
                <Input value={acc.name} onChange={(e) => setAcc({ ...acc, name: e.target.value })}
                  placeholder="e.g. Grow-Link Residence Rondebosch" />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Total rooms">
                  <Input type="number" value={acc.total_rooms}
                    onChange={(e) => setAcc({ ...acc, total_rooms: e.target.value })} />
                </Field>
                <Field label="NSFAS registration #">
                  <Input value={acc.nsfas_reg_number}
                    onChange={(e) => setAcc({ ...acc, nsfas_reg_number: e.target.value })} />
                </Field>
              </div>
              <Field label="Address">
                <Textarea rows={2} value={acc.address}
                  onChange={(e) => setAcc({ ...acc, address: e.target.value })} />
              </Field>
            </StepShell>
          )}

          {step === 4 && (
            <StepShell title="Assign a user role" hint="Grant an existing user access. They must have already signed up.">
              <Field label="User email" required>
                <Input type="email" value={roleEmail}
                  onChange={(e) => setRoleEmail(e.target.value)} placeholder="teammate@example.com" />
              </Field>
              <Field label="Role">
                <Select value={role} onValueChange={(v) => setRole(v as Role)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="super_admin">Super admin</SelectItem>
                    <SelectItem value="campus_admin">Campus admin</SelectItem>
                    <SelectItem value="finance_officer">Finance officer</SelectItem>
                    <SelectItem value="manager">Manager</SelectItem>
                    <SelectItem value="funder">Funder</SelectItem>
                    <SelectItem value="student">Student</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <p className="text-xs text-muted-foreground">
                Skip this if you're the only user right now — you already have super admin access.
              </p>
            </StepShell>
          )}

          {step === 5 && (
            <div className="py-8 text-center">
              <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-primary/10 text-primary">
                <Sparkles className="h-7 w-7" />
              </span>
              <h2 className="mt-4 font-serif text-2xl font-semibold">You're all set</h2>
              <p className="mt-2 text-sm text-muted-foreground">
                Your first institution, campus, checklist, accommodation and role are in place.
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-2">
                <Button onClick={() => nav({ to: "/admin/dashboard" })}>Go to dashboard</Button>
                <Button variant="outline" onClick={() => nav({ to: "/admin/accreditation" })}>Start an accreditation</Button>
              </div>
            </div>
          )}

          {/* Nav */}
          {step < 5 && (
            <div className="mt-8 flex items-center justify-between border-t border-border pt-4">
              <Button variant="ghost" onClick={() => setStep(Math.max(0, step - 1))} disabled={step === 0}>
                <ArrowLeft className="mr-2 h-4 w-4" /> Back
              </Button>
              <div className="flex gap-2">
                {step > 0 && step < 5 && (
                  <Button variant="outline" onClick={() => setStep(step + 1)}>Skip</Button>
                )}
                <PrimaryAction
                  step={step}
                  onRun={() => {
                    if (step === 0) {
                      if (uniId) return setStep(1);
                      saveUni.mutate();
                    } else if (step === 1) saveCampus.mutate();
                    else if (step === 2) saveChecklist.mutate();
                    else if (step === 3) saveAcc.mutate();
                    else if (step === 4) saveRole.mutate();
                  }}
                  loading={saveUni.isPending || saveCampus.isPending || saveChecklist.isPending || saveAcc.isPending || saveRole.isPending}
                />
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function Field({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-sm">
        {label} {required && <span className="text-destructive">*</span>}
      </Label>
      {children}
    </div>
  );
}

function StepShell({ title, hint, children }: { title: string; hint: string; children: React.ReactNode }) {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="font-serif text-xl font-semibold">{title}</h2>
        <p className="text-sm text-muted-foreground">{hint}</p>
      </div>
      {children}
    </div>
  );
}

function PrimaryAction({ step, onRun, loading }: { step: number; onRun: () => void; loading: boolean }) {
  const label = step === 4 ? "Grant role & finish" : "Save & continue";
  return (
    <Button onClick={onRun} disabled={loading}>
      {loading ? "Saving…" : label} <ArrowRight className="ml-2 h-4 w-4" />
    </Button>
  );
}
