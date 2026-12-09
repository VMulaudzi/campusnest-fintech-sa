import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Bus, Loader2, Lock, LockOpen, Plus, Trash2, Wallet } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  decideTransportApplicationFn,
  deleteFunderAllowance,
  getAllowanceWorkspace,
  listTransportApplicationsFn,
  loadFundedAllowancesFn,
  previewFundedAllowances,
  saveFunderAllowance,
  setFunderAllowanceLock,
} from "@/lib/pay-funding.functions";

export const Route = createFileRoute("/admin/pay-funding")({
  head: () => ({
    meta: [
      { title: "Funder allowances & student loading — Grow-Link Pay" },
      {
        name: "description",
        content:
          "Set locked funder allowances per category, load allocated students automatically, and review transport allowance applications.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

const zar = (v: number) =>
  `R ${Number(v ?? 0).toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const NONE = "none";
const APPLIES_TO = ["all", "resident", "non_resident"] as const;
type AppliesTo = (typeof APPLIES_TO)[number];
const isAppliesTo = (value: string): value is AppliesTo =>
  APPLIES_TO.some((option) => option === value);
const label = (s: string) => s.replace(/_/g, " ");
const firstOfMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
};

function useAction<TVariables>(
  fn: (variables: TVariables) => Promise<unknown>,
  ok: string,
  refresh: () => void,
) {
  return useMutation({
    mutationFn: (variables: TVariables) => fn(variables),
    onSuccess: () => {
      toast.success(ok);
      refresh();
    },
    onError: (error: unknown) =>
      toast.error(error instanceof Error ? error.message : "The action could not be completed."),
  });
}

function Page() {
  const qc = useQueryClient();
  const loadWorkspace = useServerFn(getAllowanceWorkspace);
  const saveRule = useServerFn(saveFunderAllowance);
  const lockRule = useServerFn(setFunderAllowanceLock);
  const removeRule = useServerFn(deleteFunderAllowance);
  const preview = useServerFn(previewFundedAllowances);
  const loadAllowances = useServerFn(loadFundedAllowancesFn);
  const listTransport = useServerFn(listTransportApplicationsFn);
  const decideTransport = useServerFn(decideTransportApplicationFn);

  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [funderId, setFunderId] = useState("");
  const [period, setPeriod] = useState(firstOfMonth());
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [decision, setDecision] = useState<Record<string, string>>({});

  const ws = useQuery({
    queryKey: ["pay-funding-workspace", year, funderId],
    queryFn: () =>
      loadWorkspace({ data: { funderId: funderId || null, academicYear: Number(year) || null } }),
  });

  const funders = ws.data?.funders ?? [];
  const categories = useMemo(() => ws.data?.categories ?? [], [ws.data?.categories]);
  const categoryLabel = (code: string) =>
    categories.find((category) => category.code === code)?.name ?? label(code);
  const activeFunder = funderId || funders[0]?.id || "";

  const students = useQuery({
    queryKey: ["pay-funding-students", activeFunder, year, period],
    enabled: !!activeFunder,
    queryFn: () =>
      preview({
        data: { funderId: activeFunder, academicYear: Number(year), periodMonth: period },
      }),
  });

  const transport = useQuery({
    queryKey: ["pay-funding-transport", activeFunder],
    queryFn: () => listTransport({ data: { funderId: activeFunder || null, status: "all" } }),
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["pay-funding-workspace"] });
    qc.invalidateQueries({ queryKey: ["pay-funding-students"] });
    qc.invalidateQueries({ queryKey: ["pay-funding-transport"] });
  };

  const mSave = useAction(saveRule, "Allowance saved", refresh);
  const mLock = useAction(lockRule, "Allowance updated", refresh);
  const mDelete = useAction(removeRule, "Allowance removed", refresh);
  const mDecide = useAction(decideTransport, "Application updated", refresh);
  const mLoad = useMutation({
    mutationFn: (variables: Parameters<typeof loadAllowances>[0]) => loadAllowances(variables),
    onSuccess: (result) => {
      toast.success(`Loaded ${zar(result.total)} for ${result.students} student(s).`);
      setSelected({});
      refresh();
    },
    onError: (error: unknown) =>
      toast.error(error instanceof Error ? error.message : "The allowance load failed."),
  });

  const [form, setForm] = useState<{
    category: string;
    appliesTo: AppliesTo;
    universityId: string;
    monthlyAmount: string;
    months: string;
    annualCap: string;
    notes: string;
  }>({
    category: "living_allowance",
    appliesTo: "all",
    universityId: NONE,
    monthlyAmount: "",
    months: "10",
    annualCap: "",
    notes: "",
  });

  // Keep the chosen category valid once the configured list arrives.
  useEffect(() => {
    if (!categories.length) return;
    if (categories.some((category) => category.code === form.category)) return;
    setForm((f) => ({ ...f, category: categories[0].code }));
  }, [categories, form.category]);

  const rows = useMemo(() => students.data?.rows ?? [], [students.data?.rows]);
  const chosen = useMemo(() => rows.filter((r) => selected[r.studentId]), [rows, selected]);
  const chosenTotal = chosen.reduce(
    (t, r) => t + r.lines.filter((l) => !l.alreadyLoaded).reduce((s, l) => s + l.amount, 0),
    0,
  );

  return (
    <div>
      <PageHeader
        title="Funder allowances & student loading"
        description="Set what each bursary pays per category, then load allocated students automatically. Locked allowances can only be changed by the bursary or a Grow-Link super admin."
      />

      <Card className="mb-4">
        <CardContent className="grid gap-3 pt-6 sm:grid-cols-3">
          <div>
            <Label className="text-xs">Funder / bursary</Label>
            <Select value={activeFunder} onValueChange={(v) => setFunderId(v)}>
              <SelectTrigger>
                <SelectValue placeholder="Choose a funder" />
              </SelectTrigger>
              <SelectContent>
                {funders.map((f) => (
                  <SelectItem key={f.id} value={f.id}>
                    {f.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">Academic year</Label>
            <Input value={year} onChange={(e) => setYear(e.target.value.replace(/\D/g, ""))} />
          </div>
          <div>
            <Label className="text-xs">Funding month</Label>
            <Input type="date" value={period} onChange={(e) => setPeriod(e.target.value)} />
          </div>
        </CardContent>
      </Card>

      <Card className="mb-4">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Wallet className="h-4 w-4" /> Allowance rules
          </CardTitle>
          <CardDescription>
            One rule per category, year and group. Lock a rule once the bursary has signed it off —
            this is what prevents duplicate or over-payments.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div>
              <Label className="text-xs">Category</Label>
              <Select
                value={form.category}
                onValueChange={(value) => {
                  if (categories.some((category) => category.code === value))
                    setForm((current) => ({ ...current, category: value }));
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {categories.map((category) => (
                    <SelectItem key={category.code} value={category.code} className="capitalize">
                      {category.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Applies to</Label>
              <Select
                value={form.appliesTo}
                onValueChange={(value) => {
                  if (isAppliesTo(value)) setForm((current) => ({ ...current, appliesTo: value }));
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All students</SelectItem>
                  <SelectItem value="resident">In a residence</SelectItem>
                  <SelectItem value="non_resident">Living at home</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Institution</Label>
              <Select
                value={form.universityId}
                onValueChange={(v) => setForm({ ...form, universityId: v })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>All institutions</SelectItem>
                  {(ws.data?.universities ?? []).map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Monthly amount</Label>
              <Input
                type="number"
                step="0.01"
                value={form.monthlyAmount}
                onChange={(e) => setForm({ ...form, monthlyAmount: e.target.value })}
              />
            </div>
            <div>
              <Label className="text-xs">Months</Label>
              <Input
                type="number"
                value={form.months}
                onChange={(e) => setForm({ ...form, months: e.target.value })}
              />
            </div>
            <div className="flex items-end">
              <Button
                className="w-full"
                disabled={!activeFunder || mSave.isPending}
                onClick={() =>
                  mSave.mutate({
                    data: {
                      funderId: activeFunder,
                      universityId: form.universityId === NONE ? null : form.universityId,
                      academicYear: Number(year),
                      category: form.category,
                      appliesTo: form.appliesTo,
                      monthlyAmount: Number(form.monthlyAmount) || 0,
                      months: Number(form.months) || 10,
                      annualCap: form.annualCap ? Number(form.annualCap) : null,
                      notes: form.notes || null,
                    },
                  })
                }
              >
                <Plus className="mr-1 h-4 w-4" /> Add
              </Button>
            </div>
          </div>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Category</TableHead>
                <TableHead>Applies to</TableHead>
                <TableHead>Institution</TableHead>
                <TableHead className="text-right">Monthly</TableHead>
                <TableHead className="text-right">Months</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(ws.data?.rules ?? [])
                .filter((r) => !activeFunder || r.funderId === activeFunder)
                .map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="capitalize font-medium">
                      {categoryLabel(r.category)}
                    </TableCell>
                    <TableCell className="capitalize">{label(r.appliesTo)}</TableCell>
                    <TableCell>{r.universityName ?? "All institutions"}</TableCell>
                    <TableCell className="text-right">{zar(r.monthlyAmount)}</TableCell>
                    <TableCell className="text-right">{r.months}</TableCell>
                    <TableCell>
                      <Badge variant={r.locked ? "default" : "outline"}>
                        {r.locked ? "Locked" : "Editable"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => mLock.mutate({ data: { id: r.id, locked: !r.locked } })}
                        >
                          {r.locked ? (
                            <>
                              <LockOpen className="mr-1 h-3.5 w-3.5" /> Unlock
                            </>
                          ) : (
                            <>
                              <Lock className="mr-1 h-3.5 w-3.5" /> Lock
                            </>
                          )}
                        </Button>
                        {!r.locked && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => mDelete.mutate({ data: { id: r.id } })}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              {(ws.data?.rules ?? []).length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="py-8 text-center text-sm text-muted-foreground">
                    No allowances set for this year yet.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card className="mb-4">
        <CardHeader className="flex-row items-center justify-between gap-3 space-y-0">
          <div>
            <CardTitle className="text-base">Funded students for {period}</CardTitle>
            <CardDescription>
              Students with a room allocation are picked up automatically at their lease rate.
              Students living at home need an approved transport application.
            </CardDescription>
          </div>
          <Button
            disabled={!chosen.length || mLoad.isPending}
            onClick={() =>
              mLoad.mutate({
                data: {
                  funderId: activeFunder,
                  academicYear: Number(year),
                  periodMonth: period,
                  studentIds: chosen.map((r) => r.studentId),
                },
              })
            }
          >
            Load {chosen.length ? `${chosen.length} student(s) · ${zar(chosenTotal)}` : "selected"}
          </Button>
        </CardHeader>
        <CardContent className="p-0">
          {students.isLoading ? (
            <div className="flex justify-center p-10">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : students.error ? (
            <div className="p-10 text-center text-sm text-destructive">
              {(students.error as Error).message}
            </div>
          ) : rows.length === 0 ? (
            <div className="p-10 text-center text-sm text-muted-foreground">
              No bursary students for this funder and year yet.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10"></TableHead>
                  <TableHead>Student</TableHead>
                  <TableHead>Where they stay</TableHead>
                  <TableHead>Allowances</TableHead>
                  <TableHead className="text-right">Month total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.studentId}>
                    <TableCell>
                      <Checkbox
                        checked={!!selected[r.studentId]}
                        onCheckedChange={(v) => setSelected((s) => ({ ...s, [r.studentId]: !!v }))}
                      />
                    </TableCell>
                    <TableCell>
                      <div className="font-medium">{r.studentName}</div>
                      <div className="text-xs text-muted-foreground">
                        {r.studentNumber ?? "—"} · {r.universityName ?? "—"}
                      </div>
                    </TableCell>
                    <TableCell className="text-sm">
                      {r.resident ? (
                        <>
                          <div>{r.residenceName ?? "Allocated"}</div>
                          <div className="text-xs text-muted-foreground">
                            Room {r.roomLabel ?? "—"} · {zar(r.monthlyRent)} rent
                          </div>
                        </>
                      ) : (
                        <span className="text-muted-foreground">Living at home</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {r.lines.length === 0 && (
                          <span className="text-xs text-muted-foreground">No allowance set</span>
                        )}
                        {r.lines.map((l) => (
                          <Badge
                            key={l.category}
                            variant={l.alreadyLoaded ? "secondary" : "outline"}
                            className="capitalize"
                          >
                            {categoryLabel(l.category)} {zar(l.amount)}
                            {l.alreadyLoaded ? " · loaded" : ""}
                          </Badge>
                        ))}
                      </div>
                    </TableCell>
                    <TableCell className="text-right font-medium">{zar(r.total)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Bus className="h-4 w-4" /> Transport allowance applications
          </CardTitle>
          <CardDescription>
            Students who are not in a residence apply here; approve a monthly amount to include them
            in the next load.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Student</TableHead>
                <TableHead>Year</TableHead>
                <TableHead>Distance</TableHead>
                <TableHead>Reason</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Decision</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(transport.data ?? []).map((a) => (
                <TableRow key={a.id}>
                  <TableCell className="font-medium">{a.studentName}</TableCell>
                  <TableCell>{a.academicYear}</TableCell>
                  <TableCell>{a.distanceKm ? `${a.distanceKm} km` : "—"}</TableCell>
                  <TableCell className="max-w-xs text-sm text-muted-foreground">
                    {a.reason ?? "—"}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className="capitalize">
                      {label(a.status)}
                    </Badge>
                    {a.approvedAmount ? (
                      <div className="text-xs text-muted-foreground">
                        {zar(a.approvedAmount)}/month
                      </div>
                    ) : null}
                  </TableCell>
                  <TableCell className="text-right">
                    {["submitted", "under_review"].includes(a.status) && (
                      <div className="flex items-center justify-end gap-2">
                        <Input
                          className="h-8 w-28"
                          placeholder="Amount"
                          value={decision[a.id] ?? String(a.requestedAmount ?? "")}
                          onChange={(e) => setDecision((s) => ({ ...s, [a.id]: e.target.value }))}
                        />
                        <Button
                          size="sm"
                          onClick={() =>
                            mDecide.mutate({
                              data: {
                                id: a.id,
                                decision: "approve",
                                amount: Number(decision[a.id] ?? a.requestedAmount) || 0,
                                reason: null,
                              },
                            })
                          }
                        >
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            mDecide.mutate({
                              data: {
                                id: a.id,
                                decision: "reject",
                                amount: null,
                                reason: "Not approved",
                              },
                            })
                          }
                        >
                          Decline
                        </Button>
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              ))}
              {(transport.data ?? []).length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="py-8 text-center text-sm text-muted-foreground">
                    No transport applications yet.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
