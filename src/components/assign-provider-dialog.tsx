import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import {
  UserPlus,
  Search,
  Mail,
  Phone,
  Loader2,
  CircleCheck,
  Sparkles,
  MessageCircle,
} from "lucide-react";
import {
  useNotificationBranding,
  renderTemplate,
  DEFAULT_BRANDING,
} from "@/lib/notification-branding";
import { PreviewEmail, PreviewWhatsapp } from "@/routes/admin/notification-branding";
import { useServerFn } from "@tanstack/react-start";
import { notifyAssignedProvider } from "@/lib/provider-notify.functions";
import { useProviderNotificationSettings } from "@/lib/provider-notification-settings";

// Strip everything except digits; drop leading zeros (wa.me expects country code + number, no +)
export const toWaNumber = (raw: string | null | undefined) => {
  if (!raw) return "";
  const digits = raw.replace(/\D/g, "").replace(/^0+/, "");
  return digits;
};

const CATEGORY_TRADE_HINTS: Record<string, string[]> = {
  electrical: ["electric", "electrician"],
  plumbing: ["plumb"],
  hot_water: ["plumb", "geyser", "electric"],
  cleaning: ["clean"],
  waste: ["waste", "refuse", "clean"],
  doors_windows: ["carpent", "locksmith", "glaz"],
  appliances: ["appliance", "electric"],
  carpentry: ["carpent"],
  security: ["security", "alarm", "cctv"],
  other: [],
};

type Provider = {
  id: string;
  name: string;
  trade: string | null;
  contact_person: string | null;
  email: string | null;
  phone: string | null;
  hourly_rate: number | null;
  is_active: boolean;
};

export function AssignProviderDialog({
  requestId,
  requestTitle,
  category,
  currentProviderId,
  currentDueAt,
  trigger,
}: {
  requestId: string;
  requestTitle: string;
  category: string;
  currentProviderId: string | null;
  currentDueAt?: string | null;
  trigger?: React.ReactNode;
}) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<string | null>(currentProviderId);
  const [note, setNote] = useState("");
  const [dueAt, setDueAt] = useState(() => {
    if (!currentDueAt) return "";
    const date = new Date(currentDueAt);
    if (Number.isNaN(date.getTime())) return "";
    const offset = date.getTimezoneOffset() * 60_000;
    return new Date(date.getTime() - offset).toISOString().slice(0, 16);
  });
  const [emailProvider, setEmailProvider] = useState(true);
  const [whatsappProvider, setWhatsappProvider] = useState(true);
  const meQ = useQuery({
    enabled: open,
    queryKey: ["auth-user-id"],
    queryFn: async () => (await supabase.auth.getUser()).data.user?.id ?? null,
  });
  const prefsQ = useProviderNotificationSettings(open ? meQ.data : null);
  // Seed the channel toggles from the residence owner's saved preference.
  useEffect(() => {
    if (!open || !prefsQ.data) return;
    setEmailProvider(prefsQ.data.channels.includes("email"));
    setWhatsappProvider(prefsQ.data.channels.includes("whatsapp"));
  }, [open, prefsQ.data]);
  const brandingQ = useNotificationBranding();
  const branding = brandingQ.data ?? DEFAULT_BRANDING;

  const providersQ = useQuery({
    enabled: open,
    queryKey: ["service-providers-active"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("service_providers")
        .select("id, name, trade, contact_person, email, phone, hourly_rate, is_active")
        .eq("is_active", true)
        .order("name");
      if (error) throw error;
      return (data ?? []) as Provider[];
    },
  });

  // Providers the landlord marked as preferred float to the top of the list.
  const preferredQ = useQuery({
    enabled: open,
    queryKey: ["provider-preferences"],
    queryFn: async () => {
      const { data, error } = await supabase.from("provider_preferences").select("id, provider_id");
      if (error) throw error;
      return data ?? [];
    },
  });
  const preferredIds = useMemo(
    () => new Set((preferredQ.data ?? []).map((p) => p.provider_id)),
    [preferredQ.data],
  );

  const hints = CATEGORY_TRADE_HINTS[category] ?? [];
  const matches = (p: Provider) => {
    const t = (p.trade ?? "").toLowerCase();
    return hints.some((h) => t.includes(h));
  };

  const filtered = useMemo(() => {
    const list = providersQ.data ?? [];
    const query = q.trim().toLowerCase();
    const filteredByQ = query
      ? list.filter((p) =>
          [p.name, p.trade, p.contact_person, p.email].some((v) =>
            v?.toLowerCase().includes(query),
          ),
        )
      : list;
    return [...filteredByQ].sort(
      (a, b) =>
        Number(preferredIds.has(b.id)) - Number(preferredIds.has(a.id)) ||
        Number(matches(b)) - Number(matches(a)),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [providersQ.data, q, category, preferredIds]);

  const chosen = (providersQ.data ?? []).find((p) => p.id === selected) ?? null;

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

  const vars = useMemo(
    () => ({
      title: requestTitle,
      ref: requestId,
      status: "assigned",
      notes: note,
      provider_name: chosen?.name ?? "Provider",
      provider_contact: chosen?.contact_person ?? chosen?.name ?? "there",
      completion_url: completionUrl,
    }),
    [requestId, requestTitle, note, chosen, completionUrl],
  );

  const previewSubject = renderTemplate(branding.email_subject_template, branding, vars);
  const previewEmail = renderTemplate(branding.email_body_template, branding, vars);
  const previewWa = renderTemplate(branding.whatsapp_body_template, branding, vars);

  const notifyProvider = useServerFn(notifyAssignedProvider);

  const assign = useMutation({
    mutationFn: async () => {
      if (!selected) throw new Error("Choose a provider");
      const { error } = await supabase
        .from("maintenance_requests")
        .update({
          assigned_provider_id: selected,
          status: "assigned",
          due_at: dueAt ? new Date(dueAt).toISOString() : null,
        })
        .eq("id", requestId);
      if (error) throw error;

      const channels: Array<"email" | "whatsapp"> = [
        ...(emailProvider ? (["email"] as const) : []),
        ...(whatsappProvider ? (["whatsapp"] as const) : []),
      ];
      if (channels.length === 0) return null;

      // Automatic notification with the full job details + due date.
      const res = await notifyProvider({
        data: { requestId, notes: note.trim() || undefined, channels },
      });

      // Fall back to a manual draft for any channel that couldn't be delivered.
      if (emailProvider && !res.email.sent && chosen?.email) {
        const url = `mailto:${encodeURIComponent(chosen.email)}?subject=${encodeURIComponent(previewSubject)}&body=${encodeURIComponent(previewEmail)}`;
        window.open(url, "_blank");
      }
      const waNumber = toWaNumber(chosen?.phone);
      if (whatsappProvider && !res.whatsapp.sent && waNumber) {
        const waUrl = `https://wa.me/${waNumber}?text=${encodeURIComponent(previewWa)}`;
        window.open(waUrl, "_blank", "noopener,noreferrer");
      }
      return res;
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["table", "maintenance_requests"] });
      const delivered = [
        res?.email.sent ? "email" : null,
        res?.whatsapp.sent ? "WhatsApp" : null,
      ].filter(Boolean);
      if (delivered.length)
        toast.success(`Provider assigned — notified by ${delivered.join(" and ")}`);
      else toast.success("Provider assigned");
      const issues = [res?.email.reason, res?.whatsapp.reason].filter(Boolean) as string[];
      if (issues.length) toast.info(issues.join(" "));
      setOpen(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button variant="ghost" size="icon" title="Assign provider">
            <UserPlus className="h-4 w-4" />
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Assign a service provider</DialogTitle>
          <DialogDescription>{requestTitle}</DialogDescription>
        </DialogHeader>

        <div className="grid lg:grid-cols-2 gap-4">
          <div className="space-y-3">
            <div className="relative">
              <Search className="h-4 w-4 absolute left-2 top-2.5 text-muted-foreground" />
              <Input
                className="pl-8"
                placeholder="Search by name, trade, contact…"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </div>
            {hints.length > 0 ? (
              <p className="text-xs text-muted-foreground flex items-center gap-1">
                <Sparkles className="h-3 w-3" /> Suggested: {hints.join(", ")}
              </p>
            ) : null}

            <div className="border rounded-md divide-y max-h-[38vh] overflow-y-auto">
              {providersQ.isLoading ? (
                <div className="p-6 flex justify-center">
                  <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                </div>
              ) : filtered.length === 0 ? (
                <div className="p-6 text-center text-sm text-muted-foreground">
                  No active service providers. Add one under Admin → Providers first.
                </div>
              ) : (
                filtered.map((p) => {
                  const isSel = selected === p.id;
                  const isMatch = matches(p);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setSelected(p.id)}
                      className={`w-full text-left p-3 flex items-start gap-3 transition ${isSel ? "bg-primary/5" : "hover:bg-muted/40"}`}
                    >
                      <div
                        className={`mt-0.5 h-4 w-4 rounded-full border flex items-center justify-center ${isSel ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/40"}`}
                      >
                        {isSel ? <CircleCheck className="h-3 w-3" /> : null}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium">{p.name}</span>
                          {p.trade ? <Badge variant="outline">{p.trade}</Badge> : null}
                          {isMatch ? (
                            <Badge className="bg-success-soft text-success-ink border-success-soft">
                              match
                            </Badge>
                          ) : null}
                          {p.id === currentProviderId ? (
                            <Badge variant="secondary">current</Badge>
                          ) : null}
                        </div>
                        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                          {p.contact_person ? <span>{p.contact_person}</span> : null}
                          {p.email ? (
                            <span className="inline-flex items-center gap-1">
                              <Mail className="h-3 w-3" />
                              {p.email}
                            </span>
                          ) : null}
                          {p.phone ? (
                            <span className="inline-flex items-center gap-1">
                              <Phone className="h-3 w-3" />
                              {p.phone}
                            </span>
                          ) : null}
                          {p.hourly_rate != null ? (
                            <span>R{Number(p.hourly_rate).toFixed(2)}/hr</span>
                          ) : null}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            <div>
              <Label htmlFor="assign-note">Note for provider (optional)</Label>
              <Textarea
                id="assign-note"
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Access instructions, urgency, contact on site…"
              />
            </div>

            <div>
              <Label htmlFor="assign-due">Due date and time</Label>
              <Input
                id="assign-due"
                type="datetime-local"
                value={dueAt}
                onChange={(e) => setDueAt(e.target.value)}
              />
            </div>

            <div className="flex items-center gap-2">
              <Checkbox
                id="notify"
                checked={emailProvider}
                onCheckedChange={(v) => setEmailProvider(!!v)}
              />
              <Label htmlFor="notify" className="text-sm font-normal">
                Email the job details &amp; due date{" "}
                {chosen?.email ? (
                  `(${chosen.email})`
                ) : (
                  <span className="text-muted-foreground">— no email on file</span>
                )}
              </Label>
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                id="notify-wa"
                checked={whatsappProvider}
                onCheckedChange={(v) => setWhatsappProvider(!!v)}
              />
              <Label
                htmlFor="notify-wa"
                className="text-sm font-normal inline-flex items-center gap-1"
              >
                <MessageCircle className="h-3.5 w-3.5 text-success-ink" />
                WhatsApp the job details &amp; due date{" "}
                {chosen?.phone ? (
                  `(${chosen.phone})`
                ) : (
                  <span className="text-muted-foreground">— no phone on file</span>
                )}
              </Label>
            </div>
            <p className="text-xs text-muted-foreground">
              Notifications are sent automatically and include the reference, building, room/area,
              reporter, priority and due date. If a channel isn’t connected, a draft opens for you
              instead.
            </p>
          </div>

          <div className="space-y-3">
            <div className="text-xs text-muted-foreground">
              Live preview using your branding.{" "}
              <a href="/admin/notification-branding" className="underline">
                Edit templates
              </a>
            </div>
            <PreviewEmail branding={branding} subject={previewSubject} body={previewEmail} />
            <PreviewWhatsapp body={previewWa} />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={() => assign.mutate()} disabled={!selected || assign.isPending}>
            {assign.isPending ? (
              <Loader2 className="h-4 w-4 mr-1 animate-spin" />
            ) : (
              <UserPlus className="h-4 w-4 mr-1" />
            )}
            Assign & send
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
