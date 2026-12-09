import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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
import { Textarea } from "@/components/ui/textarea";
import {
  getStudentFunding,
  getStudentFundingLedger,
  reallocateStudentFunding,
  saveStudentAllocation,
  saveStudentFundingProfile,
  setStudentFundingStatus,
} from "@/lib/pay-catalogue.functions";
import type { FundingProfile } from "@/lib/pay-catalogue.functions";

export const Route = createFileRoute("/admin/pay-student-funding")({
  head: () => ({
    meta: [
      { title: "Student funding profiles — Grow-Link Pay" },
      {
        name: "description",
        content:
          "Each funded student's funder, institution, residence status and approved amount per category, with a permanent funding ledger.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

const money = (n: number) =>
  `R${n.toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pretty = (v: string) => v.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

const blankProfile = {
  studentId: "",
  funderId: "",
  universityId: "none",
  academicYear: String(new Date().getFullYear()),
  fundingProgramme: "",
  qualification: "",
  faculty: "",
  yearOfStudy: "",
  residenceStatus: "resident",
  fundingStatus: "active",
  fundingStart: "",
  fundingEnd: "",
  notes: "",
};

function Page() {
  const qc = useQueryClient();
  const load = useServerFn(getStudentFunding);
  const saveProfileFn = useServerFn(saveStudentFundingProfile);
  const saveAllocationFn = useServerFn(saveStudentAllocation);
  const setStatusFn = useServerFn(setStudentFundingStatus);
  const reallocateFn = useServerFn(reallocateStudentFunding);
  const ledgerFn = useServerFn(getStudentFundingLedger);

  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [funderFilter, setFunderFilter] = useState("all");
  const [form, setForm] = useState(blankProfile);
  const [open, setOpen] = useState<FundingProfile | null>(null);
  const [alloc, setAlloc] = useState({
    categoryId: "",
    amount: "",
    frequency: "monthly",
    notes: "",
  });
  const [move, setMove] = useState({ from: "", to: "", amount: "", reason: "" });

  const q = useQuery({
    queryKey: ["pay-student-funding", year, funderFilter],
    queryFn: () =>
      load({
        data: {
          academicYear: Number(year) || null,
          funderId: funderFilter === "all" ? null : funderFilter,
        },
      }),
  });

  const ledger = useQuery({
    queryKey: ["pay-student-ledger", open?.id],
    queryFn: () => ledgerFn({ data: { profileId: open!.id } }),
    enabled: !!open,
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["pay-student-funding"] });
    qc.invalidateQueries({ queryKey: ["pay-student-ledger"] });
  };

  const mProfile = useMutation({
    mutationFn: () =>
      saveProfileFn({
        data: {
          studentId: form.studentId,
          funderId: form.funderId,
          universityId: form.universityId === "none" ? null : form.universityId,
          academicYear: Number(form.academicYear),
          fundingProgramme: form.fundingProgramme,
          qualification: form.qualification,
          faculty: form.faculty,
          yearOfStudy: form.yearOfStudy ? Number(form.yearOfStudy) : null,
          residenceStatus: form.residenceStatus,
          fundingStatus: form.fundingStatus,
          fundingStart: form.fundingStart || null,
          fundingEnd: form.fundingEnd || null,
          notes: form.notes,
        },
      }),
    onSuccess: () => {
      toast.success("Funding profile saved");
      setForm(blankProfile);
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const mAlloc = useMutation({
    mutationFn: () =>
      saveAllocationFn({
        data: {
          profileId: open!.id,
          categoryId: alloc.categoryId,
          approvedAmount: Number(alloc.amount) || 0,
          paymentFrequency: alloc.frequency,
          notes: alloc.notes,
        },
      }),
    onSuccess: () => {
      toast.success("Allocation saved");
      setAlloc({ categoryId: "", amount: "", frequency: "monthly", notes: "" });
      refresh();
      setOpen(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const mStatus = useMutation({
    mutationFn: (vars: { profileId: string; status: string; reason?: string }) =>
      setStatusFn({ data: vars }),
    onSuccess: () => {
      toast.success("Funding status updated");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const mMove = useMutation({
    mutationFn: () =>
      reallocateFn({
        data: {
          profileId: open!.id,
          fromCategoryId: move.from,
          toCategoryId: move.to,
          amount: Number(move.amount) || 0,
          reason: move.reason,
        },
      }),
    onSuccess: () => {
      toast.success("Funding moved");
      setMove({ from: "", to: "", amount: "", reason: "" });
      refresh();
      setOpen(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const data = q.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Student funding profiles"
        description="Who is funded, by whom, at which institution, and how much is approved in each category."
      />

      <div className="flex flex-wrap items-end gap-3">
        <div className="grid gap-2">
          <Label htmlFor="year">Funding year</Label>
          <Input
            id="year"
            className="w-32"
            value={year}
            onChange={(e) => setYear(e.target.value)}
          />
        </div>
        <div className="grid gap-2">
          <Label>Funder</Label>
          <Select value={funderFilter} onValueChange={setFunderFilter}>
            <SelectTrigger className="w-56">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All funders</SelectItem>
              {(data?.funders ?? []).map((f) => (
                <SelectItem key={f.id} value={f.id}>
                  {f.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {q.isLoading ? (
        <div className="flex items-center gap-2 text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading student funding…
        </div>
      ) : q.error ? (
        <p className="text-destructive">{(q.error as Error).message}</p>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-4">
            {[
              { label: "Funded students", value: String(data?.totals.students ?? 0) },
              { label: "Approved funding", value: money(data?.totals.approved ?? 0) },
              { label: "Paid out", value: money(data?.totals.paid ?? 0) },
              { label: "Still available", value: money(data?.totals.available ?? 0) },
            ].map((s) => (
              <Card key={s.label}>
                <CardContent className="pt-6">
                  <p className="text-sm text-muted-foreground">{s.label}</p>
                  <p className="text-2xl font-semibold">{s.value}</p>
                </CardContent>
              </Card>
            ))}
          </div>

          <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
            <Card>
              <CardHeader>
                <CardTitle>Add a funded student</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-2">
                  <Label>Student</Label>
                  <Select
                    value={form.studentId}
                    onValueChange={(v) => setForm((f) => ({ ...f, studentId: v }))}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Choose a student" />
                    </SelectTrigger>
                    <SelectContent>
                      {(data?.students ?? []).map((s) => (
                        <SelectItem key={s.id} value={s.id}>
                          {s.name}
                          {s.studentNumber ? ` · ${s.studentNumber}` : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid gap-2">
                  <Label>Funder</Label>
                  <Select
                    value={form.funderId}
                    onValueChange={(v) => setForm((f) => ({ ...f, funderId: v }))}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Choose a funder" />
                    </SelectTrigger>
                    <SelectContent>
                      {(data?.funders ?? []).map((f) => (
                        <SelectItem key={f.id} value={f.id}>
                          {f.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid gap-2">
                  <Label>Institution</Label>
                  <Select
                    value={form.universityId}
                    onValueChange={(v) => setForm((f) => ({ ...f, universityId: v }))}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Not linked</SelectItem>
                      {(data?.universities ?? []).map((u) => (
                        <SelectItem key={u.id} value={u.id}>
                          {u.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="grid gap-2">
                    <Label htmlFor="p-year">Funding year</Label>
                    <Input
                      id="p-year"
                      value={form.academicYear}
                      onChange={(e) => setForm((f) => ({ ...f, academicYear: e.target.value }))}
                    />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="p-study">Year of study</Label>
                    <Input
                      id="p-study"
                      value={form.yearOfStudy}
                      onChange={(e) => setForm((f) => ({ ...f, yearOfStudy: e.target.value }))}
                    />
                  </div>
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="p-prog">Funding programme</Label>
                  <Input
                    id="p-prog"
                    value={form.fundingProgramme}
                    onChange={(e) => setForm((f) => ({ ...f, fundingProgramme: e.target.value }))}
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="p-qual">Qualification</Label>
                  <Input
                    id="p-qual"
                    value={form.qualification}
                    onChange={(e) => setForm((f) => ({ ...f, qualification: e.target.value }))}
                  />
                </div>
                <div className="grid gap-2">
                  <Label>Residence status</Label>
                  <Select
                    value={form.residenceStatus}
                    onValueChange={(v) => setForm((f) => ({ ...f, residenceStatus: v }))}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="resident">Staying in accommodation</SelectItem>
                      <SelectItem value="non_resident">Not in accommodation</SelectItem>
                      <SelectItem value="unknown">Not confirmed</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="p-notes">Notes</Label>
                  <Textarea
                    id="p-notes"
                    rows={2}
                    value={form.notes}
                    onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                  />
                </div>
                <Button
                  onClick={() => mProfile.mutate()}
                  disabled={mProfile.isPending || !data?.canManage}
                >
                  {mProfile.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Save funding profile
                </Button>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Funded students ({data?.profiles.length ?? 0})</CardTitle>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Student</TableHead>
                      <TableHead>Funder</TableHead>
                      <TableHead>Institution</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Approved</TableHead>
                      <TableHead className="text-right">Paid</TableHead>
                      <TableHead className="text-right">Available</TableHead>
                      <TableHead />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(data?.profiles ?? []).map((p) => (
                      <TableRow key={p.id}>
                        <TableCell>
                          <div className="font-medium">{p.studentName}</div>
                          <div className="text-xs text-muted-foreground">
                            {p.studentNumber ?? "—"} ·{" "}
                            {p.residenceStatus === "resident"
                              ? "In accommodation"
                              : "Not in accommodation"}
                          </div>
                        </TableCell>
                        <TableCell className="text-sm">{p.funderName ?? "—"}</TableCell>
                        <TableCell className="text-sm">{p.universityName ?? "—"}</TableCell>
                        <TableCell>
                          <Badge variant={p.fundingStatus === "active" ? "secondary" : "outline"}>
                            {pretty(p.fundingStatus)}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right text-sm">
                          {money(p.totals.approved + p.totals.adjustments)}
                        </TableCell>
                        <TableCell className="text-right text-sm">{money(p.totals.paid)}</TableCell>
                        <TableCell className="text-right text-sm">
                          {money(p.totals.available)}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button size="sm" variant="ghost" onClick={() => setOpen(p)}>
                            Manage
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                    {!data?.profiles.length && (
                      <TableRow>
                        <TableCell colSpan={8} className="text-center text-muted-foreground">
                          No funded students for this year yet.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </div>
        </>
      )}

      <Dialog open={!!open} onOpenChange={(v) => !v && setOpen(null)}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{open?.studentName} — funding</DialogTitle>
          </DialogHeader>

          {open && (
            <div className="space-y-6">
              <div>
                <h3 className="mb-2 font-medium">Approved by category</h3>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Category</TableHead>
                      <TableHead className="text-right">Approved</TableHead>
                      <TableHead className="text-right">Committed</TableHead>
                      <TableHead className="text-right">Paid</TableHead>
                      <TableHead className="text-right">Available</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {open.allocations.map((a: FundingProfile["allocations"][number]) => (
                      <TableRow key={a.id}>
                        <TableCell>{a.categoryName}</TableCell>
                        <TableCell className="text-right">
                          {money(a.approvedAmount + a.adjustments)}
                        </TableCell>
                        <TableCell className="text-right">{money(a.committedAmount)}</TableCell>
                        <TableCell className="text-right">{money(a.paidAmount)}</TableCell>
                        <TableCell className="text-right">{money(a.availableBalance)}</TableCell>
                      </TableRow>
                    ))}
                    {!open.allocations.length && (
                      <TableRow>
                        <TableCell colSpan={5} className="text-center text-muted-foreground">
                          Nothing allocated yet.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>

              <div className="grid gap-3 rounded-lg border p-4 sm:grid-cols-2">
                <div className="grid gap-2 sm:col-span-2">
                  <Label>Set an allocation</Label>
                  <Select
                    value={alloc.categoryId}
                    onValueChange={(v) => setAlloc((a) => ({ ...a, categoryId: v }))}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Choose a category" />
                    </SelectTrigger>
                    <SelectContent>
                      {(data?.categories ?? []).map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="a-amount">Approved amount</Label>
                  <Input
                    id="a-amount"
                    inputMode="decimal"
                    value={alloc.amount}
                    onChange={(e) => setAlloc((a) => ({ ...a, amount: e.target.value }))}
                  />
                </div>
                <div className="grid gap-2">
                  <Label>Frequency</Label>
                  <Select
                    value={alloc.frequency}
                    onValueChange={(v) => setAlloc((a) => ({ ...a, frequency: v }))}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {["once_off", "monthly", "termly", "annual"].map((v) => (
                        <SelectItem key={v} value={v}>
                          {pretty(v)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="sm:col-span-2">
                  <Button
                    onClick={() => mAlloc.mutate()}
                    disabled={mAlloc.isPending || !alloc.categoryId}
                  >
                    {mAlloc.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Save allocation
                  </Button>
                </div>
              </div>

              <div className="grid gap-3 rounded-lg border p-4 sm:grid-cols-2">
                <div className="grid gap-2">
                  <Label>Move funding from</Label>
                  <Select
                    value={move.from}
                    onValueChange={(v) => setMove((m) => ({ ...m, from: v }))}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Category" />
                    </SelectTrigger>
                    <SelectContent>
                      {open.allocations.map((a: FundingProfile["allocations"][number]) => (
                        <SelectItem key={a.id} value={a.categoryId}>
                          {a.categoryName}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid gap-2">
                  <Label>To</Label>
                  <Select value={move.to} onValueChange={(v) => setMove((m) => ({ ...m, to: v }))}>
                    <SelectTrigger>
                      <SelectValue placeholder="Category" />
                    </SelectTrigger>
                    <SelectContent>
                      {(data?.categories ?? []).map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="m-amount">Amount</Label>
                  <Input
                    id="m-amount"
                    inputMode="decimal"
                    value={move.amount}
                    onChange={(e) => setMove((m) => ({ ...m, amount: e.target.value }))}
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="m-reason">Reason</Label>
                  <Input
                    id="m-reason"
                    value={move.reason}
                    onChange={(e) => setMove((m) => ({ ...m, reason: e.target.value }))}
                  />
                </div>
                <div className="sm:col-span-2">
                  <Button
                    variant="outline"
                    onClick={() => mMove.mutate()}
                    disabled={mMove.isPending || !move.from || !move.to}
                  >
                    {mMove.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Move funding
                  </Button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {open.fundingStatus === "active" ? (
                  <Button
                    variant="outline"
                    onClick={() => {
                      const reason = window.prompt(
                        "Why is this student's funding being suspended?",
                      );
                      if (reason)
                        mStatus.mutate({ profileId: open.id, status: "suspended", reason });
                    }}
                  >
                    Suspend funding
                  </Button>
                ) : (
                  <Button
                    variant="outline"
                    onClick={() => mStatus.mutate({ profileId: open.id, status: "active" })}
                  >
                    Reinstate funding
                  </Button>
                )}
                <Button
                  variant="outline"
                  onClick={() => mStatus.mutate({ profileId: open.id, status: "completed" })}
                >
                  Mark completed
                </Button>
              </div>

              <div>
                <h3 className="mb-2 font-medium">Funding history</h3>
                {ledger.isLoading ? (
                  <p className="text-sm text-muted-foreground">Loading history…</p>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>When</TableHead>
                        <TableHead>Event</TableHead>
                        <TableHead>Category</TableHead>
                        <TableHead className="text-right">Amount</TableHead>
                        <TableHead>Detail</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {(ledger.data ?? []).map((e) => (
                        <TableRow key={e.id}>
                          <TableCell className="text-xs">
                            {new Date(e.createdAt).toLocaleString("en-ZA")}
                          </TableCell>
                          <TableCell className="text-sm">{pretty(e.entryType)}</TableCell>
                          <TableCell className="text-sm">{e.categoryName ?? "—"}</TableCell>
                          <TableCell className="text-right text-sm">{money(e.amount)}</TableCell>
                          <TableCell className="text-sm">{e.description ?? "—"}</TableCell>
                        </TableRow>
                      ))}
                      {!ledger.data?.length && (
                        <TableRow>
                          <TableCell colSpan={5} className="text-center text-muted-foreground">
                            No history yet.
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
