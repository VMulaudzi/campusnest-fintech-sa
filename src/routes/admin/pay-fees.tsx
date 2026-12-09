import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Loader2, Plus } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { getFeeWorkspace, savePayFeeRule, setPayFeeRuleActive } from "@/lib/pay-payments.functions";

export const Route = createFileRoute("/admin/pay-fees")({
  head: () => ({
    meta: [
      { title: "Fee rules — Grow-Link Pay" },
      {
        name: "description",
        content:
          "Set the fee charged on student payments by funder, institution, programme, category or merchant, with a full change history.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

const CATEGORIES = ["accommodation", "living", "transport", "tuition", "books", "other"];

function Page() {
  const qc = useQueryClient();
  const load = useServerFn(getFeeWorkspace);
  const save = useServerFn(savePayFeeRule);
  const toggle = useServerFn(setPayFeeRuleActive);

  const q = useQuery({ queryKey: ["pay-fees"], queryFn: () => load({ data: undefined as never }) });

  const [form, setForm] = useState({
    name: "",
    scopeType: "global",
    funderId: "",
    universityId: "",
    programmeCode: "",
    category: "",
    feeType: "percentage",
    feeValue: "3",
    feePayer: "recipient",
    vatTreatment: "inclusive",
    effectiveFrom: new Date().toISOString().slice(0, 10),
    priority: "0",
    reason: "",
  });

  const mSave = useMutation({
    mutationFn: () =>
      save({
        data: {
          name: form.name,
          scopeType: form.scopeType,
          funderId: form.funderId || null,
          universityId: form.universityId || null,
          programmeCode: form.programmeCode || null,
          category: form.category || null,
          feeType: form.feeType,
          feeValue: Number(form.feeValue) || 0,
          feePayer: form.feePayer,
          vatTreatment: form.vatTreatment,
          effectiveFrom: form.effectiveFrom,
          priority: Number(form.priority) || 0,
          isActive: true,
          reason: form.reason,
        },
      }),
    onSuccess: () => {
      toast.success("Fee rule saved");
      setForm((f) => ({ ...f, name: "", reason: "" }));
      qc.invalidateQueries({ queryKey: ["pay-fees"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const mToggle = useMutation({
    mutationFn: (vars: { ruleId: string; active: boolean }) =>
      toggle({ data: { ...vars, reason: vars.active ? "Rule reactivated" : "Rule withdrawn" } }),
    onSuccess: () => {
      toast.success("Fee rule updated");
      qc.invalidateQueries({ queryKey: ["pay-fees"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const data = q.data;

  return (
    <div>
      <PageHeader
        title="Fee rules"
        description="A fee applies to new payment instructions from its effective date only — settled payments are never changed. Every change is recorded with a reason."
      />

      <Card className="mb-4">
        <CardHeader>
          <CardTitle className="text-base">New fee rule</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-3">
          <div>
            <Label className="text-xs">Name</Label>
            <Input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Standard platform fee"
            />
          </div>
          <div>
            <Label className="text-xs">Applies to</Label>
            <Select
              value={form.scopeType}
              onValueChange={(v) => setForm({ ...form, scopeType: v })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {["global", "funder", "university", "programme", "category", "merchant"].map(
                  (s) => (
                    <SelectItem key={s} value={s} className="capitalize">
                      {s}
                    </SelectItem>
                  ),
                )}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">Funder (optional)</Label>
            <Select
              value={form.funderId || "none"}
              onValueChange={(v) => setForm({ ...form, funderId: v === "none" ? "" : v })}
            >
              <SelectTrigger>
                <SelectValue placeholder="Any funder" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Any funder</SelectItem>
                {(data?.funders ?? []).map((f) => (
                  <SelectItem key={f.id} value={f.id}>
                    {f.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">Institution (optional)</Label>
            <Select
              value={form.universityId || "none"}
              onValueChange={(v) => setForm({ ...form, universityId: v === "none" ? "" : v })}
            >
              <SelectTrigger>
                <SelectValue placeholder="Any institution" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Any institution</SelectItem>
                {(data?.universities ?? []).map((u) => (
                  <SelectItem key={u.id} value={u.id}>
                    {u.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">Category (optional)</Label>
            <Select
              value={form.category || "none"}
              onValueChange={(v) => setForm({ ...form, category: v === "none" ? "" : v })}
            >
              <SelectTrigger>
                <SelectValue placeholder="Any category" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Any category</SelectItem>
                {CATEGORIES.map((c) => (
                  <SelectItem key={c} value={c} className="capitalize">
                    {c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">Fee type</Label>
            <Select value={form.feeType} onValueChange={(v) => setForm({ ...form, feeType: v })}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {["percentage", "fixed", "none", "waived"].map((t) => (
                  <SelectItem key={t} value={t} className="capitalize">
                    {t}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">Value</Label>
            <Input
              type="number"
              step="0.01"
              value={form.feeValue}
              onChange={(e) => setForm({ ...form, feeValue: e.target.value })}
            />
          </div>
          <div>
            <Label className="text-xs">Who pays</Label>
            <Select value={form.feePayer} onValueChange={(v) => setForm({ ...form, feePayer: v })}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="recipient">Deducted from the recipient</SelectItem>
                <SelectItem value="funder">Added to the funder cost</SelectItem>
                <SelectItem value="waived">Waived</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">VAT</Label>
            <Select
              value={form.vatTreatment}
              onValueChange={(v) => setForm({ ...form, vatTreatment: v })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {["inclusive", "exclusive", "exempt"].map((t) => (
                  <SelectItem key={t} value={t} className="capitalize">
                    {t}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">Effective from</Label>
            <Input
              type="date"
              value={form.effectiveFrom}
              onChange={(e) => setForm({ ...form, effectiveFrom: e.target.value })}
            />
          </div>
          <div>
            <Label className="text-xs">Priority</Label>
            <Input
              type="number"
              value={form.priority}
              onChange={(e) => setForm({ ...form, priority: e.target.value })}
            />
          </div>
          <div className="sm:col-span-2">
            <Label className="text-xs">Reason for this change</Label>
            <Input
              value={form.reason}
              onChange={(e) => setForm({ ...form, reason: e.target.value })}
              placeholder="Board approved fee schedule"
            />
          </div>
          <div className="flex items-end">
            <Button onClick={() => mSave.mutate()} disabled={mSave.isPending}>
              <Plus className="mr-1 h-4 w-4" /> Save rule
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          {q.isLoading ? (
            <div className="flex justify-center p-10">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : q.error ? (
            <div className="p-10 text-center text-sm text-destructive">
              {(q.error as Error).message}
            </div>
          ) : (data?.rules ?? []).length === 0 ? (
            <div className="p-10 text-center text-sm text-muted-foreground">
              No fee rules yet — payments carry no fee until one is added.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Rule</TableHead>
                  <TableHead>Applies to</TableHead>
                  <TableHead>Fee</TableHead>
                  <TableHead>Who pays</TableHead>
                  <TableHead>From</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(data?.rules ?? []).map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="font-medium">{r.name}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {[r.funderName, r.universityName, r.programmeCode, r.category]
                        .filter(Boolean)
                        .join(" · ") || "Everything"}
                    </TableCell>
                    <TableCell>
                      {r.feeType === "percentage"
                        ? `${r.feeValue}%`
                        : r.feeType === "fixed"
                          ? `R ${r.feeValue.toFixed(2)}`
                          : r.feeType}
                    </TableCell>
                    <TableCell className="capitalize">{r.feePayer}</TableCell>
                    <TableCell>{r.effectiveFrom}</TableCell>
                    <TableCell className="text-right">
                      <Badge variant={r.isActive ? "default" : "outline"} className="mr-2">
                        {r.isActive ? "Active" : "Withdrawn"}
                      </Badge>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => mToggle.mutate({ ruleId: r.id, active: !r.isActive })}
                      >
                        {r.isActive ? "Withdraw" : "Reactivate"}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
