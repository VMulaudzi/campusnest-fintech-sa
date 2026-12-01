import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { FileText, Download, Mail, Loader2, Copy, ExternalLink, Eye } from "lucide-react";
import { VerificationReportPreview } from "@/components/verification-report-preview";
import { generateVerificationPdf, uploadVerificationReport, type ReportData } from "@/lib/verification-report";
import { logPdfEvent, pdfStage, stageOf } from "@/lib/pdf-log";
import { saveBlob } from "@/lib/download";

export function VerificationReportButton({ verificationId }: { verificationId: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<null | "download" | "email">(null);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [studentEmail, setStudentEmail] = useState<string>("");
  const [housingEmail, setHousingEmail] = useState<string>("");
  const [studentName, setStudentName] = useState<string>("");
  const [verificationType, setVerificationType] = useState<string>("");
  const [previewOpen, setPreviewOpen] = useState(false);

  const openDialog = async () => {
    setOpen(true);
    setShareUrl(null);
  };

  const doDownload = async () => {
    setBusy("download");
    const started = Date.now();
    let loaded: ReportData | null = null;
    try {
      const { blob, filename, data } = await pdfStage("render", async () => generateVerificationPdf(verificationId));
      loaded = data;
      setStudentEmail(data.student?.email ?? "");
      setStudentName(data.student ? `${data.student.first_name} ${data.student.last_name}` : "");
      setVerificationType(data.verification.verification_type);
      await pdfStage("save", async () => saveBlob(blob, filename));
      toast.success("PDF downloaded");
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
        context: { filename, source: "admin_report_dialog" },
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
        durationMs: Date.now() - started,
        itemCount: loaded?.items.length ?? null,
        missingAssets: loaded?.items.filter((i) => i.photo_urls.length === 0).map((i) => i.asset_name) ?? null,
        context: { source: "admin_report_dialog" },
      });
    } finally { setBusy(null); }
  };

  const doPrepareEmail = async () => {
    setBusy("email");
    const started = Date.now();
    try {
      const { blob, filename, data } = await pdfStage("render", async () => generateVerificationPdf(verificationId));
      const { signedUrl } = await pdfStage("upload", async () => uploadVerificationReport(verificationId, blob, filename));
      setShareUrl(signedUrl);
      setStudentEmail(data.student?.email ?? "");
      setStudentName(data.student ? `${data.student.first_name} ${data.student.last_name}` : "");
      setVerificationType(data.verification.verification_type);
      toast.success("Report uploaded — shareable link ready");
      void logPdfEvent({
        reportType: "asset_verification",
        reportLabel: `${data.verification.verification_type} verification`,
        action: "upload",
        status: "success",
        targetId: verificationId,
        targetLabel: data.student ? `${data.student.first_name} ${data.student.last_name}` : null,
        durationMs: Date.now() - started,
        itemCount: data.items.length,
        missingAssets: data.items.filter((i) => i.photo_urls.length === 0).map((i) => i.asset_name),
        context: { filename, source: "admin_report_dialog" },
      });
    } catch (e) {
      toast.error((e as Error).message);
      void logPdfEvent({
        reportType: "asset_verification",
        action: "upload",
        status: "failure",
        stage: stageOf(e),
        targetId: verificationId,
        errorMessage: (e as Error).message,
        durationMs: Date.now() - started,
        context: { source: "admin_report_dialog" },
      });
    }
    finally { setBusy(null); }
  };

  const mailtoHref = () => {
    if (!shareUrl || !studentEmail) return "#";
    const recipients = [studentEmail, housingEmail].map((v) => v.trim()).filter(Boolean).join(",");
    const subject = encodeURIComponent(`Your ${verificationType} room verification report`);
    const body = encodeURIComponent(
      `Hi ${studentName || "there"},\n\n` +
      `Please find your ${verificationType} room verification report at the link below. Keep it for your records.\n\n` +
      `${shareUrl}\n\n` +
      `The link is valid for 30 days.\n\n— Grow-Link`
    );
    return `mailto:${recipients}?subject=${subject}&body=${body}`;
  };

  const copyLink = async () => {
    if (!shareUrl) return;
    await navigator.clipboard.writeText(shareUrl);
    toast.success("Link copied");
  };

  return (
    <>
      <Button variant="outline" size="sm" onClick={openDialog}>
        <FileText className="h-4 w-4 mr-1" /> Report
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Verification report</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Generates a PDF including the asset checklist, condition, quantity, remarks, and thumbnails of the
              {" "}<strong>{verificationType || "intake/exit"}</strong> photos.
            </p>

            <div className="flex gap-2">
              <Button onClick={() => setPreviewOpen(true)} variant="outline" className="flex-1">
                <Eye className="h-4 w-4 mr-1" /> Preview report
              </Button>
            </div>

            <div className="flex gap-2">
              <Button onClick={doDownload} disabled={busy !== null} className="flex-1">
                {busy === "download" ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Download className="h-4 w-4 mr-1" />}
                Download PDF
              </Button>
              <Button onClick={doPrepareEmail} disabled={busy !== null} variant="secondary" className="flex-1">
                {busy === "email" ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Mail className="h-4 w-4 mr-1" />}
                Prepare for student
              </Button>
            </div>

            {shareUrl && (
              <div className="border rounded-md p-3 space-y-2 bg-muted/30">
                <Label className="text-xs uppercase text-muted-foreground">Student email</Label>
                <Input value={studentEmail} onChange={(e) => setStudentEmail(e.target.value)} placeholder="student@example.com" />
                <Label className="text-xs uppercase text-muted-foreground">University Student Housing email</Label>
                <Input value={housingEmail} onChange={(e) => setHousingEmail(e.target.value)} placeholder="housing@university.ac.za" />
                <Label className="text-xs uppercase text-muted-foreground">Shareable link (valid 30 days)</Label>
                <div className="flex gap-1">
                  <Input value={shareUrl} readOnly className="text-xs" />
                  <Button size="icon" variant="outline" onClick={copyLink}><Copy className="h-4 w-4" /></Button>
                </div>
                <div className="flex gap-2 pt-1">
                  <Button asChild disabled={!studentEmail && !housingEmail} className="flex-1">
                    <a href={mailtoHref()}><Mail className="h-4 w-4 mr-1" /> Open email to recipients</a>
                  </Button>
                  <Button asChild variant="outline" size="icon">
                    <a href={shareUrl} target="_blank" rel="noreferrer"><ExternalLink className="h-4 w-4" /></a>
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  Opens your email client with the message pre-filled. For automated sending, set up an email domain in Cloud → Emails.
                </p>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <VerificationReportPreview verificationId={verificationId} open={previewOpen} onOpenChange={setPreviewOpen} />
    </>
  );
}
