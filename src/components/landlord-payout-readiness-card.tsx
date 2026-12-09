import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, AlertTriangle, Banknote } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { LANDLORD_PAYOUT_CHECKS, type PayoutBlocker } from "@/lib/landlord-payout-readiness";

/**
 * Landlord view of the payout gate: what must be in place before Grow-Link Pay can send
 * funded (NSFAS / bursary) or rent payments for each building.
 */
export function LandlordPayoutReadinessCard({
  buildings,
}: {
  buildings: { id: string; name: string }[];
}) {
  const list = buildings.slice(0, 6);
  const q = useQuery({
    queryKey: ["landlord-payout-readiness", list.map((b) => b.id).join(",")],
    enabled: list.length > 0,
    queryFn: async () => {
      const rows = await Promise.all(
        list.map(async (b) => {
          const { data, error } = await supabase.rpc("landlord_payout_blockers", {
            _accommodation_id: b.id,
          });
          return { ...b, blockers: error ? null : ((data ?? []) as PayoutBlocker[]) };
        }),
      );
      return rows.filter((r) => r.blockers !== null) as Array<{
        id: string;
        name: string;
        blockers: PayoutBlocker[];
      }>;
    },
  });

  if (list.length === 0) return null;
  if (!q.isLoading && (q.data ?? []).length === 0) return null;

  return (
    <Card className="mb-4">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Banknote className="h-4 w-4" />
          Getting paid through Grow-Link Pay
        </CardTitle>
        <CardDescription>
          Student payments — monthly, full-year payment plans and self-paying rent — stay in escrow
          until every check below is complete.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {q.isLoading ? (
          <Skeleton className="h-16 w-full" />
        ) : (
          (q.data ?? []).map((b) => (
            <div key={b.id} className="rounded-md border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium">{b.name}</p>
                {b.blockers.length === 0 ? (
                  <Badge variant="secondary" className="gap-1">
                    <CheckCircle2 className="h-3 w-3" />
                    Ready to be paid
                  </Badge>
                ) : (
                  <Badge variant="destructive" className="gap-1">
                    <AlertTriangle className="h-3 w-3" />
                    Payments held · {b.blockers.length} to fix
                  </Badge>
                )}
              </div>
              {b.blockers.length > 0 && (
                <ul className="mt-2 ml-4 list-disc text-xs text-muted-foreground">
                  {b.blockers.map((x) => (
                    <li key={x.code}>{x.message}</li>
                  ))}
                </ul>
              )}
            </div>
          ))
        )}
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer">What we check</summary>
          <ul className="mt-1 ml-4 list-disc">
            {LANDLORD_PAYOUT_CHECKS.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </details>
      </CardContent>
    </Card>
  );
}
