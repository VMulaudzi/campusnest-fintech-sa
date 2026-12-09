import {
  DOCUMENT_ACCEPT,
  GALLERY_PHOTO_REFUSED,
  isImageFile,
  refuseGalleryPhotos,
} from "@/lib/photo-stamp";
import { StampedCameraButton } from "@/components/stamped-camera";
import { createFileRoute, useNavigate, useRouter, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InstitutionSelect } from "@/components/institution-picker";
import { Label } from "@/components/ui/label";

import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Loader2, Upload, FileCheck2, X, Building2 } from "lucide-react";
import { toast } from "sonner";
import { sendApplicationStatusEmail } from "@/lib/application-email.functions";
import { trackApplyFormView, trackApplySubmitted } from "@/lib/apply-tracking";
import { rememberApplyReturn } from "@/lib/apply-return";

function InstitutionRequestPanel() {
  const [institution, setInstitution] = useState("");
  const [campusCity, setCampusCity] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  const send = async () => {
    if (!institution.trim()) return toast.error("Tell us the name of your institution.");
    if (!name.trim() || !email.trim())
      return toast.error("We need your name and email to come back to you.");
    setSending(true);
    const { error } = await supabase.from("contact_requests").insert({
      name: name.trim(),
      email: email.trim(),
      organization: institution.trim(),
      role: "institution_request",
      message: [
        `Institution not listed: ${institution.trim()}`,
        campusCity.trim() ? `Campus / city: ${campusCity.trim()}` : null,
        note.trim() || null,
      ]
        .filter(Boolean)
        .join("\n"),
    });
    setSending(false);
    if (error) return toast.error((error as Error).message);
    setSent(true);
    toast.success("Thanks — we'll add your institution and email you when it's live.");
  };

  if (sent) {
    return (
      <div className="rounded-md border border-primary/30 bg-primary/5 p-4 text-sm">
        <p className="font-medium">Request received</p>
        <p className="mt-1 text-muted-foreground">
          Our team will add <span className="font-medium">{institution}</span> and its accredited
          residences, then email you so you can complete your application.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4 rounded-md border bg-muted/30 p-4">
      <div className="flex items-start gap-2">
        <Building2 className="mt-0.5 h-4 w-4 text-primary" />
        <p className="text-sm text-muted-foreground">
          Can't find your university, TVET college or private institution? Add it here and we'll
          onboard it — you don't need to finish the rest of this form yet.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label>Institution name</Label>
          <Input
            value={institution}
            onChange={(e) => setInstitution(e.target.value)}
            placeholder="e.g. Boland TVET College"
          />
        </div>
        <div>
          <Label>Campus or city</Label>
          <Input
            value={campusCity}
            onChange={(e) => setCampusCity(e.target.value)}
            placeholder="e.g. Worcester campus"
          />
        </div>
        <div>
          <Label>Your name</Label>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" />
        </div>
        <div>
          <Label>Your email</Label>
          <Input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@example.com"
          />
        </div>
      </div>
      <div>
        <Label>Anything else?</Label>
        <Textarea
          rows={2}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Course, intake year, residence you have in mind…"
        />
      </div>
      <Button type="button" onClick={send} disabled={sending}>
        {sending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null} Submit institution
      </Button>
    </div>
  );
}

export const Route = createFileRoute("/portal/housing/apply")({
  validateSearch: (search: Record<string, unknown>) => ({
    accommodation: typeof search.accommodation === "string" ? search.accommodation : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Apply for accommodation — Grow-Link" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ApplyPage,
  pendingComponent: ApplyLoading,
  errorComponent: ApplyError,
  notFoundComponent: ApplyNotFound,
});

function ApplyShellMessage({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="mx-auto flex min-h-[60vh] w-full max-w-lg items-center px-4 py-12">
      <Card className="w-full">
        <CardHeader>
          <CardTitle>{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">{children}</CardContent>
      </Card>
    </div>
  );
}

function ApplyLoading() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center gap-2 text-muted-foreground">
      <Loader2 className="h-5 w-5 animate-spin" />
      <span>Loading your application form…</span>
    </div>
  );
}

function ApplyError({ error, reset }: { error: unknown; reset: () => void }) {
  const router = useRouter();
  return (
    <ApplyShellMessage
      title="We couldn't open the application form"
      description="Something went wrong on our side — your details have not been lost. Try again, and if it keeps happening you can reach us from the housing page."
    >
      <p className="rounded-md bg-muted p-3 text-xs text-muted-foreground break-words">
        {(error as Error | undefined)?.message || "Unknown error"}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          onClick={() => {
            router.invalidate();
            reset();
          }}
        >
          Retry application form
        </Button>
        <Button variant="outline" asChild>
          <Link to="/portal/housing">Back to housing</Link>
        </Button>
      </div>
    </ApplyShellMessage>
  );
}

function ApplyNotFound() {
  const router = useRouter();
  return (
    <ApplyShellMessage
      title="This application link isn't available"
      description="The residence you selected may no longer be listed. You can still start a fresh application."
    >
      <div className="flex flex-wrap gap-2">
        <Button
          onClick={() => {
            router.invalidate();
            router.navigate({ to: "/portal/housing/apply", search: { accommodation: undefined } });
          }}
        >
          Retry application form
        </Button>
        <Button variant="outline" asChild>
          <Link to="/portal/housing">Browse accommodation</Link>
        </Button>
      </div>
    </ApplyShellMessage>
  );
}

const ROOM_TYPES = ["single", "sharing_double", "sharing_triple", "ensuite"] as const;
type RoomType = (typeof ROOM_TYPES)[number];

const FUNDING_TYPES = [
  { value: "self", label: "Self-funded" },
  { value: "private_bursary", label: "Private bursary" },
  { value: "nsfas", label: "NSFAS" },
] as const;

const DOC_TYPES = [
  { key: "id_copy", label: "Copy of ID", hint: "ID document, smart card or passport" },
  {
    key: "proof_of_registration",
    label: "Proof of registration",
    hint: "Official university registration letter — must show the same academic year",
  },
  {
    key: "proof_of_funding",
    label: "Proof of funding",
    hint: "Bursary award letter, NSFAS confirmation or sponsor letter for the same academic year",
  },
  {
    key: "lease_agreement",
    label: "Signed lease agreement",
    hint: "Upload once signed — can follow after placement",
  },
] as const;

const FUNDER_DOC_TYPES = [
  {
    key: "funder_liability_form",
    label: "Signed acceptance of liability",
    hint: "Signed letter in which the funder accepts liability for the rent",
  },
  {
    key: "funder_id_copy",
    label: "Funder / payer ID copy",
    hint: "ID document of the person accepting liability",
  },
] as const;

type DocKey = (typeof DOC_TYPES)[number]["key"] | (typeof FUNDER_DOC_TYPES)[number]["key"];

const BUCKET = "application-documents";
const MAX_BYTES = 10 * 1024 * 1024;

function DocumentField({
  docKey,
  label,
  hint,
  file,
  onPick,
  required,
}: {
  docKey: DocKey;
  label: string;
  hint: string;
  file: File | null;
  onPick: (f: File | null) => void;
  required?: boolean;
}) {
  const inputId = `doc-${docKey}`;
  return (
    <div className="rounded-md border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <Label htmlFor={inputId} className="cursor-pointer">
            {label} {required && <span className="text-destructive">*</span>}
          </Label>
          <p className="text-xs text-muted-foreground">{hint}</p>
        </div>
        {file ? (
          <div className="flex items-center gap-2">
            <Badge variant="secondary" className="max-w-[12rem] truncate">
              <FileCheck2 className="mr-1 h-3 w-3 shrink-0" />
              <span className="truncate">{file.name}</span>
            </Badge>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="h-7 w-7"
              onClick={() => onPick(null)}
              aria-label={`Remove ${label}`}
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" asChild>
              <label htmlFor={inputId} className="cursor-pointer">
                <Upload className="mr-1 h-3.5 w-3.5" /> Choose PDF
              </label>
            </Button>
            <StampedCameraButton
              context="Housing application document"
              onCapture={(f) => onPick(f[0] ?? null)}
            />
          </div>
        )}
      </div>
      <input
        id={inputId}
        type="file"
        className="hidden"
        accept="application/pdf"
        onChange={(e) => {
          const f = e.target.files?.[0] ?? null;
          if (f && isImageFile(f)) {
            toast.error(GALLERY_PHOTO_REFUSED);
            e.target.value = "";
            return;
          }
          if (f && f.size > MAX_BYTES) {
            toast.error("Files must be 10 MB or smaller.");
            e.target.value = "";
            return;
          }
          onPick(f);
        }}
      />
    </div>
  );
}

/**
 * Signed-in visitors can still be unable to apply: their account may not be a student
 * account, or they may never have completed onboarding (so we have no student profile).
 * Rather than failing at submit time, we detect it up front and point them at the exact
 * next step — then bring them straight back here.
 */
type ApplyReadiness =
  | { state: "ready" }
  | { state: "signed_out" }
  | { state: "needs_onboarding" }
  | { state: "not_student"; roles: string[] };

async function checkApplyReadiness(): Promise<ApplyReadiness> {
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) return { state: "signed_out" };

  const [rolesRes, profileRes, studentRes] = await Promise.all([
    supabase.from("user_roles").select("role").eq("user_id", uid),
    supabase.from("profiles").select("onboarded_at, full_name").eq("id", uid).maybeSingle(),
    supabase.from("student_profiles").select("user_id").eq("user_id", uid).maybeSingle(),
  ]);

  const roles = (rolesRes.data ?? []).map((r) => String(r.role));
  const partnerOnly =
    roles.length > 0 && !roles.some((r) => r === "student" || r === "super_admin");
  if (partnerOnly) return { state: "not_student", roles };
  void profileRes;
  void studentRes;
  return { state: "ready" };
}

function ApplyBlocked({ readiness, onRetry }: { readiness: ApplyReadiness; onRetry: () => void }) {
  const goOnboarding = () => rememberApplyReturn("/portal/housing/apply");

  if (readiness.state === "signed_out") {
    return (
      <ApplyShellMessage
        title="Sign in to continue your application"
        description="Your session has expired. Sign in again and we'll bring you straight back to the application form."
      >
        <div className="flex flex-wrap gap-2">
          <Button asChild onClick={goOnboarding}>
            <Link to="/auth">Sign in</Link>
          </Button>
          <Button variant="outline" asChild onClick={goOnboarding}>
            <Link to="/auth" search={{ mode: "signup" as const }}>
              Create a student account
            </Link>
          </Button>
        </div>
      </ApplyShellMessage>
    );
  }

  if (readiness.state === "not_student") {
    return (
      <ApplyShellMessage
        title="This account can't apply for accommodation"
        description="You're signed in with a partner or staff account. Accommodation applications are made from a student account — create one with your student email and we'll return you to this form."
      >
        <div className="flex flex-wrap gap-2">
          <Button asChild onClick={goOnboarding}>
            <Link to="/auth" search={{ mode: "signup" as const }}>
              Create a student account
            </Link>
          </Button>
          <Button variant="outline" asChild>
            <Link to="/living/residences">Browse residences</Link>
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Already have a student account? Sign out of this one first, then sign in as the student.
        </p>
      </ApplyShellMessage>
    );
  }

  return (
    <ApplyShellMessage
      title="Finish setting up your student profile"
      description="We still need your institution, campus and contact details before you can apply. It takes about a minute — when you're done we'll open the application form again automatically."
    >
      <div className="flex flex-wrap gap-2">
        <Button asChild onClick={goOnboarding}>
          <Link to="/onboarding">Complete my profile</Link>
        </Button>
        <Button variant="outline" onClick={onRetry}>
          I've already done this — retry
        </Button>
      </div>
    </ApplyShellMessage>
  );
}

/** Turns raw submit errors into copy an applicant can act on. */
function submitErrorMessage(message: string): string {
  const raw = message.toLowerCase();
  if (raw.includes("not authenticated")) {
    return "Your session expired before we could save this. Sign in again and your application form will reopen.";
  }
  if (raw.includes("already have an application")) {
    return message + ". Open your housing page to view or withdraw it.";
  }
  if (raw.includes("row-level security") || raw.includes("permission")) {
    return "Your account isn't set up as a student yet. Finish your profile setup and try again.";
  }
  return message;
}

function ApplyPage() {
  const nav = useNavigate();
  const { accommodation: presetAccommodation } = Route.useSearch();
  const [busy, setBusy] = useState(false);

  const readiness = useQuery({
    queryKey: ["apply-readiness"],
    queryFn: checkApplyReadiness,
    staleTime: 0,
  });

  // Records the form view, and "returned after auth" when the visitor was sent to sign in first.
  useEffect(() => {
    trackApplyFormView();
  }, []);

  const [universityId, setUniversityId] = useState("");
  const [instTab, setInstTab] = useState<"listed" | "other">("listed");
  const [accommodationId, setAccommodationId] = useState<string>(presetAccommodation ?? "");
  const [roomType, setRoomType] = useState<RoomType>("single");
  const [idType, setIdType] = useState<"sa_id" | "passport">("sa_id");
  const [year, setYear] = useState(String(new Date().getFullYear() + 1));
  const [fundingType, setFundingType] = useState<string>("self");
  const [liabilityAccepted, setLiabilityAccepted] = useState(false);
  const [docs, setDocs] = useState<Record<DocKey, File | null>>({
    id_copy: null,
    proof_of_registration: null,
    proof_of_funding: null,
    lease_agreement: null,
    funder_liability_form: null,
    funder_id_copy: null,
  });

  const unis = useQuery({
    queryKey: ["apply-universities"],
    queryFn: async () =>
      (await supabase.from("universities").select("id, name").order("name")).data ?? [],
  });
  const residences = useQuery({
    queryKey: ["apply-residences", universityId],
    enabled: !!universityId,
    queryFn: async () =>
      (
        await supabase
          .from("accommodations_public")
          .select("id, name, address, campus_id, campus_name, university_id")
          .eq("university_id", universityId)
          .order("name")
      ).data ?? [],
  });

  // If arriving from a listing, pre-select its university.
  const preset = useQuery({
    queryKey: ["apply-preset", presetAccommodation],
    enabled: !!presetAccommodation,
    queryFn: async () => {
      const { data } = await supabase
        .from("accommodations_public")
        .select("id, campus_id, university_id")
        .eq("id", presetAccommodation!)
        .maybeSingle();
      return data ?? null;
    },
  });

  useEffect(() => {
    const p = preset.data as { university_id: string | null } | null;
    if (p?.university_id) setUniversityId((v) => v || p.university_id!);
  }, [preset.data]);

  const uploadDocuments = async (applicationId: string) => {
    const { data: auth } = await supabase.auth.getUser();
    const uid = auth.user?.id;
    if (!uid) return;
    for (const [key, file] of Object.entries(docs) as [DocKey, File | null][]) {
      if (!file) continue;
      const ext = file.name.split(".").pop()?.toLowerCase() ?? "bin";
      const path = `${uid}/${applicationId}/${key}-${crypto.randomUUID()}.${ext}`;
      const up = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type });
      if (up.error) {
        toast.error(`Could not upload ${key.replace(/_/g, " ")}: ${up.error.message}`);
        continue;
      }
      const ins = await supabase.from("application_documents").insert({
        application_id: applicationId,
        doc_type: key,
        title: file.name,
        storage_path: path,
        file_size_bytes: file.size,
        mime_type: file.type,
        uploaded_by: uid,
      });
      if (ins.error) toast.error(`Could not attach ${file.name}: ${ins.error.message}`);
    }
  };

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!accommodationId) return toast.error("Please choose the residence you are applying to.");
    // Supporting documents are optional for now — they can be uploaded later.
    if (!liabilityAccepted)
      return toast.error("The funder or payer must accept liability for the rent.");

    const fd = new FormData(e.currentTarget);
    const str = (k: string): string | undefined => {
      const v = String(fd.get(k) ?? "").trim();
      return v === "" ? undefined : v;
    };
    const num = (k: string): number | undefined => {
      const v = str(k);
      return v == null ? undefined : Number(v);
    };

    // Identity is required: a 13-digit SA ID, or a passport with country and expiry date.
    const idNumber = str("applicant_id_number");
    if (idType === "sa_id") {
      if (!idNumber || !/^[0-9]{13}$/.test(idNumber))
        return toast.error("Enter the 13-digit South African ID number.");
    } else {
      if (!idNumber) return toast.error("Enter the passport number.");
      if (!str("passport_country")) return toast.error("Enter the passport country of issue.");
      if (!str("passport_expiry")) return toast.error("Enter the passport expiry date.");
    }

    setBusy(true);
    const { data, error } = await supabase.rpc("submit_housing_application", {
      _campus_id: undefined,
      _academic_year: Number(year),
      _preferred_room_type: roomType,
      _notes: str("notes"),
      _accommodation_id: accommodationId || undefined,
      _course_of_study: str("course_of_study"),
      _year_of_study: num("year_of_study"),
      _expected_completion_year: num("expected_completion_year"),
      _next_of_kin_name: str("nok_name"),
      _next_of_kin_relationship: str("nok_relationship"),
      _next_of_kin_phone: str("nok_phone"),
      _next_of_kin_email: str("nok_email"),
      _applicant_full_name: str("applicant_full_name"),
      _applicant_id_number: str("applicant_id_number"),
      _funding_type: fundingType,
      _funder_name:
        fundingType === "private_bursary"
          ? str("funder_name")
          : fundingType === "nsfas"
            ? "NSFAS"
            : str("payer_name"),
      _funding_reference: fundingType === "self" ? undefined : str("funding_reference"),
      _funding_contact_person:
        fundingType === "private_bursary" ? str("funding_contact_person") : undefined,
      _funding_contact_email:
        fundingType === "private_bursary" ? str("funding_contact_email") : undefined,
      _funding_contact_phone:
        fundingType === "private_bursary" ? str("funding_contact_phone") : undefined,
      _funding_amount: fundingType === "private_bursary" ? num("funding_amount") : undefined,
      _payer_name: fundingType === "self" ? str("payer_name") : undefined,
      _payer_relationship: fundingType === "self" ? str("payer_relationship") : undefined,
      _payer_id_number: fundingType === "self" ? str("payer_id_number") : undefined,
      _payer_phone: fundingType === "self" ? str("payer_phone") : undefined,
      _payer_email: fundingType === "self" ? str("payer_email") : undefined,
      _payer_employer: fundingType === "self" ? str("payer_employer") : undefined,
      _funder_liability_accepted: liabilityAccepted,
      _funder_liability_signed_name: str("funder_liability_signed_name"),
      _applicant_id_type: idType,
      _passport_country: idType === "passport" ? str("passport_country") : undefined,
      _passport_expiry: idType === "passport" ? str("passport_expiry") : undefined,
    } as never);

    if (error) {
      setBusy(false);
      void readiness.refetch();
      return toast.error(submitErrorMessage((error as Error).message));
    }

    await uploadDocuments(String(data));
    setBusy(false);
    try {
      await sendApplicationStatusEmail({
        data: { applicationId: String(data), status: "submitted" },
      });
    } catch {
      /* confirmation email is best-effort */
    }
    trackApplySubmitted();
    toast.success("Application submitted — housing staff will review it.");
    nav({ to: "/portal/housing/applications/$id", params: { id: String(data) } });
  };

  if (readiness.isLoading) return <ApplyLoading />;
  if (readiness.data && readiness.data.state !== "ready")
    return <ApplyBlocked readiness={readiness.data} onRetry={() => void readiness.refetch()} />;

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="font-serif text-xl font-semibold tracking-tight break-words sm:text-2xl md:text-3xl">
        Apply for accommodation
      </h1>
      <p className="mt-1 text-sm text-muted-foreground">
        For students registered at a university with a Grow-Link managed residence. Not sure what's
        available?{" "}
        <Link to="/living/residences" className="text-primary underline underline-offset-2">
          Browse accredited residences
        </Link>
        .
      </p>

      <form onSubmit={submit} className="mt-6 space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Where you study</CardTitle>
            <CardDescription>
              Pick your university, then the accredited residence you are applying to — we place you
              on that residence's campus automatically.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Tabs value={instTab} onValueChange={(v) => setInstTab(v as "listed" | "other")}>
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="listed">Listed institution</TabsTrigger>
                <TabsTrigger value="other">My institution isn't listed</TabsTrigger>
              </TabsList>

              <TabsContent value="listed" className="mt-4 space-y-4">
                <div>
                  <Label>
                    University <span className="text-destructive">*</span>
                  </Label>
                  <InstitutionSelect
                    value={universityId}
                    onChange={(v) => {
                      setUniversityId(v);
                      setAccommodationId("");
                    }}
                    options={unis.data ?? []}
                    onCreated={() => unis.refetch().then(() => undefined)}
                    placeholder="Select your university"
                  />
                </div>

                <div>
                  <Label>
                    Accredited residence <span className="text-destructive">*</span>
                  </Label>
                  <Select
                    value={accommodationId}
                    onValueChange={setAccommodationId}
                    disabled={!universityId}
                  >
                    <SelectTrigger>
                      <SelectValue
                        placeholder={
                          universityId ? "Select a residence" : "Choose a university first"
                        }
                      />
                    </SelectTrigger>
                    <SelectContent>
                      {(residences.data ?? [])
                        .filter((a) => !!a.id)
                        .map((a) => {
                          const campus = {
                            name: (a as { campus_name?: string | null }).campus_name ?? undefined,
                          };
                          return (
                            <SelectItem key={a.id!} value={a.id!}>
                              {a.name}
                              {campus?.name
                                ? ` — ${campus.name}`
                                : a.address
                                  ? ` — ${a.address}`
                                  : ""}
                            </SelectItem>
                          );
                        })}
                    </SelectContent>
                  </Select>
                </div>
              </TabsContent>

              <TabsContent value="other" className="mt-4">
                <InstitutionRequestPanel />
              </TabsContent>
            </Tabs>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="year">Academic year</Label>
                <Input
                  id="year"
                  value={year}
                  onChange={(e) => setYear(e.target.value)}
                  type="number"
                  min="2024"
                  max="2100"
                  required
                />
              </div>
              <div>
                <Label>Preferred room type</Label>
                <Select value={roomType} onValueChange={(v) => setRoomType(v as RoomType)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ROOM_TYPES.map((t) => (
                      <SelectItem key={t} value={t} className="capitalize">
                        {t.replace(/_/g, " ")}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Your identity</CardTitle>
            <CardDescription>
              These must match your uploaded ID exactly — our automated document check compares them
              automatically.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="applicant_full_name">Full name (as on ID)</Label>
              <Input
                id="applicant_full_name"
                name="applicant_full_name"
                required
                placeholder="Full names and surname"
              />
            </div>
            <div>
              <Label>Identity document</Label>
              <Select value={idType} onValueChange={(v) => setIdType(v as "sa_id" | "passport")}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="sa_id">South African ID (13 digits)</SelectItem>
                  <SelectItem value="passport">Passport</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="applicant_id_number">
                {idType === "sa_id" ? "SA ID number (13 digits)" : "Passport number"}
              </Label>
              <Input
                id="applicant_id_number"
                name="applicant_id_number"
                required
                inputMode={idType === "sa_id" ? "numeric" : "text"}
                maxLength={idType === "sa_id" ? 13 : 20}
                pattern={idType === "sa_id" ? "[0-9]{13}" : undefined}
                title={
                  idType === "sa_id"
                    ? "Enter the 13-digit SA ID number"
                    : "Enter the passport number"
                }
                placeholder={idType === "sa_id" ? "13-digit ID number" : "Passport number"}
              />
            </div>
            {idType === "passport" && (
              <>
                <div>
                  <Label htmlFor="passport_country">Passport country</Label>
                  <Input
                    id="passport_country"
                    name="passport_country"
                    required
                    placeholder="Country of issue"
                  />
                </div>
                <div>
                  <Label htmlFor="passport_expiry">Passport expiry date</Label>
                  <Input id="passport_expiry" name="passport_expiry" type="date" required />
                </div>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Your studies</CardTitle>
            <CardDescription>
              Course details help us match you to the right residence and lease period.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-3">
              <Label htmlFor="course_of_study">Course of study</Label>
              <Input
                id="course_of_study"
                name="course_of_study"
                required
                placeholder="e.g. BCom Accounting"
              />
            </div>
            <div>
              <Label htmlFor="year_of_study">Year of study</Label>
              <Input
                id="year_of_study"
                name="year_of_study"
                type="number"
                min="1"
                max="10"
                required
                placeholder="2"
              />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="expected_completion_year">Expected year of completion</Label>
              <Input
                id="expected_completion_year"
                name="expected_completion_year"
                type="number"
                min="2024"
                max="2100"
                required
                placeholder={String(new Date().getFullYear() + 2)}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Next of kin</CardTitle>
            <CardDescription>Who we contact in an emergency.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="nok_name">Full name</Label>
              <Input id="nok_name" name="nok_name" required placeholder="Full name" />
            </div>
            <div>
              <Label htmlFor="nok_relationship">Relationship</Label>
              <Input
                id="nok_relationship"
                name="nok_relationship"
                required
                placeholder="e.g. Mother, guardian"
              />
            </div>
            <div>
              <Label htmlFor="nok_phone">Contact number</Label>
              <Input
                id="nok_phone"
                name="nok_phone"
                type="tel"
                required
                placeholder="0XX XXX XXXX"
              />
            </div>
            <div>
              <Label htmlFor="nok_email">Email address</Label>
              <Input id="nok_email" name="nok_email" type="email" placeholder="name@example.com" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">How your accommodation is funded</CardTitle>
            <CardDescription>
              We use this to invoice the right payer and track any shortfall.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <Label>Funding type</Label>
              <Select value={fundingType} onValueChange={setFundingType}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {FUNDING_TYPES.map((f) => (
                    <SelectItem key={f.value} value={f.value}>
                      {f.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {fundingType === "private_bursary" && (
              <div className="grid gap-4 rounded-md border bg-muted/30 p-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <Label htmlFor="funder_name">Bursary / funder name</Label>
                  <Input
                    id="funder_name"
                    name="funder_name"
                    required
                    placeholder="e.g. Sasol Foundation"
                  />
                </div>
                <div>
                  <Label htmlFor="funding_reference">Bursary reference number</Label>
                  <Input
                    id="funding_reference"
                    name="funding_reference"
                    placeholder="Award or contract number"
                  />
                </div>
                <div>
                  <Label htmlFor="funding_amount">Accommodation allowance (R / month)</Label>
                  <Input
                    id="funding_amount"
                    name="funding_amount"
                    type="number"
                    min="0"
                    step="50"
                    placeholder="4500"
                  />
                </div>
                <div>
                  <Label htmlFor="funding_contact_person">Bursary contact person</Label>
                  <Input
                    id="funding_contact_person"
                    name="funding_contact_person"
                    placeholder="Full name"
                  />
                </div>
                <div>
                  <Label htmlFor="funding_contact_phone">Contact number</Label>
                  <Input
                    id="funding_contact_phone"
                    name="funding_contact_phone"
                    type="tel"
                    placeholder="0XX XXX XXXX"
                  />
                </div>
                <div className="sm:col-span-2">
                  <Label htmlFor="funding_contact_email">Contact email</Label>
                  <Input
                    id="funding_contact_email"
                    name="funding_contact_email"
                    type="email"
                    placeholder="bursaries@funder.co.za"
                  />
                </div>
              </div>
            )}

            {fundingType === "nsfas" && (
              <div className="rounded-md border bg-muted/30 p-4">
                <Label htmlFor="funding_reference">NSFAS reference number</Label>
                <Input
                  id="funding_reference"
                  name="funding_reference"
                  required
                  placeholder="Your NSFAS reference"
                />
                <p className="mt-2 text-xs text-muted-foreground">
                  If NSFAS does not cover your full rent you can apply for gap funding in Grow-Link
                  Nexus.
                </p>
              </div>
            )}

            {fundingType === "self" && (
              <div className="grid gap-4 rounded-md border bg-muted/30 p-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="payer_name">Payer full name</Label>
                  <Input
                    id="payer_name"
                    name="payer_name"
                    required
                    placeholder="Who pays the rent"
                  />
                </div>
                <div>
                  <Label htmlFor="payer_relationship">Relationship to you</Label>
                  <Input
                    id="payer_relationship"
                    name="payer_relationship"
                    required
                    placeholder="e.g. Self, parent, sponsor"
                  />
                </div>
                <div>
                  <Label htmlFor="payer_id_number">Payer ID number</Label>
                  <Input
                    id="payer_id_number"
                    name="payer_id_number"
                    inputMode="numeric"
                    maxLength={20}
                    placeholder="ID number"
                  />
                </div>
                <div>
                  <Label htmlFor="payer_phone">Payer contact number</Label>
                  <Input
                    id="payer_phone"
                    name="payer_phone"
                    type="tel"
                    required
                    placeholder="0XX XXX XXXX"
                  />
                </div>
                <div>
                  <Label htmlFor="payer_email">Payer email</Label>
                  <Input
                    id="payer_email"
                    name="payer_email"
                    type="email"
                    placeholder="name@example.com"
                  />
                </div>
                <div>
                  <Label htmlFor="payer_employer">Payer employer</Label>
                  <Input id="payer_employer" name="payer_employer" placeholder="Employer name" />
                </div>
              </div>
            )}

            <div className="rounded-md border border-primary/30 bg-background p-4">
              <p className="text-sm font-medium">Acceptance of liability</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Every application needs a named funder or payer who accepts liability for the
                accommodation fees — whether that is a bursary funder, NSFAS or you and your family.
              </p>
              <label className="mt-3 flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  className="mt-1 h-4 w-4"
                  checked={liabilityAccepted}
                  onChange={(e) => setLiabilityAccepted(e.target.checked)}
                />
                <span>
                  I, the funder/payer, accept liability for all accommodation fees for this academic
                  year and confirm the information provided is true. Where the funder does not pay,
                  I remain personally liable.
                </span>
              </label>
              <div className="mt-3">
                <Label htmlFor="funder_liability_signed_name">Signed by (full name)</Label>
                <Input
                  id="funder_liability_signed_name"
                  name="funder_liability_signed_name"
                  placeholder="Funder / payer full name"
                  required
                />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Supporting documents (optional)</CardTitle>
            <CardDescription>
              PDF or photo, up to 10 MB each. You can submit now and upload these later — housing
              staff will ask for anything still outstanding. Only you and housing staff can see
              these.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {DOC_TYPES.map((d) => (
              <DocumentField
                key={d.key}
                docKey={d.key}
                label={d.label}
                hint={d.hint}
                file={docs[d.key]}
                onPick={(f) => setDocs((prev) => ({ ...prev, [d.key]: f }))}
              />
            ))}
            {fundingType === "self" &&
              FUNDER_DOC_TYPES.map((d) => (
                <DocumentField
                  key={d.key}
                  docKey={d.key}
                  label={d.label}
                  hint={d.hint}
                  file={docs[d.key]}
                  onPick={(f) => setDocs((prev) => ({ ...prev, [d.key]: f }))}
                />
              ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Anything else?</CardTitle>
          </CardHeader>
          <CardContent>
            <Textarea
              id="notes"
              name="notes"
              rows={3}
              placeholder="Accessibility needs, preferred residence, roommate requests…"
            />
          </CardContent>
        </Card>

        <Button type="submit" disabled={busy} className="w-full">
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null} Submit application
        </Button>
      </form>
    </div>
  );
}
