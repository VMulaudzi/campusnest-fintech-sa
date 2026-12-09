import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { Loader2, Store } from "lucide-react";
import { savePayMerchant } from "@/lib/pay-schedules.functions";
import type { MerchantType } from "@/lib/pay-schedules.server";
import type { Tables } from "@/integrations/supabase/types";

export const MERCHANT_TYPES = [
  { value: "accommodation", label: "Accommodation provider" },
  { value: "accommodation_provider", label: "Accommodation provider" },
  { value: "university", label: "University / institution" },
  { value: "books", label: "Books / bookshop" },
  { value: "computers", label: "Computers & devices" },
  { value: "canteen", label: "Canteen / meals" },
  { value: "transport", label: "Transport" },
  { value: "data", label: "Data & connectivity" },
  { value: "stationery", label: "Stationery" },
  { value: "other", label: "Other merchant" },
] as const;
const isMerchantType = (value: string): value is MerchantType =>
  MERCHANT_TYPES.some((type) => type.value === value);

const empty = {
  id: null as string | null,
  name: "",
  merchantType: "accommodation" as MerchantType,
  accommodationId: "",
  contactName: "",
  contactEmail: "",
  contactPhone: "",
  bankReference: "",
  status: "active",
};

export function PayMerchantsManager() {
  const qc = useQueryClient();
  const saveFn = useServerFn(savePayMerchant);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(empty);
  const [search, setSearch] = useState("");

  const merchants = useQuery({
    queryKey: ["glpay-merchants"],
    queryFn: async () => {
      const { data, error } = await supabase.from("pay_merchants").select("*").order("name");
      if (error) throw error;
      return data ?? [];
    },
  });

  const residences = useQuery({
    queryKey: ["glpay-merchant-residences"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("accommodations")
        .select("id, name")
        .order("name")
        .limit(500);
      if (error) throw error;
      return data ?? [];
    },
  });

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (merchants.data ?? []).filter(
      (m) =>
        !term ||
        [m.name, m.contact_name, m.contact_email, m.merchant_type].some((v: string | null) =>
          v?.toLowerCase().includes(term),
        ),
    );
  }, [merchants.data, search]);

  const save = useMutation({
    mutationFn: () =>
      saveFn({
        data: {
          id: form.id,
          name: form.name,
          merchantType: form.merchantType,
          accommodationId: form.accommodationId || null,
          ownerUserId: null,
          contactName: form.contactName.trim() || null,
          contactEmail: form.contactEmail.trim() || null,
          contactPhone: form.contactPhone.trim() || null,
          bankReference: form.bankReference.trim() || null,
          status: form.status,
        },
      }),
    onSuccess: () => {
      toast.success("Merchant saved.");
      setOpen(false);
      setForm(empty);
      qc.invalidateQueries({ queryKey: ["glpay-merchants"] });
    },
    onError: (error: unknown) =>
      toast.error(error instanceof Error ? error.message : "The merchant could not be saved."),
  });

  const edit = (m: Tables<"pay_merchants">) => {
    if (!isMerchantType(m.merchant_type)) {
      toast.error(`Unsupported merchant type: ${m.merchant_type}`);
      return;
    }
    setForm({
      id: m.id,
      name: m.name,
      merchantType: m.merchant_type,
      accommodationId: m.accommodation_id ?? "",
      contactName: m.contact_name ?? "",
      contactEmail: m.contact_email ?? "",
      contactPhone: m.contact_phone ?? "",
      bankReference: m.bank_reference ?? "",
      status: m.status,
    });
    setOpen(true);
  };

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle>Grow-Link Pay merchants</CardTitle>
          <CardDescription>
            Accommodation providers, bookshops, computer suppliers, canteens and any other merchant
            that can receive scheduled student payments.
          </CardDescription>
        </div>
        <div className="flex flex-wrap gap-2">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search merchants"
            className="w-full sm:w-56"
            aria-label="Search merchants"
          />
          <Dialog
            open={open}
            onOpenChange={(v) => {
              setOpen(v);
              if (!v) setForm(empty);
            }}
          >
            <DialogTrigger asChild>
              <Button>
                <Store className="mr-2 h-4 w-4" />
                Add merchant
              </Button>
            </DialogTrigger>
            <DialogContent className="max-h-[85vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle>{form.id ? "Edit merchant" : "Register a merchant"}</DialogTitle>
                <DialogDescription>
                  Merchants appear in the payment plan builder and receive release notices.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="m-name">Merchant name</Label>
                  <Input
                    id="m-name"
                    value={form.name}
                    onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Merchant type</Label>
                  <Select
                    value={form.merchantType}
                    onValueChange={(value) => {
                      if (isMerchantType(value))
                        setForm((current) => ({ ...current, merchantType: value }));
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {MERCHANT_TYPES.map((t) => (
                        <SelectItem key={t.value} value={t.value}>
                          {t.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {form.merchantType === "accommodation" && (
                  <div className="space-y-1.5">
                    <Label>Linked residence (optional)</Label>
                    <Select
                      value={form.accommodationId || "none"}
                      onValueChange={(v) =>
                        setForm((f) => ({ ...f, accommodationId: v === "none" ? "" : v }))
                      }
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Not linked" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Not linked</SelectItem>
                        {(residences.data ?? []).map((r) => (
                          <SelectItem key={r.id} value={r.id}>
                            {r.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="m-contact">Contact person</Label>
                    <Input
                      id="m-contact"
                      value={form.contactName}
                      onChange={(e) => setForm((f) => ({ ...f, contactName: e.target.value }))}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="m-email">Contact e-mail</Label>
                    <Input
                      id="m-email"
                      type="email"
                      value={form.contactEmail}
                      onChange={(e) => setForm((f) => ({ ...f, contactEmail: e.target.value }))}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="m-phone">Contact number</Label>
                    <Input
                      id="m-phone"
                      value={form.contactPhone}
                      onChange={(e) => setForm((f) => ({ ...f, contactPhone: e.target.value }))}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="m-bank">Bank reference</Label>
                    <Input
                      id="m-bank"
                      value={form.bankReference}
                      onChange={(e) => setForm((f) => ({ ...f, bankReference: e.target.value }))}
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label>Status</Label>
                  <Select
                    value={form.status}
                    onValueChange={(v) => setForm((f) => ({ ...f, status: v }))}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="active">Active</SelectItem>
                      <SelectItem value="suspended">Suspended</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setOpen(false)}>
                  Cancel
                </Button>
                <Button
                  onClick={() => save.mutate()}
                  disabled={save.isPending || !form.name.trim()}
                >
                  {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save merchant
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </CardHeader>
      <CardContent>
        {merchants.isLoading ? (
          <Skeleton className="h-24 w-full" />
        ) : rows.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            No merchants registered yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Merchant</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Contact</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell className="font-medium">{m.name}</TableCell>
                    <TableCell>
                      {MERCHANT_TYPES.find((t) => t.value === m.merchant_type)?.label ??
                        m.merchant_type}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {m.contact_name ?? "—"}
                      <br />
                      {m.contact_email ?? m.contact_phone ?? ""}
                    </TableCell>
                    <TableCell>
                      <Badge variant={m.status === "active" ? "secondary" : "outline"}>
                        {m.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button size="sm" variant="outline" onClick={() => edit(m)}>
                        Edit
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
  );
}
