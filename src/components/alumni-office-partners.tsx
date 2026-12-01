import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Briefcase, Download, ExternalLink, KeyRound, Link2, Pencil, Plus, Search, Trash2, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { useServerFn } from "@tanstack/react-start";
import { OpportunityPostDialog } from "@/components/opportunity-post-dialog";
import { ReviewBadge } from "@/components/alumni-office-opportunities";
import { createPartnerLogin, sendPartnerLoginReset } from "@/lib/alumni-partner-accounts.functions";
import { PARTNER_KINDS, PARTNER_RELATIONSHIPS, opportunityReviewState, partnerKindLabel, relationshipLabel, type OpportunityDraft } from "@/lib/alumni-office";
import { opportunityTypeLabel } from "@/lib/nexus-fields";
import { downloadCSV } from "@/lib/table-export";
import type { Alumnus } from "@/components/university-alumni-tab";

export type Partner = Database["public"]["Tables"]["alumni_partners"]["Row"];
export type PartnerLink = Database["public"]["Tables"]["alumni_partner_links"]["Row"];
type OpportunityType = Database["public"]["Enums"]["opportunity_type"];

const fmtDate = (v: string | null | undefined) => (v ? new Date(v).toLocaleDateString("en-ZA") : "—");
const isHttp = (v: string) => /^https?:\/\/\S+$/i.test(v);

export function usePartners(universityId: string) {
  return useQuery({
    queryKey: ["ao-partners", universityId],
    enabled: !!universityId,
    queryFn: async (): Promise<Partner[]> => {
      const { data, error } = await supabase
        .from("alumni_partners")
        .select("*")
        .eq("university_id", universityId)
        .order("name");
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function usePartnerLinks(universityId: string) {
  return useQuery({
    queryKey: ["ao-partner-links", universityId],
    enabled: !!universityId,
    queryFn: async (): Promise<PartnerLink[]> => {
      const { data, error } = await supabase
        .from("alumni_partner_links")
        .select("*")
        .eq("university_id", universityId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function PartnersPanel({ universityId, alumni }: { universityId: string; alumni: Alumnus[] }) {
  const partners = usePartners(universityId);
  const links = usePartnerLinks(universityId);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState<Partial<Partner> | null>(null);

  const alumniById = useMemo(() => new Map(alumni.map((a) => [a.id, a])), [alumni]);
  const countByPartner = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of links.data ?? []) m.set(l.partner_id, (m.get(l.partner_id) ?? 0) + 1);
    return m;
  }, [links.data]);

  const list = (partners.data ?? []).filter((p) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return [p.name, p.industry, p.contact_name, partnerKindLabel(p.kind)].join(" ").toLowerCase().includes(q);
  });
  const current = (partners.data ?? []).find((p) => p.id === selected) ?? null;

  const exportLinks = () => {
    const byId = new Map((partners.data ?? []).map((p) => [p.id, p]));
    downloadCSV(`alumni-partner-links-${new Date().toISOString().slice(0, 10)}`, links.data ?? [], [
      { header: "Partner", value: (l) => byId.get(l.partner_id)?.name },
      { header: "Partner type", value: (l) => partnerKindLabel(byId.get(l.partner_id)?.kind) },
      { header: "Graduate", value: (l) => alumniById.get(l.alumni_id)?.full_name },
      { header: "Graduation year", value: (l) => alumniById.get(l.alumni_id)?.graduation_year },
      { header: "Field of study", value: (l) => alumniById.get(l.alumni_id)?.field_of_study },
      { header: "Relationship", value: (l) => relationshipLabel(l.relationship) },
      { header: "Started", value: (l) => l.started_on },
      { header: "Ended", value: (l) => l.ended_on },
    ]);
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
      <Card>
        <CardHeader className="space-y-3 pb-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <CardTitle className="text-base">Partners</CardTitle>
              <CardDescription>Employers, funders and bodies that take on your graduates.</CardDescription>
            </div>
            <Button size="sm" onClick={() => setEditing({ kind: "employer", is_active: true })}>
              <Plus className="mr-1 h-4 w-4" /> Add
            </Button>
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" aria-hidden />
            <Input className="pl-8" placeholder="Search partners" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search partners" />
          </div>
        </CardHeader>
        <CardContent className="space-y-2">
          {partners.isLoading ? (
            <Skeleton className="h-32 w-full" />
          ) : partners.error ? (
            <p className="text-sm text-destructive">{(partners.error as Error).message}</p>
          ) : !list.length ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              {partners.data?.length ? "No partners match your search." : "No partners yet. Add the first employer or funder you work with."}
            </p>
          ) : (
            list.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelected(p.id)}
                className={`w-full rounded-md border p-3 text-left transition hover:border-primary/50 ${selected === p.id ? "border-primary bg-primary/5" : ""}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-medium">{p.name}</span>
                  {!p.is_active && <Badge variant="secondary">Inactive</Badge>}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <Badge variant="outline">{partnerKindLabel(p.kind)}</Badge>
                  {p.industry && <span>{p.industry}</span>}
                  <span className="inline-flex items-center gap-1"><Users className="h-3 w-3" aria-hidden /> {countByPartner.get(p.id) ?? 0} graduates</span>
                </div>
              </button>
            ))
          )}
          {(links.data?.length ?? 0) > 0 && (
            <Button variant="outline" size="sm" className="w-full" onClick={exportLinks}>
              <Download className="mr-1 h-4 w-4" /> Export graduates by partner
            </Button>
          )}
        </CardContent>
      </Card>

      {current ? (
        <PartnerDetail
          key={current.id}
          partner={current}
          universityId={universityId}
          alumni={alumni}
          links={(links.data ?? []).filter((l) => l.partner_id === current.id)}
          onEdit={() => setEditing(current)}
          onDeleted={() => setSelected(null)}
        />
      ) : (
        <Card className="flex items-center justify-center p-10 text-center text-sm text-muted-foreground">
          Choose a partner to see the graduates linked to them, link more graduates or post an opportunity.
        </Card>
      )}

      {editing && (
        <PartnerDialog
          universityId={universityId}
          value={editing}
          onClose={(id) => {
            setEditing(null);
            if (id) setSelected(id);
          }}
        />
      )}
    </div>
  );
}

function PartnerDialog({
  universityId,
  value,
  onClose,
}: {
  universityId: string;
  value: Partial<Partner>;
  onClose: (savedId?: string) => void;
}) {
  const qc = useQueryClient();
  const [f, setF] = useState({
    name: value.name ?? "",
    kind: value.kind ?? "employer",
    industry: value.industry ?? "",
    contact_name: value.contact_name ?? "",
    contact_email: value.contact_email ?? "",
    contact_phone: value.contact_phone ?? "",
    website: value.website ?? "",
    notes: value.notes ?? "",
    is_active: value.is_active ?? true,
  });
  const save = useMutation({
    mutationFn: async () => {
      if (f.name.trim().length < 2) throw new Error("Enter the partner's name.");
      const email = f.contact_email.trim().toLowerCase();
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("The contact email does not look right.");
      const site = f.website.trim();
      if (site && !isHttp(site)) throw new Error("The website must start with https://");
      const row = {
        name: f.name.trim(),
        kind: f.kind,
        industry: f.industry.trim() || null,
        contact_name: f.contact_name.trim() || null,
        contact_email: email || null,
        contact_phone: f.contact_phone.trim() || null,
        website: site || null,
        notes: f.notes.trim() || null,
        is_active: f.is_active,
      };
      if (value.id) {
        const { error } = await supabase.from("alumni_partners").update(row).eq("id", value.id);
        if (error) throw error;
        return value.id;
      }
      const { data, error } = await supabase
        .from("alumni_partners")
        .insert({ ...row, university_id: universityId })
        .select("id")
        .single();
      if (error) {
        if (error.code === "23505") throw new Error("A partner with this name already exists.");
        throw error;
      }
      return data.id;
    },
    onSuccess: (id) => {
      toast.success(value.id ? "Partner updated" : "Partner added");
      void qc.invalidateQueries({ queryKey: ["ao-partners", universityId] });
      onClose(id);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{value.id ? "Edit partner" : "Add a partner"}</DialogTitle>
          <DialogDescription>Only your institution's alumni office and university staff can see partner details.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="pt-name">Organisation name</Label>
            <Input id="pt-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="pt-kind">Type</Label>
            <Select value={f.kind} onValueChange={(v) => setF({ ...f, kind: v })}>
              <SelectTrigger id="pt-kind"><SelectValue /></SelectTrigger>
              <SelectContent>
                {PARTNER_KINDS.map((k) => <SelectItem key={k.id} value={k.id}>{k.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="pt-industry">Industry</Label>
            <Input id="pt-industry" value={f.industry} onChange={(e) => setF({ ...f, industry: e.target.value })} placeholder="e.g. Mining, Education" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="pt-contact">Contact person</Label>
            <Input id="pt-contact" value={f.contact_name} onChange={(e) => setF({ ...f, contact_name: e.target.value })} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="pt-phone">Phone</Label>
            <Input id="pt-phone" value={f.contact_phone} onChange={(e) => setF({ ...f, contact_phone: e.target.value })} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="pt-email">Email</Label>
            <Input id="pt-email" type="email" value={f.contact_email} onChange={(e) => setF({ ...f, contact_email: e.target.value })} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="pt-site">Website</Label>
            <Input id="pt-site" value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} placeholder="https://" />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="pt-notes">Notes</Label>
            <Textarea id="pt-notes" rows={3} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
          </div>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input type="checkbox" checked={f.is_active} onChange={(e) => setF({ ...f, is_active: e.target.checked })} />
            Active partner
          </label>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onClose()}>Cancel</Button>
          <Button onClick={() => save.mutate()} disabled={save.isPending}>{save.isPending ? "Saving…" : "Save partner"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PartnerDetail({
  partner,
  universityId,
  alumni,
  links,
  onEdit,
  onDeleted,
}: {
  partner: Partner;
  universityId: string;
  alumni: Alumnus[];
  links: PartnerLink[];
  onEdit: () => void;
  onDeleted: () => void;
}) {
  const qc = useQueryClient();
  const alumniById = useMemo(() => new Map(alumni.map((a) => [a.id, a])), [alumni]);
  const [find, setFind] = useState("");
  const [pick, setPick] = useState("");
  const [rel, setRel] = useState("employed");
  const [started, setStarted] = useState("");
  const [postOpen, setPostOpen] = useState(false);

  const linkKey = ["ao-partner-links", universityId];
  const matches = useMemo(() => {
    const q = find.trim().toLowerCase();
    if (q.length < 2) return [];
    return alumni
      .filter((a) => [a.full_name, a.email, a.student_number, a.field_of_study].join(" ").toLowerCase().includes(q))
      .slice(0, 8);
  }, [alumni, find]);

  const addLink = useMutation({
    mutationFn: async () => {
      if (!pick) throw new Error("Search for a graduate and choose them first.");
      const { error } = await supabase.from("alumni_partner_links").insert({
        partner_id: partner.id,
        alumni_id: pick,
        university_id: universityId,
        relationship: rel,
        started_on: started || null,
      });
      if (error) {
        if (error.code === "23505") throw new Error("This graduate is already linked to this partner that way.");
        throw error;
      }
    },
    onSuccess: () => {
      toast.success("Graduate linked");
      setPick("");
      setFind("");
      setStarted("");
      void qc.invalidateQueries({ queryKey: linkKey });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const removeLink = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("alumni_partner_links").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: linkKey }),
    onError: (e: Error) => toast.error(e.message),
  });
  const removePartner = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("alumni_partners").delete().eq("id", partner.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Partner removed");
      void qc.invalidateQueries({ queryKey: ["ao-partners", universityId] });
      void qc.invalidateQueries({ queryKey: linkKey });
      onDeleted();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const opps = useQuery({
    queryKey: ["ao-partner-opps", partner.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("opportunities")
        .select("id, title, type, location, closes_at, application_url, is_active, review_status, source, created_at")
        .eq("alumni_partner_id", partner.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
  const toggleOpp = useMutation({
    mutationFn: async ({ id, active }: { id: string; active: boolean }) => {
      const { error } = await supabase.from("opportunities").update({ is_active: active }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["ao-partner-opps", partner.id] }),
    onError: (e: Error) => toast.error(e.message),
  });

  const postForPartner = async (d: OpportunityDraft) => {
    const { data: u } = await supabase.auth.getUser();
    const { error } = await supabase.from("opportunities").insert({
      title: d.title,
      type: d.type as OpportunityType,
      provider_org: partner.name,
      sector: partner.industry,
      location: d.location || null,
      closes_at: d.closes_at || null,
      application_url: d.application_url,
      description: d.description || null,
      is_active: true,
      source: "admin",
      posted_by: u.user?.id ?? null,
      alumni_partner_id: partner.id,
    });
    if (error) throw error;
    toast.success("Posted — it is now live on Nexus");
    void qc.invalidateQueries({ queryKey: ["ao-partner-opps", partner.id] });
  };

  const picked = pick ? alumniById.get(pick) : null;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 pb-3">
          <div className="min-w-0">
            <CardTitle className="text-lg">{partner.name}</CardTitle>
            <CardDescription>
              {partnerKindLabel(partner.kind)}
              {partner.industry ? ` · ${partner.industry}` : ""}
            </CardDescription>
          </div>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={onEdit}><Pencil className="mr-1 h-4 w-4" /> Edit</Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => confirm(`Remove ${partner.name}? Graduate links to this partner are removed too.`) && removePartner.mutate()}
              aria-label="Remove partner"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        </CardHeader>
        <CardContent className="grid gap-2 text-sm sm:grid-cols-2">
          <div><span className="text-muted-foreground">Contact: </span>{partner.contact_name ?? "—"}</div>
          <div><span className="text-muted-foreground">Phone: </span>{partner.contact_phone ?? "—"}</div>
          <div className="truncate"><span className="text-muted-foreground">Email: </span>{partner.contact_email ?? "—"}</div>
          <div className="truncate">
            <span className="text-muted-foreground">Website: </span>
            {partner.website ? (
              <a href={partner.website} target="_blank" rel="noreferrer" className="text-primary underline">{partner.website.replace(/^https?:\/\//, "")}</a>
            ) : "—"}
          </div>
          {partner.notes && <p className="text-muted-foreground sm:col-span-2">{partner.notes}</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base"><Link2 className="h-4 w-4 text-primary" aria-hidden /> Linked graduates ({links.length})</CardTitle>
          <CardDescription>Record which graduates work, train or are sponsored here.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-2 rounded-md border bg-muted/30 p-3 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,0.9fr)_auto]">
            <div className="relative">
              <Label htmlFor="pl-find" className="sr-only">Find a graduate</Label>
              <Input
                id="pl-find"
                placeholder={picked ? picked.full_name : "Find a graduate by name or email"}
                value={find}
                onChange={(e) => { setFind(e.target.value); setPick(""); }}
              />
              {matches.length > 0 && !pick && (
                <div className="absolute z-20 mt-1 w-full overflow-hidden rounded-md border bg-popover shadow-md">
                  {matches.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      className="block w-full px-3 py-2 text-left text-sm hover:bg-muted"
                      onClick={() => { setPick(a.id); setFind(a.full_name); }}
                    >
                      <span className="font-medium">{a.full_name}</span>
                      <span className="ml-2 text-xs text-muted-foreground">{[a.graduation_year, a.field_of_study].filter(Boolean).join(" · ")}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <Select value={rel} onValueChange={setRel}>
              <SelectTrigger aria-label="Relationship"><SelectValue /></SelectTrigger>
              <SelectContent>
                {PARTNER_RELATIONSHIPS.map((r) => <SelectItem key={r.id} value={r.id}>{r.label}</SelectItem>)}
              </SelectContent>
            </Select>
            <Input type="date" aria-label="Start date" value={started} onChange={(e) => setStarted(e.target.value)} />
            <Button onClick={() => addLink.mutate()} disabled={addLink.isPending || !pick}>Link</Button>
          </div>

          {!links.length ? (
            <p className="py-4 text-center text-sm text-muted-foreground">No graduates linked yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Graduate</TableHead>
                    <TableHead>Relationship</TableHead>
                    <TableHead>Started</TableHead>
                    <TableHead className="text-right">Remove</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {links.map((l) => {
                    const a = alumniById.get(l.alumni_id);
                    return (
                      <TableRow key={l.id}>
                        <TableCell>
                          <div className="font-medium">{a?.full_name ?? "Graduate"}</div>
                          <div className="text-xs text-muted-foreground">{[a?.graduation_year, a?.field_of_study].filter(Boolean).join(" · ")}</div>
                        </TableCell>
                        <TableCell><Badge variant="outline">{relationshipLabel(l.relationship)}</Badge></TableCell>
                        <TableCell className="text-sm">{fmtDate(l.started_on)}</TableCell>
                        <TableCell className="text-right">
                          <Button size="sm" variant="ghost" aria-label="Remove link" onClick={() => removeLink.mutate(l.id)}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <PartnerLogins partner={partner} />

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 pb-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base"><Briefcase className="h-4 w-4 text-primary" aria-hidden /> Opportunities from this partner</CardTitle>
            <CardDescription>
              Listings you post go live on Nexus straight away. Listings the partner posts wait for approval in the Opportunities tab.
            </CardDescription>
          </div>
          <Button size="sm" onClick={() => setPostOpen(true)}><Plus className="mr-1 h-4 w-4" /> Post opportunity</Button>
        </CardHeader>
        <CardContent className="space-y-2">
          {opps.isLoading ? (
            <Skeleton className="h-16 w-full" />
          ) : !(opps.data ?? []).length ? (
            <p className="py-4 text-center text-sm text-muted-foreground">No opportunities posted for this partner yet.</p>
          ) : (
            (opps.data ?? []).map((o) => {
              const state = opportunityReviewState(o);
              return (
                <div key={o.id} className="flex flex-wrap items-start justify-between gap-2 rounded-md border p-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline">{opportunityTypeLabel(o.type)}</Badge>
                      <ReviewBadge state={state} />
                      {o.source === "employer" && <Badge variant="outline">Posted by partner</Badge>}
                    </div>
                    <div className="mt-1 font-medium">{o.title}</div>
                    <div className="text-xs text-muted-foreground">
                      {[o.location, o.closes_at ? `Closes ${fmtDate(o.closes_at)}` : "No confirmed closing date"].filter(Boolean).join(" · ")}
                    </div>
                    {o.application_url && (
                      <a href={o.application_url} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs text-primary underline">
                        Apply link <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                  {state === "live" || state === "hidden" ? (
                    <Button size="sm" variant="outline" onClick={() => toggleOpp.mutate({ id: o.id, active: state !== "live" })}>
                      {state === "live" ? "Hide" : "Make live"}
                    </Button>
                  ) : (
                    <span className="text-xs text-muted-foreground">Review in the Opportunities tab</span>
                  )}
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      {postOpen && (
        <OpportunityPostDialog
          title={`Post an opportunity from ${partner.name}`}
          description="It goes live on Nexus straight away and reaches matching students and graduates."
          submitLabel="Post to Nexus"
          onSubmit={postForPartner}
          onClose={() => setPostOpen(false)}
        />
      )}
    </div>
  );
}

type PartnerMember = Database["public"]["Tables"]["alumni_partner_members"]["Row"];

/** Logins that let a partner post its own opportunities for the office to approve. */
function PartnerLogins({ partner }: { partner: Partner }) {
  const qc = useQueryClient();
  const createFn = useServerFn(createPartnerLogin);
  const resetFn = useServerFn(sendPartnerLoginReset);
  const [fullName, setFullName] = useState(partner.contact_name ?? "");
  const [email, setEmail] = useState(partner.contact_email ?? "");
  const key = ["ao-partner-members", partner.id];
  const members = useQuery({
    queryKey: key,
    queryFn: async (): Promise<PartnerMember[]> => {
      const { data, error } = await supabase
        .from("alumni_partner_members")
        .select("*")
        .eq("partner_id", partner.id)
        .order("created_at");
      if (error) throw error;
      return data ?? [];
    },
  });
  const shareLink = async (link: string | null, what: string) => {
    if (!link) return;
    await navigator.clipboard?.writeText(link).catch(() => undefined);
    toast.success(`Email is not connected — ${what} copied to your clipboard. Send it to the partner yourself.`);
  };
  const create = useMutation({
    mutationFn: async () => await createFn({ data: { partnerId: partner.id, fullName, email } }),
    onSuccess: async (res: { invited: boolean; emailed: boolean; link: string | null }) => {
      if (res.emailed) toast.success("Login ready — we emailed the partner a sign-in link.");
      else await shareLink(res.link, "the sign-in link");
      setFullName("");
      setEmail("");
      void qc.invalidateQueries({ queryKey: key });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const reset = useMutation({
    mutationFn: async (memberId: string) => await resetFn({ data: { partnerId: partner.id, memberId } }),
    onSuccess: async (res: { emailed: boolean; link: string | null }) => {
      if (res.emailed) toast.success("Password reset link emailed.");
      else await shareLink(res.link, "the reset link");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("alumni_partner_members").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Login removed — they can no longer post for this partner");
      void qc.invalidateQueries({ queryKey: key });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base"><KeyRound className="h-4 w-4 text-primary" aria-hidden /> Partner logins</CardTitle>
        <CardDescription>
          People at {partner.name} who can sign in at the partner portal and post opportunities. You approve each post before students see it.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid gap-2 rounded-md border bg-muted/30 p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
          <Input aria-label="Full name" placeholder="Full name" value={fullName} onChange={(e) => setFullName(e.target.value)} />
          <Input aria-label="Work email" type="email" placeholder="Work email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <Button onClick={() => create.mutate()} disabled={create.isPending}>{create.isPending ? "Creating…" : "Give login"}</Button>
        </div>
        {members.isLoading ? (
          <Skeleton className="h-12 w-full" />
        ) : !(members.data ?? []).length ? (
          <p className="py-2 text-center text-sm text-muted-foreground">No partner logins yet.</p>
        ) : (
          (members.data ?? []).map((m) => (
            <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm">
              <div className="min-w-0">
                <div className="font-medium">{m.full_name ?? m.email}</div>
                <div className="truncate text-xs text-muted-foreground">{m.email}</div>
              </div>
              <div className="flex gap-1">
                <Button size="sm" variant="outline" disabled={reset.isPending} onClick={() => reset.mutate(m.id)}>Send reset link</Button>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label="Remove login"
                  onClick={() => confirm(`Remove ${m.full_name ?? m.email}'s partner login?`) && remove.mutate(m.id)}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
}
