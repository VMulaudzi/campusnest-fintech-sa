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
import { Textarea } from "@/components/ui/textarea";
import {
  getFundingCatalogue,
  saveFundingCategory,
  type FundingCategory,
} from "@/lib/pay-catalogue.functions";

export const Route = createFileRoute("/admin/pay-categories")({
  head: () => ({
    meta: [
      { title: "Funding categories — Grow-Link Pay" },
      {
        name: "description",
        content:
          "Set up each funding category with who may receive it, where it may be paid, its limits, frequency, documents and transfer rules.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

const BENEFICIARIES = [
  { value: "student", label: "Student" },
  { value: "accommodation_provider", label: "Accommodation provider" },
  { value: "institution", label: "Institution" },
  { value: "merchant", label: "Approved merchant" },
  { value: "supplier", label: "Supplier" },
];

const FREQUENCIES = ["once_off", "monthly", "termly", "annual"];
const DESTINATIONS = [
  "student_wallet",
  "student_bank",
  "provider_bank",
  "institution_bank",
  "merchant",
];

const blank = {
  id: null as string | null,
  code: "",
  name: "",
  description: "",
  funderId: "all",
  beneficiaries: ["student"] as string[],
  maxAllocation: "",
  paymentFrequency: "monthly",
  paymentDestination: "student_wallet",
  requiresApproval: true,
  cashWithdrawalAllowed: false,
  merchantRestricted: false,
  startDate: "",
  endDate: "",
  documents: "",
  transfersAllowed: false,
  sortOrder: "100",
  isActive: true,
};

const pretty = (v: string) => v.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const money = (n: number) =>
  `R${n.toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function Page() {
  const qc = useQueryClient();
  const load = useServerFn(getFundingCatalogue);
  const save = useServerFn(saveFundingCategory);

  const q = useQuery({
    queryKey: ["pay-categories"],
    queryFn: () => load({ data: undefined as never }),
  });
  const [form, setForm] = useState(blank);

  const mSave = useMutation({
    mutationFn: () =>
      save({
        data: {
          id: form.id,
          code: form.code,
          name: form.name,
          description: form.description,
          funderId: form.funderId === "all" ? null : form.funderId,
          eligibleBeneficiaries: form.beneficiaries,
          maxAllocation: form.maxAllocation ? Number(form.maxAllocation) : null,
          paymentFrequency: form.paymentFrequency,
          paymentDestination: form.paymentDestination,
          requiresApproval: form.requiresApproval,
          cashWithdrawalAllowed: form.cashWithdrawalAllowed,
          merchantRestricted: form.merchantRestricted,
          startDate: form.startDate || null,
          endDate: form.endDate || null,
          documentsRequired: form.documents
            .split(",")
            .map((d) => d.trim())
            .filter(Boolean),
          transfersAllowed: form.transfersAllowed,
          sortOrder: Number(form.sortOrder) || 100,
          isActive: form.isActive,
        },
      }),
    onSuccess: () => {
      toast.success(form.id ? "Category updated" : "Category added");
      setForm(blank);
      qc.invalidateQueries({ queryKey: ["pay-categories"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const edit = (c: FundingCategory) =>
    setForm({
      id: c.id,
      code: c.code,
      name: c.name,
      description: c.description ?? "",
      funderId: c.funderId ?? "all",
      beneficiaries: c.eligibleBeneficiaries.length ? c.eligibleBeneficiaries : ["student"],
      maxAllocation: c.maxAllocation == null ? "" : String(c.maxAllocation),
      paymentFrequency: c.paymentFrequency,
      paymentDestination: c.paymentDestination,
      requiresApproval: c.requiresApproval,
      cashWithdrawalAllowed: c.cashWithdrawalAllowed,
      merchantRestricted: c.merchantRestricted,
      startDate: c.startDate ?? "",
      endDate: c.endDate ?? "",
      documents: c.documentsRequired.join(", "),
      transfersAllowed: c.transfersAllowed,
      sortOrder: String(c.sortOrder),
      isActive: c.isActive,
    });

  const toggleBeneficiary = (value: string) =>
    setForm((f) => ({
      ...f,
      beneficiaries: f.beneficiaries.includes(value)
        ? f.beneficiaries.filter((b) => b !== value)
        : [...f.beneficiaries, value],
    }));

  const data = q.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Funding categories"
        description="Every kind of funding a bursary can award — who may receive it, where it may be paid, its limits and the rules that apply."
      />

      {q.isLoading ? (
        <div className="flex items-center gap-2 text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading categories…
        </div>
      ) : q.error ? (
        <p className="text-destructive">{(q.error as Error).message}</p>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
          <Card>
            <CardHeader>
              <CardTitle>{form.id ? "Edit category" : "Add a category"}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-2">
                <Label htmlFor="cat-name">Name</Label>
                <Input
                  id="cat-name"
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="Living allowance"
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="cat-code">Short code</Label>
                <Input
                  id="cat-code"
                  value={form.code}
                  onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))}
                  placeholder="living"
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="cat-desc">Description</Label>
                <Textarea
                  id="cat-desc"
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                />
              </div>
              <div className="grid gap-2">
                <Label>Applies to</Label>
                <Select
                  value={form.funderId}
                  onValueChange={(v) => setForm((f) => ({ ...f, funderId: v }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Every funder</SelectItem>
                    {(data?.funders ?? []).map((f) => (
                      <SelectItem key={f.id} value={f.id}>
                        {f.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid gap-2">
                <Label>Who may be paid</Label>
                <div className="space-y-2">
                  {BENEFICIARIES.map((b) => (
                    <label key={b.value} className="flex items-center gap-2 text-sm">
                      <Checkbox
                        checked={form.beneficiaries.includes(b.value)}
                        onCheckedChange={() => toggleBeneficiary(b.value)}
                      />
                      {b.label}
                    </label>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-2">
                  <Label htmlFor="cat-max">Limit per student</Label>
                  <Input
                    id="cat-max"
                    inputMode="decimal"
                    value={form.maxAllocation}
                    onChange={(e) => setForm((f) => ({ ...f, maxAllocation: e.target.value }))}
                    placeholder="No limit"
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="cat-order">Order</Label>
                  <Input
                    id="cat-order"
                    value={form.sortOrder}
                    onChange={(e) => setForm((f) => ({ ...f, sortOrder: e.target.value }))}
                  />
                </div>
              </div>

              <div className="grid gap-2">
                <Label>How often it is paid</Label>
                <Select
                  value={form.paymentFrequency}
                  onValueChange={(v) => setForm((f) => ({ ...f, paymentFrequency: v }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {FREQUENCIES.map((v) => (
                      <SelectItem key={v} value={v}>
                        {pretty(v)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid gap-2">
                <Label>Where it is paid</Label>
                <Select
                  value={form.paymentDestination}
                  onValueChange={(v) => setForm((f) => ({ ...f, paymentDestination: v }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DESTINATIONS.map((v) => (
                      <SelectItem key={v} value={v}>
                        {pretty(v)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-2">
                  <Label htmlFor="cat-start">Available from</Label>
                  <Input
                    id="cat-start"
                    type="date"
                    value={form.startDate}
                    onChange={(e) => setForm((f) => ({ ...f, startDate: e.target.value }))}
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="cat-end">Available until</Label>
                  <Input
                    id="cat-end"
                    type="date"
                    value={form.endDate}
                    onChange={(e) => setForm((f) => ({ ...f, endDate: e.target.value }))}
                  />
                </div>
              </div>

              <div className="grid gap-2">
                <Label htmlFor="cat-docs">Documents required (comma separated)</Label>
                <Input
                  id="cat-docs"
                  value={form.documents}
                  onChange={(e) => setForm((f) => ({ ...f, documents: e.target.value }))}
                  placeholder="Signed lease, Proof of registration"
                />
              </div>

              <div className="space-y-2 text-sm">
                <label className="flex items-center gap-2">
                  <Checkbox
                    checked={form.requiresApproval}
                    onCheckedChange={(v) => setForm((f) => ({ ...f, requiresApproval: !!v }))}
                  />
                  Needs approval before payment
                </label>
                <label className="flex items-center gap-2">
                  <Checkbox
                    checked={form.cashWithdrawalAllowed}
                    onCheckedChange={(v) => setForm((f) => ({ ...f, cashWithdrawalAllowed: !!v }))}
                  />
                  Cash withdrawal allowed
                </label>
                <label className="flex items-center gap-2">
                  <Checkbox
                    checked={form.merchantRestricted}
                    onCheckedChange={(v) => setForm((f) => ({ ...f, merchantRestricted: !!v }))}
                  />
                  Only at approved merchants
                </label>
                <label className="flex items-center gap-2">
                  <Checkbox
                    checked={form.transfersAllowed}
                    onCheckedChange={(v) => setForm((f) => ({ ...f, transfersAllowed: !!v }))}
                  />
                  May be moved to another category
                </label>
                <label className="flex items-center gap-2">
                  <Checkbox
                    checked={form.isActive}
                    onCheckedChange={(v) => setForm((f) => ({ ...f, isActive: !!v }))}
                  />
                  Active
                </label>
              </div>

              <div className="flex gap-2">
                <Button
                  onClick={() => mSave.mutate()}
                  disabled={mSave.isPending || !data?.canManage}
                >
                  {mSave.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  {form.id ? "Save changes" : "Add category"}
                </Button>
                {form.id && (
                  <Button variant="outline" onClick={() => setForm(blank)}>
                    Cancel
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Categories ({data?.categories.length ?? 0})</CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Category</TableHead>
                    <TableHead>Funder</TableHead>
                    <TableHead>Paid to</TableHead>
                    <TableHead>Frequency</TableHead>
                    <TableHead className="text-right">Limit</TableHead>
                    <TableHead>Rules</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(data?.categories ?? []).map((c) => (
                    <TableRow key={c.id}>
                      <TableCell>
                        <div className="font-medium">{c.name}</div>
                        <div className="text-xs text-muted-foreground">{c.code}</div>
                      </TableCell>
                      <TableCell className="text-sm">{c.funderName ?? "Every funder"}</TableCell>
                      <TableCell className="text-sm">{pretty(c.paymentDestination)}</TableCell>
                      <TableCell className="text-sm">{pretty(c.paymentFrequency)}</TableCell>
                      <TableCell className="text-right text-sm">
                        {c.maxAllocation == null ? "—" : money(c.maxAllocation)}
                      </TableCell>
                      <TableCell className="space-x-1">
                        {!c.isActive && <Badge variant="outline">Inactive</Badge>}
                        {c.requiresApproval && <Badge variant="secondary">Approval</Badge>}
                        {c.merchantRestricted && <Badge variant="secondary">Merchant only</Badge>}
                        {c.cashWithdrawalAllowed && <Badge variant="secondary">Cash</Badge>}
                        {c.transfersAllowed && <Badge variant="secondary">Transferable</Badge>}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button size="sm" variant="ghost" onClick={() => edit(c)}>
                          Edit
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                  {!data?.categories.length && (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center text-muted-foreground">
                        No funding categories yet.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
