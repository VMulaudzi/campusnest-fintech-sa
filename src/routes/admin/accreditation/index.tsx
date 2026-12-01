import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { AccreditationTrendsReport } from "@/components/accreditation-trends";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { BarChart3, Plus, ShieldCheck, ShieldAlert, Clock, ExternalLink, FileDown, Loader2, Trash2 } from "lucide-react";
import { downloadScorecardPdfForApp } from "@/lib/scorecard-pdf";
import { toast } from "sonner";
import { useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { useMyRoles } from "@/lib/rbac";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

export const Route = createFileRoute("/admin/accreditation/")({
  head: () => ({ meta: [{ title: "Accreditation — Grow-Link Admin" }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

type App = {
  id: string;
  reference: string | null;
  status: string;
  submitted_at: string | null;
  decision_at: string | null;
  valid_from: string | null;
  valid_until: string | null;
  accommodation_id: string;
  accommodations?: { name: string } | null;
};

const isAccredited = (a: { status: string; valid_until: string | null }) =>
  a.status === "accredited" && (!a.valid_until || new Date(a.valid_until).getTime() >= Date.now());

const accreditationLabel = (a: { status: string; valid_until: string | null }) =>
  isAccredited(a) ? "Accredited" : "Unaccredited";

function daysUntil(date: string | null) {
  if (!date) return null;
  const diff = Math.ceil((new Date(date).getTime() - Date.now()) / 86400000);
  return diff;
}

function Page() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const { data: myRoles = [] } = useMyRoles();
  const canSetReference = myRoles.includes("super_admin");

  const { data: apps, isLoading } = useQuery({
    queryKey: ["accreditation_applications"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("accreditation_applications")
        .select("id, reference, status, submitted_at, decision_at, valid_from, valid_until, accommodation_id, accommodations(name)")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as App[];
    },
  });

  const { data: accommodations } = useQuery({
    queryKey: ["accommodations_min"],
    queryFn: async () => {
      const { data, error } = await supabase.from("accommodations").select("id,name").order("name");
      if (error) throw error;
      return data ?? [];
    },
  });

  const create = useMutation({
    mutationFn: async (payload: { accommodation_id: string; reference: string }) => {
      const { data: app, error } = await supabase
        .from("accreditation_applications")
        .insert({ accommodation_id: payload.accommodation_id, reference: payload.reference || null })
        .select("id")
        .single();
      if (error) throw error;
      // The checklist (standard items + the residence's universities' additions) is added automatically.
      return app.id as string;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["accreditation_applications"] });
      setOpen(false);
      toast.success("Accreditation application created with full checklist");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const accommodation_id = String(fd.get("accommodation_id") ?? "");
    const reference = String(fd.get("reference") ?? "");
    if (!accommodation_id) return toast.error("Select an accommodation");
    create.mutate({ accommodation_id, reference });
  };

  const summary = {
    total: apps?.length ?? 0,
    accredited: apps?.filter((a) => a.status === "accredited").length ?? 0,
    inProgress: apps?.filter((a) => ["draft", "submitted", "under_review", "inspection_scheduled"].includes(a.status)).length ?? 0,
    expiring: apps?.filter((a) => {
      const d = daysUntil(a.valid_until);
      return a.status === "accredited" && d !== null && d <= 60 && d >= 0;
    }).length ?? 0,
  };

  return (
    <div>
      <PageHeader
        title="DHET Norms and Standards Accreditation"
        description="Track every accreditation cycle against the DHET Norms and Standards — checklist, documents, inspections, expiry."
        actions={
          <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link to="/admin/accreditation/reports"><BarChart3 className="mr-1 h-4 w-4" /> Results &amp; reports</Link>
          </Button>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button><Plus className="mr-1 h-4 w-4" /> New application</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>New accreditation application</DialogTitle></DialogHeader>
              <form onSubmit={onSubmit} className="space-y-3">
                <div>
                  <Label>Accommodation *</Label>
                  <Select name="accommodation_id">
                    <SelectTrigger><SelectValue placeholder="Select accommodation" /></SelectTrigger>
                    <SelectContent>
                      {accommodations?.map((a) => (
                        <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {canSetReference ? (
                  <div>
                    <Label>Reference (optional)</Label>
                    <Input name="reference" placeholder="Leave blank — generated on accreditation" />
                    <p className="mt-1 text-xs text-muted-foreground">
                      A reference is issued automatically once the property is marked as accredited.
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    The application starts as a draft. A reference is issued automatically once the property is accredited.
                  </p>
                )}
                <DialogFooter>
                  <Button type="submit" disabled={create.isPending}>
                    {create.isPending ? "Creating…" : "Create"}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
          </div>
        }
      />

      <div className="mb-6 grid gap-3 sm:grid-cols-4">
        <StatCard icon={ShieldCheck} label="Accredited" value={summary.accredited} tone="emerald" />
        <StatCard icon={Clock} label="In progress" value={summary.inProgress} tone="amber" />
        <StatCard icon={ShieldAlert} label="Expiring ≤60 days" value={summary.expiring} tone="red" />
        <StatCard icon={ShieldCheck} label="Total cycles" value={summary.total} tone="slate" />
      </div>

      <Card className="overflow-hidden shadow-soft">
        <div className="border-b border-border px-4 py-3">
          <p className="text-sm font-semibold">Applications</p>
        </div>
        {isLoading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-9 w-full" />)}
          </div>
        ) : !apps || apps.length === 0 ? (
          <div className="p-10 text-center text-sm text-muted-foreground">
            No applications yet. Click "New application" to start one.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Accommodation</TableHead>
                  <TableHead>Reference</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Submitted</TableHead>
                  <TableHead>Valid until</TableHead>
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {apps.map((a) => {
                  const d = daysUntil(a.valid_until);
                  return (
                    <TableRow key={a.id}>
                      <TableCell className="font-medium">{a.accommodations?.name ?? "—"}</TableCell>
                      <TableCell>{a.reference ?? <span className="text-muted-foreground">Auto on accreditation</span>}</TableCell>
                      <TableCell>
                        <div className="flex flex-col gap-1">
                          <Badge className={isAccredited(a) ? "bg-success-soft text-success-ink" : "bg-destructive-soft text-destructive-soft-foreground"}>
                            {accreditationLabel(a)}
                          </Badge>
                          <span className="text-xs text-muted-foreground">{a.status.replace(/_/g, " ")}</span>
                        </div>
                      </TableCell>
                      <TableCell>{a.submitted_at ? new Date(a.submitted_at).toLocaleDateString() : "—"}</TableCell>
                      <TableCell>
                        {a.valid_until ? (
                          <span className={d !== null && d < 60 ? "text-destructive" : ""}>
                            {a.valid_until}{d !== null && ` (${d}d)`}
                          </span>
                        ) : "—"}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center justify-end gap-1">
                          <PdfButton appId={a.id} />
                          <Button asChild variant="ghost" size="icon">
                            <Link to="/admin/accreditation/$id" params={{ id: a.id }}>
                              <ExternalLink className="h-4 w-4" />
                            </Link>
                          </Button>
                          <DeletePropertyButton
                            applicationId={a.id}
                            accommodationId={a.accommodation_id}
                            accommodationName={a.accommodations?.name ?? "this property"}
                          />
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>

      <div className="mt-6">
        <AccreditationTrendsReport title="Accreditation trends across all residences" />
      </div>
    </div>
  );
}

function StatCard({ icon: Icon, label, value, tone }: {
  icon: React.ComponentType<{ className?: string }>; label: string; value: number;
  tone: "emerald" | "amber" | "red" | "slate";
}) {
  const t: Record<string, string> = {
    emerald: "text-success-ink bg-success-soft",
    amber: "text-warning bg-warning-soft",
    red: "text-destructive-soft-foreground bg-destructive-soft",
    slate: "text-foreground bg-muted",
  };
  return (
    <Card className="flex items-center gap-3 p-4 shadow-soft">
      <div className={`grid h-10 w-10 place-items-center rounded-lg ${t[tone]}`}>
        <Icon className="h-5 w-5" />
      </div>
      <div>
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="text-xl font-semibold">{value}</p>
      </div>
    </Card>
  );
}

function PdfButton({ appId }: { appId: string }) {
  const [loading, setLoading] = useState(false);
  return (
    <Button
      variant="ghost"
      size="icon"
      title="Download scorecard PDF"
      disabled={loading}
      onClick={async () => {
        setLoading(true);
        try {
          await downloadScorecardPdfForApp(appId);
        } catch (e) {
          toast.error((e as Error).message || "Failed to generate PDF");
        } finally {
          setLoading(false);
        }
      }}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileDown className="h-4 w-4" />}
    </Button>
  );
}

function DeletePropertyButton({ applicationId, accommodationId, accommodationName }: {
  applicationId: string; accommodationId: string; accommodationName: string;
}) {
  const qc = useQueryClient();
  const { data: roles = [] } = useMyRoles();
  const isSuperAdmin = roles.includes("super_admin");
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"application" | "property">("application");

  const run = async () => {
    setBusy(true);
    try {
      if (mode === "property") {
        // Plain deletes fail because many records point at a residence; the
        // server routine detaches those first, then removes the building.
        const { error } = await supabase.rpc("admin_delete_accommodation", { _id: accommodationId });
        if (error) throw error;
        toast.success(`${accommodationName} deleted`);
      } else {
        const { error } = await supabase.from("accreditation_applications").delete().eq("id", applicationId);
        if (error) throw error;
        toast.success("Accreditation application deleted");
      }
      qc.invalidateQueries({ queryKey: ["accreditation_applications"] });
      qc.invalidateQueries({ queryKey: ["table", "accommodations"] });
    } catch (e) {
      toast.error((e as Error).message);
    } finally { setBusy(false); }
  };

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="ghost" size="icon" title="Delete"><Trash2 className="h-4 w-4 text-destructive" /></Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete accreditation for {accommodationName}?</AlertDialogTitle>
          <AlertDialogDescription>
            Choose what to remove. Deleting the whole property is permanent and cascades to rooms, allocations, and maintenance for this residence.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className="space-y-2 text-sm">
          <label className="flex items-start gap-2">
            <input type="radio" className="mt-1" name="delmode" checked={mode === "application"} onChange={() => setMode("application")} />
            <span><b>Delete accreditation cycle only</b> — keeps the property, rooms and leases.</span>
          </label>
          {isSuperAdmin ? (
            <label className="flex items-start gap-2">
              <input type="radio" className="mt-1" name="delmode" checked={mode === "property"} onChange={() => setMode("property")} />
              <span className="text-destructive"><b>Delete provider / entire property</b> — removes the accommodation, its rooms, allocations, maintenance and accreditation history.</span>
            </label>
          ) : (
            <p className="text-xs text-muted-foreground">Only super admins can remove a provider's property.</p>
          )}
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction disabled={busy} onClick={run} className="bg-destructive hover:bg-destructive/90">
            {busy ? "Deleting…" : "Delete"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

