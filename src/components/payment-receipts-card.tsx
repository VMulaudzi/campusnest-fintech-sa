import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Loader2, ReceiptText, Download } from "lucide-react";
import { downloadPDF, downloadCSV, type ExportCol } from "@/lib/table-export";
import { toast } from "sonner";

const VAT_RATE = 0.15;

type Payment = {
  id: string;
  amount: number;
  currency: string | null;
  status: string;
  environment: string | null;
  paddle_transaction_id: string | null;
  created_at: string;
  invoice_id: string | null;
  students: { full_name: string | null } | null;
};

const money = (n: number) =>
  `R ${Number(n).toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** VAT-inclusive split of a gross amount at the SA standard rate. */
function vatSplit(gross: number) {
  const vat = (gross * VAT_RATE) / (1 + VAT_RATE);
  return { net: gross - vat, vat, gross };
}

const cols: ExportCol<Payment>[] = [
  { header: "Date", value: (r) => new Date(r.created_at).toLocaleDateString("en-ZA") },
  { header: "Reference", value: (r) => r.paddle_transaction_id ?? r.id.slice(0, 8).toUpperCase() },
  { header: "Student", value: (r) => r.students?.full_name ?? "—" },
  { header: "Mode", value: (r) => (r.environment === "production" ? "Live" : "Test") },
  { header: "Status", value: (r) => r.status },
  { header: "Excl. VAT (ZAR)", value: (r) => vatSplit(Number(r.amount)).net.toFixed(2) },
  { header: "VAT 15% (ZAR)", value: (r) => vatSplit(Number(r.amount)).vat.toFixed(2) },
  { header: "Total incl. VAT (ZAR)", value: (r) => Number(r.amount).toFixed(2) },
];

/** Rent payment receipts — test-mode and live — with a VAT-inclusive breakdown. */
export function PaymentReceiptsCard() {
  const [search, setSearch] = useState("");

  const q = useQuery({
    queryKey: ["rent-receipts"],
    queryFn: async (): Promise<Payment[]> => {
      const { data, error } = await supabase
        .from("rent_payments")
        .select(
          "id, amount, currency, status, environment, paddle_transaction_id, created_at, invoice_id, students(full_name)",
        )
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return (data ?? []) as unknown as Payment[];
    },
  });

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    const all = q.data ?? [];
    if (!term) return all;
    return all.filter((r) =>
      [r.paddle_transaction_id, r.students?.full_name, r.status, r.environment]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(term),
    );
  }, [q.data, search]);

  const receipt = async (r: Payment) => {
    const { net, vat, gross } = vatSplit(Number(r.amount));
    const reference = r.paddle_transaction_id ?? r.id.slice(0, 8).toUpperCase();
    try {
      await downloadPDF(
        `receipt-${reference}`,
        `Rent payment receipt — ${reference}`,
        [r],
        [
          { header: "Item", value: () => "Student accommodation rent" },
          { header: "Excl. VAT (ZAR)", value: () => net.toFixed(2) },
          { header: "VAT 15% (ZAR)", value: () => vat.toFixed(2) },
          { header: "Total incl. VAT (ZAR)", value: () => gross.toFixed(2) },
        ],
        {
          kpis: [
            { label: "Transaction reference", value: reference },
            { label: "Paid on", value: new Date(r.created_at).toLocaleString("en-ZA") },
            { label: "Student", value: r.students?.full_name ?? "—" },
            {
              label: "Payment mode",
              value: r.environment === "production" ? "Live payment" : "Test mode — no money moved",
            },
            { label: "Status", value: r.status },
            { label: "Total paid", value: money(gross), hint: "VAT inclusive at 15%" },
          ],
        },
      );
    } catch (e) {
      toast.error((e as Error).message ?? "Could not build the receipt");
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <ReceiptText className="h-4 w-4 text-primary" /> Rent payment receipts
            </CardTitle>
            <CardDescription>
              Every rent payment, live or test mode, with the VAT-inclusive breakdown and
              transaction reference.
            </CardDescription>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => downloadCSV("rent-payments", rows, cols)}
            disabled={rows.length === 0}
          >
            <Download className="h-4 w-4 mr-2" /> Download all (CSV)
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <Input
          placeholder="Search reference, student, status…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {q.isLoading ? (
          <div className="py-6 flex justify-center">
            <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
          </div>
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted-foreground py-4">
            No rent payments yet. Receipts appear here as soon as a student pays.
          </p>
        ) : (
          <div className="divide-y rounded-md border">
            {rows.map((r) => {
              const { net, vat, gross } = vatSplit(Number(r.amount));
              const reference = r.paddle_transaction_id ?? r.id.slice(0, 8).toUpperCase();
              return (
                <div key={r.id} className="p-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-sm">
                        {r.students?.full_name ?? "Student"}
                      </span>
                      <Badge variant="outline" className="capitalize">
                        {r.status}
                      </Badge>
                      {r.environment !== "production" ? (
                        <Badge variant="outline">Test mode</Badge>
                      ) : null}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {new Date(r.created_at).toLocaleString("en-ZA")} · Ref {reference}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {money(net)} excl. VAT + {money(vat)} VAT ={" "}
                      <span className="text-foreground font-medium">{money(gross)}</span>
                    </div>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => void receipt(r)}>
                    <Download className="h-4 w-4 mr-2" /> Receipt
                  </Button>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
