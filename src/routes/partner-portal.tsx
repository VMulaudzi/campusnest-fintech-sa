import { createFileRoute, Link, useHydrated } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Briefcase, ExternalLink, Handshake, LogOut, Pencil, Plus, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { signInWithPasswordUnblocked } from "@/lib/sign-in";
import { mustChangePassword } from "@/lib/rbac";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { OpportunityPostDialog } from "@/components/opportunity-post-dialog";
import { ReviewBadge } from "@/components/alumni-office-opportunities";
import { opportunityTypeLabel } from "@/lib/nexus-fields";
import { opportunityReviewState, type OpportunityDraft } from "@/lib/alumni-office";

type OpportunityType = Database["public"]["Enums"]["opportunity_type"];

export const Route = createFileRoute("/partner-portal")({
  head: () => ({
    meta: [
      { title: "University partner portal — Grow-Link" },
      {
        name: "description",
        content: "Employers and funders who partner with a university post jobs, internships and bursaries for its students and graduates. The university approves each post.",
      },
      { property: "og:title", content: "University partner portal — Grow-Link" },
      { property: "og:description", content: "Post opportunities for a partner university's students and graduates on Grow-Link Nexus." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PartnerPortalPage,
});

type Membership = {
  partner_id: string;
  alumni_partners: { id: string; name: string; industry: string | null; universities: { name: string } | null } | null;
};

type Opp = {
  id: string;
  title: string;
  type: OpportunityType;
  location: string | null;
  closes_at: string | null;
  application_url: string | null;
  description: string | null;
  is_active: boolean;
  review_status: string | null;
  review_note: string | null;
  source: string;
  created_at: string;
};

function PartnerPortalPage() {
  const hydrated = useHydrated();
  const me = useQuery({
    queryKey: ["partner-portal-me"],
    enabled: hydrated,
    queryFn: async () => (await supabase.auth.getUser()).data.user ?? null,
  });

  return (
    <div className="min-h-screen bg-background px-4 py-8">
      <div className="mx-auto max-w-4xl">
        {!hydrated || me.isLoading ? (
          <Skeleton className="h-64 w-full" />
        ) : me.data ? (
          <PartnerWorkspace userId={me.data.id} />
        ) : (
          <SignIn onSignedIn={() => void me.refetch()} />
        )}
      </div>
    </div>
  );
}

function SignIn({ onSignedIn }: { onSignedIn: () => void }) {
  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setLoading(true);
    setFormError(null);
    const { error } = await signInWithPasswordUnblocked(String(fd.get("email") ?? "").trim(), String(fd.get("password")));
    setLoading(false);
    if (error) {
      setFormError(error.message);
      return;
    }
    if (await mustChangePassword()) {
      window.location.assign("/change-password");
      return;
    }
    onSignedIn();
  };
  return (
    <Card className="mx-auto max-w-md">
      <CardHeader className="text-center">
        <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
          <Handshake className="h-6 w-6 text-primary" />
        </div>
        <CardTitle className="text-xl">University partner portal</CardTitle>
        <CardDescription>
          Post jobs, internships, bursaries and programmes for a partner university's students and graduates. The university approves each post.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="email">Work email</Label>
            <Input id="email" name="email" type="email" required autoComplete="email" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="password">Password</Label>
            <Input id="password" name="password" type="password" required autoComplete="current-password" />
          </div>
          {formError ? <p className="text-sm text-destructive">{formError}</p> : null}
          <Button type="submit" className="w-full" disabled={loading}>{loading ? "Signing in…" : "Sign in"}</Button>
        </form>
        <div className="mt-4 space-y-1 text-center text-sm text-muted-foreground">
          <p><Link to="/reset-password" className="text-primary underline underline-offset-2">Forgot your password?</Link></p>
          <p>No login yet? Ask the university's Graduate &amp; Alumni Office to add you as a partner.</p>
        </div>
      </CardContent>
    </Card>
  );
}

function PartnerWorkspace({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const memberships = useQuery({
    queryKey: ["partner-portal-memberships", userId],
    queryFn: async (): Promise<Membership[]> => {
      const { data, error } = await supabase
        .from("alumni_partner_members")
        .select("partner_id, alumni_partners(id, name, industry, universities(name))")
        .eq("user_id", userId);
      if (error) throw error;
      return ((data ?? []) as unknown as Membership[]).filter((m) => m.alumni_partners);
    },
  });
  const [chosen, setChosen] = useState<string>("");
  const signOut = async () => {
    await supabase.auth.signOut();
    qc.removeQueries({ queryKey: ["partner-portal-me"] });
    window.location.assign("/partner-portal");
  };

  if (memberships.isLoading) return <Skeleton className="h-64 w-full" />;
  const list = memberships.data ?? [];
  if (!list.length) {
    return (
      <Card className="mx-auto max-w-lg p-8 text-center">
        <p className="font-medium">This login is not linked to a university partner.</p>
        <p className="mt-1 text-sm text-muted-foreground">Ask the university's Graduate &amp; Alumni Office to add you to their partner list.</p>
        <Button variant="outline" className="mt-4" onClick={signOut}><LogOut className="mr-2 h-4 w-4" /> Sign out</Button>
      </Card>
    );
  }
  const current = list.find((m) => m.partner_id === chosen) ?? list[0]!;
  const partner = current.alumni_partners!;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-wider text-muted-foreground">University partner portal</p>
          <h1 className="font-serif text-2xl font-semibold">{partner.name}</h1>
          <p className="text-sm text-muted-foreground">Partner of {partner.universities?.name ?? "the university"}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {list.length > 1 && (
            <Select value={current.partner_id} onValueChange={setChosen}>
              <SelectTrigger className="w-64" aria-label="Choose partnership"><SelectValue /></SelectTrigger>
              <SelectContent>
                {list.map((m) => (
                  <SelectItem key={m.partner_id} value={m.partner_id}>
                    {m.alumni_partners!.name} — {m.alumni_partners!.universities?.name ?? "University"}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Button variant="outline" size="sm" onClick={signOut}><LogOut className="mr-2 h-4 w-4" /> Sign out</Button>
        </div>
      </div>
      <PartnerOpportunities
        key={partner.id}
        partnerId={partner.id}
        partnerName={partner.name}
        industry={partner.industry}
        universityName={partner.universities?.name ?? "the university"}
        userId={userId}
      />
    </div>
  );
}

function PartnerOpportunities({
  partnerId,
  partnerName,
  industry,
  universityName,
  userId,
}: {
  partnerId: string;
  partnerName: string;
  industry: string | null;
  universityName: string;
  userId: string;
}) {
  const qc = useQueryClient();
  const key = ["partner-portal-opps", partnerId];
  const [editing, setEditing] = useState<Opp | "new" | null>(null);
  const q = useQuery({
    queryKey: key,
    queryFn: async (): Promise<Opp[]> => {
      const { data, error } = await supabase
        .from("opportunities")
        .select("id, title, type, location, closes_at, application_url, description, is_active, review_status, review_note, source, created_at")
        .eq("alumni_partner_id", partnerId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Opp[];
    },
  });
  const refresh = () => void qc.invalidateQueries({ queryKey: key });

  const save = async (d: OpportunityDraft) => {
    const row = {
      title: d.title,
      type: d.type as OpportunityType,
      location: d.location || null,
      closes_at: d.closes_at || null,
      application_url: d.application_url,
      description: d.description || null,
      is_active: false,
      review_status: "pending",
    };
    if (editing && editing !== "new") {
      const { error } = await supabase.from("opportunities").update({ ...row, source: "employer" }).eq("id", editing.id);
      if (error) throw error;
    } else {
      const { error } = await supabase.from("opportunities").insert({
        ...row,
        provider_org: partnerName,
        sector: industry,
        source: "employer",
        posted_by: userId,
        alumni_partner_id: partnerId,
      });
      if (error) throw error;
    }
    toast.success(`Sent to ${universityName} for approval`);
    refresh();
  };
  const withdraw = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("opportunities").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Opportunity withdrawn");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const rows = q.data ?? [];
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 pb-3">
        <div>
          <CardTitle className="flex items-center gap-2 text-base"><Briefcase className="h-4 w-4 text-primary" aria-hidden /> Your opportunities</CardTitle>
          <CardDescription>
            {universityName} checks each post. Once approved, it goes live on Grow-Link Nexus and reaches matching students and graduates.
          </CardDescription>
        </div>
        <Button size="sm" onClick={() => setEditing("new")}><Plus className="mr-1 h-4 w-4" /> Post opportunity</Button>
      </CardHeader>
      <CardContent className="space-y-2">
        {q.isLoading ? (
          <Skeleton className="h-24 w-full" />
        ) : q.error ? (
          <p className="text-sm text-destructive">{(q.error as Error).message}</p>
        ) : !rows.length ? (
          <p className="py-8 text-center text-sm text-muted-foreground">Nothing posted yet. Post your first job, internship or bursary.</p>
        ) : (
          rows.map((o) => {
            const state = opportunityReviewState(o);
            const ownPost = o.source === "employer";
            const canEdit = ownPost && (state === "pending" || state === "rejected");
            return (
              <div key={o.id} className="flex flex-wrap items-start justify-between gap-2 rounded-md border p-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">{opportunityTypeLabel(o.type)}</Badge>
                    <ReviewBadge state={state} />
                    {!ownPost && <Badge variant="outline">Posted by the university</Badge>}
                  </div>
                  <div className="mt-1 font-medium">{o.title}</div>
                  <div className="text-xs text-muted-foreground">
                    {[o.location, o.closes_at ? `Closes ${new Date(o.closes_at).toLocaleDateString("en-ZA")}` : "No confirmed closing date"].filter(Boolean).join(" · ")}
                  </div>
                  {state === "rejected" && o.review_note && (
                    <p className="mt-1 text-sm text-destructive">The university said: {o.review_note}</p>
                  )}
                  {o.application_url && (
                    <a href={o.application_url} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs text-primary underline">
                      Apply link <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
                {ownPost && (
                  <div className="flex gap-1">
                    {canEdit && (
                      <Button size="sm" variant="outline" onClick={() => setEditing(o)}>
                        <Pencil className="mr-1 h-4 w-4" /> {state === "rejected" ? "Fix and resend" : "Edit"}
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label="Withdraw opportunity"
                      onClick={() => confirm(`Withdraw “${o.title}”?`) && withdraw.mutate(o.id)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </CardContent>
      {editing && (
        <OpportunityPostDialog
          title={editing === "new" ? "Post an opportunity" : "Edit and resend for approval"}
          description={`${universityName} reviews it before students and graduates can see it.`}
          submitLabel="Send for approval"
          initial={
            editing === "new"
              ? undefined
              : {
                  title: editing.title,
                  type: editing.type,
                  location: editing.location ?? "",
                  closes_at: editing.closes_at ?? "",
                  application_url: editing.application_url ?? "",
                  description: editing.description ?? "",
                }
          }
          onSubmit={save}
          onClose={() => setEditing(null)}
        />
      )}
    </Card>
  );
}
