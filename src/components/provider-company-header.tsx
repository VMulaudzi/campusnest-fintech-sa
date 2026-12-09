import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Loader2, Mail, MapPin, Pencil, Phone, User2, Globe } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  VERIFICATION_STATUS_LABELS,
  type PartnerVerificationStatus,
} from "@/lib/partner-verification";

type ContactForm = {
  contact_person: string;
  contact_email: string;
  contact_phone: string;
  website: string;
  physical_address: string;
  province: string;
};

/**
 * Company identity banner for the residence provider console: large trading name
 * plus a contact box with the registered representative's details.
 */
export function ProviderCompanyHeader() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<ContactForm>({
    contact_person: "",
    contact_email: "",
    contact_phone: "",
    website: "",
    physical_address: "",
    province: "",
  });

  const q = useQuery({
    queryKey: ["provider-company-header"],
    queryFn: async () => {
      const { data: auth } = await supabase.auth.getUser();
      const uid = auth.user?.id;
      if (!uid) return null;
      const { data } = await supabase
        .from("partner_verifications")
        .select(
          "id, user_id, organization_name, contact_person, contact_email, contact_phone, website, physical_address, province, status",
        )
        .eq("user_id", uid)
        .eq("partner_kind", "accommodation_provider")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      return data ? { ...data, uid } : null;
    },
  });

  const save = useMutation({
    mutationFn: async () => {
      if (!q.data?.id) throw new Error("No provider profile to update.");
      if (!form.contact_person.trim()) throw new Error("Representative name is required.");
      if (
        form.contact_email.trim() &&
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.contact_email.trim())
      ) {
        throw new Error("Enter a valid email address.");
      }
      const { error } = await supabase.rpc("update_partner_contact", {
        _verification_id: q.data.id,
        _contact_person: form.contact_person.slice(0, 160),
        _contact_email: form.contact_email.slice(0, 255),
        _contact_phone: form.contact_phone.slice(0, 40),
        _website: form.website.slice(0, 255),
        _physical_address: form.physical_address.slice(0, 500),
        _province: form.province.slice(0, 80),
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: async () => {
      toast.success("Contact details updated");
      setOpen(false);
      await qc.invalidateQueries({ queryKey: ["provider-company-header"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const p = q.data;
  if (!p?.organization_name) return null;

  const startEdit = () => {
    setForm({
      contact_person: p.contact_person ?? "",
      contact_email: p.contact_email ?? "",
      contact_phone: p.contact_phone ?? "",
      website: p.website ?? "",
      physical_address: p.physical_address ?? "",
      province: p.province ?? "",
    });
    setOpen(true);
  };

  const rows: Array<{
    icon: React.ComponentType<{ className?: string }>;
    label: string;
    value: string | null;
  }> = [
    { icon: User2, label: "Representative", value: p.contact_person ?? null },
    { icon: Mail, label: "Email", value: p.contact_email ?? null },
    { icon: Phone, label: "Phone", value: p.contact_phone ?? null },
    { icon: Globe, label: "Website", value: p.website ?? null },
    {
      icon: MapPin,
      label: "Address",
      value: [p.physical_address, p.province].filter(Boolean).join(", ") || null,
    },
  ].filter((r) => r.value);

  return (
    <Card className="mb-6 overflow-hidden border-primary/20">
      <CardContent className="flex flex-col gap-6 p-5 sm:p-6 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <div className="rounded-lg bg-primary/10 p-2.5 text-primary shrink-0">
            <Building2 className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">
              Accommodation provider
            </p>
            <h2 className="font-serif text-2xl font-semibold tracking-tight break-words sm:text-3xl md:text-4xl">
              {p.organization_name}
            </h2>
            {p.status && (
              <Badge variant="secondary" className="mt-2 text-[11px] font-normal">
                {VERIFICATION_STATUS_LABELS[p.status as PartnerVerificationStatus] ?? p.status}
              </Badge>
            )}
          </div>
        </div>

        <div className="w-full rounded-lg border border-border bg-muted/40 p-4 lg:max-w-sm">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Contact details
            </p>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2"
              onClick={startEdit}
              aria-label="Edit contact details"
            >
              <Pencil className="mr-1 h-3.5 w-3.5" aria-hidden />
              Edit
            </Button>
          </div>
          {rows.length > 0 ? (
            <dl className="space-y-2">
              {rows.map((r) => (
                <div key={r.label} className="flex items-start gap-2 text-sm">
                  <r.icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                  <dt className="sr-only">{r.label}</dt>
                  <dd className="min-w-0 break-words">{r.value}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground">No contact details captured yet.</p>
          )}
        </div>
      </CardContent>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit contact details</DialogTitle>
            <DialogDescription>
              Update the representative, contact details and address for {p.organization_name}.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            <div className="grid gap-1.5">
              <Label htmlFor="pch-person">Representative</Label>
              <Input
                id="pch-person"
                value={form.contact_person}
                maxLength={160}
                onChange={(e) => setForm((f) => ({ ...f, contact_person: e.target.value }))}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="pch-email">Email</Label>
                <Input
                  id="pch-email"
                  type="email"
                  value={form.contact_email}
                  maxLength={255}
                  onChange={(e) => setForm((f) => ({ ...f, contact_email: e.target.value }))}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="pch-phone">Phone</Label>
                <Input
                  id="pch-phone"
                  value={form.contact_phone}
                  maxLength={40}
                  onChange={(e) => setForm((f) => ({ ...f, contact_phone: e.target.value }))}
                />
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="pch-website">Website</Label>
              <Input
                id="pch-website"
                value={form.website}
                maxLength={255}
                onChange={(e) => setForm((f) => ({ ...f, website: e.target.value }))}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="pch-address">Physical address</Label>
              <Textarea
                id="pch-address"
                rows={2}
                value={form.physical_address}
                maxLength={500}
                onChange={(e) => setForm((f) => ({ ...f, physical_address: e.target.value }))}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="pch-province">Province</Label>
              <Input
                id="pch-province"
                value={form.province}
                maxLength={80}
                onChange={(e) => setForm((f) => ({ ...f, province: e.target.value }))}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={save.isPending}>
              Cancel
            </Button>
            <Button onClick={() => save.mutate()} disabled={save.isPending}>
              {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              Save changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
