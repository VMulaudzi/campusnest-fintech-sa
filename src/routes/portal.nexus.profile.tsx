import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  ASSISTANCE_CATEGORIES,
  CAREER_FIELDS,
  CAREER_FIELD_GROUPS,
  MAX_DISCIPLINE_CHOICES,
  MIN_DISCIPLINE_CHOICES,
  choiceOrdinal,
  cleanAssistanceChoices,
  validateAssistanceChoices,
  validateDisciplineChoices,
} from "@/lib/nexus-fields";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { parseMyCv } from "@/lib/cv.functions";

export const Route = createFileRoute("/portal/nexus/profile")({
  head: () => ({
    meta: [{ title: "My profile — Grow-Link Nexus" }, { name: "robots", content: "noindex" }],
  }),
  component: Page,
});

function Page() {
  const qc = useQueryClient();
  const nav = useNavigate();
  const [uploading, setUploading] = useState(false);
  const { data: profile } = useQuery({
    queryKey: ["nexus-profile-edit"],
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return null;
      const { data } = await supabase
        .from("student_profiles")
        .select("*")
        .eq("user_id", u.user.id)
        .maybeSingle();
      return data;
    },
  });

  const [form, setForm] = useState({
    full_name: "",
    qualification: "",
    field_of_study: "",
    year_of_study: "",
    expected_graduation_year: "",
    province: "",
    skills: "",
    career_interests: "",
    discipline_choices: ["", "", ""] as string[],
    assistance_types: [] as string[],
    linkedin_url: "",
    cv_url: "",
    bio: "",
    phone: "",
    sms_opt_in: false,
    whatsapp_opt_in: false,
  });

  useEffect(() => {
    if (!profile) return;
    setForm({
      full_name: profile.full_name ?? "",
      qualification: profile.qualification ?? "",
      field_of_study: profile.field_of_study ?? "",
      year_of_study: profile.year_of_study?.toString() ?? "",
      expected_graduation_year: profile.expected_graduation_year?.toString() ?? "",
      province: profile.province ?? "",
      skills: (profile.skills ?? []).join(", "),
      career_interests: (profile.career_interests ?? []).join(", "),
      discipline_choices: padChoices(profile.discipline_choices ?? []),
      assistance_types: cleanAssistanceChoices(profile.assistance_types ?? []),
      linkedin_url: profile.linkedin_url ?? "",
      cv_url: profile.cv_url ?? "",
      bio: profile.bio ?? "",
      phone: profile.phone ?? "",
      sms_opt_in: !!profile.sms_opt_in,
      whatsapp_opt_in: !!profile.whatsapp_opt_in,
    });
  }, [profile]);

  const save = useMutation({
    mutationFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) throw new Error("Not signed in");
      const helpError = validateAssistanceChoices(form.assistance_types);
      if (helpError) throw new Error(helpError);
      const choiceError = validateDisciplineChoices(form.discipline_choices);
      if (choiceError) throw new Error(choiceError);
      const payload = {
        user_id: u.user.id,
        full_name: form.full_name || null,
        qualification: form.qualification || null,
        field_of_study: form.field_of_study || null,
        year_of_study: form.year_of_study ? Number(form.year_of_study) : null,
        expected_graduation_year: form.expected_graduation_year
          ? Number(form.expected_graduation_year)
          : null,
        province: form.province || null,
        skills: form.skills
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        career_interests: form.career_interests
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        discipline_choices: form.discipline_choices.map((c) => c.trim()).filter(Boolean),
        assistance_types: cleanAssistanceChoices(form.assistance_types),
        linkedin_url: form.linkedin_url || null,
        cv_url: form.cv_url || null,
        bio: form.bio || null,
        phone: form.phone || null,
        sms_opt_in: form.sms_opt_in,
        whatsapp_opt_in: form.whatsapp_opt_in,
      };

      const { error } = await supabase
        .from("student_profiles")
        .upsert(payload, { onConflict: "user_id" });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Profile saved");
      qc.invalidateQueries({ queryKey: ["nexus-profile-edit"] });
      qc.invalidateQueries({ queryKey: ["my-nexus-profile"] });
      nav({ to: "/portal/nexus" });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="max-w-2xl">
      <h1 className="font-serif text-xl font-semibold tracking-tight break-words sm:text-2xl md:text-3xl mb-4">
        My student profile
      </h1>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Used to match you to opportunities</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3">
          <Field label="Full name">
            <Input
              value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })}
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Qualification (e.g. BEd, BSW, LLB, NCV Electrical, N6 Engineering)">
              <Input
                value={form.qualification}
                onChange={(e) => setForm({ ...form, qualification: e.target.value })}
              />
            </Field>
            <Field label="Field of study">
              <Input
                value={form.field_of_study}
                onChange={(e) => setForm({ ...form, field_of_study: e.target.value })}
              />
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Year of study">
              <Input
                type="number"
                value={form.year_of_study}
                onChange={(e) => setForm({ ...form, year_of_study: e.target.value })}
              />
            </Field>
            <Field label="Expected graduation year">
              <Input
                type="number"
                value={form.expected_graduation_year}
                onChange={(e) => setForm({ ...form, expected_graduation_year: e.target.value })}
              />
            </Field>
            <Field label="Province">
              <Input
                value={form.province}
                onChange={(e) => setForm({ ...form, province: e.target.value })}
              />
            </Field>
          </div>
          <AssistancePicker
            value={form.assistance_types}
            onChange={(assistance_types) => setForm({ ...form, assistance_types })}
          />
          <DisciplineChoices
            value={form.discipline_choices}
            onChange={(discipline_choices) => setForm({ ...form, discipline_choices })}
          />
          <Field label="Skills (comma-separated)">
            <Input
              value={form.skills}
              onChange={(e) => setForm({ ...form, skills: e.target.value })}
              placeholder="Excel, Python, SQL, Public speaking"
            />
          </Field>
          <Field label="Career interests (comma-separated)">
            <Input
              value={form.career_interests}
              onChange={(e) => setForm({ ...form, career_interests: e.target.value })}
              placeholder="Foundation Phase teaching, Child protection, Electrician, Auditing"
            />
          </Field>
          <CareerFieldPicker
            value={form.career_interests}
            onChange={(career_interests) => setForm({ ...form, career_interests })}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="LinkedIn URL">
              <Input
                value={form.linkedin_url}
                onChange={(e) => setForm({ ...form, linkedin_url: e.target.value })}
                placeholder="https://www.linkedin.com/in/your-name"
              />
              {!form.linkedin_url && (
                <Link
                  to="/portal/nexus/linkedin"
                  className="mt-1 inline-block text-xs font-medium text-violet underline"
                >
                  No LinkedIn yet? Build one step by step
                </Link>
              )}
            </Field>
            <Field label="CV URL (public link)">
              <Input
                value={form.cv_url}
                onChange={(e) => setForm({ ...form, cv_url: e.target.value })}
              />
            </Field>
          </div>
          <Field label="Short bio">
            <Textarea
              value={form.bio}
              onChange={(e) => setForm({ ...form, bio: e.target.value })}
              rows={3}
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Mobile number (for SMS / WhatsApp alerts)">
              <Input
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="082 123 4567"
              />
            </Field>
            <div className="flex items-end gap-4 pb-1">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={form.sms_opt_in}
                  onChange={(e) => setForm({ ...form, sms_opt_in: e.target.checked })}
                />
                SMS alerts
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={form.whatsapp_opt_in}
                  onChange={(e) => setForm({ ...form, whatsapp_opt_in: e.target.checked })}
                />
                WhatsApp alerts
              </label>
            </div>
          </div>
          <div className="flex gap-2 justify-end">
            <Button variant="outline" onClick={() => nav({ to: "/portal/nexus" })}>
              Cancel
            </Button>
            <Button onClick={() => save.mutate()} disabled={save.isPending}>
              {save.isPending ? "Saving…" : "Save profile"}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card className="mt-4">
        <CardHeader>
          <CardTitle className="text-base">Upload your CV (PDF)</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            We read the text of your CV and automatically fill in any profile details you haven't
            captured yet. Your CV is stored privately — only you and Grow-Link admins can open it.
          </p>
          <Input
            type="file"
            accept="application/pdf"
            disabled={uploading}
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              if (file.type !== "application/pdf") return toast.error("Please upload a PDF file");
              if (file.size > 8 * 1024 * 1024) return toast.error("PDF must be under 8 MB");
              setUploading(true);
              try {
                const { data: u } = await supabase.auth.getUser();
                if (!u.user) throw new Error("Not signed in");
                const path = `${u.user.id}/cv.pdf`;
                const { error: upErr } = await supabase.storage
                  .from("student-cvs")
                  .upload(path, file, { upsert: true, contentType: "application/pdf" });
                if (upErr) throw new Error(`Upload failed: ${upErr.message}`);

                // Save the CV location straight away so the upload is never lost,
                // even if the automatic reading step fails afterwards.
                const { error: saveErr } = await supabase
                  .from("student_profiles")
                  .upsert({ user_id: u.user.id, cv_url: path }, { onConflict: "user_id" });
                if (saveErr)
                  throw new Error(`Could not save your CV to your profile: ${saveErr.message}`);
                setForm((f) => ({ ...f, cv_url: path }));
                toast.success("CV uploaded.");

                // Parsing is a bonus — a failure here is a warning, not an upload error.
                try {
                  const result = await parseMyCv({ data: { path } });
                  toast.success(
                    `CV read (${result.characters.toLocaleString()} characters). Profile updated.`,
                  );
                } catch (parseErr) {
                  const msg = parseErr instanceof Error ? parseErr.message : String(parseErr);
                  toast.warning(`CV saved, but we couldn't read it automatically: ${msg}`, {
                    duration: 10000,
                  });
                }
                qc.invalidateQueries({ queryKey: ["nexus-profile-edit"] });
                qc.invalidateQueries({ queryKey: ["my-nexus-profile"] });
              } catch (err) {
                toast.error(err instanceof Error ? err.message : "CV upload failed");
              } finally {
                setUploading(false);
                e.target.value = "";
              }
            }}
          />
          {uploading && (
            <p className="text-sm text-muted-foreground">Uploading and reading your CV…</p>
          )}
          {profile?.cv_parsed_at && (
            <p className="text-xs text-muted-foreground">
              Last parsed {new Date(profile.cv_parsed_at).toLocaleString()}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function CareerFieldPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (next: string) => void;
}) {
  const current = value
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const has = (label: string) => current.some((c) => c.toLowerCase() === label.toLowerCase());
  const toggle = (label: string) => {
    const next = has(label)
      ? current.filter((c) => c.toLowerCase() !== label.toLowerCase())
      : [...current, label];
    onChange(next.join(", "));
  };
  return (
    <div className="rounded-lg border border-border/70 p-3">
      <p className="text-xs font-medium">Other fields you're also open to</p>
      <p className="mb-2 text-xs text-muted-foreground">
        Optional — tap any extra fields that interest you beyond your ranked choices.
      </p>
      <div className="space-y-2">
        {CAREER_FIELD_GROUPS.map((g) => (
          <div key={g}>
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {g}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {CAREER_FIELDS.filter((f) => f.group === g).map((f) => (
                <Button
                  key={f.id}
                  type="button"
                  size="sm"
                  variant={has(f.label) ? "default" : "outline"}
                  aria-pressed={has(f.label)}
                  className="h-7 px-2 text-xs"
                  onClick={() => toggle(f.label)}
                >
                  {f.label}
                </Button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function AssistancePicker({
  value,
  onChange,
}: {
  value: string[];
  onChange: (next: string[]) => void;
}) {
  const toggle = (id: string) =>
    onChange(
      cleanAssistanceChoices(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]),
    );
  return (
    <fieldset className="rounded-lg border border-primary/30 bg-primary/5 p-3">
      <legend className="px-1 text-sm font-medium">What do you want help with? *</legend>
      <p className="mb-3 text-xs text-muted-foreground">
        Tick as many as you like. You'll get a separate list of matches for each one.
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        {ASSISTANCE_CATEGORIES.map((c) => {
          const on = value.includes(c.id);
          return (
            <label
              key={c.id}
              className={`flex cursor-pointer items-start gap-2 rounded-md border p-2 text-sm ${on ? "border-primary bg-background" : "border-border/70"}`}
            >
              <input
                type="checkbox"
                className="mt-0.5"
                checked={on}
                onChange={() => toggle(c.id)}
              />
              <span className="min-w-0">
                <span className="block font-medium">{c.label}</span>
                <span className="block text-xs text-muted-foreground">{c.description}</span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function padChoices(choices: string[]): string[] {
  const next = choices.slice(0, MAX_DISCIPLINE_CHOICES);
  while (next.length < MIN_DISCIPLINE_CHOICES) next.push("");
  return next;
}

function DisciplineChoices({
  value,
  onChange,
}: {
  value: string[];
  onChange: (next: string[]) => void;
}) {
  const set = (i: number, id: string) => onChange(value.map((v, j) => (j === i ? id : v)));
  const remove = (i: number) => onChange(padChoices(value.filter((_, j) => j !== i)));
  return (
    <div className="rounded-lg border border-primary/30 bg-primary/5 p-3">
      <p className="text-sm font-medium">Your disciplines, in order of preference</p>
      <p className="mb-3 text-xs text-muted-foreground">
        Pick at least {MIN_DISCIPLINE_CHOICES} different disciplines. Your 1st choice gets the most
        weight when we match you to opportunities.
      </p>
      <div className="grid gap-2">
        {value.map((choice, i) => {
          const takenElsewhere = new Set(value.filter((v, j) => j !== i && v));
          return (
            <div key={i} className="flex items-center gap-2">
              <Label htmlFor={`discipline-${i}`} className="w-24 shrink-0 text-xs font-semibold">
                {choiceOrdinal(i)}
                {i < MIN_DISCIPLINE_CHOICES ? " *" : ""}
              </Label>
              <select
                id={`discipline-${i}`}
                value={choice}
                onChange={(e) => set(i, e.target.value)}
                className="h-9 min-w-0 flex-1 rounded-md border border-input bg-background px-2 text-sm"
              >
                <option value="">Choose a discipline…</option>
                {CAREER_FIELD_GROUPS.map((g) => (
                  <optgroup key={g} label={g}>
                    {CAREER_FIELDS.filter((f) => f.group === g).map((f) => (
                      <option key={f.id} value={f.id} disabled={takenElsewhere.has(f.id)}>
                        {f.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
              {i >= MIN_DISCIPLINE_CHOICES && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-8 px-2 text-xs"
                  onClick={() => remove(i)}
                >
                  Remove
                </Button>
              )}
            </div>
          );
        })}
      </div>
      {value.length < MAX_DISCIPLINE_CHOICES && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="mt-2 h-8 text-xs"
          onClick={() => onChange([...value, ""])}
        >
          Add a {choiceOrdinal(value.length)}
        </Button>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <Label className="text-xs">{label}</Label>
      {children}
    </div>
  );
}
