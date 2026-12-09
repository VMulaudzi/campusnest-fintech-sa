import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Loader2, Save, RotateCcw, Palette, MessageCircle, Mail } from "lucide-react";
import {
  useNotificationBranding,
  DEFAULT_BRANDING,
  renderTemplate,
  TEMPLATE_TOKENS,
  type NotificationBranding,
  type TemplateVars,
} from "@/lib/notification-branding";

export const Route = createFileRoute("/admin/notification-branding")({
  ssr: false,
  head: () => ({ meta: [{ title: "Notification branding · Grow-Link Admin" }] }),
  component: NotificationBrandingPage,
});

const SAMPLE_VARS: TemplateVars = {
  title: "Leaking geyser in Room 214",
  ref: "MR-00042",
  status: "assigned",
  notes: "Access via reception. Tenant on site after 15:00.",
  provider_name: "Cape Plumbers Pty Ltd",
  provider_contact: "Sipho",
  completion_url: "https://your-site.example.com/complete/abc123-preview-token",
};

function NotificationBrandingPage() {
  const qc = useQueryClient();
  const brandingQ = useNotificationBranding();
  const [draft, setDraft] = useState<NotificationBranding | null>(null);

  useEffect(() => {
    if (brandingQ.data && !draft) setDraft(brandingQ.data);
  }, [brandingQ.data, draft]);

  const save = useMutation({
    mutationFn: async (b: NotificationBranding) => {
      const payload = {
        singleton: true,
        sender_name: b.sender_name,
        sign_off: b.sign_off,
        logo_url: b.logo_url || null,
        brand_color: b.brand_color,
        contact_email: b.contact_email || null,
        contact_phone: b.contact_phone || null,
        contact_site: b.contact_site || null,
        email_subject_template: b.email_subject_template,
        email_body_template: b.email_body_template,
        whatsapp_body_template: b.whatsapp_body_template,
      };
      const { error } = await (supabase as any)
        .from("notification_branding")
        .upsert(payload, { onConflict: "singleton" });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Branding saved");
      qc.invalidateQueries({ queryKey: ["notification-branding"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const b = draft ?? brandingQ.data ?? DEFAULT_BRANDING;
  const set = <K extends keyof NotificationBranding>(k: K, v: NotificationBranding[K]) =>
    setDraft({ ...b, [k]: v });

  const previewEmailSubject = useMemo(
    () => renderTemplate(b.email_subject_template, b, SAMPLE_VARS),
    [b],
  );
  const previewEmailBody = useMemo(
    () => renderTemplate(b.email_body_template, b, SAMPLE_VARS),
    [b],
  );
  const previewWhatsapp = useMemo(
    () => renderTemplate(b.whatsapp_body_template, b, SAMPLE_VARS),
    [b],
  );

  if (brandingQ.isLoading) {
    return (
      <div className="flex justify-center p-10">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="flex flex-wrap items-center gap-3 justify-between">
        <div>
          <h1 className="text-2xl font-semibold font-serif">Notification branding</h1>
          <p className="text-sm text-muted-foreground">
            Customize the WhatsApp and email templates used when notifying service providers.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setDraft({ ...DEFAULT_BRANDING, id: b.id })}>
            <RotateCcw className="h-4 w-4 mr-1" /> Reset to defaults
          </Button>
          <Button onClick={() => save.mutate(b)} disabled={save.isPending}>
            {save.isPending ? (
              <Loader2 className="h-4 w-4 mr-1 animate-spin" />
            ) : (
              <Save className="h-4 w-4 mr-1" />
            )}
            Save changes
          </Button>
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <Palette className="h-4 w-4" /> Brand
            </CardTitle>
            <CardDescription>Shown in every provider notification.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div>
              <Label>Sender name</Label>
              <Input value={b.sender_name} onChange={(e) => set("sender_name", e.target.value)} />
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <Label>Brand accent color</Label>
                <div className="flex gap-2">
                  <Input
                    type="color"
                    className="h-10 w-16 p-1"
                    value={b.brand_color}
                    onChange={(e) => set("brand_color", e.target.value)}
                  />
                  <Input
                    value={b.brand_color}
                    onChange={(e) => set("brand_color", e.target.value)}
                  />
                </div>
              </div>
              <div>
                <Label>Logo URL (email header)</Label>
                <Input
                  placeholder="https://…/logo.png"
                  value={b.logo_url ?? ""}
                  onChange={(e) => set("logo_url", e.target.value)}
                />
              </div>
            </div>
            <div>
              <Label>Sign-off</Label>
              <Textarea
                rows={2}
                value={b.sign_off}
                onChange={(e) => set("sign_off", e.target.value)}
              />
            </div>
            <div className="grid sm:grid-cols-3 gap-3">
              <div>
                <Label>Contact email</Label>
                <Input
                  value={b.contact_email ?? ""}
                  onChange={(e) => set("contact_email", e.target.value)}
                />
              </div>
              <div>
                <Label>Contact phone</Label>
                <Input
                  value={b.contact_phone ?? ""}
                  onChange={(e) => set("contact_phone", e.target.value)}
                />
              </div>
              <div>
                <Label>Website</Label>
                <Input
                  value={b.contact_site ?? ""}
                  onChange={(e) => set("contact_site", e.target.value)}
                />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Templates</CardTitle>
            <CardDescription>
              Use tokens like {"{{title}}"}, {"{{ref}}"}, {"{{provider_contact}}"}, {"{{sign_off}}"}
              .
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div>
              <Label>Email subject</Label>
              <Input
                value={b.email_subject_template}
                onChange={(e) => set("email_subject_template", e.target.value)}
              />
            </div>
            <div>
              <Label>Email body</Label>
              <Textarea
                rows={9}
                value={b.email_body_template}
                onChange={(e) => set("email_body_template", e.target.value)}
              />
            </div>
            <div>
              <Label>WhatsApp body</Label>
              <Textarea
                rows={7}
                value={b.whatsapp_body_template}
                onChange={(e) => set("whatsapp_body_template", e.target.value)}
              />
            </div>
            <div className="flex flex-wrap gap-1 pt-1">
              {TEMPLATE_TOKENS.map((t) => (
                <Badge
                  key={t}
                  variant="outline"
                  className="font-mono text-[10px]"
                >{`{{${t}}}`}</Badge>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <PreviewEmail branding={b} subject={previewEmailSubject} body={previewEmailBody} />
        <PreviewWhatsapp body={previewWhatsapp} />
      </div>
    </div>
  );
}

/**
 * Picks black or white ink for an arbitrary user-chosen brand colour so the
 * preview header stays readable. The brand colour is free-form data, not a
 * theme token, so it cannot rely on --primary-foreground.
 */
function readableInk(hex: string): string {
  const value = /^#?([0-9a-f]{6})$/i.exec(hex?.trim() ?? "");
  if (!value) return "#ffffff";
  const int = Number.parseInt(value[1], 16);
  const channels = [(int >> 16) & 255, (int >> 8) & 255, int & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  // contrast against white vs. against black — pick the better one
  return 1.05 / (luminance + 0.05) >= (luminance + 0.05) / 0.05 ? "#ffffff" : "#0b1120";
}

export function PreviewEmail({
  branding,
  subject,
  body,
}: {
  branding: NotificationBranding;
  subject: string;
  body: string;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg flex items-center gap-2">
          <Mail className="h-4 w-4" /> Email preview
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="rounded-lg border overflow-hidden bg-card">
          <div
            className="p-4 flex items-center gap-3"
            style={{ backgroundColor: branding.brand_color }}
          >
            {branding.logo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={branding.logo_url}
                alt="logo"
                className="h-8 w-auto rounded bg-card/20 p-0.5"
              />
            ) : (
              <div className="h-8 w-8 rounded bg-card/25" />
            )}
            <div
              className="font-semibold truncate"
              style={{ color: readableInk(branding.brand_color) }}
            >
              {branding.sender_name}
            </div>
          </div>
          <div className="p-4 space-y-2">
            <div className="text-xs uppercase tracking-wide text-muted-foreground">Subject</div>
            <div className="font-medium text-foreground">{subject}</div>
            <div className="text-xs uppercase tracking-wide text-muted-foreground pt-2">Body</div>
            <pre className="whitespace-pre-wrap text-sm text-foreground font-sans">{body}</pre>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export function PreviewWhatsapp({ body }: { body: string }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg flex items-center gap-2">
          <MessageCircle className="h-4 w-4 text-success-ink" /> WhatsApp preview
        </CardTitle>
      </CardHeader>
      <CardContent>
        {/*
          Deliberate replica of WhatsApp's own chrome, so these two colours are
          fixed brand-external values. Because the bubble never follows the
          theme, its ink is pinned too — text-foreground would flip to white in
          dark mode and vanish on the light-green bubble.
        */}
        <div className="rounded-lg p-4 min-h-[240px]" style={{ backgroundColor: "#e5ddd5" }}>
          <div
            className="max-w-[85%] ml-auto rounded-lg rounded-tr-none px-3 py-2 shadow"
            style={{ backgroundColor: "#dcf8c6" }}
          >
            <pre className="whitespace-pre-wrap text-sm font-sans" style={{ color: "#0b1120" }}>
              {body}
            </pre>
            <div className="text-[10px] text-right mt-1" style={{ color: "#4b5563" }}>
              now ✓✓
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
