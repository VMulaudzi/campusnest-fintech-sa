import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Building2, Check, ExternalLink, Handshake, Pencil, Plus, Trash2, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { OpportunityPostDialog } from "@/components/opportunity-post-dialog";
import { opportunityTypeLabel } from "@/lib/nexus-fields";
import {
  opportunityReviewState,
  reviewStateLabel,
  validateRejectionNote,
  type OpportunityDraft,
  type OpportunityReviewState,
} from "@/lib/alumni-office";

type OpportunityType = Database["public"]["Enums"]["opportunity_type"];
const fmtDate = (v: string | null | undefined) => (v ? new Date(v).toLocaleDateString("en-ZA") : null);

const COLS = "id, title, type, provider_org, location, closes_at, application_url, description, is_active, review_status, review_note, created_at";

type Opp = {
  id: string;
  title: string;
  type: OpportunityType;
  provider_org: string;
  location: string | null;
  closes_at: string | null;
  application_url: string | null;
  description: string | null;
  is_active: boolean;
  review_status: string | null;
  review_note: string | null;
  created_at: string;
};

export function ReviewBadge({ state }: { state: OpportunityReviewState }) {
  const variant = state === "live" ? "default" : state === "rejected" ? "destructive" : "secondary";
  return <Badge variant={variant}>{reviewStateLabel(state)}</Badge>;
}

/** Partner-submitted opportunities for this institution, newest first. */
export function usePartnerSubmissions(universityId: string) {
  return useQuery({
    queryKey: ["ao-partner-submissions", universityId],
    enabled: !!universityId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("opportunities")
        .select(`${COLS}, alumni_partners!inner(name, university_id)`)
        .eq("alumni_partners.university_id", universityId)
        .not("review_status", "is", null)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as Array<Opp & { alumni_partners: { name: string } }>;
    },
  });
}

export function OpportunitiesPanel({ universityId, universityName }: { universityId: string; universityName: string }) {
  return (
    <div className="space-y-4">
      <PartnerSubmissions universityId={universityId} />
      <UniversityOpportunities universityId={universityId} universityName={universityName} />
    </div>
  );
}

function OppSummary({ o, by }: { o: Opp; by?: string }) {
  const closes = fmtDate(o.closes_at);
  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline">{opportunityTypeLabel(o.type)}</Badge>
        <ReviewBadge state={opportunityReviewState(o)} />
      </div>
      <div className="mt-1 font-medium">{o.title}</div>
      <div className="text-xs text-muted-foreground">
        {[by ?? o.provider_org, o.location, closes ? `Closes ${closes}` : "No confirmed closing date"].filter(Boolean).join(" · ")}
      </div>
      {o.description && <p className="mt-1 line-clamp-3 text-sm text-muted-foreground">{o.description}</p>}
      {o.review_status === "rejected" && o.review_note && (
        <p className="mt-1 text-xs text-destructive">Reason given: {o.review_note}</p>
      )}
      {o.application_url && (
        <a href={o.application_url} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs text-primary underline">
          Apply link <ExternalLink className="h-3 w-3" />
        </a>
      )}
    </div>
  );
}

function PartnerSubmissions({ universityId }: { universityId: string }) {
  const qc = useQueryClient();
  const q = usePartnerSubmissions(universityId);
  const [rejecting, setRejecting] = useState<Opp | null>(null);
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["ao-partner-submissions", universityId] });
    void qc.invalidateQueries({ queryKey: ["ao-partner-opps"] });
  };

  const approve = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("opportunities")
        .update({ review_status: "approved", review_note: null, is_active: true })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Approved — it is now live on Nexus for students and graduates");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const toggle = useMutation({
    mutationFn: async ({ id, active }: { id: string; active: boolean }) => {
      const { error } = await supabase.from("opportunities").update({ is_active: active }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: refresh,
    onError: (e: Error) => toast.error(e.message),
  });

  const rows = q.data ?? [];
  const order = { pending: 0, rejected: 2, live: 1, hidden: 1 } as const;
  const sorted = [...rows].sort((a, b) => order[opportunityReviewState(a)] - order[opportunityReviewState(b)]);
  const waiting = rows.filter((r) => r.review_status === "pending").length;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Handshake className="h-4 w-4 text-primary" aria-hidden /> Posted by partners
          {waiting > 0 && <Badge>{waiting} waiting</Badge>}
        </CardTitle>
        <CardDescription>
          Partners with a login post their own opportunities. Students and graduates only see them after you approve them.
          Give a partner a login from the Partners tab.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {q.isLoading ? (
          <Skeleton className="h-24 w-full" />
        ) : q.error ? (
          <p className="text-sm text-destructive">{(q.error as Error).message}</p>
        ) : !sorted.length ? (
          <p className="py-6 text-center text-sm text-muted-foreground">No partner posts yet.</p>
        ) : (
          sorted.map((o) => {
            const state = opportunityReviewState(o);
            return (
              <div key={o.id} className="flex flex-wrap items-start justify-between gap-2 rounded-md border p-3">
                <OppSummary o={o} by={o.alumni_partners.name} />
                <div className="flex flex-wrap gap-1">
                  {state !== "live" && state !== "hidden" && (
                    <Button size="sm" onClick={() => approve.mutate(o.id)} disabled={approve.isPending}>
                      <Check className="mr-1 h-4 w-4" /> Approve
                    </Button>
                  )}
                  {state === "pending" && (
                    <Button size="sm" variant="outline" onClick={() => setRejecting(o)}>
                      <X className="mr-1 h-4 w-4" /> Reject
                    </Button>
                  )}
                  {(state === "live" || state === "hidden") && (
                    <Button size="sm" variant="outline" onClick={() => toggle.mutate({ id: o.id, active: state !== "live" })} disabled={toggle.isPending}>
                      {state === "live" ? "Take down" : "Make live"}
                    </Button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </CardContent>
      {rejecting && <RejectDialog opp={rejecting} onClose={() => setRejecting(null)} onDone={refresh} />}
    </Card>
  );
}

function RejectDialog({ opp, onClose, onDone }: { opp: Opp; onClose: () => void; onDone: () => void }) {
  const [note, setNote] = useState("");
  const reject = useMutation({
    mutationFn: async () => {
      const problem = validateRejectionNote(note);
      if (problem) throw new Error(problem);
      const { error } = await supabase
        .from("opportunities")
        .update({ review_status: "rejected", review_note: note.trim(), is_active: false })
        .eq("id", opp.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Sent back to the partner with your reason");
      onDone();
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Reject “{opp.title}”</DialogTitle>
          <DialogDescription>The partner sees your reason and can fix the post and send it again.</DialogDescription>
        </DialogHeader>
        <div className="space-y-1">
          <Label htmlFor="rej-note">Reason</Label>
          <Textarea id="rej-note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. The apply link goes to the company home page, not this internship." />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button variant="destructive" onClick={() => reject.mutate()} disabled={reject.isPending}>{reject.isPending ? "Saving…" : "Reject post"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function UniversityOpportunities({ universityId, universityName }: { universityId: string; universityName: string }) {
  const qc = useQueryClient();
  const key = ["ao-university-opps", universityId];
  const [editing, setEditing] = useState<Opp | "new" | null>(null);
  const q = useQuery({
    queryKey: key,
    queryFn: async (): Promise<Opp[]> => {
      const { data, error } = await supabase
        .from("opportunities")
        .select(COLS)
        .eq("university_id", universityId)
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
    };
    if (editing && editing !== "new") {
      const { error } = await supabase.from("opportunities").update(row).eq("id", editing.id);
      if (error) throw error;
      toast.success("Opportunity updated");
    } else {
      const { data: u } = await supabase.auth.getUser();
      const { error } = await supabase.from("opportunities").insert({
        ...row,
        provider_org: universityName,
        is_active: true,
        source: "admin",
        posted_by: u.user?.id ?? null,
        university_id: universityId,
      });
      if (error) throw error;
      toast.success("Posted — it is now live on Nexus");
    }
    refresh();
  };
  const toggle = useMutation({
    mutationFn: async ({ id, active }: { id: string; active: boolean }) => {
      const { error } = await supabase.from("opportunities").update({ is_active: active }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: refresh,
    onError: (e: Error) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("opportunities").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Opportunity removed");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const rows = q.data ?? [];
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 pb-3">
        <div>
          <CardTitle className="flex items-center gap-2 text-base"><Building2 className="h-4 w-4 text-primary" aria-hidden /> Posted by {universityName}</CardTitle>
          <CardDescription>Jobs, internships, bursaries and programmes your university offers. They go live on Nexus straight away.</CardDescription>
        </div>
        <Button size="sm" onClick={() => setEditing("new")}><Plus className="mr-1 h-4 w-4" /> Post opportunity</Button>
      </CardHeader>
      <CardContent className="space-y-2">
        {q.isLoading ? (
          <Skeleton className="h-16 w-full" />
        ) : !rows.length ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Your university has not posted any opportunities yet.</p>
        ) : (
          rows.map((o) => (
            <div key={o.id} className="flex flex-wrap items-start justify-between gap-2 rounded-md border p-3">
              <OppSummary o={o} />
              <div className="flex flex-wrap gap-1">
                <Button size="sm" variant="outline" onClick={() => setEditing(o)} aria-label="Edit opportunity"><Pencil className="h-4 w-4" /></Button>
                <Button size="sm" variant="outline" onClick={() => toggle.mutate({ id: o.id, active: !o.is_active })} disabled={toggle.isPending}>
                  {o.is_active ? "Hide" : "Make live"}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label="Remove opportunity"
                  onClick={() => confirm(`Remove “${o.title}”?`) && remove.mutate(o.id)}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ))
        )}
      </CardContent>
      {editing && (
        <OpportunityPostDialog
          title={editing === "new" ? `Post an opportunity from ${universityName}` : "Edit opportunity"}
          description="Students and graduates see this on Nexus, matched to their chosen fields."
          submitLabel={editing === "new" ? "Post to Nexus" : "Save changes"}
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
