import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { SiteLayout } from "@/components/site-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { CheckCircle2, Clock, FileWarning, Loader2, ShieldCheck, XCircle } from "lucide-react";
import { fetchMyRoles, resolveLandingPath } from "@/lib/rbac";
import { PartnerVerificationDocuments } from "@/components/partner-verification-documents";
import {
  PARTNER_KIND_LABELS,
  VERIFICATION_STATUS_LABELS,
  fetchMyVerification,
  partnerKindForRoles,
  type PartnerKind,
  type PartnerVerificationStatus,
} from "@/lib/partner-verification";

export const Route = createFileRoute("/verification")({
  ssr: false,
  beforeLoad: async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/auth" });
    return { user: data.user };
  },
  head: () => ({
    meta: [
      { title: "Partner verification — Grow-Link" },
      {
        name: "description",
        content:
          "Submit your organisation's details so Grow-Link can verify your accommodation provider or bursary funder account.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: VerificationPage,
});

const STATUS_TONE: Record<PartnerVerificationStatus, string> = {
  pending: "bg-info-soft text-info",
  under_review: "bg-warning-soft text-warning",
  more_info: "bg-warning-soft text-warning",
  approved: "bg-success-soft text-success-ink",
  rejected: "bg-destructive/10 text-destructive",
};

const STATUS_ICON: Record<PartnerVerificationStatus, React.ComponentType<{ className?: string }>> = {
  pending: Clock,
  under_review: Clock,
  more_info: FileWarning,
  approved: CheckCircle2,
  rejected: XCircle,
};

function VerificationPage() {
  const navigate = useNavigate();

  const rolesQuery = useQuery({ queryKey: ["my-roles"], queryFn: fetchMyRoles, staleTime: 60_000 });
  const roles = rolesQuery.data ?? [];
  const kind = useMemo<PartnerKind | null>(() => partnerKindForRoles(roles), [roles]);

  const verificationQuery = useQuery({
    queryKey: ["my-partner-verification", kind],
    enabled: !!kind,
    queryFn: () => fetchMyVerification(kind as PartnerKind),
  });
  const record = verificationQuery.data ?? null;

  // Non-partner accounts (or already-approved partners) have nothing to do here.
  useEffect(() => {
    if (rolesQuery.isLoading || verificationQuery.isLoading) return;
    if (!kind || record?.status === "approved") {
      void resolveLandingPath().then((to) => navigate({ to, replace: true }));
    }
  }, [kind, record?.status, rolesQuery.isLoading, verificationQuery.isLoading, navigate]);

  if (rolesQuery.isLoading || (kind && verificationQuery.isLoading)) {
    return (
      <SiteLayout>
        <div className="flex min-h-[50vh] items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      </SiteLayout>
    );
  }

  if (!kind || record?.status === "approved") {
    return (
      <SiteLayout>
        <div className="flex min-h-[50vh] items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      </SiteLayout>
    );
  }

  const editable = !record || record.status === "pending" || record.status === "more_info";

  return (
    <SiteLayout>
      <div className="mx-auto w-full max-w-3xl px-4 py-10 sm:py-14">
        <div className="mb-6 flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-xl bg-primary/10 text-primary">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-serif text-2xl font-semibold">Eligibility check</h1>
            <p className="text-sm text-muted-foreground">
              {PARTNER_KIND_LABELS[kind]} accounts are verified before the console unlocks.
            </p>
          </div>
        </div>

        {record ? <StatusPanel record={record} /> : null}

        {editable ? (
          <VerificationForm
            kind={kind}
            record={record}
            onSaved={() => verificationQuery.refetch()}
          />
        ) : (
          <Card className="mt-6">
            <CardHeader>
              <CardTitle className="text-base">Nothing further to do right now</CardTitle>
              <CardDescription>
                Our partnerships team is reviewing your submission. You&apos;ll get a notification and an
                email the moment a decision is made.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button variant="outline" onClick={() => verificationQuery.refetch()}>
                Refresh status
              </Button>
            </CardContent>
          </Card>
        )}

        {record ? (
          <PartnerVerificationDocuments verificationId={record.id} kind={kind} editable={editable} />
        ) : (
          <Card className="mt-6 border-dashed">
            <CardHeader>
              <CardTitle className="text-base">Supporting verification documents</CardTitle>
              <CardDescription>
                Submit your organisation details above first — then you can upload registration, tax and
                compliance documents here to speed up the review.
              </CardDescription>
            </CardHeader>
          </Card>
        )}

      </div>
    </SiteLayout>
  );
}

function StatusPanel({
  record,
}: {
  record: NonNullable<Awaited<ReturnType<typeof fetchMyVerification>>>;
}) {
  const Icon = STATUS_ICON[record.status];
  return (
    <Card className="border-l-4 border-l-primary">
      <CardHeader className="flex flex-row items-start gap-3 space-y-0">
        <Icon className="mt-0.5 h-5 w-5 text-primary" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle className="text-base">{record.organization_name}</CardTitle>
            <Badge className={STATUS_TONE[record.status]}>
              {VERIFICATION_STATUS_LABELS[record.status]}
            </Badge>
          </div>
          <CardDescription className="mt-1">
            Submitted {new Date(record.created_at).toLocaleDateString()}
            {record.reviewed_at
              ? ` · last reviewed ${new Date(record.reviewed_at).toLocaleDateString()}`
              : ""}
          </CardDescription>
          {record.reviewer_notes ? (
            <p className="mt-3 rounded-md bg-muted p-3 text-sm">
              <span className="font-medium">Reviewer note: </span>
              {record.reviewer_notes}
            </p>
          ) : null}
        </div>
      </CardHeader>
    </Card>
  );
}

function VerificationForm({
  kind,
  record,
  onSaved,
}: {
  kind: PartnerKind;
  record: Awaited<ReturnType<typeof fetchMyVerification>>;
  onSaved: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const [accepted, setAccepted] = useState(record?.declaration_accepted ?? false);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!accepted) {
      toast.error("Please confirm the declaration before submitting.");
      return;
    }
    const fd = new FormData(e.currentTarget);
    const str = (k: string) => {
      const v = String(fd.get(k) ?? "").trim();
      return v === "" ? null : v;
    };
    const num = (k: string) => {
      const v = str(k);
      return v === null ? null : Number(v);
    };

    const { data: userRes } = await supabase.auth.getUser();
    const uid = userRes.user?.id;
    if (!uid) {
      toast.error("Your session expired — please sign in again.");
      return;
    }

    const payload = {
      user_id: uid,
      partner_kind: kind,
      organization_name: String(fd.get("organization_name") ?? "").trim(),
      registration_number: str("registration_number"),
      tax_number: str("tax_number"),
      years_operating: num("years_operating"),
      website: str("website"),
      contact_person: str("contact_person"),
      contact_email: str("contact_email"),
      contact_phone: str("contact_phone"),
      physical_address: str("physical_address"),
      province: str("province"),
      properties_count: kind === "accommodation_provider" ? num("properties_count") : null,
      total_rooms: kind === "accommodation_provider" ? num("total_rooms") : null,
      fund_size: kind === "funder" ? num("fund_size") : null,
      focus_areas: kind === "funder" ? str("focus_areas") : null,
      declaration_accepted: true,
      status: "pending" as const,
    };

    setSaving(true);
    const { error } = record
      ? await supabase.from("partner_verifications").update(payload).eq("id", record.id)
      : await supabase.from("partner_verifications").insert(payload);
    setSaving(false);

    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Verification request submitted — we'll be in touch shortly.");
    onSaved();
  };

  return (
    <Card className="mt-6">
      <CardHeader>
        <CardTitle className="text-base">
          {record ? "Update your verification request" : "Request verification"}
        </CardTitle>
        <CardDescription>
          We check registration details before giving partners access to student and funding data.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
          <Field name="organization_name" label="Registered organisation name" required defaultValue={record?.organization_name} className="sm:col-span-2" />
          <Field name="registration_number" label="Company registration number" defaultValue={record?.registration_number ?? ""} />
          <Field name="tax_number" label="Tax / VAT number" defaultValue={record?.tax_number ?? ""} />
          <Field name="years_operating" label="Years operating" type="number" defaultValue={record?.years_operating ?? ""} />
          <Field name="website" label="Website" defaultValue={record?.website ?? ""} />
          <Field name="contact_person" label="Contact person" defaultValue={record?.contact_person ?? ""} />
          <Field name="contact_email" label="Contact email" type="email" defaultValue={record?.contact_email ?? ""} />
          <Field name="contact_phone" label="Contact phone" defaultValue={record?.contact_phone ?? ""} />
          <Field name="province" label="Province" defaultValue={record?.province ?? ""} />
          <div className="sm:col-span-2">
            <Label htmlFor="physical_address">Physical address</Label>
            <Textarea id="physical_address" name="physical_address" rows={2} defaultValue={record?.physical_address ?? ""} />
          </div>

          {kind === "accommodation_provider" ? (
            <>
              <Field name="properties_count" label="Number of properties" type="number" defaultValue={record?.properties_count ?? ""} />
              <Field name="total_rooms" label="Total rooms / beds" type="number" defaultValue={record?.total_rooms ?? ""} />
            </>
          ) : (
            <>
              <Field name="fund_size" label="Annual fund size (R)" type="number" defaultValue={record?.fund_size ?? ""} />
              <div className="sm:col-span-2">
                <Label htmlFor="focus_areas">Funding focus areas</Label>
                <Textarea id="focus_areas" name="focus_areas" rows={2} placeholder="e.g. engineering, accommodation top-ups, first-year students" defaultValue={record?.focus_areas ?? ""} />
              </div>
            </>
          )}

          <label className="flex items-start gap-3 rounded-md border p-3 text-sm sm:col-span-2">
            <Checkbox checked={accepted} onCheckedChange={(v) => setAccepted(v === true)} />
            <span className="text-muted-foreground">
              I confirm the details above are accurate, that I am authorised to represent this
              organisation, and that Grow-Link may verify them with the relevant authorities.
            </span>
          </label>

          <div className="sm:col-span-2">
            <Button type="submit" disabled={saving}>
              {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              {record ? "Resubmit for review" : "Submit for verification"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function Field({
  name,
  label,
  type = "text",
  required,
  defaultValue,
  className,
}: {
  name: string;
  label: string;
  type?: string;
  required?: boolean;
  defaultValue?: string | number | null;
  className?: string;
}) {
  return (
    <div className={className}>
      <Label htmlFor={name}>{label}</Label>
      <Input id={name} name={name} type={type} required={required} defaultValue={defaultValue ?? ""} />
    </div>
  );
}
