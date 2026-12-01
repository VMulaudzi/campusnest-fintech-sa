import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { createReseller } from "@/lib/reseller.functions";
import { emailResellerStatement } from "@/lib/reseller-statement-email.functions";
import { monthKey, monthLabel } from "@/lib/reseller-statement";
import { PageHeader } from "@/components/page-header";
import { RequireModule } from "@/components/require-module";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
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
import { Mail, UserPlus } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/admin/reseller-onboarding")({
  head: () => ({
    meta: [
      { title: "Reseller onboarding — Grow-Link Admin" },
      {
        name: "description",
        content:
          "Create reseller accounts with their commission share and referral code, then email each reseller their monthly commission statement.",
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
  full_name: string;
  email: string | null;
  company: string | null;
  code: string | null;
  commission_rate: number;
  status: string;
};

const EMPTY = { email: "", fullName: "", phone: "", company: "", code: "", rate: "50" };

/** Last 12 month keys, newest first. */
function recentMonths(): string[] {
  const now = new Date();
  return Array.from({ length: 12 }, (_, i) => monthKey(new Date(now.getFullYear(), now.getMonth() - i, 1)));
}

function Page() {
  const qc = useQueryClient();
  const [form, setForm] = useState(EMPTY);
  const [month, setMonth] = useState(recentMonths()[0]);
  const months = useMemo(recentMonths, []);

  const create = useServerFn(createReseller);
  const sendStatement = useServerFn(emailResellerStatement);

  const resellers = useQuery({
    queryKey: ["admin", "resellers"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("resellers")
        .select("id, full_name, email, company, code, commission_rate, status")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Reseller[];
    },
  });

  const onboard = useMutation({
    mutationFn: async () => {
      const rate = Number(form.rate);
      if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
        throw new Error("Commission share must be between 0 and 100.");
      }
      return create({
        data: {
          email: form.email,
          fullName: form.fullName,
          phone: form.phone || null,
          company: form.company || null,
          code: form.code.trim().toUpperCase() || null,
          commissionRate: rate / 100,
        },
      });
    },
    onSuccess: (res) => {
      toast.success(
        res.invited
          ? "Reseller invited — they'll get an email to set their password."
          : "Existing account linked as a reseller.",
      );
      setForm(EMPTY);
      void qc.invalidateQueries({ queryKey: ["admin", "resellers"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const statement = useMutation({
    mutationFn: (resellerId: string) => sendStatement({ data: { resellerId, month } }),
    onSuccess: (res) =>
      res.emailed
        ? toast.success(`Statement for ${monthLabel(month)} sent to ${res.to}.`)
        : toast.error("Email delivery is not configured, so the statement was not sent."),
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reseller onboarding"
        description="Create reseller accounts with their commission share and referral code, then email their monthly statement."
      />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <UserPlus className="h-4 w-4" aria-hidden /> New reseller
          </CardTitle>
          <CardDescription>
            We create (or link) their login, grant the reseller role and email them a welcome note
            with their earning rules.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="grid gap-4 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              onboard.mutate();
            }}
          >
            <div>
              <Label htmlFor="ro-name">Full name</Label>
              <Input
                id="ro-name"
                required
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="ro-email">Email</Label>
              <Input
                id="ro-email"
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="ro-company">Company (optional)</Label>
              <Input
                id="ro-company"
                value={form.company}
                onChange={(e) => setForm({ ...form, company: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="ro-phone">Phone (optional)</Label>
              <Input
                id="ro-phone"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="ro-rate">Commission share (%)</Label>
              <Input
                id="ro-rate"
                type="number"
                min={0}
                max={100}
                step={1}
                value={form.rate}
                onChange={(e) => setForm({ ...form, rate: e.target.value })}
              />
              <p className="mt-1 text-xs text-muted-foreground">
                Default 50%. Subscription earnings use the rate set in Pricing control.
              </p>
            </div>
            <div>
              <Label htmlFor="ro-code">Referral code (optional)</Label>
              <Input
                id="ro-code"
                placeholder="e.g. GROW-2K7X"
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
              />
              <p className="mt-1 text-xs text-muted-foreground">
                Leave blank to generate one automatically.
              </p>
            </div>
            <div className="sm:col-span-2">
              <Button type="submit" disabled={onboard.isPending}>
                {onboard.isPending ? "Creating…" : "Create reseller"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Mail className="h-4 w-4" aria-hidden /> Monthly statements
            </CardTitle>
            <CardDescription>
              Email each reseller their commission breakdown for the selected month.
            </CardDescription>
          </div>
          <Select value={month} onValueChange={setMonth}>
            <SelectTrigger className="w-[200px]" aria-label="Statement month">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {months.map((m) => (
                <SelectItem key={m} value={m}>
                  {monthLabel(m)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </CardHeader>
        <CardContent>
          {resellers.isLoading ? (
            <Skeleton className="h-40 w-full" />
          ) : !resellers.data?.length ? (
            <p className="text-sm text-muted-foreground">No resellers yet — create one above.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <caption className="sr-only">Resellers and their commission share</caption>
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col">Reseller</TableHead>
                    <TableHead scope="col">Referral code</TableHead>
                    <TableHead scope="col">Share</TableHead>
                    <TableHead scope="col">Status</TableHead>
                    <TableHead scope="col" className="text-right">
                      Statement
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {resellers.data.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell>
                        <div className="font-medium">{r.full_name}</div>
                        <div className="text-xs text-muted-foreground">
                          {r.email ?? "No email"}
                          {r.company ? ` · ${r.company}` : ""}
                        </div>
                      </TableCell>
                      <TableCell className="font-mono text-xs">{r.code ?? "—"}</TableCell>
                      <TableCell>{Math.round((r.commission_rate ?? 0) * 100)}%</TableCell>
                      <TableCell>
                        <Badge variant={r.status === "active" ? "default" : "secondary"}>
                          {r.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={!r.email || statement.isPending}
                          onClick={() => statement.mutate(r.id)}
                        >
                          <Mail className="mr-2 h-4 w-4" aria-hidden /> Email
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
