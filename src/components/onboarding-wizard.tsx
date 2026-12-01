import { useNavigate } from "@tanstack/react-router";
import { useState, useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { SiteLayout } from "@/components/site-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { InstitutionSelect } from "@/components/institution-picker";
import { resolvePostAuthPath } from "@/lib/rbac";

import { consumeApplyReturn } from "@/lib/apply-return";
import { toast } from "sonner";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Compass,
  Home,
  Wallet,
  Loader2,
  Check,
  RotateCcw,
} from "lucide-react";
import { z } from "zod";

/** What the account holder wants to do first — drives the starting dashboard. */
type Goal = "housing" | "opportunities" | "funding" | "manage";

const GOALS: Record<
  Goal,
  { title: string; blurb: string; icon: React.ComponentType<{ className?: string }>; lands: string }
> = {
  housing: {
    title: "Find or manage my accommodation",
    blurb: "Apply for a residence, track your lease, invoices and maintenance.",
    icon: Home,
    lands: "Student Living portal",
  },
  opportunities: {
    title: "Explore bursaries, internships and jobs",
    blurb: "Matched opportunities, gap funding and the career coach.",
    icon: Compass,
    lands: "Grow-Link Nexus",
  },
  funding: {
    title: "Fund students and track disbursements",
    blurb: "Bursary spend, approvals and reporting with a full audit trail.",
    icon: Wallet,
    lands: "Grow-Link Pay dashboard",
  },
  manage: {
    title: "Manage residences or institution operations",
    blurb: "Accreditation, rooms, allocations, applications and maintenance.",
    icon: Building2,
    lands: "Admin console",
  },
};

/** Who the account holder is — decided at sign-up, drives which fields the wizard asks for. */
type Persona = "student" | "graduate" | "university" | "funder" | "provider";

type FieldMode = "required" | "optional" | "hidden";

const PERSONAS: Record<
  Persona,
  {
    label: string;
    goals: Goal[];
    stepLabel: string;
    title: string;
    description: string;
    institution: FieldMode;
    campus: FieldMode;
    study: FieldMode;
    yearLabel: string;
    org: FieldMode;
    orgLabel: string;
  }
> = {
  student: {
    label: "Registered student",
    goals: ["housing", "opportunities"],
    stepLabel: "Institution",
    title: "Where are you studying?",
    description: "We use this to show residences, funding and opportunities near your campus.",
    institution: "required",
    campus: "optional",
    study: "optional",
    yearLabel: "Year of study",
    org: "hidden",
    orgLabel: "",
  },
  graduate: {
    label: "Graduate / job seeker",
    goals: ["opportunities"],
    stepLabel: "Your studies",
    title: "What did you study?",
    description: "This is what we match against bursaries, internships and graduate roles.",
    institution: "optional",
    campus: "hidden",
    study: "required",
    yearLabel: "Year completed",
    org: "hidden",
    orgLabel: "",
  },
  university: {
    label: "University / institution staff",
    goals: ["manage"],
    stepLabel: "Institution",
    title: "Which institution do you represent?",
    description: "Your institution scopes the students, residences and applications you can see.",
    institution: "required",
    campus: "optional",
    study: "hidden",
    yearLabel: "",
    org: "optional",
    orgLabel: "Department / office",
  },
  funder: {
    label: "Bursary funder",
    goals: ["funding"],
    stepLabel: "Funder details",
    title: "Tell us about your funding organisation",
    description: "This appears on disbursement approvals, statements and student notifications.",
    institution: "optional",
    campus: "hidden",
    study: "hidden",
    yearLabel: "",
    org: "required",
    orgLabel: "Funder / organisation name",
  },
  provider: {
    label: "Accommodation provider",
    goals: ["manage"],
    stepLabel: "Provider details",
    title: "Tell us about your accommodation business",
    description: "Used on accreditation, invoices and maintenance communications.",
    institution: "optional",
    campus: "hidden",
    study: "hidden",
    yearLabel: "",
    org: "required",
    orgLabel: "Trading / company name",
  },
};

type Draft = {
  draft?: boolean;
  /** Which persona's wizard this answer set belongs to. */
  persona?: Persona;
  /** Stable step identifier — survives personas having different step counts. */
  step_key?: "goal" | "details" | "contact";
  step?: number;
  updated_at?: string;
  goal?: Goal | null;
  university_id?: string | null;
  campus_id?: string | null;
  field_of_study?: string | null;
  year_of_study?: number | string | null;
  organization_name?: string | null;
  thrive_opt_in?: boolean | null;
  thrive_notes?: string | null;
  phone?: string | null;
  notify?: { email?: boolean; whatsapp?: boolean; sms?: boolean };
};

/** Stored shape: one draft per persona, so switching roles never loses progress. */
type DraftStore = Draft & { by_persona?: Partial<Record<Persona, Draft>> };

const localDraftKey = (uid: string, persona: Persona) => `growlink:onboarding:${uid}:${persona}`;

export type StepKey = "goal" | "details" | "contact";

export const STEP_KEYS: StepKey[] = ["goal", "details", "contact"];

export const isStepKey = (v: string): v is StepKey => (STEP_KEYS as string[]).includes(v);

/** Personas with a single possible goal skip the goal step, so lengths differ per role. */
function personaStepKeys(persona: Persona): StepKey[] {
  return PERSONAS[persona].goals.length > 1
    ? ["goal", "details", "contact"]
    : ["details", "contact"];
}

function readLocalDraft(uid: string, persona: Persona): Draft | null {
  try {
    const raw = localStorage.getItem(localDraftKey(uid, persona));
    return raw ? (JSON.parse(raw) as Draft) : null;
  } catch {
    return null;
  }
}

/**
 * The onboarding wizard.
 * `initialStepKey` comes from the /onboarding/$step deep link and wins over the
 * resumed draft step, so a shared link always opens the requested screen.
 */
export function OnboardingWizard({ initialStepKey }: { initialStepKey?: StepKey } = {}) {
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  /** Only surface validation errors once the user has tried to move on. */
  const [attempted, setAttempted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [resumed, setResumed] = useState(false);
  const hydrated = useRef(false);
  /** Full stored draft set, so saving one persona never clobbers another's progress. */
  const draftStoreRef = useRef<DraftStore | null>(null);

  const [persona, setPersona] = useState<Persona>("student");
  const [goal, setGoal] = useState<Goal | null>(null);

  const [universityId, setUniversityId] = useState("");
  const [campusId, setCampusId] = useState("");
  const [fieldOfStudy, setFieldOfStudy] = useState("");
  const [yearOfStudy, setYearOfStudy] = useState("");
  const [organizationName, setOrganizationName] = useState("");
  // Funder enrolment: opt in to the Grow-Link Thrive student success programme.
  const [thriveOptIn, setThriveOptIn] = useState(false);
  const [thriveNotes, setThriveNotes] = useState("");
  const [phone, setPhone] = useState("");
  const [emailOptIn, setEmailOptIn] = useState(true);
  const [whatsappOptIn, setWhatsappOptIn] = useState(false);
  const [smsOptIn, setSmsOptIn] = useState(false);

  const me = useQuery({
    queryKey: ["onboarding-me"],
    queryFn: async () => {
      const { data: userRes } = await supabase.auth.getUser();
      const uid = userRes.user?.id;
      if (!uid) return null;
      const [profile, sp] = await Promise.all([
        supabase
          .from("profiles")
          .select("full_name, organization_name, role_requested, phone, onboarding_prefs")
          .eq("id", uid)
          .maybeSingle(),
        supabase
          .from("student_profiles")
          .select("student_type, university_id, campus_id")
          .eq("user_id", uid)
          .maybeSingle(),
      ]);
      const p = profile.data;
      // Pre-fill from whatever sign-up already captured.
      if (p?.organization_name) setOrganizationName(p.organization_name);
      if (p?.phone) setPhone(p.phone);
      if (sp.data?.university_id) setUniversityId(sp.data.university_id);
      if (sp.data?.campus_id) setCampusId(sp.data.campus_id);
      const requested = p?.role_requested ?? "";
      const resolvedPersona: Persona =
        requested === "funder"
          ? "funder"
          : requested === "university"
            ? "university"
            : requested === "provider" || requested === "accommodation_provider"
              ? "provider"
              : requested === "graduate" || sp.data?.student_type === "public"
                ? "graduate"
                : "student";
      setPersona(resolvedPersona);
      setGoal((g) => g ?? PERSONAS[resolvedPersona].goals[0]);

      // Resume an unfinished wizard for THIS persona: restore every answer and the step reached.
      const store = (p?.onboarding_prefs ?? null) as DraftStore | null;
      const remote =
        store?.by_persona?.[resolvedPersona] ??
        // Legacy flat draft (written before per-persona storage) belongs to the resolved persona.
        (store?.draft && !store?.by_persona ? store : null);
      const local = readLocalDraft(uid, resolvedPersona);
      // Whichever copy is newer wins — localStorage survives a refresh before the debounced sync lands.
      const saved =
        local && remote
          ? (local.updated_at ?? "") > (remote.updated_at ?? "")
            ? local
            : remote
          : (local ?? remote);
      if (store) draftStoreRef.current = store;
      if (saved?.draft) {
        if (saved.goal) setGoal(saved.goal);
        if (saved.university_id) setUniversityId(saved.university_id);
        if (saved.campus_id) setCampusId(saved.campus_id);
        if (saved.field_of_study) setFieldOfStudy(saved.field_of_study);
        if (saved.year_of_study != null) setYearOfStudy(String(saved.year_of_study));
        if (saved.organization_name) setOrganizationName(saved.organization_name);
        if (saved.thrive_opt_in != null) setThriveOptIn(saved.thrive_opt_in === true);
        if (saved.thrive_notes) setThriveNotes(saved.thrive_notes);
        if (saved.phone) setPhone(saved.phone);
        if (saved.notify) {
          setEmailOptIn(saved.notify.email !== false);
          setWhatsappOptIn(saved.notify.whatsapp === true);
          setSmsOptIn(saved.notify.sms === true);
        }
        // Prefer the stable step key so a persona change never lands on the wrong screen.
        const keys = personaStepKeys(resolvedPersona);
        const byKey = saved.step_key ? keys.indexOf(saved.step_key) : -1;
        const resolvedStep = byKey >= 0 ? byKey : typeof saved.step === "number" ? saved.step : 0;
        setStep(Math.min(keys.length - 1, Math.max(0, resolvedStep)));
        setResumed(true);
      }
      // A deep link (/onboarding/details) always wins over the resumed step.
      if (initialStepKey) {
        const keys = personaStepKeys(resolvedPersona);
        const idx = keys.indexOf(initialStepKey);
        if (idx >= 0) {
          setStep(idx);
          setResumed(false);
        }
      }
      hydrated.current = true;
      return { uid, profile: p, studentProfile: sp.data };
    },
  });

  const unis = useQuery({
    queryKey: ["onboarding-universities"],
    queryFn: async () =>
      (await supabase.from("universities").select("id, name").order("name")).data ?? [],
  });
  const campuses = useQuery({
    queryKey: ["onboarding-campuses", universityId],
    enabled: !!universityId,
    queryFn: async () =>
      (
        await supabase
          .from("campuses")
          .select("id, name")
          .eq("university_id", universityId)
          .order("name")
      ).data ?? [],
  });

  const cfg = PERSONAS[persona];
  const isStudentGoal = persona === "student" || persona === "graduate";
  // Personas with a single possible goal skip the goal step entirely (it is pre-selected),
  // so the wizard length differs per role.
  const stepKeys = personaStepKeys(persona);
  const stepLabels: Record<(typeof stepKeys)[number], string> = {
    goal: "Your goal",
    details: cfg.stepLabel,
    contact: "Staying in touch",
  };
  const steps = stepKeys.map((k) => stepLabels[k]);
  const stepIndex = (key: (typeof stepKeys)[number]) => Math.max(0, stepKeys.indexOf(key));
  const currentStep = stepKeys[Math.min(step, stepKeys.length - 1)];
  const lastStep = stepKeys.length - 1;

  // Keep the URL on the step being shown, so every screen is deep-linkable and
  // an out-of-range key for this role falls back to the nearest valid step.
  useEffect(() => {
    if (!hydrated.current) return;
    if (currentStep === initialStepKey) return;
    void navigate({ to: "/onboarding/$step", params: { step: currentStep }, replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentStep, me.data?.uid]);

  const buildDraft = (nextStep: number): Draft => ({
    draft: true,
    persona,
    step: nextStep,
    step_key: personaStepKeys(persona)[Math.min(nextStep, personaStepKeys(persona).length - 1)],
    updated_at: new Date().toISOString(),
    goal,
    university_id: universityId || null,
    campus_id: campusId || null,
    field_of_study: fieldOfStudy || null,
    year_of_study: yearOfStudy ? Number(yearOfStudy) : null,
    organization_name: organizationName || null,
    thrive_opt_in: thriveOptIn,
    thrive_notes: thriveNotes || null,
    phone: phone || null,
    notify: { email: emailOptIn, whatsapp: whatsappOptIn, sms: smsOptIn },
  });

  /** Persist the in-progress answers (per persona) so the wizard can be resumed later. */
  const saveDraft = async (nextStep: number) => {
    const uid = me.data?.uid;
    if (!uid) return;
    const draft = buildDraft(nextStep);
    try {
      localStorage.setItem(localDraftKey(uid, persona), JSON.stringify(draft));
    } catch {
      /* storage may be unavailable — the remote copy still persists progress */
    }
    const store: DraftStore = {
      ...draft,
      by_persona: { ...(draftStoreRef.current?.by_persona ?? {}), [persona]: draft },
    };
    draftStoreRef.current = store;
    await supabase.from("profiles").update({ onboarding_prefs: store }).eq("id", uid);
  };

  // Autosave: any answer change is persisted shortly after typing stops, so a refresh
  // or logout mid-step resumes exactly where the user was.
  useEffect(() => {
    if (!hydrated.current || !me.data?.uid) return;
    const t = setTimeout(() => void saveDraft(step), 700);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    me.data?.uid,
    step,
    persona,
    goal,
    universityId,
    campusId,
    fieldOfStudy,
    yearOfStudy,
    organizationName,
    thriveOptIn,
    thriveNotes,
    phone,
    emailOptIn,
    whatsappOptIn,
    smsOptIn,
  ]);

  const goToStep = (next: number) => {
    setStep(next);
    setResumed(false);
    void saveDraft(next);
  };

  const finishLater = async () => {
    setSavingDraft(true);
    try {
      await saveDraft(step);
      toast.success("Progress saved — you can pick up right where you left off.");
      navigate({ to: "/" });
    } catch {
      toast.error("Could not save your progress.");
    } finally {
      setSavingDraft(false);
    }
  };

  const finish = async () => {
    const uid = me.data?.uid;
    if (!uid || !goal) return;
    if (goal === "housing" && !universityId) {
      setStep(stepIndex("details"));
      return toast.error("Please choose the institution you're registered at.");
    }
    setSaving(true);
    try {
      const prefs = {
        goal,
        university_id: universityId || null,
        campus_id: campusId || null,
        field_of_study: fieldOfStudy || null,
        year_of_study: yearOfStudy ? Number(yearOfStudy) : null,
        notify: { email: emailOptIn, whatsapp: whatsappOptIn, sms: smsOptIn },
      };

      const { error: pErr } = await supabase
        .from("profiles")
        .update({
          onboarded_at: new Date().toISOString(),
          onboarding_prefs: prefs,
          organization_name: organizationName || null,
          phone: phone || null,
        })
        .eq("id", uid);
      if (pErr) throw pErr;

      if (isStudentGoal) {
        const { error: sErr } = await supabase.from("student_profiles").upsert(
          {
            user_id: uid,
            full_name: me.data?.profile?.full_name ?? null,
            student_type: goal === "housing" ? "resident" : "public",
            university_id: universityId || null,
            campus_id: campusId || null,
            field_of_study: fieldOfStudy || null,
            year_of_study: yearOfStudy ? Number(yearOfStudy) : null,
            phone: phone || null,
            whatsapp_opt_in: whatsappOptIn,
            sms_opt_in: smsOptIn,
          },
          { onConflict: "user_id" },
        );
        if (sErr) throw sErr;
      }

      if (persona === "funder" && organizationName.trim()) {
        // Record the funding organisation and whether they adopt Grow-Link Thrive.
        const { data: existing } = await supabase
          .from("funders")
          .select("id")
          .eq("owner_user_id", uid)
          .maybeSingle();
        const payload = {
          name: organizationName.trim(),
          owner_user_id: uid,
          thrive_opt_in: thriveOptIn,
          thrive_notes: thriveOptIn ? thriveNotes || null : null,
        };
        const { error: fErr } = existing
          ? await supabase.from("funders").update(payload).eq("id", existing.id)
          : await supabase.from("funders").insert(payload);
        // A funder role may still be pending approval — don't block onboarding on it.
        if (fErr) console.warn("Could not save funder organisation", fErr.message);
      }

      // If they were interrupted on the way to the application form, take them back to it.
      const applyReturn = consumeApplyReturn();
      if (applyReturn) {
        toast.success("You're all set — back to your application.");
        return navigate({ to: applyReturn });
      }

      toast.success(`You're all set — opening your ${GOALS[goal].lands}.`);
      if (goal === "housing") return navigate({ to: "/portal/housing" });
      if (goal === "opportunities") return navigate({ to: "/portal/nexus" });
      navigate({ to: await resolvePostAuthPath() });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save your preferences.");
    } finally {
      setSaving(false);
    }
  };

  // A step counts as complete once the data it collects has actually been captured,
  // so revisiting an earlier step still shows the later ones as done.
  const isStepComplete = (key: StepKey) => {
    if (key === "goal") return !!goal;
    if (key === "details") return isStudentGoal ? !!universityId : !!organizationName.trim();
    return !!phone.trim() || emailOptIn || whatsappOptIn || smsOptIn;
  };
  const completedCount = stepKeys.filter(isStepComplete).length;
  const progressPct = Math.round((completedCount / steps.length) * 100);

  // Strict, role-aware validation: each step is validated against a schema built
  // from this persona's field modes, so Continue never advances on bad input.
  const yearMin = persona === "graduate" ? 1990 : 1;
  const yearMax = persona === "graduate" ? 2100 : 8;
  const stepSchema = (key: StepKey) => {
    if (key === "goal") {
      return z.object({ goal: z.string().min(1, "Choose what you'd like to do first.") });
    }
    if (key === "details") {
      const org =
        cfg.org === "required"
          ? z
              .string()
              .trim()
              .min(2, `${cfg.orgLabel} must be at least 2 characters.`)
              .max(120, `${cfg.orgLabel} must be under 120 characters.`)
          : z
              .string()
              .trim()
              .max(120, `${cfg.orgLabel || "Organisation"} must be under 120 characters.`);
      const institution =
        cfg.institution === "required" ? z.string().min(1, "Select your institution.") : z.string();
      const campus =
        cfg.campus === "required" ? z.string().min(1, "Select your campus.") : z.string();
      const field =
        cfg.study === "required"
          ? z
              .string()
              .trim()
              .min(2, "Tell us what you studied.")
              .max(120, "Field of study must be under 120 characters.")
          : z.string().trim().max(120, "Field of study must be under 120 characters.");
      const year =
        cfg.study === "hidden"
          ? z.string()
          : z
              .string()
              .trim()
              .refine((v) => (cfg.study === "required" ? v.length > 0 : true), {
                message: `${cfg.yearLabel} is required.`,
              })
              .refine((v) => v === "" || /^\d+$/.test(v), {
                message: `${cfg.yearLabel} must be a number.`,
              })
              .refine((v) => v === "" || (Number(v) >= yearMin && Number(v) <= yearMax), {
                message: `${cfg.yearLabel} must be between ${yearMin} and ${yearMax}.`,
              });
      return z.object({
        organizationName: org,
        universityId: institution,
        campusId: campus,
        fieldOfStudy: field,
        yearOfStudy: year,
      });
    }
    return z
      .object({
        phone: z
          .string()
          .trim()
          .max(20, "Mobile number must be under 20 characters.")
          .refine((v) => v === "" || /^\+?[0-9][0-9 ()-]{6,19}$/.test(v), {
            message: "Enter a valid mobile number, e.g. +27 82 000 0000.",
          }),
        emailOptIn: z.boolean(),
        whatsappOptIn: z.boolean(),
        smsOptIn: z.boolean(),
      })
      .refine((v) => v.emailOptIn || v.whatsappOptIn || v.smsOptIn, {
        message: "Choose at least one way for us to reach you.",
        path: ["channels"],
      })
      .refine((v) => !(v.whatsappOptIn || v.smsOptIn) || v.phone.trim().length > 0, {
        message: "Add a mobile number to receive WhatsApp or SMS updates.",
        path: ["phone"],
      });
  };

  const values = {
    goal: goal ?? "",
    organizationName,
    universityId,
    campusId,
    fieldOfStudy,
    yearOfStudy,
    phone,
    emailOptIn,
    whatsappOptIn,
    smsOptIn,
  };
  const errorsFor = (key: StepKey): Record<string, string> => {
    const res = stepSchema(key).safeParse(values);
    if (res.success) return {};
    const out: Record<string, string> = {};
    for (const issue of res.error.issues) {
      const k = String(issue.path[0] ?? "form");
      if (!out[k]) out[k] = issue.message;
    }
    return out;
  };
  const stepErrors = errorsFor(currentStep);
  const stepValid = Object.keys(stepErrors).length === 0;
  const showError = (field: string) => (attempted ? stepErrors[field] : undefined);
  const fieldError = (field: string) =>
    showError(field) ? <p className="mt-1 text-xs text-destructive">{stepErrors[field]}</p> : null;

  const tryAdvance = () => {
    if (!stepValid) {
      setAttempted(true);
      return toast.error(Object.values(stepErrors)[0] ?? "Please complete this step.");
    }
    setAttempted(false);
    goToStep(step + 1);
  };

  /** Finish validates every step for this role, jumping back to the first invalid one. */
  const tryFinish = () => {
    for (const key of stepKeys) {
      const errs = errorsFor(key);
      if (Object.keys(errs).length) {
        setStep(stepIndex(key));
        setAttempted(true);
        return toast.error(Object.values(errs)[0]);
      }
    }
    setAttempted(false);
    void finish();
  };

  const universityName = (unis.data ?? []).find((u) => u.id === universityId)?.name ?? null;
  const campusName = (campuses.data ?? []).find((c) => c.id === campusId)?.name ?? null;
  const channels = [
    emailOptIn ? "Email" : null,
    whatsappOptIn ? "WhatsApp" : null,
    smsOptIn ? "SMS" : null,
  ].filter(Boolean) as string[];
  const summary: { label: string; value: string; step: number }[] = [
    ...(stepKeys.includes("goal")
      ? [
          {
            label: "Goal",
            value: goal ? GOALS[goal].title : "Not selected",
            step: stepIndex("goal"),
          },
        ]
      : []),
    { label: "Institution", value: universityName ?? "Not provided", step: stepIndex("details") },
    { label: "Campus", value: campusName ?? "Not provided", step: stepIndex("details") },
    { label: "Field of study", value: fieldOfStudy || "Not provided", step: stepIndex("details") },
    { label: "Year of study", value: yearOfStudy || "Not provided", step: stepIndex("details") },
    { label: "Mobile number", value: phone || "Not provided", step: stepIndex("contact") },
    {
      label: "Updates via",
      value: channels.length ? channels.join(", ") : "None selected",
      step: stepIndex("contact"),
    },
  ];

  if (me.isLoading) {
    return (
      <SiteLayout>
        <div className="flex justify-center py-24">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      </SiteLayout>
    );
  }

  return (
    <SiteLayout>
      <div className="mx-auto max-w-2xl px-4 py-14">
        <div className="mb-8 text-center">
          <h1 className="font-serif text-3xl font-semibold">Welcome to Grow-Link</h1>
          <p className="mt-2 text-muted-foreground">
            {steps.length} quick step{steps.length === 1 ? "" : "s"} and we'll open the right
            dashboard for you.
          </p>
        </div>

        {resumed ? (
          <div className="mb-6 flex items-start gap-3 rounded-lg border border-primary/40 bg-primary/5 p-4 text-sm">
            <RotateCcw className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <p>
              <span className="font-medium">Welcome back.</span> We saved your answers, so you're
              continuing at step {step + 1} — {steps[step]}.
            </p>
          </div>
        ) : null}

        <div className="mb-6">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-medium">
              Step {step + 1} of {steps.length} · {steps[step]}
            </span>
            <span className="text-muted-foreground">
              {completedCount} of {steps.length} saved · {progressPct}% complete
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-primary transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <div className="mt-3 flex items-center gap-2">
            {steps.map((label, i) => {
              const done = isStepComplete(stepKeys[i]);
              const current = i === step;
              return (
                <div key={label} className="flex flex-1 items-center gap-2">
                  <span
                    title={
                      done
                        ? `${label} — saved`
                        : current
                          ? `${label} — in progress`
                          : `${label} — not started`
                    }
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-medium ${
                      done
                        ? `bg-primary text-primary-foreground${current ? " ring-2 ring-primary/40 ring-offset-2 ring-offset-background" : ""}`
                        : current
                          ? "border-2 border-primary text-primary"
                          : "border border-border text-muted-foreground"
                    }`}
                  >
                    {done ? <Check className="h-3.5 w-3.5" /> : i + 1}
                  </span>
                  <span
                    className={`hidden text-xs sm:block ${current ? "font-medium" : done ? "text-foreground" : "text-muted-foreground"}`}
                  >
                    {label}
                  </span>
                  {i < steps.length - 1 ? <span className="h-px flex-1 bg-border" /> : null}
                </div>
              );
            })}
          </div>
        </div>

        <Card className="shadow-soft">
          {currentStep === "goal" && (
            <>
              <CardHeader>
                <CardTitle className="font-serif text-xl">
                  What would you like to do first?
                </CardTitle>
                <CardDescription>
                  Set up as <span className="font-medium text-foreground">{cfg.label}</span>. This
                  decides which dashboard you land on every time you sign in.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-3">
                {cfg.goals.map((key) => {
                  const meta = GOALS[key];
                  const Icon = meta.icon;
                  const active = goal === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setGoal(key)}
                      className={`flex items-start gap-3 rounded-lg border p-4 text-left transition ${
                        active
                          ? "border-primary bg-primary/5"
                          : "border-border hover:border-primary hover:bg-muted/40"
                      }`}
                    >
                      <span className="mt-0.5 rounded-md bg-primary/10 p-2 text-primary">
                        <Icon className="h-5 w-5" />
                      </span>
                      <span className="flex-1">
                        <span className="block font-medium">{meta.title}</span>
                        <span className="mt-1 block text-sm text-muted-foreground">
                          {meta.blurb}
                        </span>
                        <span className="mt-1 block text-xs text-primary">Opens: {meta.lands}</span>
                      </span>
                    </button>
                  );
                })}
                {fieldError("goal")}
              </CardContent>
            </>
          )}

          {currentStep === "details" && (
            <>
              <CardHeader>
                <CardTitle className="font-serif text-xl">{cfg.title}</CardTitle>
                <CardDescription>{cfg.description}</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                {cfg.org !== "hidden" ? (
                  <div className="sm:col-span-2">
                    <Label htmlFor="org">
                      {cfg.orgLabel}
                      {cfg.org === "optional" ? " (optional)" : ""}
                    </Label>
                    <Input
                      id="org"
                      value={organizationName}
                      onChange={(e) => setOrganizationName(e.target.value)}
                      maxLength={120}
                      aria-invalid={!!showError("organizationName")}
                      required={cfg.org === "required"}
                    />
                    {fieldError("organizationName")}
                  </div>
                ) : null}

                {persona === "funder" ? (
                  <div className="sm:col-span-2 rounded-lg border border-border bg-muted/30 p-4">
                    <label className="flex items-start gap-3">
                      <Checkbox
                        checked={thriveOptIn}
                        onCheckedChange={(v) => setThriveOptIn(v === true)}
                        aria-describedby="thrive-help"
                      />
                      <span>
                        <span className="text-sm font-medium">Adopt Grow-Link Thrive</span>
                        <span id="thrive-help" className="mt-1 block text-sm text-muted-foreground">
                          Add our student success programme to your bursaries — quarterly academic
                          reviews, campus visits, case management, wellness support and sponsor
                          reporting, so funded students graduate.
                        </span>
                      </span>
                    </label>
                    {thriveOptIn ? (
                      <div className="mt-3">
                        <Label htmlFor="thrive-notes">
                          What should Thrive focus on for your students? (optional)
                        </Label>
                        <Textarea
                          id="thrive-notes"
                          value={thriveNotes}
                          onChange={(e) => setThriveNotes(e.target.value)}
                          maxLength={600}
                          rows={3}
                        />
                      </div>
                    ) : null}
                  </div>
                ) : null}



                {cfg.institution !== "hidden" ? (
                  <div className={cfg.campus === "hidden" ? "sm:col-span-2" : undefined}>
                    <Label>
                      {isStudentGoal ? "University / institution" : "Institution you work with"}
                      {cfg.institution === "optional" ? " (optional)" : ""}
                    </Label>
                    <InstitutionSelect
                      value={universityId}
                      onChange={(v) => {
                        setUniversityId(v);
                        setCampusId("");
                      }}
                      options={unis.data ?? []}
                      onCreated={() => unis.refetch().then(() => undefined)}
                    />

                    {fieldError("universityId")}
                  </div>
                ) : null}

                {cfg.campus !== "hidden" ? (
                  <div>
                    <Label>Campus{cfg.campus === "optional" ? " (optional)" : ""}</Label>
                    <Select value={campusId} onValueChange={setCampusId} disabled={!universityId}>
                      <SelectTrigger>
                        <SelectValue
                          placeholder={
                            universityId ? "Select campus" : "Choose an institution first"
                          }
                        />
                      </SelectTrigger>
                      <SelectContent>
                        {(campuses.data ?? []).map((c) => (
                          <SelectItem key={c.id} value={c.id}>
                            {c.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {fieldError("campusId")}
                  </div>
                ) : null}

                {cfg.study !== "hidden" ? (
                  <>
                    <div>
                      <Label htmlFor="field">
                        Field of study{cfg.study === "optional" ? " (optional)" : ""}
                      </Label>
                      <Input
                        id="field"
                        value={fieldOfStudy}
                        onChange={(e) => setFieldOfStudy(e.target.value)}
                        maxLength={120}
                        aria-invalid={!!showError("fieldOfStudy")}
                        placeholder="e.g. BCom Accounting"
                      />
                      {fieldError("fieldOfStudy")}
                    </div>
                    <div>
                      <Label htmlFor="year">{cfg.yearLabel}</Label>
                      <Input
                        id="year"
                        type="number"
                        min={yearMin}
                        max={yearMax}
                        value={yearOfStudy}
                        onChange={(e) => setYearOfStudy(e.target.value)}
                        aria-invalid={!!showError("yearOfStudy")}
                        placeholder={persona === "graduate" ? "e.g. 2025" : undefined}
                      />
                      {fieldError("yearOfStudy")}
                    </div>
                  </>
                ) : null}
              </CardContent>
            </>
          )}

          {currentStep === "contact" && (
            <>
              <CardHeader>
                <CardTitle className="font-serif text-xl">How should we reach you?</CardTitle>
                <CardDescription>
                  Application updates, maintenance progress and new matched opportunities.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <Label htmlFor="phone">Mobile number</Label>
                  <Input
                    id="phone"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    maxLength={20}
                    inputMode="tel"
                    aria-invalid={!!showError("phone")}
                    placeholder="+27 82 000 0000"
                  />
                  {fieldError("phone")}
                </div>
                <div className="space-y-3 rounded-lg border border-border bg-muted/30 p-4">
                  <label className="flex items-center gap-3 text-sm">
                    <Checkbox
                      checked={emailOptIn}
                      onCheckedChange={(v) => setEmailOptIn(v === true)}
                    />{" "}
                    Email updates
                  </label>
                  <label className="flex items-center gap-3 text-sm">
                    <Checkbox
                      checked={whatsappOptIn}
                      onCheckedChange={(v) => setWhatsappOptIn(v === true)}
                    />{" "}
                    WhatsApp updates
                  </label>
                  <label className="flex items-center gap-3 text-sm">
                    <Checkbox checked={smsOptIn} onCheckedChange={(v) => setSmsOptIn(v === true)} />{" "}
                    SMS updates
                  </label>
                  {fieldError("channels")}
                </div>
                <div className="rounded-lg border border-border p-4">
                  <h3 className="text-sm font-medium">Review your saved preferences</h3>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Check this before you finish — you can jump back to change anything.
                  </p>
                  <dl className="mt-3 divide-y divide-border text-sm">
                    {summary.map((row) => (
                      <div key={row.label} className="flex items-center justify-between gap-3 py-2">
                        <dt className="text-muted-foreground">{row.label}</dt>
                        <dd className="flex items-center gap-2 text-right">
                          <span className="font-medium">{row.value}</span>
                          {row.step !== step ? (
                            <button
                              type="button"
                              className="text-xs text-primary underline-offset-2 hover:underline"
                              onClick={() => goToStep(row.step)}
                            >
                              Edit
                            </button>
                          ) : null}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
                {goal ? (
                  <p className="text-sm text-muted-foreground">
                    When you finish, we'll open your{" "}
                    <span className="font-medium text-foreground">{GOALS[goal].lands}</span>.
                  </p>
                ) : null}
              </CardContent>
            </>
          )}

          <CardContent className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setAttempted(false);
                goToStep(Math.max(0, step - 1));
              }}
              disabled={step === 0 || saving}
            >
              <ArrowLeft className="mr-1 h-4 w-4" /> Back
            </Button>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={finishLater}
                disabled={saving || savingDraft}
              >
                {savingDraft ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null} Save &
                finish later
              </Button>
              {step < lastStep ? (
                <Button size="sm" onClick={tryAdvance} aria-disabled={!stepValid}>
                  Continue <ArrowRight className="ml-1 h-4 w-4" />
                </Button>
              ) : (
                <Button size="sm" onClick={tryFinish} disabled={saving}>
                  {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null} Finish setup
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </SiteLayout>
  );
}
