import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { resellerSignUpProvider } from "@/lib/reseller.functions";
import {
  COMMISSION_STATUS_LABELS,
  REFERRAL_STATUS_LABELS,
  formatZar,
} from "@/lib/reseller";
import { PageHeader } from "@/components/page-header";
import { RequireModule } from "@/components/require-module";
import { ReferralLinkCard } from "@/components/referral-link-card";
import { ReferralAnalyticsCard } from "@/components/referral-analytics-card";
import { ResellerLedgerCard } from "@/components/reseller-ledger-card";
import { ResellerStatementCard } from "@/components/reseller-statement-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
import { Building2, Coins, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/admin/reseller-dashboard")({
  head: () => ({
    meta: [
      { title: "Reseller portal — Grow-Link" },
      {
        name: "description",
        content:
          "Sign up new accommodation providers, track the students placed at your residences and see the commission owed to you.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => (
    <RequireModule module="reseller_portal">
      <Page />
    </RequireModule>
  ),
});

type Referral = {
  id: string;
  company_name: string;
  property_name: string;
  contact_person: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  status: string;
  created_at: string;
};

type Commission = {
  id: string;
  kind: string;
  eligible_at: string | null;
  amount_cents: number;
  gross_cents: number;
  rate: number;
  status: string;
  paid_at: string | null;
  created_at: string;
};

type PlacedStudent = {
  allocation_id: string;
  student_name: string | null;
  accommodation_name: string | null;
  room_number: string | null;
  bed_label: string | null;
  lease_start: string | null;
  charge_status: string | null;
  commission_cents: number | null;
  commission_status: string | null;
};

const EMPTY_FORM = {
  companyName: "",
  propertyName: "",
  contactPerson: "",
  contactEmail: "",
  contactPhone: "",
  city: "",
  province: "",
  totalRooms: "",
  notes: "",
};

function Page() {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const signUpProvider = useServerFn(resellerSignUpProvider);

  const profile = useQuery({
    queryKey: ["reseller", "me"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("resellers")
        .select("id, full_name, company, commission_rate, code, status")
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const referrals = useQuery({
    queryKey: ["reseller", "referrals"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("reseller_referrals")
        .select(
          "id, company_name, property_name, contact_person, contact_email, contact_phone, status, created_at",
        )
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Referral[];
    },
  });

  const commissions = useQuery({
    queryKey: ["reseller", "commissions"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("reseller_commissions")
        .select("id, kind, amount_cents, gross_cents, rate, status, paid_at, eligible_at, created_at")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Commission[];
    },
  });

  const payouts = useQuery({
    queryKey: ["reseller", "payouts"],
    queryFn: async () => {
      const { data: mine, error: e1 } = await supabase
        .from("reseller_commissions")
        .select("payout_batch_id, amount_cents")
        .not("payout_batch_id", "is", null);
      if (e1) throw e1;
      const totals = new Map<string, number>();
      for (const c of mine ?? []) totals.set(c.payout_batch_id!, (totals.get(c.payout_batch_id!) ?? 0) + c.amount_cents);
      if (!totals.size) return [];
      const { data, error } = await supabase
        .from("reseller_payout_batches")
        .select("id, reference, status, payment_reference, payment_date, payment_method, created_at")
        .in("id", [...totals.keys()])
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []).map((b) => ({ ...b, mine: totals.get(b.id) ?? 0 }));
    },
  });

  const students = useQuery({
    queryKey: ["reseller", "students"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("reseller_students");
      if (error) throw error;
      return (data ?? []) as PlacedStudent[];
    },
  });

  const buildings = useQuery({
    queryKey: ["reseller", "buildings"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("reseller_buildings");
      if (error) throw error;
      return data ?? [];
    },
  });

  const monthly = useMemo(() => {
    const map = new Map<string, { key: string; label: string; count: number; pending: number; payable: number; paid: number; total: number }>();
    for (const c of commissions.data ?? []) {
      const d = new Date(c.eligible_at ?? c.created_at);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const m = map.get(key) ?? { key, label: d.toLocaleDateString("en-ZA", { month: "long", year: "numeric" }), count: 0, pending: 0, payable: 0, paid: 0, total: 0 };
      const amt = c.amount_cents ?? 0;
      m.count += 1;
      m.total += amt;
      if (c.status === "paid") m.paid += amt;
      else if (c.status === "payable") m.payable += amt;
      else if (c.status === "pending") m.pending += amt;
      map.set(key, m);
    }
    return [...map.values()].sort((a, b) => b.key.localeCompare(a.key));
  }, [commissions.data]);

  const totals = useMemo(() => {
    const rows = commissions.data ?? [];
    const sum = (status: string) =>
      rows.filter((r) => r.status === status).reduce((acc, r) => acc + (r.amount_cents ?? 0), 0);
    return {
      pending: sum("pending"),
      payable: sum("payable"),
      paid: sum("paid"),
    };
  }, [commissions.data]);

  const create = useMutation({
    mutationFn: async () =>
      signUpProvider({
        data: {
          companyName: form.companyName,
          propertyName: form.propertyName,
          contactPerson: form.contactPerson || null,
          contactEmail: form.contactEmail,
          contactPhone: form.contactPhone || null,
          city: form.city || null,
          province: form.province || null,
          totalRooms: form.totalRooms ? Number(form.totalRooms) : null,
          notes: form.notes || null,
        },
      }),
    onSuccess: (res) => {
      toast.success(
        res.emailed
          ? "Provider registered — we've emailed them an invitation."
          : "Provider registered and sent for Grow-Link review.",
      );
      setForm(EMPTY_FORM);
      setOpen(false);
      queryClient.invalidateQueries({ queryKey: ["reseller"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const rate = Math.round(((profile.data?.commission_rate ?? 0.5) as number) * 100);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reseller portal"
        description="Earn a share of every self-assessment, student placement and monthly management subscription. Current rates and prices are set by Grow-Link and shown on each statement."
        actions={
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button>
                <UserPlus className="mr-2 h-4 w-4" /> Submit building application
              </Button>
            </DialogTrigger>
            <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
              <DialogHeader>
                <DialogTitle>Submit a new building application</DialogTitle>
                <DialogDescription>
                  We'll invite them to create their Grow-Link account and send the residence to the
                  Grow-Link team for approval. The referral is credited to you.
                </DialogDescription>
              </DialogHeader>
              <div className="grid gap-3">
                <div className="grid gap-1.5">
                  <Label htmlFor="companyName">Company name</Label>
                  <Input
                    id="companyName"
                    value={form.companyName}
                    onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="propertyName">Residence / property name</Label>
                  <Input
                    id="propertyName"
                    value={form.propertyName}
                    onChange={(e) => setForm({ ...form, propertyName: e.target.value })}
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="grid gap-1.5">
                    <Label htmlFor="contactPerson">Contact person</Label>
                    <Input
                      id="contactPerson"
                      value={form.contactPerson}
                      onChange={(e) => setForm({ ...form, contactPerson: e.target.value })}
                    />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="contactPhone">Contact phone</Label>
                    <Input
                      id="contactPhone"
                      value={form.contactPhone}
                      onChange={(e) => setForm({ ...form, contactPhone: e.target.value })}
                    />
                  </div>
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="contactEmail">Contact email</Label>
                  <Input
                    id="contactEmail"
                    type="email"
                    value={form.contactEmail}
                    onChange={(e) => setForm({ ...form, contactEmail: e.target.value })}
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="grid gap-1.5">
                    <Label htmlFor="city">City</Label>
                    <Input
                      id="city"
                      value={form.city}
                      onChange={(e) => setForm({ ...form, city: e.target.value })}
                    />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="province">Province</Label>
                    <Input
                      id="province"
                      value={form.province}
                      onChange={(e) => setForm({ ...form, province: e.target.value })}
                    />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="totalRooms">Rooms</Label>
                    <Input
                      id="totalRooms"
                      inputMode="numeric"
                      value={form.totalRooms}
                      onChange={(e) => setForm({ ...form, totalRooms: e.target.value })}
                    />
                  </div>
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="notes">Notes</Label>
                  <Textarea
                    id="notes"
                    rows={3}
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  />
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setOpen(false)}>
                  Cancel
                </Button>
                <Button onClick={() => create.mutate()} disabled={create.isPending}>
                  {create.isPending ? "Sending…" : "Submit application"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icon={<Building2 className="h-4 w-4" />}
          label="Providers signed up"
          value={String(referrals.data?.length ?? 0)}
          hint="Residences credited to you"
        />
        <StatCard
          icon={<Users className="h-4 w-4" />}
          label="Students placed"
          value={String(students.data?.length ?? 0)}
          hint="At your residences"
        />
        <StatCard
          icon={<Coins className="h-4 w-4" />}
          label="Commission due"
          value={formatZar(totals.payable)}
          hint={`${formatZar(totals.pending)} awaiting provider payment`}
        />
        <StatCard
          icon={<Coins className="h-4 w-4" />}
          label="Paid out"
          value={formatZar(totals.paid)}
          hint={`Your share: ${rate}%`}
        />
      </div>

      <ReferralLinkCard
        code={(profile.data?.code as string | null) ?? null}
        resellerName={(profile.data?.company as string | null) ?? profile.data?.full_name ?? null}
        onCodeCreated={() => profile.refetch()}
      />

      <ResellerStatementCard
        entries={commissions.data ?? []}
        resellerName={(profile.data?.full_name as string | null) ?? "Reseller"}
        loading={commissions.isLoading}
      />

      <ReferralAnalyticsCard code={(profile.data?.code as string | null) ?? null} />

      <Tabs defaultValue="monthly">
        <TabsList className="flex h-auto flex-wrap justify-start gap-1">
          <TabsTrigger value="monthly">Monthly commissions</TabsTrigger>
          <TabsTrigger value="buildings">My buildings</TabsTrigger>
          <TabsTrigger value="providers">Applications</TabsTrigger>
          <TabsTrigger value="students">Students placed</TabsTrigger>
          <TabsTrigger value="commissions">Commissions</TabsTrigger>
          <TabsTrigger value="ledger">Rewards ledger</TabsTrigger>
          <TabsTrigger value="payments">Payments received</TabsTrigger>
        </TabsList>

        <TabsContent value="ledger" className="mt-4">
          <ResellerLedgerCard />
        </TabsContent>

        <TabsContent value="payments" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Payments received</CardTitle>
              <CardDescription>Each commission payment Grow-Link has made to you, with date and bank reference.</CardDescription>
            </CardHeader>
            <CardContent>
              {payouts.isLoading ? (
                <Skeleton className="h-24 w-full" />
              ) : !payouts.data?.length ? (
                <Empty text="No payments recorded yet." />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-left text-muted-foreground">
                      <tr>
                        <th className="py-2 pr-4">Payment date</th>
                        <th className="py-2 pr-4">Bank reference</th>
                        <th className="py-2 pr-4">Method</th>
                        <th className="py-2 pr-4">Batch</th>
                        <th className="py-2 pr-4">Status</th>
                        <th className="py-2">Your amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {payouts.data.map((p) => (
                        <tr key={p.id} className="border-t">
                          <td className="py-2 pr-4 font-medium">
                            {p.payment_date ? new Date(p.payment_date).toLocaleDateString("en-ZA") : "Pending"}
                          </td>
                          <td className="py-2 pr-4 font-mono text-xs">{p.payment_reference ?? "—"}</td>
                          <td className="py-2 pr-4">{p.payment_method ?? "—"}</td>
                          <td className="py-2 pr-4 font-mono text-xs">{p.reference}</td>
                          <td className="py-2 pr-4">{p.status === "processed" ? "Paid" : p.status}</td>
                          <td className="py-2">
                            R {(p.mine / 100).toLocaleString("en-ZA", { minimumFractionDigits: 2 })}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="monthly" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Commission by month</CardTitle>
              <CardDescription>Building fees, placements and assessments credited to you each month.</CardDescription>
            </CardHeader>
            <CardContent>
              {commissions.isLoading ? (
                <Skeleton className="h-24 w-full" />
              ) : monthly.length === 0 ? (
                <Empty text="No commissions recorded yet." />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-left text-muted-foreground">
                      <tr>
                        <th className="py-2 pr-4">Month</th>
                        <th className="py-2 pr-4">Items</th>
                        <th className="py-2 pr-4">Awaiting payment</th>
                        <th className="py-2 pr-4">Due to you</th>
                        <th className="py-2 pr-4">Paid</th>
                        <th className="py-2">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {monthly.map((m) => (
                        <tr key={m.key} className="border-t">
                          <td className="py-2 pr-4 font-medium">{m.label}</td>
                          <td className="py-2 pr-4">{m.count}</td>
                          <td className="py-2 pr-4">{formatZar(m.pending)}</td>
                          <td className="py-2 pr-4">{formatZar(m.payable)}</td>
                          <td className="py-2 pr-4">{formatZar(m.paid)}</td>
                          <td className="py-2 font-medium">{formatZar(m.total)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="buildings" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Buildings you brought on</CardTitle>
              <CardDescription>Approved residences linked to you and what they earn you.</CardDescription>
            </CardHeader>
            <CardContent>
              {buildings.isLoading ? (
                <Skeleton className="h-24 w-full" />
              ) : (buildings.data ?? []).length === 0 ? (
                <Empty text="No approved buildings yet. Submit a building application to get started." />
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {(buildings.data ?? []).map((b) => (
                    <div key={b.referral_id} className="overflow-hidden rounded-lg border">
                      {b.photo ? (
                        <img src={b.photo} alt={b.name ?? "Residence"} className="h-32 w-full object-cover" loading="lazy" />
                      ) : (
                        <div className="flex h-32 items-center justify-center bg-muted text-muted-foreground">
                          <Building2 className="h-8 w-8" />
                        </div>
                      )}
                      <div className="space-y-2 p-3 text-sm">
                        <div>
                          <p className="font-medium">{b.name}</p>
                          <p className="text-xs text-muted-foreground">{b.address ?? "—"}</p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <Badge variant="outline">{b.total_rooms ?? 0} rooms</Badge>
                          <Badge variant="outline">{b.active_students} students</Badge>
                          <Badge variant="secondary">{b.accreditation_status ?? "—"}</Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          This month <span className="font-medium text-foreground">{formatZar(b.month_commission_cents)}</span>
                          {" · "}All time <span className="font-medium text-foreground">{formatZar(b.total_commission_cents)}</span>
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="providers" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Building applications you submitted</CardTitle>
              <CardDescription>
                Once Grow-Link approves a residence, every student placed there earns you commission.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {referrals.isLoading ? (
                <Skeleton className="h-24 w-full" />
              ) : (referrals.data ?? []).length === 0 ? (
                <Empty text="No providers yet. Use “Submit building application” to add your first building." />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-left text-muted-foreground">
                      <tr>
                        <th className="py-2 pr-4">Company</th>
                        <th className="py-2 pr-4">Residence</th>
                        <th className="py-2 pr-4">Contact</th>
                        <th className="py-2 pr-4">Status</th>
                        <th className="py-2">Registered</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(referrals.data ?? []).map((r) => (
                        <tr key={r.id} className="border-t">
                          <td className="py-2 pr-4 font-medium">{r.company_name}</td>
                          <td className="py-2 pr-4">{r.property_name}</td>
                          <td className="py-2 pr-4">
                            <div>{r.contact_person ?? "—"}</div>
                            <div className="text-xs text-muted-foreground">{r.contact_email}</div>
                          </td>
                          <td className="py-2 pr-4">
                            <Badge variant="secondary">
                              {REFERRAL_STATUS_LABELS[r.status] ?? r.status}
                            </Badge>
                          </td>
                          <td className="py-2">
                            {new Date(r.created_at).toLocaleDateString("en-ZA")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="students" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Students placed at your residences</CardTitle>
              <CardDescription>
                Names and rooms only — student contact details stay private.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {students.isLoading ? (
                <Skeleton className="h-24 w-full" />
              ) : (students.data ?? []).length === 0 ? (
                <Empty text="No students placed yet." />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-left text-muted-foreground">
                      <tr>
                        <th className="py-2 pr-4">Student</th>
                        <th className="py-2 pr-4">Residence</th>
                        <th className="py-2 pr-4">Room</th>
                        <th className="py-2 pr-4">Lease start</th>
                        <th className="py-2 pr-4">Provider fee</th>
                        <th className="py-2">Your commission</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(students.data ?? []).map((s) => (
                        <tr key={s.allocation_id} className="border-t">
                          <td className="py-2 pr-4 font-medium">{s.student_name ?? "—"}</td>
                          <td className="py-2 pr-4">{s.accommodation_name ?? "—"}</td>
                          <td className="py-2 pr-4">
                            {s.room_number ?? "—"}
                            {s.bed_label ? s.bed_label : ""}
                          </td>
                          <td className="py-2 pr-4">
                            {s.lease_start
                              ? new Date(s.lease_start).toLocaleDateString("en-ZA")
                              : "—"}
                          </td>
                          <td className="py-2 pr-4">
                            <Badge variant="outline">{s.charge_status ?? "—"}</Badge>
                          </td>
                          <td className="py-2">
                            {formatZar(s.commission_cents)}{" "}
                            <span className="text-xs text-muted-foreground">
                              {s.commission_status
                                ? COMMISSION_STATUS_LABELS[s.commission_status] ??
                                  s.commission_status
                                : ""}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="commissions" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Commission ledger</CardTitle>
              <CardDescription>
                Each placement fee a provider pays Grow-Link creates your share.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {commissions.isLoading ? (
                <Skeleton className="h-24 w-full" />
              ) : (commissions.data ?? []).length === 0 ? (
                <Empty text="No commissions recorded yet." />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-left text-muted-foreground">
                      <tr>
                        <th className="py-2 pr-4">Raised</th>
                        <th className="py-2 pr-4">Placement fee</th>
                        <th className="py-2 pr-4">Share</th>
                        <th className="py-2 pr-4">Your amount</th>
                        <th className="py-2">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(commissions.data ?? []).map((c) => (
                        <tr key={c.id} className="border-t">
                          <td className="py-2 pr-4">
                            {new Date(c.created_at).toLocaleDateString("en-ZA")}
                          </td>
                          <td className="py-2 pr-4">{formatZar(c.gross_cents)}</td>
                          <td className="py-2 pr-4">{Math.round((c.rate ?? 0) * 100)}%</td>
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
        </TabsContent>
      </Tabs>
    </div>
  );
}

function StatCard(props: { icon: React.ReactNode; label: string; value: string; hint?: string }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardDescription className="flex items-center gap-2">
          {props.icon}
          {props.label}
        </CardDescription>
        <CardTitle className="text-2xl">{props.value}</CardTitle>
      </CardHeader>
      {props.hint ? (
        <CardContent className="pt-0 text-xs text-muted-foreground">{props.hint}</CardContent>
      ) : null}
    </Card>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="py-8 text-center text-sm text-muted-foreground">{text}</p>;
}
