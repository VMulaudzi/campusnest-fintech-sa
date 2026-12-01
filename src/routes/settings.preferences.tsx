import { createFileRoute, useNavigate, redirect, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { SiteLayout } from "@/components/site-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InstitutionSelect } from "@/components/institution-picker";
import { Label } from "@/components/ui/label";

import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { fetchMyRoles, startPathOptionsForRoles } from "@/lib/rbac";
import { ClearTrailButton } from "@/components/clear-trail-button";
import { NavTrailDebug } from "@/components/nav-trail-debug";
import { toast } from "sonner";
import { ArrowLeft, Loader2, Save } from "lucide-react";

export const Route = createFileRoute("/settings/preferences")({
  ssr: false,
  beforeLoad: async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/auth" });
    return { user: data.user };
  },
  head: () => ({
    meta: [
      { title: "Edit your preferences — Grow-Link" },
      { name: "description", content: "Change your institution, campus, contact channels and the dashboard Grow-Link opens after you sign in." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PreferencesSettings,
});

function PreferencesSettings() {
  const navigate = useNavigate();
  const [saving, setSaving] = useState(false);

  const [universityId, setUniversityId] = useState("");
  const [campusId, setCampusId] = useState("");
  const [fieldOfStudy, setFieldOfStudy] = useState("");
  const [yearOfStudy, setYearOfStudy] = useState("");
  const [organizationName, setOrganizationName] = useState("");
  const [phone, setPhone] = useState("");
  const [startPath, setStartPath] = useState("/start");
  const [emailOptIn, setEmailOptIn] = useState(true);
  const [whatsappOptIn, setWhatsappOptIn] = useState(false);
  const [smsOptIn, setSmsOptIn] = useState(false);

  const me = useQuery({
    queryKey: ["preferences-me"],
    queryFn: async () => {
      const { data: userRes } = await supabase.auth.getUser();
      const uid = userRes.user?.id;
      if (!uid) return null;
      const [profile, sp, roles] = await Promise.all([
        supabase.from("profiles").select("full_name, organization_name, phone, onboarding_prefs").eq("id", uid).maybeSingle(),
        supabase
          .from("student_profiles")
          .select("student_type, university_id, campus_id, field_of_study, year_of_study, whatsapp_opt_in, sms_opt_in")
          .eq("user_id", uid)
          .maybeSingle(),
        fetchMyRoles(),
      ]);
      const p = profile.data;
      const prefs = (p?.onboarding_prefs ?? null) as
        | { start_path?: string; university_id?: string | null; campus_id?: string | null; field_of_study?: string | null; year_of_study?: number | string | null; notify?: { email?: boolean; whatsapp?: boolean; sms?: boolean } }
        | null;

      setOrganizationName(p?.organization_name ?? "");
      setPhone(p?.phone ?? "");
      setUniversityId(sp.data?.university_id ?? prefs?.university_id ?? "");
      setCampusId(sp.data?.campus_id ?? prefs?.campus_id ?? "");
      setFieldOfStudy(sp.data?.field_of_study ?? prefs?.field_of_study ?? "");
      setYearOfStudy(sp.data?.year_of_study != null ? String(sp.data.year_of_study) : prefs?.year_of_study != null ? String(prefs.year_of_study) : "");
      setStartPath(prefs?.start_path ?? "/start");
      setEmailOptIn(prefs?.notify?.email !== false);
      setWhatsappOptIn(sp.data?.whatsapp_opt_in ?? prefs?.notify?.whatsapp === true);
      setSmsOptIn(sp.data?.sms_opt_in ?? prefs?.notify?.sms === true);

      return { uid, profile: p, studentProfile: sp.data, roles, prefs };
    },
  });

  const unis = useQuery({
    queryKey: ["preferences-universities"],
    queryFn: async () => (await supabase.from("universities").select("id, name").order("name")).data ?? [],
  });
  const campuses = useQuery({
    queryKey: ["preferences-campuses", universityId],
    enabled: !!universityId,
    queryFn: async () =>
      (await supabase.from("campuses").select("id, name").eq("university_id", universityId).order("name")).data ?? [],
  });

  const roles = me.data?.roles ?? [];
  const startOptions = startPathOptionsForRoles(roles);
  const hasStudentProfile = !!me.data?.studentProfile;

  const save = async () => {
    const uid = me.data?.uid;
    if (!uid) return;
    setSaving(true);
    try {
      const prefs = {
        ...((me.data?.prefs ?? {}) as Record<string, unknown>),
        draft: false,
        start_path: startPath,
        university_id: universityId || null,
        campus_id: campusId || null,
        field_of_study: fieldOfStudy || null,
        year_of_study: yearOfStudy ? Number(yearOfStudy) : null,
        notify: { email: emailOptIn, whatsapp: whatsappOptIn, sms: smsOptIn },
      };
      const { error: pErr } = await supabase
        .from("profiles")
        .update({ onboarding_prefs: prefs, organization_name: organizationName || null, phone: phone || null })
        .eq("id", uid);
      if (pErr) throw pErr;

      if (hasStudentProfile) {
        const { error: sErr } = await supabase.from("student_profiles").upsert(
          {
            user_id: uid,
            full_name: me.data?.profile?.full_name ?? null,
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

      await me.refetch();
      toast.success("Preferences updated.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save your preferences.");
    } finally {
      setSaving(false);
    }
  };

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
      <div className="mx-auto max-w-2xl px-4 py-12">
        <Button variant="ghost" size="sm" asChild className="mb-4">
          <Link to="/start">
            <ArrowLeft className="mr-1 h-4 w-4" /> Back to start
          </Link>
        </Button>

        <div className="mb-8">
          <h1 className="font-serif text-3xl font-semibold">Your preferences</h1>
          <p className="mt-2 text-muted-foreground">Update your institution, campus, contact channels and where Grow-Link opens after you sign in.</p>
        </div>

        <div className="space-y-6">
          <Card className="shadow-soft">
            <CardHeader>
              <CardTitle className="font-serif text-xl">Institution &amp; campus</CardTitle>
              <CardDescription>Used to match you with residences, bursaries and opportunities.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label>Institution</Label>
                <InstitutionSelect
                  value={universityId}
                  onChange={(v) => {
                    setUniversityId(v);
                    setCampusId("");
                  }}
                  options={unis.data ?? []}
                  onCreated={() => unis.refetch().then(() => undefined)}
                  placeholder="Select your institution"
                />

              </div>
              {universityId ? (
                <div>
                  <Label>Campus</Label>
                  <Select value={campusId} onValueChange={setCampusId}>
                    <SelectTrigger><SelectValue placeholder="Select your campus" /></SelectTrigger>
                    <SelectContent>
                      {(campuses.data ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              ) : null}
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="field">Field of study</Label>
                  <Input id="field" value={fieldOfStudy} onChange={(e) => setFieldOfStudy(e.target.value)} placeholder="e.g. BCom Accounting" />
                </div>
                <div>
                  <Label htmlFor="year">Year of study</Label>
                  <Input id="year" type="number" min={1} max={8} value={yearOfStudy} onChange={(e) => setYearOfStudy(e.target.value)} />
                </div>
              </div>
              <div>
                <Label htmlFor="org">Organisation (if you represent one)</Label>
                <Input id="org" value={organizationName} onChange={(e) => setOrganizationName(e.target.value)} placeholder="Company, funder or institution name" />
              </div>
            </CardContent>
          </Card>

          <Card className="shadow-soft">
            <CardHeader>
              <CardTitle className="font-serif text-xl">Dashboard starting point</CardTitle>
              <CardDescription>The page Grow-Link opens right after you sign in.</CardDescription>
            </CardHeader>
            <CardContent>
              <Select value={startPath} onValueChange={setStartPath}>
                <SelectTrigger><SelectValue placeholder="Choose a starting page" /></SelectTrigger>
                <SelectContent>
                  {startOptions.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                </SelectContent>
              </Select>
              <p className="mt-2 text-xs text-muted-foreground">
                Only pages your account can access are listed. If access changes, we fall back to your start hub.
              </p>
            </CardContent>
          </Card>

          <Card className="shadow-soft">
            <CardHeader>
              <CardTitle className="font-serif text-xl">Staying in touch</CardTitle>
              <CardDescription>Application updates, maintenance progress and matched opportunities.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label htmlFor="phone">Mobile number</Label>
                <Input id="phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+27 82 000 0000" />
              </div>
              <div className="space-y-3 rounded-lg border border-border bg-muted/30 p-4">
                <label className="flex items-center gap-3 text-sm">
                  <Checkbox checked={emailOptIn} onCheckedChange={(v) => setEmailOptIn(v === true)} /> Email updates
                </label>
                <label className="flex items-center gap-3 text-sm">
                  <Checkbox checked={whatsappOptIn} onCheckedChange={(v) => setWhatsappOptIn(v === true)} /> WhatsApp updates
                </label>
                <label className="flex items-center gap-3 text-sm">
                  <Checkbox checked={smsOptIn} onCheckedChange={(v) => setSmsOptIn(v === true)} /> SMS updates
                </label>
              </div>
            </CardContent>
          </Card>

          <Card className="shadow-soft">
            <CardHeader>
              <CardTitle className="font-serif text-xl">Navigation history</CardTitle>
              <CardDescription>
                Grow-Link remembers the pages you visited so “Go back” can return you there — even after a refresh
                or after you close and reopen your browser. Clear it if you'd rather start fresh.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <ClearTrailButton label="Clear trail" />
              <NavTrailDebug />
            </CardContent>
          </Card>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button variant="ghost" onClick={() => navigate({ to: "/start" })} disabled={saving}>Cancel</Button>
            <Button onClick={save} disabled={saving}>
              {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
              Save preferences
            </Button>
          </div>
        </div>
      </div>
    </SiteLayout>
  );
}
