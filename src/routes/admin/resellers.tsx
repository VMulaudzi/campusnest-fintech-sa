import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { createReseller, markCommissionsPaid } from "@/lib/reseller.functions";
import { COMMISSION_STATUS_LABELS, formatZar } from "@/lib/reseller";
import { PageHeader } from "@/components/page-header";
import { RequireModule } from "@/components/require-module";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Handshake, UserPlus } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/admin/resellers")({
  head: () => ({
    meta: [
      { title: "Resellers — Grow-Link Admin" },
      {
        name: "description",
        content:
          "Create reseller accounts, review the accommodation providers they signed up and settle commission owed on student placements.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => (
    <RequireModule module="resellers">
      <Page />
    </RequireModule>
  ),
});

type Reseller = {
  id: string;
  user_id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  company: string | null;
  code: string | null;
  commission_rate: number;
  status: string;
};

type Referral = {
  id: string;
  reseller_id: string;
  company_name: string;
  property_name: string;
  contact_email: string | null;
  status: string;
  created_at: string;
};

type Commission = {
  id: string;
  reseller_id: string;
  amount_cents: number;
  gross_cents: number;
  status: string;
  created_at: string;
};

const EMPTY = { email: "", fullName: "", phone: "", company: "", code: "", rate: "50" };

function Page() {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [selected, setSelected] = useState<string[]>([]);
  const create = useServerFn(createReseller);
  const payOut = useServerFn(markCommissionsPaid);

  const resellers = useQuery({
    queryKey: ["admin", "resellers"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("resellers")
        .select("id, user_id, full_name, email, phone, company, code, commission_rate, status")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Reseller[];
    },
  });

  const referrals = useQuery({
    queryKey: ["admin", "reseller-referrals"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("reseller_referrals")
        .select("id, reseller_id, company_name, property_name, contact_email, status, created_at")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Referral[];
    },
  });

  const commissions = useQuery({
    queryKey: ["admin", "reseller-commissions"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("reseller_commissions")
        .select("id, reseller_id, amount_cents, gross_cents, status, created_at")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Commission[];
    },
  });

  const byReseller = useMemo(() => {
    const map = new Map<string, { referrals: number; payable: number; paid: number }>();
    for (const r of resellers.data ?? []) map.set(r.id, { referrals: 0, payable: 0, paid: 0 });
    for (const r of referrals.data ?? []) {
      const row = map.get(r.reseller_id);
      if (row) row.referrals += 1;
    }
    for (const c of commissions.data ?? []) {
      const row = map.get(c.reseller_id);
      if (!row) continue;
      if (c.status === "payable") row.payable += c.amount_cents ?? 0;
      if (c.status === "paid") row.paid += c.amount_cents ?? 0;
    }
    return map;
  }, [resellers.data, referrals.data, commissions.data]);

  const payable = (commissions.data ?? []).filter((c) => c.status === "payable");

  const addReseller = useMutation({
    mutationFn: async () =>
      create({
        data: {
          email: form.email,
          fullName: form.fullName,
          phone: form.phone || null,
          company: form.company || null,
          code: form.code || null,
          commissionRate: Number(form.rate || "50") / 100,
        },
      }),
    onSuccess: () => {
      toast.success("Reseller account created and invited.");
      setForm(EMPTY);
      setOpen(false);
      queryClient.invalidateQueries({ queryKey: ["admin", "resellers"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const settle = useMutation({
    mutationFn: async () => payOut({ data: { ids: selected } }),
    onSuccess: (res) => {
      toast.success(`${res.updated} commission(s) marked as paid.`);
      setSelected([]);
      queryClient.invalidateQueries({ queryKey: ["admin", "reseller-commissions"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const nameFor = (id: string) =>
    (resellers.data ?? []).find((r) => r.id === id)?.full_name ?? "—";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Resellers"
        description="Channel partners who sign up accommodation providers and earn a share of each student placement fee."
        actions={
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button>
                <UserPlus className="mr-2 h-4 w-4" /> New reseller
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle>Create a reseller account</DialogTitle>
                <DialogDescription>
                  We'll email them an invitation to set their own password.
                </DialogDescription>
              </DialogHeader>
              <div className="grid gap-3">
                <div className="grid gap-1.5">
                  <Label htmlFor="fullName">Full name</Label>
                  <Input
                    id="fullName"
                    value={form.fullName}
                    onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="email">Email</Label>
                  <Input
                    id="email"
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="grid gap-1.5">
                    <Label htmlFor="phone">Phone</Label>
                    <Input
                      id="phone"
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="rate">Commission share (%)</Label>
                    <Input
                      id="rate"
                      inputMode="numeric"
                      value={form.rate}
                      onChange={(e) => setForm({ ...form, rate: e.target.value })}
                    />
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="grid gap-1.5">
                    <Label htmlFor="company">Company</Label>
                    <Input
                      id="company"
                      value={form.company}
                      onChange={(e) => setForm({ ...form, company: e.target.value })}
                    />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="code">Referral code</Label>
                    <Input
                      id="code"
                      value={form.code}
                      onChange={(e) => setForm({ ...form, code: e.target.value })}
                    />
                  </div>
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setOpen(false)}>
                  Cancel
                </Button>
                <Button onClick={() => addReseller.mutate()} disabled={addReseller.isPending}>
                  {addReseller.isPending ? "Creating…" : "Create reseller"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Handshake className="h-4 w-4" /> Reseller accounts
          </CardTitle>
          <CardDescription>Commission share, providers signed up and amounts owed.</CardDescription>
        </CardHeader>
        <CardContent>
          {resellers.isLoading ? (
            <Skeleton className="h-24 w-full" />
          ) : (resellers.data ?? []).length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No resellers yet. Create the first account above.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-4">Reseller</th>
                    <th className="py-2 pr-4">Contact</th>
                    <th className="py-2 pr-4">Share</th>
                    <th className="py-2 pr-4">Providers</th>
                    <th className="py-2 pr-4">Owed</th>
                    <th className="py-2 pr-4">Paid</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {(resellers.data ?? []).map((r) => {
                    const stats = byReseller.get(r.id);
                    return (
                      <tr key={r.id} className="border-t">
                        <td className="py-2 pr-4">
                          <div className="font-medium">{r.full_name}</div>
                          <div className="text-xs text-muted-foreground">{r.company ?? "—"}</div>
                        </td>
                        <td className="py-2 pr-4">
                          <div>{r.email}</div>
                          <div className="text-xs text-muted-foreground">{r.phone ?? "—"}</div>
                        </td>
                        <td className="py-2 pr-4">{Math.round((r.commission_rate ?? 0) * 100)}%</td>
                        <td className="py-2 pr-4">{stats?.referrals ?? 0}</td>
                        <td className="py-2 pr-4 font-medium">{formatZar(stats?.payable ?? 0)}</td>
                        <td className="py-2 pr-4">{formatZar(stats?.paid ?? 0)}</td>
                        <td className="py-2">
                          <Badge variant={r.status === "active" ? "secondary" : "outline"}>
                            {r.status}
                          </Badge>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Commission payouts</CardTitle>
          <CardDescription>
            Commissions become payable once the provider settles their placement fee.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {payable.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                disabled={selected.length === 0 || settle.isPending}
                onClick={() => settle.mutate()}
              >
                Mark {selected.length || ""} as paid
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  setSelected(selected.length === payable.length ? [] : payable.map((c) => c.id))
                }
              >
                {selected.length === payable.length ? "Clear selection" : "Select all"}
              </Button>
            </div>
          ) : null}
          {commissions.isLoading ? (
            <Skeleton className="h-24 w-full" />
          ) : (commissions.data ?? []).length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No commissions recorded yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-muted-foreground">
                  <tr>
                    <th className="w-8 py-2" />
                    <th className="py-2 pr-4">Reseller</th>
                    <th className="py-2 pr-4">Raised</th>
                    <th className="py-2 pr-4">Placement fee</th>
                    <th className="py-2 pr-4">Commission</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {(commissions.data ?? []).map((c) => (
                    <tr key={c.id} className="border-t">
                      <td className="py-2">
                        {c.status === "payable" ? (
                          <Checkbox
                            checked={selected.includes(c.id)}
                            onCheckedChange={(v) =>
                              setSelected(
                                v === true
                                  ? [...selected, c.id]
                                  : selected.filter((id) => id !== c.id),
                              )
                            }
                            aria-label="Select commission for payout"
                          />
                        ) : null}
                      </td>
                      <td className="py-2 pr-4">{nameFor(c.reseller_id)}</td>
                      <td className="py-2 pr-4">
                        {new Date(c.created_at).toLocaleDateString("en-ZA")}
                      </td>
                      <td className="py-2 pr-4">{formatZar(c.gross_cents)}</td>
                      <td className="py-2 pr-4 font-medium">{formatZar(c.amount_cents)}</td>
                      <td className="py-2">
                        <Badge variant={c.status === "paid" ? "secondary" : "outline"}>
                          {COMMISSION_STATUS_LABELS[c.status] ?? c.status}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
