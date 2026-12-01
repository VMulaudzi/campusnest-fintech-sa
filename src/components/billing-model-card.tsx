import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Landmark } from "lucide-react";
import { toast } from "sonner";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { supabase } from "@/integrations/supabase/client";

type FeeRow = {
  party_type: "funder" | "university";
  party_id: string;
  party_name: string;
  funds_managed: number;
  fee_percent: number;
  fee_amount: number;
  billing_mode: string;
};

const rand = (v: number) =>
  new Intl.NumberFormat("en-ZA", { style: "currency", currency: "ZAR", maximumFractionDigits: 0 }).format(v || 0);

/**
 * Who pays what: providers on a monthly subscription, or the institution / funder
 * on a percentage of the funds they hand Grow-Link to manage.
 */
export function BillingModelCard() {
  const qc = useQueryClient();

  const fees = useQuery({
    queryKey: ["management-fee-overview"],
    queryFn: async (): Promise<FeeRow[]> => {
      const { data, error } = await supabase.rpc("management_fee_overview");
      if (error) throw new Error(error.message);
      return (data ?? []) as FeeRow[];
    },
  });

  const saveUniversity = useMutation({
    mutationFn: async (v: { id: string; billing_mode?: string; management_fee_percent?: number }) => {
      const { id, ...patch } = v;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error } = await supabase.from("universities").update(patch as any).eq("id", id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("Billing updated.");
      void qc.invalidateQueries({ queryKey: ["management-fee-overview"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const saveFunder = useMutation({
    mutationFn: async (v: { id: string; management_fee_percent: number }) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error } = await supabase
        .from("funders")
        .update({ management_fee_percent: v.management_fee_percent } as any)
        .eq("id", v.id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("Management fee updated.");
      void qc.invalidateQueries({ queryKey: ["management-fee-overview"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const rows = fees.data ?? [];
  const universities = rows.filter((r) => r.party_type === "university");
  const funders = rows.filter((r) => r.party_type === "funder");
  const totalFees = rows.reduce((s, r) => s + Number(r.fee_amount ?? 0), 0);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Landmark className="h-4 w-4" aria-hidden /> Who pays what
        </CardTitle>
        <CardDescription>
          Providers pay a monthly subscription unless the institution hands their funds and residences to
          Grow-Link to manage — then the institution pays a percentage of the funds instead and their
          providers are not charged. Funders always pay a percentage of the fund under management.
          All platform fees run for ten months a year, February to November.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {fees.isLoading ? (
          <Skeleton className="h-40 w-full" />
        ) : (
          <>
            <div className="rounded-lg border p-3">
              <p className="text-sm text-muted-foreground">Management fees due across all parties</p>
              <p className="text-2xl font-semibold">{rand(totalFees)}</p>
            </div>

            <div>
              <h3 className="mb-2 text-sm font-medium">Institutions</h3>
              {universities.length === 0 ? (
                <p className="text-sm text-muted-foreground">No institutions yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <caption className="sr-only">Institution billing model</caption>
                    <TableHeader>
                      <TableRow>
                        <TableHead scope="col">Institution</TableHead>
                        <TableHead scope="col">Who pays</TableHead>
                        <TableHead scope="col">Fee %</TableHead>
                        <TableHead scope="col">Funds managed</TableHead>
                        <TableHead scope="col">Fee due</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {universities.map((r) => (
                        <TableRow key={r.party_id}>
                          <TableCell className="font-medium">{r.party_name}</TableCell>
                          <TableCell>
                            <Select
                              value={r.billing_mode}
                              onValueChange={(v) => saveUniversity.mutate({ id: r.party_id, billing_mode: v })}
                            >
                              <SelectTrigger className="w-[230px]" aria-label={`Who pays for ${r.party_name}`}>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="provider_subscription">Providers pay the subscription</SelectItem>
                                <SelectItem value="university_managed">Institution pays a % of funds</SelectItem>
                              </SelectContent>
                            </Select>
                          </TableCell>
                          <TableCell>
                            <Input
                              className="w-20"
                              inputMode="decimal"
                              aria-label={`Fee percentage for ${r.party_name}`}
                              defaultValue={String(r.fee_percent ?? 3)}
                              onBlur={(e) => {
                                const n = Number(e.target.value);
                                if (Number.isFinite(n) && n !== Number(r.fee_percent)) {
                                  saveUniversity.mutate({ id: r.party_id, management_fee_percent: n });
                                }
                              }}
                            />
                          </TableCell>
                          <TableCell>{rand(Number(r.funds_managed))}</TableCell>
                          <TableCell className="font-medium">{rand(Number(r.fee_amount))}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>

            <div>
              <h3 className="mb-2 text-sm font-medium">Funders</h3>
              {funders.length === 0 ? (
                <p className="text-sm text-muted-foreground">No funders yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <caption className="sr-only">Funder management fees</caption>
                    <TableHeader>
                      <TableRow>
                        <TableHead scope="col">Funder</TableHead>
                        <TableHead scope="col">Fee %</TableHead>
                        <TableHead scope="col">Funds managed</TableHead>
                        <TableHead scope="col">Fee due</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {funders.map((r) => (
                        <TableRow key={r.party_id}>
                          <TableCell className="font-medium">{r.party_name}</TableCell>
                          <TableCell>
                            <Input
                              className="w-20"
                              inputMode="decimal"
                              aria-label={`Fee percentage for ${r.party_name}`}
                              defaultValue={String(r.fee_percent ?? 2.5)}
                              onBlur={(e) => {
                                const n = Number(e.target.value);
                                if (Number.isFinite(n) && n !== Number(r.fee_percent)) {
                                  saveFunder.mutate({ id: r.party_id, management_fee_percent: n });
                                }
                              }}
                            />
                          </TableCell>
                          <TableCell>{rand(Number(r.funds_managed))}</TableCell>
                          <TableCell className="font-medium">{rand(Number(r.fee_amount))}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
