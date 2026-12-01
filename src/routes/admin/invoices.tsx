import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/page-header";
import { CrudTable, useFkOptions, type FieldDef } from "@/components/crud-table";
import { Badge } from "@/components/ui/badge";
import { PaymentCsvImport } from "@/components/payment-csv-import";

export const Route = createFileRoute("/admin/invoices")({
  head: () => ({ meta: [{ title: "Rental invoices — Grow-Link Admin" }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

type Row = {
  id: string;
  reference: string | null;
  period_month: string;
  issue_date: string;
  due_date: string | null;
  amount: number;
  amount_paid: number;
  status: string;
  notes: string | null;
  student: { first_name: string; last_name: string } | null;
  accommodation: { name: string } | null;
};

const STATUS = [
  { value: "draft", label: "Draft" },
  { value: "issued", label: "Issued" },
  { value: "part_paid", label: "Partly paid" },
  { value: "paid", label: "Paid" },
  { value: "overdue", label: "Overdue" },
  { value: "cancelled", label: "Cancelled" },
];

const TONE: Record<string, string> = {
  draft: "bg-muted text-foreground",
  issued: "bg-info-soft text-info",
  part_paid: "bg-warning-soft text-warning",
  paid: "bg-success-soft text-success-ink",
  overdue: "bg-destructive/10 text-destructive",
  cancelled: "bg-muted text-muted-foreground",
};

const money = (n: number) => `R${Number(n ?? 0).toLocaleString("en-ZA", { minimumFractionDigits: 2 })}`;

function Page() {
  const students = useFkOptions("students", "last_name");
  const accommodations = useFkOptions("accommodations", "name");

  const fields: FieldDef[] = [
    { name: "student_id", label: "Student", type: "select", required: true, options: students.data ?? [] },
    { name: "accommodation_id", label: "Accommodation", type: "select", options: accommodations.data ?? [] },
    { name: "period_month", label: "Period (first of month)", type: "date", required: true },
    { name: "issue_date", label: "Issue date", type: "date" },
    { name: "due_date", label: "Due date", type: "date" },
    { name: "amount", label: "Amount (R)", type: "number", step: "0.01", required: true },
    { name: "amount_paid", label: "Amount paid (R)", type: "number", step: "0.01", defaultValue: 0 },
    { name: "reference", label: "Reference" },
    { name: "status", label: "Status", type: "select", options: STATUS, defaultValue: "draft" },
    { name: "notes", label: "Notes", type: "textarea" },
  ];

  return (
    <div>
      <PageHeader
        title="Rental invoices"
        description="Monthly rent invoices per student allocation for managed residences. Track issued, part-paid and overdue balances."
      />
      <PaymentCsvImport />
      <CrudTable<Row>
        table="invoices"
        title="Invoices"
        fields={fields}
        orderBy="period_month"
        select="*, student:students(first_name, last_name), accommodation:accommodations(name)"
        searchText={(r) => `${r.reference ?? ""} ${r.student?.first_name ?? ""} ${r.student?.last_name ?? ""} ${r.accommodation?.name ?? ""}`}
        searchPlaceholder="Search reference, student, building…"
        filters={[{ key: "status", label: "Status", options: STATUS, match: (r, v) => r.status === v }]}
        exportFilename="rental-invoices"
        exportColumns={[
          { header: "Reference", value: (r) => r.reference ?? "" },
          { header: "Student", value: (r) => `${r.student?.first_name ?? ""} ${r.student?.last_name ?? ""}`.trim() },
          { header: "Building", value: (r) => r.accommodation?.name ?? "" },
          { header: "Period", value: (r) => r.period_month },
          { header: "Amount", value: (r) => r.amount },
          { header: "Paid", value: (r) => r.amount_paid },
          { header: "Status", value: (r) => r.status },
        ]}
        columns={[
          { header: "Reference", render: (r) => <span className="font-medium">{r.reference ?? r.id.slice(0, 8)}</span> },
          { header: "Student", render: (r) => r.student ? `${r.student.first_name} ${r.student.last_name}` : "—" },
          { header: "Building", render: (r) => r.accommodation?.name ?? "—" },
          { header: "Period", render: (r) => new Date(r.period_month).toLocaleDateString("en-ZA", { month: "short", year: "numeric" }) },
          { header: "Due", render: (r) => r.due_date ? new Date(r.due_date).toLocaleDateString("en-ZA") : "—" },
          { header: "Amount", render: (r) => money(r.amount) },
          { header: "Outstanding", render: (r) => money(Number(r.amount) - Number(r.amount_paid ?? 0)) },
          { header: "Status", render: (r) => (
            <Badge className={TONE[r.status] ?? "bg-muted"}>{STATUS.find((s) => s.value === r.status)?.label ?? r.status}</Badge>
          ) },
        ]}
      />
    </div>
  );
}
