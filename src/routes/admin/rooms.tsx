import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/page-header";
import { CrudTable, useFkOptions, type FieldDef } from "@/components/crud-table";

export const Route = createFileRoute("/admin/rooms")({
  head: () => ({ meta: [{ title: "Rooms — Grow-Link Admin" }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

type Row = {
  id: string; room_number: string; room_type: string; capacity: number;
  monthly_rate: number; is_available: boolean; accommodation_id: string;
};

function Page() {
  const accs = useFkOptions("accommodations", "name");
  const fields: FieldDef[] = [
    { name: "accommodation_id", label: "Accommodation", type: "select", required: true, options: accs.data ?? [] },
    { name: "room_number", label: "Room number", required: true },
    { name: "room_type", label: "Room type", type: "select", defaultValue: "single", options: [
      { value: "single", label: "Single" }, { value: "sharing_double", label: "Sharing (double)" },
      { value: "sharing_triple", label: "Sharing (triple)" }, { value: "ensuite", label: "En-suite" },
    ]},
    { name: "capacity", label: "Capacity", type: "number", defaultValue: 1 },
    { name: "monthly_rate", label: "Monthly rate (ZAR)", type: "number", step: "0.01", defaultValue: 0 },
    { name: "is_available", label: "Available", type: "boolean", defaultValue: true },
  ];
  return (
    <div>
      <PageHeader title="Rooms" description="Room inventory across all your accommodations." />
      <CrudTable<Row>
        table="rooms" title="Rooms" fields={fields}
        columns={[
          { header: "Room #", render: (r) => <span className="font-medium">{r.room_number}</span> },
          { header: "Type", render: (r) => r.room_type },
          { header: "Capacity", render: (r) => r.capacity },
          { header: "Rate", render: (r) => `R ${Number(r.monthly_rate).toLocaleString("en-ZA")}` },
          { header: "Available", render: (r) => r.is_available ? "Yes" : "No" },
        ]}
      />
    </div>
  );
}
