import { useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Loader2, MailCheck, Send } from "lucide-react";
import { toast } from "sonner";
import {
  buildReportEmailHtml,
  buildReportEmailSubject,
  buildReportEmailText,
  type ReportEmailInput,
} from "@/lib/report-email";
import { sendTestReportEmail } from "@/lib/report-email.functions";

type Props = {
  /** Builds the report payload at open/send time so it reflects current filters. */
  buildReport: () => ReportEmailInput;
  /** Optional CSV attachment built at send time. */
  buildCsv?: () => { filename: string; content: string } | null;
  disabled?: boolean;
};

export function ReportPreviewDialog({ buildReport, buildCsv, disabled }: Props) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const send = useServerFn(sendTestReportEmail);

  const report = useMemo(() => (open ? buildReport() : null), [open, buildReport]);
  const html = report ? buildReportEmailHtml({ ...report, note: report.note ?? "Preview of the scheduled stakeholder report." }) : "";
  const subject = report ? buildReportEmailSubject(report) : "";

  const handleSend = async () => {
    if (!report) return;
    setSending(true);
    try {
      const csv = buildCsv?.() ?? null;
      const testHtml = buildReportEmailHtml({
        ...report,
        note: "This is a one-time test send. Recipients on the schedule will receive the same report automatically.",
      });
      const res = await send({
        data: {
          to: email.trim(),
          subject: `[Test] ${subject}`,
          html: testHtml,
          text: buildReportEmailText(report),
          csv: csv?.content,
          csvFilename: csv?.filename,
        },
      });
      toast.success(`Test report sent to ${res.to}`);
    } catch (e) {
      toast.error((e as Error).message || "Test send failed");
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" disabled={disabled}>
          <MailCheck className="mr-2 h-4 w-4" /> Preview &amp; test email
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Email preview</DialogTitle>
          <DialogDescription>
            Exactly what stakeholders receive on the weekly or monthly schedule. Send yourself a one-time test before
            turning the schedule on.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-1 text-sm">
          <div className="text-muted-foreground">Subject</div>
          <div className="rounded-md border bg-muted/40 px-3 py-2 font-medium">{subject}</div>
        </div>

        <div className="h-[420px] overflow-hidden rounded-md border">
          <iframe title="Report email preview" srcDoc={html} className="h-full w-full bg-card" sandbox="" />
        </div>

        <div className="space-y-2">
          <Label htmlFor="test-email">Send a test to</Label>
          <div className="flex gap-2">
            <Input
              id="test-email"
              type="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <Button onClick={handleSend} disabled={sending || !email.trim()}>
              {sending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
              Send test
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            The test includes the CSV attachment and is clearly marked as a test.
          </p>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
