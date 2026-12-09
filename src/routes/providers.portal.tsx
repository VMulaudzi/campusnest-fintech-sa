import { useEffect, useState } from "react";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ProviderDocumentChecklist } from "@/components/provider-document-checklist";
import { ProviderJobsCard } from "@/components/provider-jobs-card";
import { ProviderAvailabilityCard } from "@/components/provider-availability-card";
import { supabase } from "@/integrations/supabase/client";
import { Wrench } from "lucide-react";
import {
  ContractorReviewList,
  Stars,
  summarise,
  useContractorReviews,
} from "@/components/contractor-reviews";

function MyReviewsCard({ providerId }: { providerId: string }) {
  const q = useContractorReviews(providerId);
  const list = q.data ?? [];
  const s = summarise(list);
  return (
    <Card>
      <CardHeader>
        <CardTitle>My reviews</CardTitle>
        <CardDescription>
          {s ? (
            <span className="inline-flex items-center gap-2">
              <Stars value={s.avg} /> {s.avg} out of 5 from {s.count} landlord review
              {s.count === 1 ? "" : "s"}
            </span>
          ) : (
            "Landlords can rate you once a job is paid. Reviews are shown to other landlords."
          )}
        </CardDescription>
      </CardHeader>
      <CardContent>{q.isLoading ? null : <ContractorReviewList list={list} />}</CardContent>
    </Card>
  );
}

export const Route = createFileRoute("/providers/portal")({
  ssr: false,
  beforeLoad: async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/auth" });
  },
  head: () => ({
    meta: [
      { title: "Contractor Portal — Grow-Link" },
      {
        name: "description",
        content:
          "Manage your Grow-Link contractor listing, keep your contact details current and upload the documents we verify before landlords can hire you.",
      },
      { property: "og:title", content: "Contractor Portal — Grow-Link" },
      {
        property: "og:description",
        content: "Manage your contractor listing and upload verification documents.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Page,
});

type Listing = {
  id: string;
  name: string;
  trade: string | null;
  contact_person: string | null;
  email: string | null;
  phone: string | null;
  service_areas: string | null;
  about: string | null;
  hourly_rate: number | null;
  registration_status: string;
  is_directory_listed: boolean;
  accepts_new_jobs: boolean;
  retainer_requested: boolean;
  retainer_requested_amount: number | null;
  retainer_request_notes: string | null;
  retainer_request_status: string;
  is_on_retainer: boolean;
  retainer_monthly_amount: number | null;
};

const STATUS: Record<string, { label: string; hint: string }> = {
  pending: {
    label: "Awaiting review",
    hint: "We're checking your details. Upload your documents below to speed this up.",
  },
  approved: {
    label: "Approved",
    hint: "You're listed in the directory and landlords can add you as a preferred provider.",
  },
  declined: {
    label: "Not approved",
    hint: "Your listing isn't live. Update your details and documents, then contact us.",
  },
};

function Page() {
  const qc = useQueryClient();
  const listingQ = useQuery({
    queryKey: ["my-provider-listing"],
    queryFn: async (): Promise<Listing | null> => {
      const { data: userRes } = await supabase.auth.getUser();
      const uid = userRes.user?.id;
      if (!uid) return null;
      const { data, error } = await supabase
        .from("service_providers")
        .select(
          "id, name, trade, contact_person, email, phone, service_areas, about, hourly_rate, registration_status, is_directory_listed, accepts_new_jobs, retainer_requested, retainer_requested_amount, retainer_request_notes, retainer_request_status, is_on_retainer, retainer_monthly_amount",
        )
        .eq("account_user_id", uid)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return (data as Listing | null) ?? null;
    },
  });

  const listing = listingQ.data ?? null;
  const [form, setForm] = useState<Partial<Listing>>({});
  useEffect(() => {
    if (listing) setForm(listing);
  }, [listing]);

  const save = useMutation({
    mutationFn: async () => {
      if (!listing) return;
      const rate = Number(String(form.hourly_rate ?? "").replace(/[^\d.]/g, ""));
      const { error } = await supabase
        .from("service_providers")
        .update({
          name: String(form.name ?? "")
            .trim()
            .slice(0, 160),
          trade:
            String(form.trade ?? "")
              .trim()
              .slice(0, 120) || null,
          contact_person:
            String(form.contact_person ?? "")
              .trim()
              .slice(0, 120) || null,
          phone:
            String(form.phone ?? "")
              .trim()
              .slice(0, 40) || null,
          service_areas:
            String(form.service_areas ?? "")
              .trim()
              .slice(0, 300) || null,
          about:
            String(form.about ?? "")
              .trim()
              .slice(0, 2000) || null,
          hourly_rate: Number.isFinite(rate) && rate > 0 ? rate : null,
        })
        .eq("id", listing.id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("Details saved");
      void qc.invalidateQueries({ queryKey: ["my-provider-listing"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (listingQ.isLoading) {
    return (
      <main id="main-content" className="mx-auto max-w-3xl px-4 py-16 text-muted-foreground">
        Loading…
      </main>
    );
  }

  if (!listing) {
    return (
      <main id="main-content" className="mx-auto max-w-3xl px-4 py-16">
        <Card>
          <CardHeader>
            <CardTitle>No provider listing yet</CardTitle>
            <CardDescription>
              This account isn't linked to a contractor listing. Register your business first and
              we'll connect it to your login.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild>
              <Link to="/providers/register">Register my business</Link>
            </Button>
          </CardContent>
        </Card>
      </main>
    );
  }

  const status = STATUS[listing.registration_status] ?? STATUS["pending"]!;

  return (
    <main id="main-content" className="mx-auto w-full max-w-3xl px-4 py-10 sm:py-14">
      <div className="mb-2 flex items-center gap-3">
        <Wrench className="h-6 w-6 text-primary" aria-hidden />
        <h1 className="font-serif text-3xl font-semibold">Contractor Portal</h1>
      </div>
      <div className="mb-8 flex flex-wrap items-center gap-2 text-muted-foreground">
        <Badge variant={listing.registration_status === "approved" ? "default" : "outline"}>
          {status.label}
        </Badge>
        <span className="text-sm">{status.hint}</span>
      </div>

      <div className="grid gap-6">
        <ProviderJobsCard contactPerson={listing.contact_person ?? listing.name} />
        <MyReviewsCard providerId={listing.id} />
        <ProviderAvailabilityCard listing={listing} />
        <Card>
          <CardHeader>
            <CardTitle>Directory listing</CardTitle>
            <CardDescription>
              This is what landlords see when they look for a contractor in your area.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              className="grid gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                save.mutate();
              }}
            >
              <div className="grid gap-2">
                <Label htmlFor="p-name">Company name</Label>
                <Input
                  id="p-name"
                  value={String(form.name ?? "")}
                  maxLength={160}
                  required
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="grid gap-2">
                  <Label htmlFor="p-trade">Trade</Label>
                  <Input
                    id="p-trade"
                    value={String(form.trade ?? "")}
                    onChange={(e) => setForm((f) => ({ ...f, trade: e.target.value }))}
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="p-contact">Contact person</Label>
                  <Input
                    id="p-contact"
                    value={String(form.contact_person ?? "")}
                    onChange={(e) => setForm((f) => ({ ...f, contact_person: e.target.value }))}
                  />
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="grid gap-2">
                  <Label htmlFor="p-phone">Contact number</Label>
                  <Input
                    id="p-phone"
                    inputMode="tel"
                    value={String(form.phone ?? "")}
                    onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="p-rate">Hourly rate (ZAR)</Label>
                  <Input
                    id="p-rate"
                    inputMode="decimal"
                    value={String(form.hourly_rate ?? "")}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, hourly_rate: e.target.value as unknown as number }))
                    }
                  />
                </div>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="p-areas">Areas you cover</Label>
                <Input
                  id="p-areas"
                  value={String(form.service_areas ?? "")}
                  placeholder="Polokwane, Mankweng, Seshego"
                  onChange={(e) => setForm((f) => ({ ...f, service_areas: e.target.value }))}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="p-about">About your business</Label>
                <Textarea
                  id="p-about"
                  rows={4}
                  value={String(form.about ?? "")}
                  onChange={(e) => setForm((f) => ({ ...f, about: e.target.value }))}
                />
              </div>
              <p className="text-xs text-muted-foreground">
                Your email ({listing.email}) is your sign-in address and can't be changed here.
              </p>
              <Button type="submit" disabled={save.isPending} className="justify-self-start">
                {save.isPending ? "Saving…" : "Save details"}
              </Button>
            </form>
          </CardContent>
        </Card>

        <ProviderDocumentChecklist />
      </div>
    </main>
  );
}
