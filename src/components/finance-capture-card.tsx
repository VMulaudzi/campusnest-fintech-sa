import { StampedCameraButton } from "@/components/stamped-camera";
import { GALLERY_PHOTO_REFUSED, photoTitle, refuseGalleryPhotos } from "@/lib/photo-stamp";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { FileText, Loader2, Plus, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { NoiLiveBreakdown, type SessionEntry } from "@/components/noi-live-breakdown";
import { categoryLabel, invoiceStoragePath, normaliseCustomCategory } from "@/lib/finance-categories";
import { compressImage } from "@/lib/image-compress";


const CUSTOM = "__custom__";
const ALL = "__all__";

export function FinanceCaptureCard({
  accommodations,
  defaultAccommodation,
  incomeCategories,
  expenseCategories,
  baseIncome = 0,
  baseExpense = 0,
  scopeLabel = "All visible residences",
}: {
  accommodations: Array<{ id: string; name: string }>;
  defaultAccommodation: string;
  incomeCategories: string[];
  expenseCategories: string[];
  baseIncome?: number;
  baseExpense?: number;
  scopeLabel?: string;
}) {
  const [session, setSession] = useState<SessionEntry[]>([]);
  const onCaptured = (e: SessionEntry) => setSession((prev) => [e, ...prev]);

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
      <Card>
        <CardHeader>
          <CardTitle>Add income & other expenses</CardTitle>
          <CardDescription>
            Rent invoices and maintenance job costs flow in automatically. Capture ancillary income and any other
            operating expense here — it feeds straight into NOI, budgets and forecasts.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs defaultValue="income">
            <TabsList>
              <TabsTrigger value="income">Income</TabsTrigger>
              <TabsTrigger value="expense">Other expenses</TabsTrigger>
            </TabsList>
            <TabsContent value="income" className="mt-4">
              <EntryForm
                direction="income"
                categories={incomeCategories}
                accommodations={accommodations}
                defaultAccommodation={defaultAccommodation}
                onCaptured={onCaptured}
              />
            </TabsContent>
            <TabsContent value="expense" className="mt-4">
              <EntryForm
                direction="expense"
                categories={expenseCategories}
                accommodations={accommodations}
                defaultAccommodation={defaultAccommodation}
                onCaptured={onCaptured}
              />
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>

      <NoiLiveBreakdown
        baseIncome={baseIncome}
        baseExpense={baseExpense}
        session={session}
        scopeLabel={scopeLabel}
      />
    </div>
  );
}

export function EntryForm({
  direction,
  categories,
  accommodations,
  defaultAccommodation,
  onCaptured,
}: {
  direction: "income" | "expense";
  categories: string[];
  accommodations: Array<{ id: string; name: string }>;
  defaultAccommodation: string;
  onCaptured: (entry: SessionEntry) => void;
}) {
  const qc = useQueryClient();
  const [accId, setAccId] = useState(defaultAccommodation);
  const [spread, setSpread] = useState<"split" | "each">("split");
  const [category, setCategory] = useState(categories[0] ?? "other");
  const [customCategory, setCustomCategory] = useState("");
  const [entryDate, setEntryDate] = useState(new Date().toISOString().slice(0, 10));
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [invoice, setInvoice] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  const pickInvoice = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/") && file.type !== "application/pdf") {
      toast.error("Use a photo or a PDF of the invoice");
      return;
    }
    if (refuseGalleryPhotos([file]).refused) { toast.error(GALLERY_PHOTO_REFUSED); return; }
    let f = file;
    if (file.type.startsWith("image/")) {
      try { f = await compressImage(file); } catch { f = file; }
    }
    if (f.size > 10 * 1024 * 1024) {
      toast.error("The invoice must be 10MB or smaller");
      return;
    }
    if (preview) URL.revokeObjectURL(preview);
    setInvoice(f);
    setPreview(f.type.startsWith("image/") ? URL.createObjectURL(f) : null);
  };
  const clearInvoice = () => {
    if (preview) URL.revokeObjectURL(preview);
    setInvoice(null);
    setPreview(null);
  };

  const isAll = accId === ALL;

  const save = useMutation({
    mutationFn: async () => {
      if (!accId) throw new Error("Pick a building");
      if (isAll && accommodations.length === 0) throw new Error("No buildings available");
      const finalCategory = category === CUSTOM ? normaliseCustomCategory(customCategory) : category;
      if (!finalCategory) throw new Error("Type a name for the new item");
      const value = Number(amount);
      if (!Number.isFinite(value) || value <= 0) throw new Error("Enter a valid amount");
      const { data: auth } = await supabase.auth.getUser();

      const targets = isAll ? accommodations.map((a) => a.id) : [accId];

      let invoicePath: string | null = null;
      if (invoice) {
        const path = invoiceStoragePath(targets[0]!, invoice.name);
        const { error: upErr } = await supabase.storage
          .from("finance-invoices")
          .upload(path, invoice, { contentType: invoice.type || "image/jpeg", upsert: false });
        if (upErr) throw new Error(`Invoice upload failed: ${upErr.message}`);
        invoicePath = path;
      }
      const per = isAll && spread === "split" ? Math.round((value / targets.length) * 100) / 100 : value;

      const rows = targets.map((id, i) => ({
        accommodation_id: id,
        direction,
        category: finalCategory,
        entry_date: entryDate,
        // absorb rounding drift on the last row when splitting
        amount:
          isAll && spread === "split" && i === targets.length - 1
            ? Math.round((value - per * (targets.length - 1)) * 100) / 100
            : per,
        description: description.trim() || null,
        created_by: auth.user?.id ?? null,
        invoice_path: invoicePath,
        invoice_file_name: invoice?.name ?? null,
      }));

      const { error } = await supabase.from("building_finance_entries").insert(rows);
      if (error) {
        if (invoicePath) void supabase.storage.from("finance-invoices").remove([invoicePath]);
        throw error;
      }
      return {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        direction,
        category: finalCategory,
        amount: rows.reduce((s, r) => s + r.amount, 0),
        building: isAll
          ? `All buildings (${targets.length})`
          : (accommodations.find((a) => a.id === accId)?.name ?? "Building"),
      } satisfies SessionEntry;
    },
    onSuccess: (entry) => {
      toast.success(direction === "income" ? "Income captured" : "Expense captured");
      onCaptured(entry);
      setAmount("");
      setDescription("");
      setCustomCategory("");
      clearInvoice();
      void qc.invalidateQueries({ queryKey: ["finance-entries"] });
      void qc.invalidateQueries({ queryKey: ["building-noi"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });


  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label>Building</Label>
          <Select value={accId} onValueChange={setAccId}>
            <SelectTrigger><SelectValue placeholder="Select a building" /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All buildings ({accommodations.length})</SelectItem>
              {accommodations.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label>Category</Label>
          <Select value={category} onValueChange={setCategory}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {categories.map((c) => <SelectItem key={c} value={c}>{categoryLabel(c)}</SelectItem>)}
              <SelectItem value={CUSTOM}>Other — create a new item…</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {isAll && (
        <div>
          <Label>Apply across buildings</Label>
          <Select value={spread} onValueChange={(v) => setSpread(v as "split" | "each")}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="split">Split the amount evenly</SelectItem>
              <SelectItem value="each">Post the full amount to each building</SelectItem>
            </SelectContent>
          </Select>
          <p className="mt-1 text-xs text-muted-foreground">
            Creates one entry per building ({accommodations.length}).
          </p>
        </div>
      )}


      {category === CUSTOM && (
        <div>
          <Label htmlFor={`${direction}-custom`}>New item name</Label>
          <Input
            id={`${direction}-custom`}
            value={customCategory}
            onChange={(e) => setCustomCategory(e.target.value)}
            placeholder={direction === "income" ? "e.g. vending machines" : "e.g. pest control"}
            maxLength={60}
          />
          <p className="mt-1 text-xs text-muted-foreground">Saved as its own category so you can pick it again next time.</p>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor={`${direction}-date`}>Date</Label>
          <Input id={`${direction}-date`} type="date" value={entryDate} onChange={(e) => setEntryDate(e.target.value)} />
        </div>
        <div>
          <Label htmlFor={`${direction}-amount`}>Amount (R)</Label>
          <Input
            id={`${direction}-amount`}
            type="number"
            min="0"
            step="0.01"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0.00"
          />
        </div>
      </div>

      <div>
        <Label htmlFor={`${direction}-notes`}>Description (optional)</Label>
        <Textarea
          id={`${direction}-notes`}
          rows={2}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder={direction === "income" ? "Reference, payer or notes" : "Supplier, invoice number or notes"}
        />
      </div>

      <div>
        <Label>Invoice photo (optional)</Label>
        {invoice ? (
          <div className="mt-1 flex items-center gap-3 rounded-md border p-2">
            {preview ? (
              <img src={preview} alt="Invoice preview" className="h-16 w-16 rounded object-cover" />
            ) : (
              <FileText className="h-8 w-8 text-muted-foreground" />
            )}
            <span className="min-w-0 flex-1 truncate text-sm">{photoTitle(invoice.name)}</span>
            <Button type="button" variant="ghost" size="icon" onClick={clearInvoice} aria-label="Remove invoice">
              <X className="h-4 w-4" />
            </Button>
          </div>
        ) : (
          <div className="mt-1 flex flex-wrap gap-2">
            <StampedCameraButton size="default" context="Building finance invoice" accommodationId={accId || null}
              onCapture={(f) => pickInvoice(f[0])} />
            <Button type="button" variant="outline" asChild>
              <label className="cursor-pointer">
                <FileText className="mr-2 h-4 w-4" /> Upload PDF
                <input
                  type="file"
                  accept="application/pdf"
                  className="sr-only"
                  onChange={(e) => { void pickInvoice(e.target.files?.[0]); e.target.value = ""; }}
                />
              </label>
            </Button>
          </div>
        )}
      </div>

      <div className="flex justify-end">
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}
          {direction === "income" ? "Add income" : "Add expense"}
        </Button>
      </div>
    </form>
  );
}
