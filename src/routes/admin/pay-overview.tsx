import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { getFundingOverview } from "@/lib/pay-overview.functions";

export const Route = createFileRoute("/admin/pay-overview")({
  head: () => ({
    meta: [
      { title: "Funding overview — Grow-Link Pay" },
      {
        name: "description",
        content:
          "Track funded students by residence, their approved allowances and what has actually been paid out.",
      },
      { property: "og:title", content: "Funding overview — Grow-Link Pay" },
      {
        property: "og:description",
        content:
          "Residence-by-residence view of funded students, approved allowances and payments.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PayOverviewPage,
});

const money = (v: number) =>
  new Intl.NumberFormat("en-ZA", {
    style: "currency",
    currency: "ZAR",
    maximumFractionDigits: 2,
  }).format(v || 0);

const ALL = "__all__";

function Metric({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardDescription>{label}</CardDescription>
        <CardTitle className="text-2xl">{value}</CardTitle>
      </CardHeader>
      {hint ? (
        <CardContent className="pt-0 text-xs text-muted-foreground">{hint}</CardContent>
      ) : null}
    </Card>
  );
}

function PayOverviewPage() {
  const load = useServerFn(getFundingOverview);
  const [year, setYear] = useState<string>(ALL);
  const [funderId, setFunderId] = useState<string>(ALL);
  const [universityId, setUniversityId] = useState<string>(ALL);
  const [status, setStatus] = useState<string>(ALL);
  const [search, setSearch] = useState("");

  const filters = {
    academicYear: year === ALL ? null : Number(year),
    funderId: funderId === ALL ? null : funderId,
    universityId: universityId === ALL ? null : universityId,
    fundingStatus: status === ALL ? null : status,
  };

  const query = useQuery({
    queryKey: ["pay-funding-overview", filters],
    queryFn: () => load({ data: filters }),
    retry: 1,
  });

  const data = query.data;

  const residences = useMemo(() => {
    if (!data) return [];
    const term = search.trim().toLowerCase();
    if (!term) return data.residences;
    return data.residences
      .map((r) => ({
        ...r,
        students: r.students.filter(
          (s) =>
            s.name.toLowerCase().includes(term) ||
            (s.studentNumber ?? "").toLowerCase().includes(term) ||
            (s.funderName ?? "").toLowerCase().includes(term),
        ),
      }))
      .filter((r) => r.students.length > 0 || r.name.toLowerCase().includes(term));
  }, [data, search]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Funding overview"
        description="Funded students grouped by residence, with approved allowances and what has actually been paid."
        actions={
          <Button variant="outline" onClick={() => query.refetch()} disabled={query.isFetching}>
            {query.isFetching ? "Refreshing…" : "Refresh"}
          </Button>
        }
      />

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Filters</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div className="space-y-1.5">
            <Label htmlFor="year">Academic year</Label>
            <Select value={year} onValueChange={setYear}>
              <SelectTrigger id="year">
                <SelectValue placeholder="All years" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All years</SelectItem>
                {(data?.academicYears ?? []).map((y) => (
                  <SelectItem key={y} value={String(y)}>
                    {y}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="funder">Funder</Label>
            <Select value={funderId} onValueChange={setFunderId}>
              <SelectTrigger id="funder">
                <SelectValue placeholder="All funders" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All funders</SelectItem>
                {(data?.funders ?? []).map((f) => (
                  <SelectItem key={f.id} value={f.id}>
                    {f.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="university">Institution</Label>
            <Select value={universityId} onValueChange={setUniversityId}>
              <SelectTrigger id="university">
                <SelectValue placeholder="All institutions" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All institutions</SelectItem>
                {(data?.universities ?? []).map((u) => (
                  <SelectItem key={u.id} value={u.id}>
                    {u.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="status">Funding status</Label>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger id="status">
                <SelectValue placeholder="All statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All statuses</SelectItem>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="pending">Pending</SelectItem>
                <SelectItem value="suspended">Suspended</SelectItem>
                <SelectItem value="ended">Ended</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="search">Search student</Label>
            <Input
              id="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Name, number or funder"
            />
          </div>
        </CardContent>
      </Card>

      {query.isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : query.isError ? (
        <Alert variant="destructive">
          <AlertTitle>Funding overview could not load</AlertTitle>
          <AlertDescription className="space-y-3">
            <p>{(query.error as Error)?.message ?? "Something went wrong."}</p>
            <Button variant="outline" size="sm" onClick={() => query.refetch()}>
              Try again
            </Button>
          </AlertDescription>
        </Alert>
      ) : !data ? null : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Metric
              label="Funded students"
              value={String(data.totals.students)}
              hint={`${data.totals.residences} residences`}
            />
            <Metric label="Approved allowances" value={money(data.totals.approved)} />
            <Metric
              label="Paid to date"
              value={money(data.totals.paid)}
              hint={`${money(data.totals.settledPayouts)} settled`}
            />
            <Metric
              label="Still to pay"
              value={money(data.totals.available)}
              hint={`${money(data.totals.pendingPayouts)} awaiting settlement`}
            />
          </div>

          {data.totals.unbankedResidences > 0 && (
            <Alert>
              <AlertTitle>
                {data.totals.unbankedResidences} residence(s) cannot be paid yet
              </AlertTitle>
              <AlertDescription>
                Their payment merchant is missing or its banking details are not verified. Open
                Merchants to complete them.
              </AlertDescription>
            </Alert>
          )}

          {residences.length === 0 ? (
            <Card>
              <CardContent className="py-10 text-center text-sm text-muted-foreground">
                No funded students match these filters yet.
              </CardContent>
            </Card>
          ) : (
            <Accordion type="multiple" className="space-y-3">
              {residences.map((r) => (
                <AccordionItem
                  key={r.accommodationId ?? "none"}
                  value={r.accommodationId ?? "none"}
                  className="rounded-lg border bg-card px-4"
                >
                  <AccordionTrigger className="hover:no-underline">
                    <div className="flex w-full flex-col gap-2 pr-3 text-left sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{r.name}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {r.students.length} student{r.students.length === 1 ? "" : "s"}
                          {r.universityName ? ` · ${r.universityName}` : ""}
                          {r.merchantName ? ` · ${r.merchantName}` : " · no payment merchant"}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <Badge variant="secondary">Approved {money(r.approved)}</Badge>
                        <Badge variant="outline">Paid {money(r.paid)}</Badge>
                        {r.accommodationId && r.merchantBankStatus !== "verified" && (
                          <Badge variant="destructive">Banking incomplete</Badge>
                        )}
                      </div>
                    </div>
                  </AccordionTrigger>
                  <AccordionContent>
                    <div className="overflow-x-auto pb-2">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Student</TableHead>
                            <TableHead>Funder</TableHead>
                            <TableHead>Room</TableHead>
                            <TableHead>Categories</TableHead>
                            <TableHead className="text-right">Approved</TableHead>
                            <TableHead className="text-right">Paid</TableHead>
                            <TableHead className="text-right">Outstanding</TableHead>
                            <TableHead>Status</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {r.students.map((s) => (
                            <TableRow key={s.profileId}>
                              <TableCell>
                                <span className="font-medium">{s.name}</span>
                                <span className="block text-xs text-muted-foreground">
                                  {s.studentNumber ?? "No student number"} ·{" "}
                                  {s.residenceStatus === "resident" ? "Resident" : "Non-resident"}
                                </span>
                              </TableCell>
                              <TableCell className="text-sm">{s.funderName ?? "—"}</TableCell>
                              <TableCell className="text-sm">{s.roomLabel ?? "—"}</TableCell>
                              <TableCell className="text-xs text-muted-foreground">
                                {s.categories.length
                                  ? s.categories
                                      .map((c) => `${c.name} ${money(c.approved)}`)
                                      .join(", ")
                                  : "No allowances loaded"}
                              </TableCell>
                              <TableCell className="text-right">{money(s.approved)}</TableCell>
                              <TableCell className="text-right">
                                {money(s.paid)}
                                {s.payouts.pending + s.payouts.released > 0 && (
                                  <span className="block text-xs text-muted-foreground">
                                    {money(s.payouts.pending + s.payouts.released)} in flight
                                  </span>
                                )}
                              </TableCell>
                              <TableCell className="text-right">{money(s.available)}</TableCell>
                              <TableCell>
                                <Badge
                                  variant={s.fundingStatus === "active" ? "secondary" : "outline"}
                                >
                                  {s.fundingStatus}
                                </Badge>
                                {s.payouts.failed > 0 && (
                                  <Badge variant="destructive" className="ml-1">
                                    Failed {money(s.payouts.failed)}
                                  </Badge>
                                )}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          )}
        </>
      )}
    </div>
  );
}
