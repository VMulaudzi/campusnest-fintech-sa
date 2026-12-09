import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/integrations/supabase/client";

type Plan = {
  id: string;
  total_amount_cents: number;
  monthly_amount_cents: number;
  months: number;
  start_month: string;
  status: string;
  notes: string | null;
};

const rand = (cents: number) => `R${Math.round((cents ?? 0) / 100).toLocaleString("en-ZA")}`;
const MONTHS = ["Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov"];

/**
 * Providers spread what they owe over the ten charging months (February to November).
 */
export function ProviderPaymentPlanCard({ balanceCents = 0 }: { balanceCents?: number }) {
  const qc = useQueryClient();
  const [total, setTotal] = useState("");
  const [months, setMonths] = useState("10");

  const plan = useQuery({
    queryKey: ["provider-payment-plan"],
    queryFn: async (): Promise<Plan | null> => {
      const { data, error } = await supabase
        .from("provider_payment_plans")
        .select("id, total_amount_cents, monthly_amount_cents, months, start_month, status, notes")
        .eq("status", "active")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return (data as Plan) ?? null;
    },
  });

  const save = useMutation({
    mutationFn: async () => {
      const totalCents = Math.round(Number(total || balanceCents / 100) * 100);
      const n = Math.max(1, Math.min(10, Math.round(Number(months) || 10)));
      if (!Number.isFinite(totalCents) || totalCents <= 0)
        throw new Error("Enter the amount you want to spread.");
      const payload = {
        total_amount_cents: totalCents,
        monthly_amount_cents: Math.ceil(totalCents / n),
        months: n,
        status: "active",
      };
      const { error } = plan.data
        ? await supabase.from("provider_payment_plans").update(payload).eq("id", plan.data.id)
        : await supabase.from("provider_payment_plans").insert(payload);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("Payment plan saved.");
      void qc.invalidateQueries({ queryKey: ["provider-payment-plan"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const cancel = useMutation({
    mutationFn: async () => {
      if (!plan.data) return;
      const { error } = await supabase
        .from("provider_payment_plans")
        .update({ status: "cancelled" })
        .eq("id", plan.data.id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("Payment plan cancelled.");
      void qc.invalidateQueries({ queryKey: ["provider-payment-plan"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const n = Math.max(1, Math.min(10, Math.round(Number(months) || 10)));
  const previewCents = Math.ceil((Number(total || balanceCents / 100) * 100) / n);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <CalendarClock className="h-4 w-4" aria-hidden /> Monthly payment plan
        </CardTitle>
        <CardDescription>
          Charges run for ten months a year, February to November — nothing is charged in December
          or January. Spread what you owe across those months.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {plan.isLoading ? (
          <Skeleton className="h-24 w-full" />
        ) : plan.data ? (
          <div className="rounded-lg border p-3">
            <p className="text-sm text-muted-foreground">Your plan</p>
            <p className="text-2xl font-semibold">
              {rand(plan.data.monthly_amount_cents)}{" "}
              <span className="text-base font-normal">a month</span>
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              {rand(plan.data.total_amount_cents)} over {plan.data.months} months (
              {MONTHS.slice(0, plan.data.months).join(", ")}).
            </p>
            <Button
              className="mt-3"
              variant="ghost"
              size="sm"
              onClick={() => cancel.mutate()}
              disabled={cancel.isPending}
            >
              Cancel plan
            </Button>
          </div>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="grid gap-1.5">
            <Label htmlFor="plan-total">Amount to spread (R)</Label>
            <Input
              id="plan-total"
              inputMode="decimal"
              placeholder={balanceCents ? String(Math.round(balanceCents / 100)) : "0"}
              value={total}
              onChange={(e) => setTotal(e.target.value)}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="plan-months">Number of months (max 10)</Label>
            <Input
              id="plan-months"
              inputMode="numeric"
              value={months}
              onChange={(e) => setMonths(e.target.value)}
            />
          </div>
          <div className="flex items-end">
            <Button className="w-full" onClick={() => save.mutate()} disabled={save.isPending}>
              {plan.data ? "Update plan" : "Set up plan"}
            </Button>
          </div>
        </div>

        {previewCents > 0 && Number.isFinite(previewCents) && (
          <p className="text-sm text-muted-foreground">
            That works out to about {rand(previewCents)} a month for {n} months.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
