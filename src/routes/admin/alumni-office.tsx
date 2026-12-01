import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  AlertTriangle,
  Briefcase,
  CalendarDays,
  GraduationCap,
  HeartHandshake,
  Handshake,
  Megaphone,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { RequireModule } from "@/components/require-module";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Directory,
  Events,
  JobPosts,
  Mentorship,
  Outcomes,
  useUniversityAlumni,
  type Alumnus,
} from "@/components/university-alumni-tab";
import { PartnersPanel, usePartnerLinks, usePartners } from "@/components/alumni-office-partners";
import { OpportunitiesPanel, usePartnerSubmissions } from "@/components/alumni-office-opportunities";
import { MessagesPanel, type ComposeDraft } from "@/components/alumni-office-messages";
import { MentorMatchingPanel, useMentorRequests } from "@/components/alumni-office-mentoring";
import { needsMentorHelp } from "@/lib/alumni-office";
import { summariseOutcomes } from "@/lib/alumni";
import { useCan } from "@/lib/rbac";
import {
  createUniversityAccount,
  listUniversityAccounts,
  sendUniversityAccountReset,
} from "@/lib/university-accounts.functions";

type Search = { u?: string; tab?: string };
const TABS = ["overview", "graduates", "partners", "opportunities", "messages", "mentoring", "events", "jobs", "team"] as const;
type Tab = (typeof TABS)[number];

export const Route = createFileRoute("/admin/alumni-office")({
  validateSearch: (search: Record<string, unknown>): Search => ({
    u: typeof search.u === "string" ? search.u : undefined,
    tab: typeof search.tab === "string" && (TABS as readonly string[]).includes(search.tab) ? search.tab : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Graduate & Alumni Office — Grow-Link" },
      {
        name: "description",
        content:
          "University graduate and alumni offices manage graduate records, partners, university and partner opportunities, alumni messages, events and mentor matching in one place.",
      },
      { property: "og:title", content: "Graduate & Alumni Office — Grow-Link" },
      { property: "og:description", content: "Manage graduates, partners, alumni messages and mentor matching for your institution." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => (
    <RequireModule module="alumni_office">
      <AlumniOfficePage />
    </RequireModule>
  ),
});

function useMyInstitution() {
  return useQuery({
    queryKey: ["ao-my-institution"],
    queryFn: async (): Promise<string | null> => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return null;
      const { data } = await supabase
        .from("staff_university_assignments")
        .select("university_id")
        .eq("user_id", u.user.id)
        .maybeSingle();
      return (data?.university_id as string | undefined) ?? null;
    },
  });
}

function AlumniOfficePage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/admin/alumni-office" });
  const { isSuper, has, isLoading: rolesLoading } = useCan();
  const mine = useMyInstitution();
  const universities = useQuery({
    queryKey: ["ao-universities"],
    queryFn: async () => {
      const { data, error } = await supabase.from("universities").select("id, name, short_code").order("name");
      if (error) throw error;
      return data ?? [];
    },
  });

  // Office staff are locked to their own institution; Grow-Link admins may pick any.
  const locked = !isSuper && !!mine.data;
  const universityId = locked ? (mine.data as string) : search.u ?? mine.data ?? "";
  useEffect(() => {
    if (!locked && !search.u && !mine.isLoading && universities.data?.length && isSuper) {
      void navigate({ search: (s: Search) => ({ ...s, u: mine.data ?? universities.data![0]!.id }), replace: true });
    }
  }, [locked, search.u, mine.isLoading, mine.data, universities.data, isSuper, navigate]);

  const university = (universities.data ?? []).find((u) => u.id === universityId) ?? null;
  const tab = (search.tab as Tab | undefined) ?? "overview";
  const setTab = (t: string) => void navigate({ search: (s: Search) => ({ ...s, tab: t === "overview" ? undefined : t }), replace: true });
  const [draft, setDraft] = useState<ComposeDraft | null>(null);
  const compose = (d: ComposeDraft) => {
    setDraft(d);
    setTab("messages");
  };

  const alumni = useUniversityAlumni(universityId);
  const canManageTeam = isSuper || has("university_staff") || has("campus_admin");

  if (rolesLoading || mine.isLoading || universities.isLoading) {
    return <Skeleton className="h-64 w-full" />;
  }
  if (!universityId) {
    return (
      <Card className="mx-auto max-w-lg p-8 text-center">
        <p className="font-medium">Your account is not linked to an institution yet.</p>
        <p className="mt-1 text-sm text-muted-foreground">Ask your university's Grow-Link administrator to add you as alumni office staff.</p>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Graduate & Alumni Office"
        description={`${university?.name ?? "Your institution"} — graduates, partners, opportunities, messages, events, job posts and mentor matching.`}
      />

      {isSuper && (
        <Card>
          <CardContent className="flex flex-wrap items-center gap-3 p-4">
            <Label htmlFor="ao-uni" className="text-sm">Institution</Label>
            <Select value={universityId} onValueChange={(v) => void navigate({ search: (s: Search) => ({ ...s, u: v }) })}>
              <SelectTrigger id="ao-uni" className="max-w-md"><SelectValue placeholder="Choose an institution" /></SelectTrigger>
              <SelectContent>
                {(universities.data ?? []).map((u) => (
                  <SelectItem key={u.id} value={u.id}>{u.name}{u.short_code ? ` (${u.short_code})` : ""}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </CardContent>
        </Card>
      )}

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="h-auto flex-wrap justify-start">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="graduates">Graduates</TabsTrigger>
          <TabsTrigger value="partners">Partners</TabsTrigger>
          <TabsTrigger value="opportunities">Opportunities</TabsTrigger>
          <TabsTrigger value="messages">Messages</TabsTrigger>
          <TabsTrigger value="mentoring">Mentor matching</TabsTrigger>
          <TabsTrigger value="events">Events &amp; news</TabsTrigger>
          <TabsTrigger value="jobs">Alumni job posts</TabsTrigger>
          {canManageTeam && <TabsTrigger value="team">Office team</TabsTrigger>}
        </TabsList>

        <TabsContent value="overview" className="mt-4">
          <Overview universityId={universityId} alumni={alumni.data ?? []} loading={alumni.isLoading} onOpen={setTab} onCompose={compose} />
        </TabsContent>
        <TabsContent value="graduates" className="mt-4 space-y-4">
          <Directory
            universityId={universityId}
            universityName={university?.name ?? "your institution"}
            rows={alumni.data ?? []}
            loading={alumni.isLoading}
          />
          {alumni.isLoading ? null : <Outcomes rows={alumni.data ?? []} />}
        </TabsContent>
        <TabsContent value="partners" className="mt-4">
          <PartnersPanel universityId={universityId} alumni={alumni.data ?? []} />
        </TabsContent>
        <TabsContent value="opportunities" className="mt-4">
          <OpportunitiesPanel universityId={universityId} universityName={university?.name ?? "your university"} />
        </TabsContent>
        <TabsContent value="messages" className="mt-4">
          <MessagesPanel universityId={universityId} draft={draft} onDraftUsed={() => setDraft(null)} />
        </TabsContent>
        <TabsContent value="mentoring" className="mt-4 space-y-4">
          <MentorMatchingPanel universityId={universityId} alumni={alumni.data ?? []} onCompose={compose} />
          <Mentorship universityId={universityId} />
        </TabsContent>
        <TabsContent value="events" className="mt-4">
          <Events universityId={universityId} />
        </TabsContent>
        <TabsContent value="jobs" className="mt-4">
          <JobPosts universityId={universityId} />
        </TabsContent>
        {canManageTeam && (
          <TabsContent value="team" className="mt-4">
            <OfficeTeam universityId={universityId} />
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}

/* ------------------------------------------------------------- overview */

function Overview({
  universityId,
  alumni,
  loading,
  onOpen,
  onCompose,
}: {
  universityId: string;
  alumni: Alumnus[];
  loading: boolean;
  onOpen: (tab: string) => void;
  onCompose: (d: ComposeDraft) => void;
}) {
  const s = useMemo(() => summariseOutcomes(alumni), [alumni]);
  const partners = usePartners(universityId);
  const links = usePartnerLinks(universityId);
  const requests = useMentorRequests(universityId);
  const pendingJobs = useQuery({
    queryKey: ["ao-pending-jobs", universityId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("opportunities")
        .select("id, alumni!inner(university_id)")
        .eq("alumni.university_id", universityId)
        .eq("is_active", false);
      if (error) throw error;
      return data?.length ?? 0;
    },
  });
  const upcoming = useQuery({
    queryKey: ["ao-upcoming-events", universityId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("alumni_events")
        .select("id, title, starts_at, location")
        .eq("university_id", universityId)
        .eq("is_published", true)
        .gte("starts_at", new Date().toISOString())
        .order("starts_at")
        .limit(3);
      if (error) throw error;
      return data ?? [];
    },
  });
  const sent30 = useQuery({
    queryKey: ["ao-messages-30", universityId],
    queryFn: async () => {
      const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
      const { count, error } = await supabase
        .from("alumni_messages")
        .select("id", { count: "exact", head: true })
        .eq("university_id", universityId)
        .gte("sent_at", since);
      if (error) throw error;
      return count ?? 0;
    },
  });

  const partnerPosts = usePartnerSubmissions(universityId);
  const partnerWaiting = (partnerPosts.data ?? []).filter((o) => o.review_status === "pending").length;
  const toConfirm = alumni.filter((a) => !a.verified).length;
  const needMatch = (requests.data ?? []).filter((r) => needsMentorHelp(r)).length;
  const linkedGraduates = new Set((links.data ?? []).map((l) => l.alumni_id)).size;

  const attention = [
    toConfirm > 0 && { text: `${toConfirm} graduate${toConfirm === 1 ? "" : "s"} waiting for you to confirm them`, tab: "graduates" },
    partnerWaiting > 0 && { text: `${partnerWaiting} partner opportunit${partnerWaiting === 1 ? "y" : "ies"} waiting for approval`, tab: "opportunities" },
    (pendingJobs.data ?? 0) > 0 && { text: `${pendingJobs.data} alumni job post${pendingJobs.data === 1 ? "" : "s"} waiting for approval`, tab: "jobs" },
    needMatch > 0 && { text: `${needMatch} student${needMatch === 1 ? "" : "s"} need a mentor match`, tab: "mentoring" },
    s.total > 0 && s.joined < s.total && { text: `${s.total - s.joined} graduates have not joined Grow-Link yet — send invite links`, tab: "graduates" },
  ].filter(Boolean) as Array<{ text: string; tab: string }>;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi icon={GraduationCap} label="Graduates on record" value={loading ? "…" : s.total} hint={`${s.joined} joined Grow-Link`} />
        <Kpi icon={Briefcase} label="Employment rate" value={loading ? "…" : `${s.employmentRate}%`} hint={`${s.responseRate}% have reported`} />
        <Kpi icon={Handshake} label="Partners" value={partners.data?.length ?? "…"} hint={`${linkedGraduates} graduates linked`} />
        <Kpi icon={HeartHandshake} label="Mentors" value={loading ? "…" : s.mentors} hint={`${(requests.data ?? []).filter((r) => r.status === "accepted").length} mentorships accepted`} />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base"><AlertTriangle className="h-4 w-4 text-primary" aria-hidden /> Needs your attention</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {!attention.length ? (
              <p className="py-4 text-sm text-muted-foreground">All caught up.</p>
            ) : (
              attention.map((a) => (
                <div key={a.text} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm">
                  <span>{a.text}</span>
                  <Button size="sm" variant="outline" onClick={() => onOpen(a.tab)}>Open</Button>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Quick actions</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2 sm:grid-cols-2">
            <Button variant="outline" className="justify-start" onClick={() => onOpen("graduates")}><Users className="mr-2 h-4 w-4" /> Upload graduates</Button>
            <Button variant="outline" className="justify-start" onClick={() => onOpen("partners")}><Handshake className="mr-2 h-4 w-4" /> Add a partner</Button>
            <Button variant="outline" className="justify-start" onClick={() => onCompose({ kind: "event" })}><Megaphone className="mr-2 h-4 w-4" /> Message alumni</Button>
            <Button variant="outline" className="justify-start" onClick={() => onOpen("events")}><CalendarDays className="mr-2 h-4 w-4" /> Create an event</Button>
            <Button variant="outline" className="justify-start" onClick={() => onOpen("mentoring")}><UserCheck className="mr-2 h-4 w-4" /> Match mentors</Button>
            <Button variant="outline" className="justify-start" onClick={() => onOpen("opportunities")}><Briefcase className="mr-2 h-4 w-4" /> Post or approve opportunities</Button>
            <Button variant="outline" className="justify-start" onClick={() => onOpen("jobs")}><Briefcase className="mr-2 h-4 w-4" /> Review alumni job posts</Button>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Upcoming events</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {!(upcoming.data ?? []).length ? (
              <p className="text-sm text-muted-foreground">No upcoming published events.</p>
            ) : (
              (upcoming.data ?? []).map((e) => (
                <div key={e.id} className="rounded-md border p-3 text-sm">
                  <div className="font-medium">{e.title}</div>
                  <div className="text-xs text-muted-foreground">
                    {e.starts_at ? new Date(e.starts_at).toLocaleString("en-ZA", { dateStyle: "medium", timeStyle: "short" }) : ""}
                    {e.location ? ` · ${e.location}` : ""}
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Where graduates are</CardTitle>
            <CardDescription>{sent30.data ?? 0} messages sent in the last 30 days.</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-2 text-sm">
            <Row label="In work" value={s.inWork} />
            <Row label="Further study" value={s.furtherStudy} />
            <Row label="Looking for work" value={s.seeking} />
            <Row label="Not yet reported" value={s.byStatus.unknown ?? 0} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Kpi({ icon: Icon, label, value, hint }: { icon: React.ComponentType<{ className?: string }>; label: string; value: string | number; hint?: string }) {
  return (
    <Card>
      <CardContent className="flex items-start justify-between p-4">
        <div>
          <p className="text-xs uppercase tracking-wider text-muted-foreground">{label}</p>
          <p className="mt-1 font-serif text-2xl font-semibold">{value}</p>
          {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
        </div>
        <span className="grid h-9 w-9 place-items-center rounded-lg bg-primary/10 text-primary"><Icon className="h-4 w-4" /></span>
      </CardContent>
    </Card>
  );
}

function Row({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex justify-between rounded-md bg-muted/40 px-3 py-2">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium">{value}</span>
    </div>
  );
}

/* ----------------------------------------------------------------- team */

type StaffAccount = { userId: string; fullName: string | null; email: string | null; roles: string[]; since: string };

function OfficeTeam({ universityId }: { universityId: string }) {
  const qc = useQueryClient();
  const listFn = useServerFn(listUniversityAccounts);
  const createFn = useServerFn(createUniversityAccount);
  const resetFn = useServerFn(sendUniversityAccountReset);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");

  const accounts = useQuery({
    queryKey: ["up-accounts", universityId],
    queryFn: async (): Promise<StaffAccount[]> => (await listFn({ data: { universityId } })) as StaffAccount[],
  });
  const create = useMutation({
    mutationFn: async () => await createFn({ data: { universityId, fullName, email, role: "alumni_officer", departments: ["student_success"] } }),
    onSuccess: (res: { invited: boolean; emailed: boolean }) => {
      toast.success(
        res.emailed
          ? "Account ready — we emailed a one-time sign-in link that expires in 24 hours."
          : res.invited
            ? "Account created. Email delivery is not connected — use Send reset link to share a sign-in link."
            : "Existing login linked to this alumni office.",
      );
      setFullName("");
      setEmail("");
      void qc.invalidateQueries({ queryKey: ["up-accounts", universityId] });
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Could not create the account."),
  });
  const reset = useMutation({
    mutationFn: async (addr: string) => await resetFn({ data: { universityId, email: addr } }),
    onSuccess: (res: { emailed: boolean; link: string | null }) => {
      if (res.emailed) toast.success("Password reset link emailed.");
      else if (res.link) {
        void navigator.clipboard?.writeText(res.link);
        toast.success("Email is not connected — reset link copied to your clipboard.");
      }
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Could not send the reset link."),
  });

  const officers = (accounts.data ?? []).filter((a) => a.roles.includes("alumni_officer"));

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base"><UserPlus className="h-4 w-4 text-primary" aria-hidden /> Add alumni office staff</CardTitle>
          <CardDescription>
            Alumni office staff sign in at the Alumni Office sign-in page and see only this institution's graduates, partners and alumni activity — not housing, funding or student records.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
          <div className="space-y-1">
            <Label htmlFor="ao-name">Full name</Label>
            <Input id="ao-name" value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="ao-email">Work email</Label>
            <Input id="ao-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="flex items-end">
            <Button className="w-full" disabled={create.isPending} onClick={() => create.mutate()}>
              {create.isPending ? "Creating…" : "Create account"}
            </Button>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Alumni office staff</CardTitle>
        </CardHeader>
        <CardContent>
          {accounts.isLoading ? (
            <Skeleton className="h-20 w-full" />
          ) : !officers.length ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No alumni office staff yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>Access</TableHead>
                    <TableHead className="text-right">Password</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {officers.map((a) => (
                    <TableRow key={a.userId}>
                      <TableCell className="font-medium">{a.fullName ?? "—"}</TableCell>
                      <TableCell>{a.email ?? "—"}</TableCell>
                      <TableCell><Badge variant="secondary">Alumni office</Badge></TableCell>
                      <TableCell className="text-right">
                        <Button size="sm" variant="outline" disabled={!a.email || reset.isPending} onClick={() => a.email && reset.mutate(a.email)}>
                          Send reset link
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
