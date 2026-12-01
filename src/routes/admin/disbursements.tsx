import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/page-header";
import { CrudTable, useFkOptions, type FieldDef } from "@/components/crud-table";
import { Badge } from "@/components/ui/badge";

export const Route = createFileRoute("/admin/disbursements")({
  head: () => ({
    meta: [{ title: "Grow-Link Pay — Disbursements" }, { name: "robots", content: "noindex" }],
  }),
  component: Page,
});

type Row = {
  id: string;
  category: string;
  amount: number;
  status: string;
  scheduled_for: string | null;
  paid_at: string | null;
  reference: string | null;
  notes?: string | null;
};

function Page() {
  const bursaries = useFkOptions("bursaries", "id");
  const students = useFkOptions("students", "last_name");
  const fields: FieldDef[] = [
    {
      name: "bursary_id",
      label: "Bursary",
      type: "select",
      required: true,
      options: bursaries.data ?? [],
    },
    {
      name: "student_id",
      label: "Student",
      type: "select",
      required: true,
      options: students.data ?? [],
    },
    {
      name: "category",
      label: "Category",
      type: "select",
      required: true,
      options: [
        { value: "accommodation", label: "Accommodation" },
        { value: "transport", label: "Transport" },
        { value: "books", label: "Books" },
        { value: "living_allowance", label: "Living allowance" },
      ],
    },
    { name: "amount", label: "Amount (ZAR)", type: "number", step: "0.01", required: true },
    {
      name: "status",
      label: "Status",
      type: "select",
      defaultValue: "pending",
      options: [
        { value: "pending", label: "Pending" },
        { value: "paid", label: "Paid" },
        { value: "failed", label: "Failed" },
        { value: "reversed", label: "Reversed" },
      ],
    },
    { name: "scheduled_for", label: "Scheduled for", type: "date" },
    { name: "reference", label: "Reference" },
    { name: "notes", label: "Notes", type: "textarea" },
  ];
  const color = (s: string) =>
    s === "paid"
      ? "bg-success-soft text-success-ink"
      : s === "failed"
        ? "bg-destructive-soft text-destructive-soft-foreground"
        : s === "reversed"
          ? "bg-warning-soft text-warning"
          : "bg-muted text-foreground";
  return (
    <div>
      <PageHeader
        title="Grow-Link Pay"
        description="Fund payouts to students by category (accommodation, transport, books, allowances)."
      />
      <CrudTable<Row>
        table="disbursements"
        title="Disbursements"
        fields={fields}
        exportFilename="disbursements"
        exportColumns={[
          { header: "Category", value: (r) => r.category.replaceAll("_", " ") },
          { header: "Amount (ZAR)", value: (r) => Number(r.amount).toFixed(2) },
          { header: "Status", value: (r) => r.status },
          { header: "Scheduled", value: (r) => r.scheduled_for ?? "" },
          { header: "Paid at", value: (r) => r.paid_at ?? "" },
          { header: "Reference", value: (r) => r.reference ?? "" },
        ]}
        columns={[
          { header: "Category", render: (r) => r.category.replaceAll("_", " ") },
          {
            header: "Amount",
            render: (r) => (
              <span className="font-medium">R {Number(r.amount).toLocaleString("en-ZA")}</span>
            ),
          },
          {
            header: "Status",
            render: (r) => <Badge className={color(r.status)}>{r.status}</Badge>,
          },
          { header: "Scheduled", render: (r) => r.scheduled_for ?? "—" },
          { header: "Ref", render: (r) => r.reference ?? "—" },
        ]}
      />
    </div>
  );
}
