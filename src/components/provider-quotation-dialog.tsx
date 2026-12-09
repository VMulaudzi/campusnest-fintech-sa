import { useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  approveProviderApplication,
  sendProviderQuotation,
} from "@/lib/provider-quotation.functions";
import {
  buildQuotationEmail,
  feeForStudents,
  formatDate,
  makeQuoteNumber,
  rand,
  tierLabelForStudents,
} from "@/lib/provider-quotation";

export type QuotationRow = {
  id: string;
  company_name: string;
  property_name: string;
  contact_person: string | null;
  contact_email: string | null;
  total_rooms: number | null;
  agreed_fee_per_student: number | null;
  status: string;
};

export function ProviderQuotationDialog({
  row,
  onDone,
}: {
  row: QuotationRow;
  onDone?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [students, setStudents] = useState(String(row.total_rooms ?? 0));
  const [fee, setFee] = useState<string>(
    row.agreed_fee_per_student != null ? String(row.agreed_fee_per_student) : "",
  );
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const send = useServerFn(sendProviderQuotation);
  const approveOnly = useServerFn(approveProviderApplication);

  const studentCount = Number.isFinite(Number(students)) ? Math.max(0, Number(students)) : 0;
  const effectiveFee = fee.trim() === "" ? feeForStudents(studentCount) : Number(fee);

  const preview = useMemo(() => {
    const now = new Date();
    return buildQuotationEmail({
      quoteNumber: makeQuoteNumber(row.id, now),
      companyName: row.company_name,
      propertyName: row.property_name,
      contactPerson: row.contact_person,
      students: studentCount,
      monthlyFee: effectiveFee,
      issuedOn: formatDate(now),
      validUntil: formatDate(new Date(now.getTime() + 30 * 864e5)),
      portalUrl: "#",
      notes: notes || null,
    });
  }, [row, studentCount, effectiveFee, notes]);

  const submit = async (approve: boolean) => {
    setBusy(true);
    try {
      const res = await send({
        data: {
          applicationId: row.id,
          students: studentCount,
          monthlyFee: effectiveFee,
          notes: notes || null,
          approve,
        },
      });
      if (res.sent) {
        toast.success(
          approve ? `Approved — quotation emailed to ${res.to}` : `Quotation emailed to ${res.to}`,
        );
        setOpen(false);
        onDone?.();
        return;
      }
      const why =
        res.reason === "no_email"
          ? "no contact email on this application"
          : "the email provider rejected the send";
      if (approve) {
        toast.success(`Application approved. Quotation not emailed — ${why}.`);
        setOpen(false);
        onDone?.();
      } else {
        toast.error(`Quotation not sent — ${why}.`);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not send the quotation");
    } finally {
      setBusy(false);
    }
  };

  const justApprove = async () => {
    setBusy(true);
    try {
      await approveOnly({ data: { applicationId: row.id, monthlyFee: effectiveFee } });
      toast.success("Application approved (no email sent, no payment required).");
      setOpen(false);
      onDone?.();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not approve the application");
    } finally {
      setBusy(false);
    }
  };

  const approved = row.status === "approved" || row.status === "onboarded";

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant={approved ? "outline" : "default"}>
          {approved ? "Resend quotation" : "Approve & quote"}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Quotation — {row.property_name}</DialogTitle>
          <DialogDescription>
            Approving the application emails this quotation to {row.contact_email ?? "the provider"}
            . Management activates only once they accept.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="q-students">Students in this building</Label>
            <Input
              id="q-students"
              type="number"
              min={0}
              value={students}
              onChange={(e) => setStudents(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              {tierLabelForStudents(studentCount)} → {rand(feeForStudents(studentCount))} / month
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="q-fee">Monthly fee per building (R)</Label>
            <Input
              id="q-fee"
              type="number"
              min={0}
              placeholder={String(feeForStudents(studentCount))}
              value={fee}
              onChange={(e) => setFee(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              Leave blank to use the standard fee schedule.
            </p>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="q-notes">Notes to the provider (optional)</Label>
            <Textarea
              id="q-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </div>

        <div className="rounded-lg border">
          <div className="border-b px-3 py-2 text-xs font-medium text-muted-foreground">
            Email preview — {preview.subject}
          </div>
          <iframe
            title="Quotation preview"
            srcDoc={preview.html}
            className="h-[380px] w-full rounded-b-lg bg-card"
          />
        </div>

        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>
            Cancel
          </Button>
          {!approved && (
            <Button variant="outline" onClick={() => submit(false)} disabled={busy}>
              Send without approving
            </Button>
          )}
          {!approved && (
            <Button variant="secondary" onClick={justApprove} disabled={busy}>
              Approve without email
            </Button>
          )}
          <Button onClick={() => submit(true)} disabled={busy}>
            {busy ? "Working…" : approved ? "Resend quotation" : "Approve & send quotation"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
