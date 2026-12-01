import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { CalendarClock } from "lucide-react";

const zar = (n: number) =>
  `R ${Number(n ?? 0).toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const monthLabel = (iso: string) =>
  new Date(`${String(iso).slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-ZA", { month: "short", year: "numeric", timeZone: "UTC" });

const ITEM_LABEL: Record<string, string> = {
  scheduled: "Upcoming",
  released_to_student: "Approve now",
  authorized: "Authorized",
  released: "Paid",
  skipped: "Skipped",
};

/** Read-only view of the student's scheduled year and its monthly releases. */
export function PayScheduleSummary() {
  const schedules = useQuery({
    queryKey: ["glpay-my-schedules"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("pay_schedules")
        .select("*, pay_merchants(name, merchant_type), pay_schedule_items(*)")
        .order("start_month", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  if (schedules.isLoading) return <Skeleton className="h-28 w-full" />;
  const rows = schedules.data ?? [];
  if (rows.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CalendarClock className="h-4 w-4" />My Grow-Link Pay plans
        </CardTitle>
        <CardDescription>
          Your year is scheduled with your merchants. Each month lands in your Grow-Link Pay wallet on its release date — you still
          approve every payment.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {rows.map((s: any) => {
          const items = [...(s.pay_schedule_items ?? [])].sort((a: any, b: any) =>
            String(a.period_month).localeCompare(String(b.period_month)));
          const paid = items.filter((i: any) => i.status === "released").length;
          return (
            <div key={s.id} className="rounded-lg border border-border p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{s.pay_merchants?.name ?? "Merchant"}</span>
                <Badge variant={s.status === "active" ? "secondary" : "outline"}>{s.status}</Badge>
                <span className="text-xs text-muted-foreground">{s.category}</span>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                {zar(Number(s.monthly_amount))} per month × {s.months} · total {zar(Number(s.total_amount))} · {paid} paid
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {items.map((item: any) => (
                  <div key={item.id} className="rounded-md border border-border px-2.5 py-1.5 text-xs">
                    <span className="font-medium">{monthLabel(item.period_month)}</span>{" "}
                    <span className="text-muted-foreground">{zar(Number(item.amount))}</span>{" "}
                    <Badge variant={item.status === "released_to_student" ? "default" : "outline"} className="ml-1">
                      {ITEM_LABEL[item.status] ?? item.status}
                    </Badge>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
