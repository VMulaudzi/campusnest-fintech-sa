import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Loader2, Download, AlertTriangle, ImageOff, Eye } from "lucide-react";
import { toast } from "sonner";
import { loadReportData, renderVerificationPdf, type ReportData } from "@/lib/verification-report";
import { saveBlob } from "@/lib/download";
import { logPdfEvent, pdfStage, stageOf } from "@/lib/pdf-log";

const CONDITION_CLASS: Record<string, string> = {
  new: "bg-info-soft text-info",
  good: "bg-success-soft text-success-ink",
  fair: "bg-warning-soft text-warning",
  poor: "bg-warning-soft text-warning",
  damaged: "bg-destructive-soft text-destructive-soft-foreground",
  missing: "bg-muted text-muted-foreground",
};

/**
 * Preview screen: shows exactly what the PDF will contain (rows + photo thumbnails)
 * so the user can confirm before downloading.
 */
export function VerificationReportPreview({
  verificationId,
  open,
  onOpenChange,
  onDownloaded,
}: {
  verificationId: string;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onDownloaded?: () => void;
}) {
  const [data, setData] = useState<ReportData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    setError(null);
    setData(null);
    const started = Date.now();
    loadReportData(verificationId)
      .then((d) => {
        if (active) setData(d);
        void logPdfEvent({
          reportType: "asset_verification",
          reportLabel: `${d.verification.verification_type} verification`,
          action: "preview",
          status: "success",
          targetId: verificationId,
          targetLabel: d.student ? `${d.student.first_name} ${d.student.last_name}` : null,
          durationMs: Date.now() - started,
          itemCount: d.items.length,
          missingAssets: d.items.filter((i) => i.photo_urls.length === 0).map((i) => i.asset_name),
        });
      })
      .catch((e: Error) => {
        if (active) setError(e.message);
        void logPdfEvent({
          reportType: "asset_verification",
          action: "preview",
          status: "failure",
          stage: "load",
          targetId: verificationId,
          errorMessage: e.message,
          durationMs: Date.now() - started,
        });
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [open, verificationId]);

  const download = async () => {
    if (!data) return;
    setDownloading(true);
    try {
      const started = Date.now();
      const { blob, filename } = await pdfStage("render", async () => renderVerificationPdf(data));
      await pdfStage("save", async () => saveBlob(blob, filename));
      toast.success("PDF downloaded");
      onDownloaded?.();
      void logPdfEvent({
        reportType: "asset_verification",
        reportLabel: `${data.verification.verification_type} verification`,
        action: "download",
        status: "success",
        targetId: verificationId,
        targetLabel: data.student ? `${data.student.first_name} ${data.student.last_name}` : null,
        durationMs: Date.now() - started,
        itemCount: data.items.length,
        missingAssets: data.items.filter((i) => i.photo_urls.length === 0).map((i) => i.asset_name),
        context: { filename, source: "preview_dialog" },
      });
    } catch (e) {
      toast.error((e as Error).message);
      void logPdfEvent({
        reportType: "asset_verification",
        action: "download",
        status: "failure",
        stage: stageOf(e),
        targetId: verificationId,
        errorMessage: (e as Error).message,
        itemCount: data.items.length,
        missingAssets: data.items.filter((i) => i.photo_urls.length === 0).map((i) => i.asset_name),
        context: { source: "preview_dialog" },
      });
    } finally {
      setDownloading(false);
    }
  };

  const phase = data?.verification.verification_type === "exit" ? "After" : "Before";
  const missingPhotos = (data?.items ?? []).filter((i) => i.photo_urls.length === 0);
  const studentName = data?.student ? `${data.student.first_name} ${data.student.last_name}` : "—";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Report preview</DialogTitle>
          <DialogDescription>
            Check the details, rows and photos below. This is exactly what the PDF will contain.
          </DialogDescription>
        </DialogHeader>

        {loading && (
          <div className="flex items-center gap-2 py-10 justify-center text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading report and photos…
          </div>
        )}

        {error && (
          <Alert variant="destructive">
            <AlertTriangle className="h-4 w-4" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {data && (
          <div className="space-y-4">
            <div className="rounded-lg border p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-semibold capitalize">{data.verification.verification_type} verification report</h3>
                <Badge variant="outline">Ref {data.verification.id.slice(0, 8).toUpperCase()}</Badge>
              </div>
              <dl className="mt-3 grid gap-3 sm:grid-cols-2 text-sm">
                <Field label="Student" value={studentName} />
                <Field label="Student number" value={data.student?.student_number || "—"} />
                <Field label="Accommodation" value={data.room?.accommodation_name || "—"} />
                <Field label="Room" value={data.room?.room_number || "—"} />
                <Field label="Lease start" value={data.allocation.lease_start} />
                <Field label="Lease end" value={data.allocation.lease_end} />
                <Field
                  label="Performed"
                  value={new Date(data.verification.performed_at).toLocaleString("en-ZA")}
                />
                <Field label="Assets" value={`${data.items.length} row${data.items.length === 1 ? "" : "s"}`} />
              </dl>
              {data.verification.notes && (
                <p className="mt-3 text-sm text-muted-foreground">
                  <span className="font-medium text-foreground">Notes: </span>
                  {data.verification.notes}
                </p>
              )}
            </div>

            {missingPhotos.length > 0 && (
              <Alert>
                <ImageOff className="h-4 w-4" />
                <AlertDescription>
                  {missingPhotos.length} row{missingPhotos.length === 1 ? "" : "s"} have no {phase.toLowerCase()} photo
                  on record and will print a warning line in the PDF: {missingPhotos.map((i) => i.asset_name).join(", ")}.
                </AlertDescription>
              </Alert>
            )}

            <div className="space-y-3">
              {data.items.map((it) => (
                <div key={it.id} className="rounded-lg border p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">{it.asset_name}</span>
                    <Badge className={CONDITION_CLASS[it.condition] ?? ""} variant="secondary">
                      {it.condition.toUpperCase()}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">Qty: {it.quantity}</p>
                  {it.remarks && <p className="text-xs italic text-muted-foreground mt-1">Remarks: {it.remarks}</p>}
                  {it.photo_urls.length > 0 ? (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {it.photo_urls.map((u, i) => (
                        <img
                          key={i}
                          src={u}
                          alt={`${it.asset_name} ${phase.toLowerCase()} photo ${i + 1}`}
                          className="h-20 w-20 rounded border object-cover"
                        />
                      ))}
                    </div>
                  ) : (
                    <p className="mt-2 text-xs text-destructive">No {phase.toLowerCase()} photo on record</p>
                  )}
                </div>
              ))}
              {data.items.length === 0 && (
                <p className="text-sm text-muted-foreground">No asset items recorded on this verification.</p>
              )}
            </div>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Close</Button>
          <Button onClick={download} disabled={!data || downloading}>
            {downloading ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Download className="h-4 w-4 mr-1" />}
            Download PDF
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border p-2">
      <dt className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="text-sm">{value}</dd>
    </div>
  );
}

/** Standalone trigger button + preview dialog. */
export function VerificationReportPreviewButton({ verificationId, label = "Preview" }: { verificationId: string; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <Eye className="h-4 w-4 mr-1" /> {label}
      </Button>
      <VerificationReportPreview verificationId={verificationId} open={open} onOpenChange={setOpen} />
    </>
  );
}
