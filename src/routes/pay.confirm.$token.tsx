import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import { CheckCircle2, Loader2 } from "lucide-react";
import { confirmPayQrCode, readPayQrCode } from "@/lib/pay-directives.functions";

export const Route = createFileRoute("/pay/confirm/$token")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Confirm a Grow-Link Pay payment" },
      {
        name: "description",
        content: "Merchant checkout confirmation for a student-authorized Grow-Link Pay payment.",
      },
      { property: "og:title", content: "Confirm a Grow-Link Pay payment" },
      {
        property: "og:description",
        content: "Scan, review and confirm a student payment authorization at checkout.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ConfirmPage,
});

const zar = (n: number) =>
  `R ${Number(n ?? 0).toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function ConfirmPage() {
  const { token } = Route.useParams();
  const readFn = useServerFn(readPayQrCode);
  const confirmFn = useServerFn(confirmPayQrCode);

  const request = useQuery({
    queryKey: ["pay-qr", token],
    queryFn: () => readFn({ data: { token } }),
    retry: false,
  });

  const confirm = useMutation({
    mutationFn: () => confirmFn({ data: { token } }),
    onSuccess: (res) => {
      toast.success(`Payment ${res.reference} confirmed at checkout.`);
      request.refetch();
    },
    onError: (error: unknown) =>
      toast.error(error instanceof Error ? error.message : "The payment could not be confirmed."),
  });

  return (
    <div className="mx-auto max-w-xl space-y-6 p-4 sm:p-6">
      <PageHeader
        title="Confirm payment"
        description="Review the student's authorization and confirm it at your checkout."
      />
      <Card>
        <CardHeader>
          <CardTitle>Payment authorization</CardTitle>
          <CardDescription>
            Signed-in merchants only. Confirming records the checkout on the payment audit trail.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {request.isLoading ? (
            <Skeleton className="h-32 w-full" />
          ) : request.isError ? (
            <p className="text-sm text-destructive">
              {request.error instanceof Error
                ? request.error.message
                : "This payment code could not be opened."}
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-2xl font-semibold">{zar(request.data!.amount)}</span>
                <Badge variant="outline">{request.data!.status.replace(/_/g, " ")}</Badge>
              </div>
              <dl className="grid gap-1 text-sm">
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Reference</dt>
                  <dd>{request.data!.reference}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Student</dt>
                  <dd>{request.data!.studentName || "—"}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Merchant</dt>
                  <dd>{request.data!.merchantName ?? "—"}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Allowance</dt>
                  <dd>{request.data!.category}</dd>
                </div>
              </dl>
              {request.data!.confirmedAt ? (
                <p className="flex items-center gap-2 text-sm text-muted-foreground">
                  <CheckCircle2 className="h-4 w-4" />
                  Confirmed {new Date(request.data!.confirmedAt!).toLocaleString("en-ZA")}
                </p>
              ) : (
                <Button
                  className="w-full"
                  onClick={() => confirm.mutate()}
                  disabled={confirm.isPending}
                >
                  {confirm.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Confirm at
                  checkout
                </Button>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
