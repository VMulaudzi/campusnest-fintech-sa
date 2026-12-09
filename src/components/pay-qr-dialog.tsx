import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import QRCode from "qrcode";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import { createPayQrCode } from "@/lib/pay-directives.functions";

const zar = (n: number) =>
  `R ${Number(n ?? 0).toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function PayQrDialog({
  authorization,
  onOpenChange,
}: {
  authorization: { id: string; reference: string; amount: number } | null;
  onOpenChange: (open: boolean) => void;
}) {
  const qrFn = useServerFn(createPayQrCode);
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [link, setLink] = useState<string>("");
  const [expiresAt, setExpiresAt] = useState<string | null>(null);

  const issue = useMutation({
    mutationFn: (authorizationId: string) => qrFn({ data: { authorizationId } }),
    onSuccess: async (res) => {
      const url = `${window.location.origin}/pay/confirm/${res.token}`;
      setLink(url);
      setExpiresAt(res.expiresAt);
      setDataUrl(await QRCode.toDataURL(url, { width: 320, margin: 1 }));
    },
    onError: (error: unknown) =>
      toast.error(
        error instanceof Error ? error.message : "The payment code could not be created.",
      ),
  });

  useEffect(() => {
    if (!authorization) {
      setDataUrl(null);
      setLink("");
      setExpiresAt(null);
      return;
    }
    issue.mutate(authorization.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authorization?.id]);

  return (
    <Dialog open={!!authorization} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Grow-Link Pay checkout code</DialogTitle>
          <DialogDescription>
            Show this code at checkout — the merchant scans it to confirm your Grow-Link Pay
            authorization. It expires after 20 minutes.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col items-center gap-3">
          {issue.isPending || !dataUrl ? (
            <Skeleton className="h-64 w-64" />
          ) : (
            <img
              src={dataUrl}
              alt={`Grow-Link Pay QR code for ${authorization?.reference}`}
              className="h-64 w-64 rounded-lg border border-border bg-background p-2"
            />
          )}
          {authorization && (
            <p className="text-center text-sm">
              <strong>{zar(authorization.amount)}</strong> · {authorization.reference}
            </p>
          )}
          {expiresAt && (
            <p className="text-xs text-muted-foreground">
              Valid until{" "}
              {new Date(expiresAt).toLocaleTimeString("en-ZA", {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </p>
          )}
          {link && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                navigator.clipboard?.writeText(link);
                toast.success("Grow-Link Pay checkout link copied.");
              }}
            >
              Copy Grow-Link Pay checkout link
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
