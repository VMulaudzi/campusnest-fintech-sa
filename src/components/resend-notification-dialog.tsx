import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Loader2, Mail, MessageCircle, Send, Phone } from "lucide-react";
import { toWaNumber } from "@/components/assign-provider-dialog";
import {
  useNotificationBranding,
  renderTemplate,
  DEFAULT_BRANDING,
} from "@/lib/notification-branding";
import { PreviewEmail, PreviewWhatsapp } from "@/routes/admin/notification-branding";

type Provider = {
  id: string;
  name: string;
  contact_person: string | null;
  email: string | null;
  phone: string | null;
  trade: string | null;
};

export function ResendNotificationDialog({
  requestId,
  requestTitle,
  status,
  providerId,
  trigger,
}: {
  requestId: string;
  requestTitle: string;
  status: string;
  providerId: string | null;
  trigger: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const brandingQ = useNotificationBranding();
  const branding = brandingQ.data ?? DEFAULT_BRANDING;

  const providerQ = useQuery({
    enabled: open && !!providerId,
    queryKey: ["service-provider", providerId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("service_providers")
        .select("id, name, contact_person, email, phone, trade")
        .eq("id", providerId as string)
        .maybeSingle();
      if (error) throw error;
      return data as Provider | null;
    },
  });
  const provider = providerQ.data ?? null;

  const tokenQ = useQuery({
    enabled: open,
    queryKey: ["maint-completion-token", requestId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("maintenance_requests")
        .select("completion_token")
        .eq("id", requestId)
        .maybeSingle();
      if (error) throw error;
      return (data as { completion_token: string } | null)?.completion_token ?? null;
    },
  });
  const completionUrl =
    tokenQ.data && typeof window !== "undefined"
      ? `${window.location.origin}/complete/${tokenQ.data}`
      : "";

  useEffect(() => {
    if (open) setNote(`Please confirm progress or share an updated ETA.`);
  }, [open]);

  const vars = useMemo(
    () => ({
      title: requestTitle,
      ref: requestId,
      status,
      notes: note,
      provider_name: provider?.name ?? "Provider",
      provider_contact: provider?.contact_person ?? provider?.name ?? "there",
      completion_url: completionUrl,
    }),
    [requestTitle, requestId, status, note, provider, completionUrl],
  );

  const previewSubject = renderTemplate(branding.email_subject_template, branding, vars);
  const previewEmail = renderTemplate(branding.email_body_template, branding, vars);
  const previewWa = renderTemplate(branding.whatsapp_body_template, branding, vars);

  const openEmail = () => {
    if (!provider?.email) return;
    window.open(
      `mailto:${encodeURIComponent(provider.email)}?subject=${encodeURIComponent(previewSubject)}&body=${encodeURIComponent(previewEmail)}`,
      "_blank",
    );
    toast.success("Email draft opened");
  };

  const openWhatsapp = () => {
    const num = toWaNumber(provider?.phone);
    if (!num) return;
    window.open(
      `https://wa.me/${num}?text=${encodeURIComponent(previewWa)}`,
      "_blank",
      "noopener,noreferrer",
    );
    toast.success("WhatsApp opened");
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Resend notification</DialogTitle>
          <DialogDescription>{requestTitle}</DialogDescription>
        </DialogHeader>

        {!providerId ? (
          <div className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
            No provider assigned yet. Assign one from the row action first.
          </div>
        ) : providerQ.isLoading ? (
          <div className="flex justify-center p-6">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : !provider ? (
          <div className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
            Provider not found.
          </div>
        ) : (
          <div className="grid lg:grid-cols-2 gap-4">
            <div className="space-y-3">
              <div className="rounded-md border p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{provider.name}</span>
                  {provider.trade ? <Badge variant="outline">{provider.trade}</Badge> : null}
                </div>
                <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  {provider.contact_person ? <span>{provider.contact_person}</span> : null}
                  {provider.email ? (
                    <span className="inline-flex items-center gap-1">
                      <Mail className="h-3 w-3" />
                      {provider.email}
                    </span>
                  ) : null}
                  {provider.phone ? (
                    <span className="inline-flex items-center gap-1">
                      <Phone className="h-3 w-3" />
                      {provider.phone}
                    </span>
                  ) : null}
                </div>
              </div>

              <div>
                <Label htmlFor="resend-msg">Notes for this update</Label>
                <Textarea
                  id="resend-msg"
                  rows={5}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Anything you want added to the branded template…"
                />
                <p className="text-xs text-muted-foreground mt-1">
                  Rendered into your{" "}
                  <a href="/admin/notification-branding" className="underline">
                    branded template
                  </a>{" "}
                  as {"{{notes}}"} / {"{{notes_block}}"} / {"{{notes_line}}"}.
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <PreviewEmail branding={branding} subject={previewSubject} body={previewEmail} />
              <PreviewWhatsapp body={previewWa} />
            </div>
          </div>
        )}

        <DialogFooter className="gap-2 sm:justify-between">
          <Button variant="outline" onClick={() => setOpen(false)}>
            Close
          </Button>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={openEmail}
              disabled={!provider?.email}
              title={provider?.email ? "" : "No email on file"}
            >
              <Mail className="h-4 w-4 mr-1" /> Email
            </Button>
            <Button
              onClick={openWhatsapp}
              disabled={!toWaNumber(provider?.phone)}
              title={provider?.phone ? "" : "No phone on file"}
              className="bg-success hover:bg-success text-success-foreground"
            >
              <MessageCircle className="h-4 w-4 mr-1" /> WhatsApp
            </Button>
            <Button
              onClick={() => {
                openEmail();
                openWhatsapp();
              }}
              disabled={!provider || (!provider.email && !toWaNumber(provider.phone))}
            >
              <Send className="h-4 w-4 mr-1" /> Both
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
