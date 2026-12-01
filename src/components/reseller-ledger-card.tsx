import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { COMMISSION_STATUS_LABELS, formatZar } from "@/lib/reseller";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ChevronDown, ChevronRight, Coins } from "lucide-react";

type HistoryEntry = {
  from_status: string | null;
  to_status: string;
  note: string | null;
  created_at: string;
};

type LedgerEntry = {
  id: string;
  kind: string;
  status: string;
  amount_cents: number;
  gross_cents: number;
  rate: number;
  note: string | null;
  created_at: string;
  paid_at: string | null;
  company: string | null;
  student: string | null;
  history: HistoryEntry[];
};

type Ledger = {
  entries: LedgerEntry[];
  totals: {
    pending: number;
    payable: number;
    paid: number;
    cancelled: number;
    conversions: number;
    placements: number;
  };
};

const KIND_LABELS: Record<string, string> = {
  provider_conversion: "Provider conversion",
  placement: "Student placement",
  self_assessment: "Self-accreditation assessment",
  subscription: "Property management subscription",
  bonus: "Bonus",
  adjustment: "Adjustment",
};

const STATUS_VARIANT: Record<string, "default" | "secondary" | "outline" | "destructive"> = {
  paid: "default",
  payable: "secondary",
  pending: "outline",
  cancelled: "destructive",
};

const date = (value: string) =>
  new Date(value).toLocaleString("en-ZA", { dateStyle: "medium", timeStyle: "short" });

export function ResellerLedgerCard() {
  const [open, setOpen] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ["reseller-ledger"],
    queryFn: async (): Promise<Ledger> => {
      const { data, error } = await supabase.rpc("reseller_ledger");
      if (error) throw new Error(error.message);
      return data as unknown as Ledger;
    },
  });

  const ledger = query.data;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 font-serif text-xl">
          <Coins className="h-4 w-4" aria-hidden="true" /> Rewards ledger
        </CardTitle>
        <CardDescription>
          Every reward credited to your account — provider conversions and student placements — with
          the full payout status history behind each one.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {query.isLoading ? (
          <Skeleton className="h-40 w-full" />
        ) : query.isError ? (
          <p className="text-sm text-destructive">
            {(query.error as Error).message || "Could not load your ledger."}
          </p>
        ) : !ledger ? null : (
          <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Total label="Awaiting provider payment" value={ledger.totals.pending} />
              <Total label="Payable to you" value={ledger.totals.payable} />
              <Total label="Paid out" value={ledger.totals.paid} />
              <Total
                label="Rewards earned"
                value={null}
                text={`${ledger.totals.conversions} conversions · ${ledger.totals.placements} placements`}
              />
            </div>

            {ledger.entries.length === 0 ? (
              <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
                No rewards yet. You are credited automatically when a provider you referred is
                approved, and again for every student they place.
              </p>
            ) : (
              <ul className="divide-y rounded-lg border">
                {ledger.entries.map((entry) => {
                  const expanded = open === entry.id;
                  return (
                    <li key={entry.id}>
                      <div className="flex flex-wrap items-center gap-3 p-3">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 px-1"
                          aria-expanded={expanded}
                          aria-label={expanded ? "Hide payout history" : "Show payout history"}
                          onClick={() => setOpen(expanded ? null : entry.id)}
                        >
                          {expanded ? (
                            <ChevronDown className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <ChevronRight className="h-4 w-4" aria-hidden="true" />
                          )}
                        </Button>
                        <div className="min-w-[10rem] flex-1">
                          <p className="text-sm font-medium">
                            {entry.company ?? entry.student ?? "Grow-Link reward"}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {KIND_LABELS[entry.kind] ?? entry.kind} ·{" "}
                            {new Date(entry.created_at).toLocaleDateString("en-ZA")}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-sm font-semibold">{formatZar(entry.amount_cents)}</p>
                          <p className="text-xs text-muted-foreground">
                            {Math.round(entry.rate * 100)}% of {formatZar(entry.gross_cents)}
                          </p>
                        </div>
                        <Badge variant={STATUS_VARIANT[entry.status] ?? "secondary"}>
                          {COMMISSION_STATUS_LABELS[entry.status] ?? entry.status}
                        </Badge>
                      </div>

                      {expanded ? (
                        <ol className="space-y-2 border-t bg-muted/30 px-4 py-3 text-sm">
                          {entry.history.length === 0 ? (
                            <li className="text-muted-foreground">No history recorded.</li>
                          ) : (
                            entry.history.map((h, i) => (
                              <li key={`${entry.id}-${i}`} className="flex flex-wrap gap-2">
                                <span className="font-medium">
                                  {COMMISSION_STATUS_LABELS[h.to_status] ?? h.to_status}
                                </span>
                                {h.from_status ? (
                                  <span className="text-muted-foreground">
                                    (from {COMMISSION_STATUS_LABELS[h.from_status] ?? h.from_status})
                                  </span>
                                ) : null}
                                <span className="text-muted-foreground">{date(h.created_at)}</span>
                                {h.note ? (
                                  <span className="w-full text-xs text-muted-foreground">
                                    {h.note}
                                  </span>
                                ) : null}
                              </li>
                            ))
                          )}
                        </ol>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

function Total({
  label,
  value,
  text,
}: {
  label: string;
  value: number | null;
  text?: string;
}) {
  return (
    <div className="rounded-lg border p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-xl font-semibold">{value === null ? (text ?? "—") : formatZar(value)}</p>
    </div>
  );
}
