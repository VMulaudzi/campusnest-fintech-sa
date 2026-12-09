import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { CalendarClock, Loader2, Play, SkipForward } from "lucide-react";
import { MERCHANT_TYPES } from "@/components/pay-merchants-manager";
import {
  createPaySchedule,
  releasePayScheduleMonth,
  setPayScheduleStatus,
  skipPayScheduleMonth,
} from "@/lib/pay-schedules.functions";

const zar = (n: number) =>
  `R ${Number(n ?? 0).toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const monthISO = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
const monthLabel = (iso: string) =>
  new Date(`${String(iso).slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-ZA", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

const CATEGORIES = [
  "accommodation",
  "meals",
  "transport",
  "books",
  "data",
  "stipend",
  "emergency",
] as const;
type PayScheduleCategory = (typeof CATEGORIES)[number];
type PayScheduleForm = Omit<typeof emptyForm, "category"> & { category: PayScheduleCategory };
const isPayScheduleCategory = (value: string): value is PayScheduleCategory =>
  CATEGORIES.some((category) => category === value);
const mutationErrorMessage = (error: unknown, fallback: string) =>
  error instanceof Error ? error.message : fallback;

const ITEM_LABEL: Record<string, string> = {
  scheduled: "Scheduled",
  released_to_student: "Awaiting student",
  authorized: "Authorized",
  released: "Released",
  skipped: "Skipped",
};

const emptyForm = {
  studentId: "",
  merchantId: "",
  category: "accommodation" as const,
  startMonth: monthISO(),
  months: "10",
  monthlyAmount: "",
  releaseDay: "1",
  escrowCondition: "",
  autoAuthorize: false,
  manualRelease: false,
  notes: "",
};

export function PayScheduleManager() {
  const qc = useQueryClient();
  const createFn = useServerFn(createPaySchedule);
  const statusFn = useServerFn(setPayScheduleStatus);
  const skipFn = useServerFn(skipPayScheduleMonth);
  const releaseFn = useServerFn(releasePayScheduleMonth);

  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<PayScheduleForm>(emptyForm);
  const [expanded, setExpanded] = useState<string | null>(null);

  const schedules = useQuery({
    queryKey: ["glpay-schedules"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("pay_schedules")
        .select(
          "*, pay_merchants(name, merchant_type), students(first_name, last_name, student_number), pay_schedule_items(*)",
        )
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return data ?? [];
    },
  });

  const merchants = useQuery({
    queryKey: ["glpay-merchants"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("pay_merchants")
        .select("id, name, merchant_type, status")
        .order("name");
      if (error) throw error;
      return data ?? [];
    },
  });

  const students = useQuery({
    queryKey: ["glpay-students"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("students")
        .select("id, first_name, last_name, student_number")
        .order("last_name")
        .limit(1000);
      if (error) throw error;
      return data ?? [];
    },
  });

  const refresh = () => qc.invalidateQueries({ queryKey: ["glpay-schedules"] });

  const total = useMemo(() => {
    const monthly = Number(form.monthlyAmount || 0);
    const months = Number(form.months || 0);
    return monthly > 0 && months > 0 ? monthly * months : 0;
  }, [form.monthlyAmount, form.months]);

  const create = useMutation({
    mutationFn: () =>
      createFn({
        data: {
          studentId: form.studentId,
          merchantId: form.merchantId,
          bursaryId: null,
          category: form.category,
          startMonth: form.startMonth,
          months: Number(form.months),
          monthlyAmount: Number(form.monthlyAmount),
          escrowCondition: form.escrowCondition.trim() || null,
          autoAuthorize: form.autoAuthorize,
          releaseDay: Number(form.releaseDay || 1),
          manualRelease: form.manualRelease,

          notes: form.notes.trim() || null,
        },
      }),
    onSuccess: (res) => {
      toast.success(`Payment plan created — ${zar(res.total)} across ${form.months} months.`);
      setOpen(false);
      setForm(emptyForm);
      refresh();
    },
    onError: (e: unknown) =>
      toast.error(mutationErrorMessage(e, "The payment plan could not be created.")),
  });

  const changeStatus = useMutation({
    mutationFn: (v: { scheduleId: string; status: "active" | "paused" | "cancelled" }) =>
      statusFn({ data: v }),
    onSuccess: () => {
      toast.success("Payment plan updated.");
      refresh();
    },
    onError: (e: unknown) => toast.error(mutationErrorMessage(e, "The plan could not be updated.")),
  });

  const skipMonth = useMutation({
    mutationFn: (itemId: string) => skipFn({ data: { itemId, note: "Skipped by finance" } }),
    onSuccess: () => {
      toast.success("Month skipped.");
      refresh();
    },
    onError: (e: unknown) =>
      toast.error(mutationErrorMessage(e, "The month could not be skipped.")),
  });

  const releaseMonth = useMutation({
    mutationFn: (itemId: string) => releaseFn({ data: { itemId } }),
    onSuccess: () => {
      toast.success("Month released — the student and merchant have been notified.");
      refresh();
    },
    onError: (e: unknown) =>
      toast.error(mutationErrorMessage(e, "The month could not be released.")),
  });

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle>Grow-Link Pay payment plans</CardTitle>
          <CardDescription>
            Schedule a full year per student and merchant. Each month is loaded onto the Grow-Link
            Pay wallet on its release date and both the student and the merchant are notified.
          </CardDescription>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button>
              <CalendarClock className="mr-2 h-4 w-4" />
              Schedule a year
            </Button>
          </DialogTrigger>
          <DialogContent className="max-h-[85vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Schedule a Grow-Link Pay payment plan</DialogTitle>
              <DialogDescription>
                Grow-Link Pay releases each month automatically from the release day you choose.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label>Student</Label>
                <Select
                  value={form.studentId}
                  onValueChange={(v) => setForm((f) => ({ ...f, studentId: v }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Choose a student" />
                  </SelectTrigger>
                  <SelectContent>
                    {(students.data ?? []).map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.last_name}, {s.first_name}{" "}
                        {s.student_number ? `(${s.student_number})` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Merchant</Label>
                <Select
                  value={form.merchantId}
                  onValueChange={(v) => setForm((f) => ({ ...f, merchantId: v }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Choose a registered merchant" />
                  </SelectTrigger>
                  <SelectContent>
                    {(merchants.data ?? [])
                      .filter((m) => m.status === "active")
                      .map((m) => (
                        <SelectItem key={m.id} value={m.id}>
                          {m.name} —{" "}
                          {MERCHANT_TYPES.find((t) => t.value === m.merchant_type)?.label ??
                            m.merchant_type}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Allowance</Label>
                  <Select
                    value={form.category}
                    onValueChange={(v) => {
                      if (isPayScheduleCategory(v)) setForm((f) => ({ ...f, category: v }));
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CATEGORIES.map((c) => (
                        <SelectItem key={c} value={c}>
                          {c}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="s-start">Start month</Label>
                  <Input
                    id="s-start"
                    type="month"
                    value={form.startMonth.slice(0, 7)}
                    onChange={(e) => setForm((f) => ({ ...f, startMonth: `${e.target.value}-01` }))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="s-months">Number of months</Label>
                  <Input
                    id="s-months"
                    type="number"
                    min={1}
                    max={24}
                    value={form.months}
                    onChange={(e) => setForm((f) => ({ ...f, months: e.target.value }))}
                  />
                  <p className="text-xs text-muted-foreground">
                    Standard academic year: 10 monthly releases.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="s-amount">Monthly amount (ZAR)</Label>
                  <Input
                    id="s-amount"
                    type="number"
                    step="0.01"
                    value={form.monthlyAmount}
                    onChange={(e) => setForm((f) => ({ ...f, monthlyAmount: e.target.value }))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="s-day">Release day of month</Label>
                  <Input
                    id="s-day"
                    type="number"
                    min={1}
                    max={28}
                    value={form.releaseDay}
                    onChange={(e) => setForm((f) => ({ ...f, releaseDay: e.target.value }))}
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="s-escrow">Escrow condition (optional)</Label>
                <Input
                  id="s-escrow"
                  value={form.escrowCondition}
                  placeholder="e.g. proof of occupancy each month"
                  onChange={(e) => setForm((f) => ({ ...f, escrowCondition: e.target.value }))}
                />
              </div>
              <div className="flex items-center justify-between rounded-lg border border-border p-3">
                <div>
                  <p className="text-sm font-medium">Authorize automatically</p>
                  <p className="text-xs text-muted-foreground">
                    Off means the student approves each month with their PIN.
                  </p>
                </div>
                <Switch
                  checked={form.autoAuthorize}
                  onCheckedChange={(v) => setForm((f) => ({ ...f, autoAuthorize: v }))}
                />
              </div>
              <div className="flex items-center justify-between rounded-lg border border-border p-3">
                <div>
                  <p className="text-sm font-medium">Release each month manually</p>
                  <p className="text-xs text-muted-foreground">
                    On means nothing is released automatically — finance clicks “Release now” for
                    each month.
                  </p>
                </div>
                <Switch
                  checked={form.manualRelease}
                  onCheckedChange={(v) => setForm((f) => ({ ...f, manualRelease: v }))}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="s-notes">Notes</Label>
                <Textarea
                  id="s-notes"
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                />
              </div>
              {total > 0 && (
                <p className="text-sm text-muted-foreground">
                  Plan total: <strong>{zar(total)}</strong>
                </p>
              )}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button
                onClick={() => create.mutate()}
                disabled={
                  create.isPending ||
                  !form.studentId ||
                  !form.merchantId ||
                  !Number(form.monthlyAmount)
                }
              >
                {create.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Create plan
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </CardHeader>
      <CardContent className="space-y-3">
        {schedules.isLoading ? (
          <Skeleton className="h-24 w-full" />
        ) : (schedules.data ?? []).length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            No payment plans scheduled yet.
          </p>
        ) : (
          (schedules.data ?? []).map((s) => {
            const items = [...(s.pay_schedule_items ?? [])].sort((a, b) =>
              String(a.period_month).localeCompare(String(b.period_month)),
            );
            const releasedCount = items.filter(
              (i) => i.status !== "scheduled" && i.status !== "skipped",
            ).length;
            return (
              <div key={s.id} className="rounded-lg border border-border p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">
                        {s.students?.first_name} {s.students?.last_name}
                      </span>
                      <Badge variant={s.status === "active" ? "secondary" : "outline"}>
                        {s.status}
                      </Badge>
                      <span className="text-xs text-muted-foreground">
                        {s.pay_merchants?.name ?? "Merchant removed"}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {zar(Number(s.monthly_amount))} × {s.months} months · {s.category} · total{" "}
                      {zar(Number(s.total_amount))}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {monthLabel(s.start_month)} onwards · {releasedCount}/{s.months} months
                      released
                      {s.auto_authorize ? " · auto-authorized" : " · student approves each month"}
                      {s.manual_release
                        ? " · manual monthly release"
                        : " · automatic monthly release"}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {s.status === "active" && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => changeStatus.mutate({ scheduleId: s.id, status: "paused" })}
                      >
                        Pause
                      </Button>
                    )}
                    {s.status === "paused" && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => changeStatus.mutate({ scheduleId: s.id, status: "active" })}
                      >
                        Resume
                      </Button>
                    )}
                    {s.status !== "cancelled" && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          changeStatus.mutate({ scheduleId: s.id, status: "cancelled" })
                        }
                      >
                        Cancel
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setExpanded(expanded === s.id ? null : s.id)}
                    >
                      {expanded === s.id ? "Hide months" : "View months"}
                    </Button>
                  </div>
                </div>

                {expanded === s.id && (
                  <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {items.map((item) => (
                      <div key={item.id} className="rounded-md border border-border p-3 text-sm">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium">{monthLabel(item.period_month)}</span>
                          <Badge variant={item.status === "scheduled" ? "outline" : "secondary"}>
                            {ITEM_LABEL[item.status] ?? item.status}
                          </Badge>
                        </div>
                        <p className="mt-1 text-muted-foreground">
                          {zar(Number(item.amount))} · release{" "}
                          {String(item.release_on).slice(0, 10)}
                        </p>
                        {item.status === "scheduled" && s.status === "active" && (
                          <div className="mt-2 flex gap-2">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => releaseMonth.mutate(item.id)}
                              disabled={releaseMonth.isPending}
                            >
                              <Play className="mr-1 h-3 w-3" />
                              Release now
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => skipMonth.mutate(item.id)}
                            >
                              <SkipForward className="mr-1 h-3 w-3" />
                              Skip
                            </Button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}
