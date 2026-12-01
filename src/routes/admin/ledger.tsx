import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/page-header";
import { CrudTable, useFkOptions, type FieldDef } from "@/components/crud-table";
import { Badge } from "@/components/ui/badge";

export const Route = createFileRoute("/admin/ledger")({
  head: () => ({ meta: [{ title: "Ledger — Grow-Link Admin" }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

type Row = {
  id: string; txn_date: string; direction: string; source: string;
  amount: number; description: string | null; reference: string | null;
};

function Page() {
  const funders = useFkOptions("funders", "name");
  const students = useFkOptions("students", "last_name");
  const accs = useFkOptions("accommodations", "name");
  const fields: FieldDef[] = [
    { name: "txn_date", label: "Transaction date", type: "date", required: true, defaultValue: new Date().toISOString().slice(0, 10) },
    { name: "direction", label: "Direction", type: "select", required: true, options: [
      { value: "income", label: "Income" }, { value: "expense", label: "Expense" },
    ]},
    { name: "source", label: "Source", type: "select", required: true, options: [
      { value: "funder_receipt", label: "Funder receipt" }, { value: "student_payment", label: "Student payment" },
      { value: "rent_income", label: "Rent income" }, { value: "disbursement", label: "Disbursement" },
      { value: "maintenance_payment", label: "Maintenance payment" }, { value: "service_fee", label: "Service fee" },
      { value: "other", label: "Other" },
    ]},
    { name: "amount", label: "Amount (ZAR)", type: "number", step: "0.01", required: true },
    { name: "description", label: "Description", type: "textarea" },
    { name: "funder_id", label: "Related funder", type: "select", options: funders.data ?? [] },
    { name: "student_id", label: "Related student", type: "select", options: students.data ?? [] },
    { name: "accommodation_id", label: "Related accommodation", type: "select", options: accs.data ?? [] },
    { name: "reference", label: "Reference" },
  ];
  return (
    <div>
      <PageHeader title="Ledger"
        description="All income and expenditure transactions. This is where recon reports draw from." />
      <CrudTable<Row>
        table="ledger_transactions" title="Ledger transactions" fields={fields}
        orderBy="txn_date"
        exportFilename="ledger-transactions"
        exportColumns={[
          { header: "Date", value: (r) => r.txn_date },
          { header: "Direction", value: (r) => r.direction },
          { header: "Source", value: (r) => r.source.replaceAll("_", " ") },
          { header: "Amount (ZAR)", value: (r) => Number(r.amount).toFixed(2) },
          { header: "Description", value: (r) => r.description ?? "" },
          { header: "Reference", value: (r) => r.reference ?? "" },
        ]}
        columns={[
          { header: "Date", render: (r) => r.txn_date },
          { header: "Direction", render: (r) => <Badge className={r.direction === "income" ? "bg-success-soft text-success-ink" : "bg-destructive-soft text-destructive-soft-foreground"}>{r.direction}</Badge> },
          { header: "Source", render: (r) => r.source.replaceAll("_", " ") },
          { header: "Amount", render: (r) => <span className="font-medium">R {Number(r.amount).toLocaleString("en-ZA")}</span> },
          { header: "Description", render: (r) => r.description ?? "—" },
          { header: "Ref", render: (r) => r.reference ?? "—" },
        ]}
      />
    </div>
  );
}
