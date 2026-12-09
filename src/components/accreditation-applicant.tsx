import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { Building2, Receipt } from "lucide-react";

type App = {
  id: string;
  company_name: string | null;
  company_address: string | null;
  contact_person: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  tax_pin: string | null;
  num_students: number | null;
  single_rooms: number;
  double_rooms: number;
  fee_per_room: number;
  total_fee: number;
  payment_status: string;
  payment_reference: string | null;
  paid_at: string | null;
};

const money = (v: number) =>
  new Intl.NumberFormat("en-ZA", {
    style: "currency",
    currency: "ZAR",
    maximumFractionDigits: 2,
  }).format(v || 0);

const payStatusColor = (s: string) =>
  s === "paid"
    ? "bg-success-soft text-success-ink"
    : s === "invoiced"
      ? "bg-warning-soft text-warning"
      : s === "waived"
        ? "bg-muted text-foreground"
        : "bg-destructive-soft text-destructive-soft-foreground";

export function ApplicantTab({ applicationId }: { applicationId: string }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["acc_applicant", applicationId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("accreditation_applications")
        .select(
          "id, company_name, company_address, contact_person, contact_email, contact_phone, tax_pin, num_students, single_rooms, double_rooms, fee_per_room, total_fee, payment_status, payment_reference, paid_at",
        )
        .eq("id", applicationId)
        .single();
      if (error) throw error;
      return data as unknown as App;
    },
  });

  const save = useMutation({
    mutationFn: async (patch: Partial<App>) => {
      const { error } = await supabase
        .from("accreditation_applications")
        .update(patch as never)
        .eq("id", applicationId);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["acc_applicant", applicationId] });
      qc.invalidateQueries({ queryKey: ["accreditation_app", applicationId] });
      toast.success("Applicant details saved");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (q.isLoading || !q.data) return <Skeleton className="h-96 w-full" />;
  const app = q.data;
  const totalRooms = (app.single_rooms ?? 0) + (app.double_rooms ?? 0);

  return (
    <div className="space-y-6">
      <Card className="p-5 shadow-soft">
        <div className="mb-4 flex items-center gap-2">
          <Building2 className="h-4 w-4 text-primary" />
          <h3 className="font-serif text-lg font-semibold">Applicant / Company details</h3>
        </div>
        <form
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            const toInt = (v: FormDataEntryValue | null) =>
              v === null || v === "" ? null : Number(v);
            const toNum = (v: FormDataEntryValue | null) =>
              v === null || v === "" ? 0 : Number(v);
            save.mutate({
              company_name: String(fd.get("company_name") ?? "") || null,
              company_address: String(fd.get("company_address") ?? "") || null,
              contact_person: String(fd.get("contact_person") ?? "") || null,
              contact_email: String(fd.get("contact_email") ?? "") || null,
              contact_phone: String(fd.get("contact_phone") ?? "") || null,
              tax_pin: String(fd.get("tax_pin") ?? "") || null,
              num_students: toInt(fd.get("num_students")),
              single_rooms: toNum(fd.get("single_rooms")),
              double_rooms: toNum(fd.get("double_rooms")),
              fee_per_room: toNum(fd.get("fee_per_room")),
            });
          }}
        >
          <div className="sm:col-span-2">
            <Label>Company / Property name *</Label>
            <Input
              name="company_name"
              defaultValue={app.company_name ?? ""}
              required
              maxLength={200}
            />
          </div>
          <div className="sm:col-span-2">
            <Label>Registered address</Label>
            <Textarea
              name="company_address"
              defaultValue={app.company_address ?? ""}
              rows={2}
              maxLength={500}
            />
          </div>
          <div>
            <Label>Contact person</Label>
            <Input name="contact_person" defaultValue={app.contact_person ?? ""} maxLength={120} />
          </div>
          <div>
            <Label>Contact email</Label>
            <Input
              name="contact_email"
              type="email"
              defaultValue={app.contact_email ?? ""}
              maxLength={200}
            />
          </div>
          <div>
            <Label>Contact phone</Label>
            <Input name="contact_phone" defaultValue={app.contact_phone ?? ""} maxLength={40} />
          </div>
          <div>
            <Label>Tax PIN</Label>
            <Input
              name="tax_pin"
              defaultValue={app.tax_pin ?? ""}
              maxLength={60}
              placeholder="SARS Tax Compliance PIN"
            />
          </div>

          <div className="sm:col-span-2 mt-2 border-t pt-4">
            <p className="mb-3 text-sm font-semibold">Capacity & Rooms</p>
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <Label>Total students hosted</Label>
                <Input
                  name="num_students"
                  type="number"
                  min={0}
                  defaultValue={app.num_students ?? ""}
                />
              </div>
              <div>
                <Label>Single rooms</Label>
                <Input
                  name="single_rooms"
                  type="number"
                  min={0}
                  defaultValue={app.single_rooms ?? 0}
                  required
                />
              </div>
              <div>
                <Label>Double rooms</Label>
                <Input
                  name="double_rooms"
                  type="number"
                  min={0}
                  defaultValue={app.double_rooms ?? 0}
                  required
                />
              </div>
            </div>
          </div>

          <div className="sm:col-span-2 mt-2 border-t pt-4">
            <div className="mb-3 flex items-center gap-2">
              <Receipt className="h-4 w-4 text-primary" />
              <p className="text-sm font-semibold">Accreditation Fee</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <Label>Fee per room (ZAR, once-off)</Label>
                <Input
                  name="fee_per_room"
                  type="number"
                  min={0}
                  step="0.01"
                  defaultValue={app.fee_per_room ?? 0}
                />
              </div>
              <div className="rounded-md border bg-muted/40 p-3">
                <p className="text-xs text-muted-foreground">Total rooms</p>
                <p className="mt-1 font-serif text-lg font-semibold">{totalRooms}</p>
              </div>
              <div className="rounded-md border bg-primary/5 p-3">
                <p className="text-xs text-muted-foreground">Total fee due</p>
                <p className="mt-1 font-serif text-lg font-semibold text-primary">
                  {money(app.total_fee)}
                </p>
                <p className="text-[10px] text-muted-foreground">Recalculates after save</p>
              </div>
            </div>
          </div>

          <div className="sm:col-span-2 flex justify-end">
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? "Saving…" : "Save applicant details"}
            </Button>
          </div>
        </form>
      </Card>

      <Card className="p-5 shadow-soft">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="font-serif text-lg font-semibold">Payment tracking</h3>
          <Badge className={payStatusColor(app.payment_status)}>{app.payment_status}</Badge>
        </div>
        <form
          className="grid gap-4 sm:grid-cols-3"
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            const status = String(fd.get("payment_status") ?? "unpaid");
            save.mutate({
              payment_status: status,
              payment_reference: String(fd.get("payment_reference") ?? "") || null,
              paid_at: status === "paid" ? (app.paid_at ?? new Date().toISOString()) : null,
            });
          }}
        >
          <div>
            <Label>Status</Label>
            <Select name="payment_status" defaultValue={app.payment_status}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="unpaid">Unpaid</SelectItem>
                <SelectItem value="invoiced">Invoiced</SelectItem>
                <SelectItem value="paid">Paid</SelectItem>
                <SelectItem value="waived">Waived</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Reference / Invoice #</Label>
            <Input
              name="payment_reference"
              defaultValue={app.payment_reference ?? ""}
              maxLength={120}
            />
          </div>
          <div className="flex items-end">
            <Button type="submit" variant="secondary" disabled={save.isPending}>
              Update payment
            </Button>
          </div>
          {app.paid_at && (
            <p className="sm:col-span-3 text-xs text-muted-foreground">
              Paid on {new Date(app.paid_at).toLocaleDateString()}
            </p>
          )}
        </form>
      </Card>
    </div>
  );
}
