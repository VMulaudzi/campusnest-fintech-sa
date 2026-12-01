import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Download, FileText, Loader2, Home, CalendarDays, Inbox, ShieldCheck, AlertCircle, Eye } from "lucide-react";
import { generateVerificationPdf } from "@/lib/verification-report";
import { VerificationReportPreview } from "@/components/verification-report-preview";
import { saveBlob } from "@/lib/download";
import { logPdfEvent, pdfStage, stageOf } from "@/lib/pdf-log";
import { runDownload } from "@/lib/download-status";
import { useMyStudentIds } from "@/hooks/use-my-student-ids";

export const Route = createFileRoute("/portal/reports")({
  head: () => ({
    meta: [
      { title: "My verification reports — Grow-Link Student Portal" },
      { name: "description", content: "Download and acknowledge your intake and exit room verification reports." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: StudentReports,
});

type Row = {
  id: string;
  verification_type: "intake" | "exit";
  performed_at: string;
  allocation_id: string;
  allocation: {
    lease_start: string;
    lease_end: string;
    student_id: string;
    room: { room_number: string; accommodation: { name: string } | null } | null;
  } | null;
};

type Ack = {
  id: string;
  verification_id: string;
  acknowledged_at: string;
  notes: string | null;
  student_id?: string;
};

function StudentReports() {
  // This page must show ONE person's reports — see the hook for why filtering
  // here matters on top of row-level security.
  const { studentIds: myStudentIds, userId, isLoading: loadingIdentity } = useMyStudentIds();

  const { data: rows = [], isLoading: loadingRows, error } = useQuery({
    queryKey: ["portal-verifications", userId, myStudentIds],
    enabled: !!userId && myStudentIds.length > 0,
    queryFn: async () => {
      // Resolve this person's own leases first, then read only the
      // verifications attached to them.
      const allocs = await supabase
        .from("allocations")
        .select("id")
        .in("student_id", myStudentIds);
      if (allocs.error) throw allocs.error;
      const allocationIds = (allocs.data ?? []).map((a) => a.id);
      if (!allocationIds.length) return [];

      const { data, error } = await supabase
        .from("asset_verifications")
        .select(`
          id, verification_type, performed_at, allocation_id,
          allocation:allocations(
            lease_start, lease_end, student_id,
            room:rooms(room_number, accommodation:accommodations(name))
          )
        `)
        .in("allocation_id", allocationIds)
        .order("performed_at", { ascending: false });
      if (error) throw error;
      // Belt and braces: drop anything that isn't tied to this person.
      return ((data ?? []) as unknown as Row[]).filter(
        (r) => !r.allocation || myStudentIds.includes(r.allocation.student_id),
      );
    },
  });

  const isLoading = loadingIdentity || loadingRows;

  const { data: acks = [] } = useQuery({
    queryKey: ["portal-acks", userId, myStudentIds],
    enabled: !!userId && myStudentIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("verification_acknowledgements")
        .select("id, verification_id, acknowledged_at, notes, student_id")
        .in("student_id", myStudentIds);
      if (error) throw error;
      return (data ?? []) as Ack[];
    },
  });
  const ackByVerification = useMemo(() => {
    const m = new Map<string, Ack>();
    for (const a of acks) m.set(a.verification_id, a);
    return m;
  }, [acks]);

  const grouped = useMemo(() => {
    const map = new Map<string, Row[]>();
    for (const r of rows) map.set(r.allocation_id, [...(map.get(r.allocation_id) ?? []), r]);
    return Array.from(map.entries());
  }, [rows]);

  const pending = rows.filter((r) => !ackByVerification.has(r.id)).length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-xl font-semibold tracking-tight break-words sm:text-2xl md:text-3xl">My verification reports</h1>
        <p className="text-muted-foreground text-sm mt-1">
          Review each intake and exit report and confirm you&apos;ve reviewed it before your landlord closes the cycle.
        </p>
      </div>

      {pending > 0 && (
        <div className="flex items-start gap-2 rounded-md border border-warning-soft bg-warning-soft p-3 text-sm text-warning">
          <AlertCircle className="h-4 w-4 mt-0.5 flex-shrink-0" />
          <div>
            <strong>{pending}</strong> report{pending === 1 ? "" : "s"} awaiting your acknowledgement. Your landlord cannot close the cycle until each report is confirmed.
          </div>
        </div>
      )}

      {isLoading && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading your reports…</div>
      )}
      {error && (
        <Card><CardContent className="py-6 text-sm text-destructive">Couldn&apos;t load reports: {(error as Error).message}</CardContent></Card>
      )}
      {!isLoading && !error && rows.length === 0 && (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            <Inbox className="h-8 w-8 mx-auto mb-2 opacity-60" />
            No verification reports on file yet.
          </CardContent>
        </Card>
      )}

      {grouped.map(([allocId, list]) => {
        const first = list[0];
        const room = first.allocation?.room;
        return (
          <Card key={allocId}>
            <CardHeader>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Home className="h-4 w-4" />
                    {room?.accommodation?.name ?? "Accommodation"} · Room {room?.room_number ?? "—"}
                  </CardTitle>
                  {first.allocation && (
                    <CardDescription className="flex items-center gap-1 mt-1">
                      <CalendarDays className="h-3 w-3" />
                      Lease {first.allocation.lease_start} → {first.allocation.lease_end}
                    </CardDescription>
                  )}
                </div>
                <Badge variant="outline">{list.length} report{list.length === 1 ? "" : "s"}</Badge>
              </div>
            </CardHeader>
            <CardContent className="divide-y">
              {list.map((r) => (
                <ReportRow key={r.id} row={r} ack={ackByVerification.get(r.id) ?? null} />
              ))}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

function ReportRow({ row, ack }: { row: Row; ack: Ack | null }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [notes, setNotes] = useState("");

  /**
   * Build and save the PDF. Wrapped in `runDownload` so a failure at any
   * stage — rendering the report or handing the file to the browser — leaves
   * a "Retry" action in the download centre that regenerates the file from
   * scratch and tries the transfer again, rather than a toast that vanishes.
   */
  const download = async () => {
    setBusy(true);
    const filenameGuess = `${row.verification_type}-verification-${row.id.slice(0, 8)}.pdf`;
    await runDownload({
      filename: filenameGuess,
      produce: async () => {
        const started = Date.now();
        try {
          const { blob, filename, data } = await pdfStage("render", async () => generateVerificationPdf(row.id));
          await pdfStage("save", async () => saveBlob(blob, filename));
          toast.success("PDF downloaded");
          void logPdfEvent({
            reportType: "asset_verification",
            reportLabel: `${data.verification.verification_type} verification`,
            action: "download",
            status: "success",
            targetId: row.id,
            targetLabel: data.student ? `${data.student.first_name} ${data.student.last_name}` : null,
            durationMs: Date.now() - started,
            itemCount: data.items.length,
            missingAssets: data.items.filter((i) => i.photo_urls.length === 0).map((i) => i.asset_name),
            context: { filename, source: "student_portal" },
          });
        } catch (e) {
          toast.error(`Couldn't prepare your report: ${(e as Error).message}. Use Retry to try again.`);
          void logPdfEvent({
            reportType: "asset_verification",
            action: "download",
            status: "failure",
            stage: stageOf(e),
            targetId: row.id,
            errorMessage: (e as Error).message,
            context: { source: "student_portal" },
          });
          throw e;
        }
      },
    });
    setBusy(false);
  };

  const acknowledge = useMutation({
    mutationFn: async () => {
      const studentId = row.allocation?.student_id;
      if (!studentId) throw new Error("Missing student record");
      const { data: user } = await supabase.auth.getUser();
      const { error } = await supabase.from("verification_acknowledgements").insert({
        verification_id: row.id,
        student_id: studentId,
        acknowledged_by_user_id: user.user?.id ?? null,
        notes: notes.trim() || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Report acknowledged");
      setDialogOpen(false);
      setConfirmed(false);
      setNotes("");
      qc.invalidateQueries({ queryKey: ["portal-acks"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const isIntake = row.verification_type === "intake";
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div className="flex items-center gap-3">
        <div className={`h-9 w-9 rounded-md flex items-center justify-center ${isIntake ? "bg-info-soft text-info" : "bg-warning-soft text-warning"}`}>
          <FileText className="h-4 w-4" />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <span className="font-medium text-sm capitalize">{row.verification_type} verification</span>
            {ack ? (
              <Badge className="bg-success-soft text-success-ink gap-1">
                <ShieldCheck className="h-3 w-3" /> Acknowledged
              </Badge>
            ) : (
              <Badge variant="outline" className="text-warning border-warning-soft">Awaiting acknowledgement</Badge>
            )}
          </div>
          <div className="text-xs text-muted-foreground">
            Performed {new Date(row.performed_at).toLocaleString("en-ZA")}
            {ack && <> · Acknowledged {new Date(ack.acknowledged_at).toLocaleString("en-ZA")}</>}
          </div>
          {ack?.notes && <div className="text-xs italic text-muted-foreground mt-1">&ldquo;{ack.notes}&rdquo;</div>}
        </div>
      </div>
      <div className="flex gap-2">
        <Button size="sm" variant="outline" onClick={() => setPreviewOpen(true)}>
          <Eye className="h-4 w-4 mr-1" /> Preview
        </Button>
        <VerificationReportPreview verificationId={row.id} open={previewOpen} onOpenChange={setPreviewOpen} />
        <Button size="sm" variant="outline" onClick={download} disabled={busy}>
          {busy ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Download className="h-4 w-4 mr-1" />} PDF
        </Button>
        {!ack && (
          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogTrigger asChild>
              <Button size="sm"><ShieldCheck className="h-4 w-4 mr-1" /> Acknowledge</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Acknowledge {row.verification_type} report</DialogTitle>
                <DialogDescription>
                  Confirm you have downloaded and reviewed this report. Once acknowledged, your landlord can close the {row.verification_type} cycle. This action is recorded with a timestamp and cannot be reversed by you.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3">
                <div className="flex items-start gap-2 rounded-md bg-muted/50 border p-3">
                  <Checkbox id={`ack-${row.id}`} checked={confirmed} onCheckedChange={(v) => setConfirmed(v === true)} className="mt-0.5" />
                  <Label htmlFor={`ack-${row.id}`} className="text-sm font-normal leading-relaxed cursor-pointer">
                    I confirm I have reviewed this {row.verification_type} verification report and its recorded asset conditions and photos are an accurate reflection of the room at that time.
                  </Label>
                </div>
                <div>
                  <Label htmlFor={`notes-${row.id}`} className="text-xs uppercase text-muted-foreground">Optional notes for the landlord</Label>
                  <Textarea id={`notes-${row.id}`} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Any comments or corrections…" rows={3} />
                </div>
              </div>
              <DialogFooter>
                <Button variant="ghost" onClick={() => setDialogOpen(false)}>Cancel</Button>
                <Button disabled={!confirmed || acknowledge.isPending} onClick={() => acknowledge.mutate()}>
                  {acknowledge.isPending ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <ShieldCheck className="h-4 w-4 mr-1" />}
                  Confirm acknowledgement
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        )}
      </div>
    </div>
  );
}
