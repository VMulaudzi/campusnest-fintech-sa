import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Separator } from "@/components/ui/separator";
import { Wallet, GraduationCap, Receipt, History } from "lucide-react";
import { getMyFunding } from "@/lib/pay-catalogue.functions";
import { getMyPaymentStatement } from "@/lib/pay-payments.functions";

export const Route = createFileRoute("/portal/funding")({
  head: () => ({
    meta: [
      { title: "My funding — Grow-Link Pay" },
      {
        name: "description",
        content:
          "See who funds you, how much is approved for accommodation, living allowance, tuition and books, and every payment made to you.",
      },
      { property: "og:title", content: "My funding — Grow-Link Pay" },
      {
        property: "og:description",
        content: "Your funding profile, approved allowances and payment history in one place.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: MyFundingPage,
});

const zar = (n: number) =>
  `R ${Number(n ?? 0).toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const day = (d: string | null) =>
  d ? new Date(d).toLocaleDateString("en-ZA", { dateStyle: "medium" }) : "—";

const STATUS_TONE: Record<string, string> = {
  active: "bg-emerald-100 text-emerald-800",
  approved: "bg-emerald-100 text-emerald-800",
  settled: "bg-emerald-100 text-emerald-800",
  released: "bg-emerald-100 text-emerald-800",
  suspended: "bg-amber-100 text-amber-900",
  pending: "bg-amber-100 text-amber-900",
  reserved: "bg-sky-100 text-sky-900",
  failed: "bg-red-100 text-red-800",
  cancelled: "bg-muted text-muted-foreground",
};

function Money({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums">{zar(value)}</p>
    </div>
  );
}

function MyFundingPage() {
  const fundingFn = useServerFn(getMyFunding);
  const paymentsFn = useServerFn(getMyPaymentStatement);

  const funding = useQuery({
    queryKey: ["my-funding"],
    queryFn: () => fundingFn({ data: undefined as never }),
  });
  const payments = useQuery({
    queryKey: ["my-funding-payments"],
    queryFn: () => paymentsFn({ data: undefined as never }),
  });

  const data = funding.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="My funding"
        description="Who funds you, what has been approved for each category, and every payment made on your behalf."
      />

      {funding.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
      ) : funding.isError ? (
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">
            We could not load your funding just now. Please refresh the page and try again.
          </CardContent>
        </Card>
      ) : !data?.linked || data.profiles.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <GraduationCap className="h-4 w-4" /> No funding recorded yet
            </CardTitle>
            <CardDescription>
              {data?.linked
                ? "Your funder has not loaded a funding profile for you yet. It appears here as soon as they confirm your bursary for the year."
                : "We could not match your sign-in to a student record. Your institution or accommodation office can link it for you."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link
              to="/portal/bursary"
              className="text-sm font-medium text-primary underline underline-offset-4"
            >
              See my bursary status
            </Link>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Money label="Approved for the year" value={data.totals.approved} />
            <Money label="Paid out so far" value={data.totals.paid} />
            <Money label="Committed" value={data.totals.committed} />
            <Money label="Still available" value={data.totals.available} />
          </div>

          {data.profiles.map((p) => (
            <Card key={p.id}>
              <CardHeader className="gap-2">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <CardTitle className="text-base">
                      {p.funderName ?? "Funder"} · {p.academicYear}
                    </CardTitle>
                    <CardDescription>
                      {[p.fundingProgramme, p.universityName, p.qualification]
                        .filter(Boolean)
                        .join(" · ") || "Funding profile"}
                    </CardDescription>
                  </div>
                  <Badge
                    className={STATUS_TONE[p.fundingStatus] ?? "bg-muted text-muted-foreground"}
                  >
                    {p.fundingStatus.replace(/_/g, " ")}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                {p.suspensionReason ? (
                  <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                    Funding on hold — {p.suspensionReason}
                  </p>
                ) : null}

                <dl className="grid gap-3 text-sm sm:grid-cols-3">
                  <div>
                    <dt className="text-muted-foreground">Living arrangement</dt>
                    <dd className="font-medium">{p.residenceStatus.replace(/_/g, " ")}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Accommodation</dt>
                    <dd className="font-medium">
                      {p.accommodationName ?? "Not staying in residence"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Funding period</dt>
                    <dd className="font-medium">
                      {day(p.fundingStart)} – {day(p.fundingEnd)}
                    </dd>
                  </div>
                </dl>

                <Separator />

                <div>
                  <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
                    <Wallet className="h-4 w-4" /> What is approved for each category
                  </h3>
                  {p.allocations.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      No categories have been approved on this profile yet.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[560px] text-sm">
                        <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                          <tr>
                            <th className="py-2 pr-3">Category</th>
                            <th className="py-2 pr-3 text-right">Approved</th>
                            <th className="py-2 pr-3 text-right">Paid</th>
                            <th className="py-2 pr-3 text-right">Available</th>
                            <th className="py-2 pr-3">How often</th>
                          </tr>
                        </thead>
                        <tbody>
                          {p.allocations.map((a) => (
                            <tr key={a.id} className="border-t">
                              <td className="py-2 pr-3 font-medium">{a.categoryName}</td>
                              <td className="py-2 pr-3 text-right tabular-nums">
                                {zar(a.approvedAmount + a.adjustments)}
                              </td>
                              <td className="py-2 pr-3 text-right tabular-nums">
                                {zar(a.paidAmount)}
                              </td>
                              <td className="py-2 pr-3 text-right tabular-nums">
                                {zar(a.availableBalance)}
                              </td>
                              <td className="py-2 pr-3 text-muted-foreground">
                                {a.paymentFrequency.replace(/_/g, " ")}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Receipt className="h-4 w-4" /> Payments made to me
              </CardTitle>
              <CardDescription>
                Every release from your funder, what was deducted in fees and whether the bank has
                confirmed it.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {payments.isLoading ? (
                <Skeleton className="h-24 rounded-lg" />
              ) : !payments.data?.lines.length ? (
                <p className="text-sm text-muted-foreground">
                  No payments have been released to you yet.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[620px] text-sm">
                    <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                      <tr>
                        <th className="py-2 pr-3">Date</th>
                        <th className="py-2 pr-3">Category</th>
                        <th className="py-2 pr-3 text-right">Amount</th>
                        <th className="py-2 pr-3 text-right">Fee</th>
                        <th className="py-2 pr-3 text-right">You receive</th>
                        <th className="py-2 pr-3">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {payments.data.lines.map((l) => (
                        <tr key={l.id} className="border-t">
                          <td className="py-2 pr-3 whitespace-nowrap">{day(l.date)}</td>
                          <td className="py-2 pr-3">{l.category.replace(/_/g, " ")}</td>
                          <td className="py-2 pr-3 text-right tabular-nums">{zar(l.gross)}</td>
                          <td className="py-2 pr-3 text-right tabular-nums">{zar(l.fee)}</td>
                          <td className="py-2 pr-3 text-right font-medium tabular-nums">
                            {zar(l.net)}
                          </td>
                          <td className="py-2 pr-3">
                            <Badge
                              className={
                                STATUS_TONE[l.settlementStatus] ??
                                STATUS_TONE[l.status] ??
                                "bg-muted text-muted-foreground"
                              }
                            >
                              {(l.settlementStatus || l.status).replace(/_/g, " ")}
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

          {data.ledger.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <History className="h-4 w-4" /> Every change to my funding
                </CardTitle>
                <CardDescription>
                  Approvals, adjustments, holds and transfers between categories.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="space-y-3">
                  {data.ledger.map((e) => (
                    <li
                      key={e.id}
                      className="flex flex-wrap items-start justify-between gap-2 border-b pb-3 last:border-0 last:pb-0"
                    >
                      <div>
                        <p className="text-sm font-medium">
                          {e.description ?? e.entryType.replace(/_/g, " ")}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {day(e.createdAt)}
                          {e.categoryName ? ` · ${e.categoryName}` : ""}
                        </p>
                      </div>
                      {e.amount !== 0 ? (
                        <span
                          className={`text-sm font-semibold tabular-nums ${e.amount < 0 ? "text-red-700" : "text-emerald-700"}`}
                        >
                          {e.amount < 0 ? "−" : "+"}
                          {zar(Math.abs(e.amount))}
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ) : null}
        </>
      )}
    </div>
  );
}
