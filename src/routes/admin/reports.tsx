import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";

import { PageHeader } from "@/components/page-header";
import { DownloadsCenter } from "@/components/downloads-center";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/admin/reports")({
  head: () => ({
    meta: [
      { title: "Reports & templates — Grow-Link Admin" },
      { name: "description", content: "Download any Grow-Link list as CSV, Excel or PDF, plus blank bulk-import templates." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

const dateZA = (v?: string | null) => (v ? new Date(v).toLocaleDateString("en-ZA") : "");
const name = (s?: { first_name?: string | null; last_name?: string | null } | null) =>
  `${s?.first_name ?? ""} ${s?.last_name ?? ""}`.trim();

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;

function useRows(key: string, run: () => Promise<Row[]>) {
  return useQuery({ queryKey: ["admin-reports", key], queryFn: run, staleTime: 60_000 });
}

function Page() {
  const students = useRows("students", async () => {
    const { data, error } = await supabase
      .from("students")
      .select("id, first_name, last_name, student_number, email, phone, status, university_id, universities(name)")
      .order("last_name")
      .limit(5000);
    if (error) throw error;
    return data ?? [];
  });

  const applications = useRows("applications", async () => {
    const { data, error } = await supabase
      .from("applications")
      .select("id, created_at, status, funding_type, students(first_name,last_name,student_number,email), accommodations(name)")
      .order("created_at", { ascending: false })
      .limit(5000);
    if (error) throw error;
    return data ?? [];
  });

  const allocations = useRows("allocations", async () => {
    const { data, error } = await supabase
      .from("allocations")
      .select("id, lease_start, lease_end, monthly_rate, status, bed_label, students(first_name,last_name,student_number), rooms(room_number, accommodations(name))")
      .order("lease_start", { ascending: false })
      .limit(5000);
    if (error) throw error;
    return data ?? [];
  });

  const accommodations = useRows("accommodations", async () => {
    const { data, error } = await supabase
      .from("accommodations")
      .select("id, name, address, total_rooms, accreditation_status")
      .order("name")
      .limit(2000);
    if (error) throw error;
    return data ?? [];
  });

  const rooms = useRows("rooms", async () => {
    const { data, error } = await supabase
      .from("rooms")
      .select("id, room_number, room_type, capacity, monthly_rate, is_available, accommodations(name)")
      .order("room_number")
      .limit(5000);
    if (error) throw error;
    return data ?? [];
  });

  const maintenance = useRows("maintenance", async () => {
    const { data, error } = await supabase
      .from("maintenance_requests")
      .select("id, created_at, title, category, priority, status, reporter_name, rooms(room_number), accommodations(name)")
      .order("created_at", { ascending: false })
      .limit(5000);
    if (error) throw error;
    return data ?? [];
  });

  const invoices = useRows("invoices", async () => {
    const { data, error } = await supabase
      .from("invoices")
      .select("id, reference, period_month, due_date, amount, amount_paid, status, students(first_name,last_name), accommodations(name)")
      .order("period_month", { ascending: false })
      .limit(5000);
    if (error) throw error;
    return data ?? [];
  });

  const loading =
    students.isLoading || applications.isLoading || allocations.isLoading || maintenance.isLoading || invoices.isLoading;

  return (
    <div>
      <PageHeader
        title="Reports & templates"
        description="Download any Grow-Link list as CSV, Excel or PDF — plus blank templates for the bulk importers."
      />

      {loading && <p className="mb-4 text-sm text-muted-foreground">Loading your data…</p>}

      <DownloadsCenter
        description="Every list below exports as CSV, Excel or PDF. If your browser blocks the save, use the “Open or save” card that appears."
        datasets={[
          {
            key: "students",
            label: "Students",
            filename: "grow-link-students",
            rows: students.data ?? [],
            cols: [
              { header: "Student", value: (r: Row) => name(r) },
              { header: "Student no.", value: (r: Row) => r.student_number },
              { header: "Email", value: (r: Row) => r.email },
              { header: "Phone", value: (r: Row) => r.phone },
              { header: "Institution", value: (r: Row) => r.universities?.name ?? "" },
              { header: "Status", value: (r: Row) => r.status },
            ],
          },
          {
            key: "applications",
            label: "Student Housing applications",
            filename: "grow-link-applications",
            rows: applications.data ?? [],
            cols: [
              { header: "Submitted", value: (r: Row) => dateZA(r.created_at) },
              { header: "Student", value: (r: Row) => name(r.students) },
              { header: "Student no.", value: (r: Row) => r.students?.student_number ?? "" },
              { header: "Email", value: (r: Row) => r.students?.email ?? "" },
              { header: "Preferred residence", value: (r: Row) => r.accommodations?.name ?? "" },
              { header: "Funding", value: (r: Row) => r.funding_type ?? "" },
              { header: "Status", value: (r: Row) => r.status },
            ],
          },
          {
            key: "allocations",
            label: "Allocations",
            filename: "grow-link-allocations",
            rows: allocations.data ?? [],
            cols: [
              { header: "Student", value: (r: Row) => name(r.students) },
              { header: "Student no.", value: (r: Row) => r.students?.student_number ?? "" },
              { header: "Residence", value: (r: Row) => r.rooms?.accommodations?.name ?? "" },
              { header: "Room", value: (r: Row) => `${r.rooms?.room_number ?? ""}${r.bed_label ?? ""}` },
              { header: "Lease start", value: (r: Row) => r.lease_start },
              { header: "Lease end", value: (r: Row) => r.lease_end },
              { header: "Monthly rate", value: (r: Row) => Number(r.monthly_rate ?? 0) },
              { header: "Status", value: (r: Row) => r.status },
            ],
          },
          {
            key: "accommodations",
            label: "Accommodations",
            filename: "grow-link-accommodations",
            rows: accommodations.data ?? [],
            cols: [
              { header: "Residence", value: (r: Row) => r.name },
              { header: "Address", value: (r: Row) => r.address ?? "" },
              { header: "Rooms", value: (r: Row) => Number(r.total_rooms ?? 0) },
              { header: "Accreditation", value: (r: Row) => r.accreditation_status ?? "" },
            ],
          },
          {
            key: "rooms",
            label: "Rooms",
            filename: "grow-link-rooms",
            rows: rooms.data ?? [],
            cols: [
              { header: "Residence", value: (r: Row) => r.accommodations?.name ?? "" },
              { header: "Room", value: (r: Row) => r.room_number },
              { header: "Type", value: (r: Row) => r.room_type },
              { header: "Capacity", value: (r: Row) => Number(r.capacity ?? 0) },
              { header: "Monthly rate", value: (r: Row) => Number(r.monthly_rate ?? 0) },
              { header: "Available", value: (r: Row) => (r.is_available ? "Yes" : "No") },
            ],
          },
          {
            key: "maintenance",
            label: "Maintenance requests",
            filename: "grow-link-maintenance",
            rows: maintenance.data ?? [],
            cols: [
              { header: "Logged", value: (r: Row) => dateZA(r.created_at) },
              { header: "Residence", value: (r: Row) => r.accommodations?.name ?? "" },
              { header: "Room", value: (r: Row) => r.rooms?.room_number ?? "" },
              { header: "Title", value: (r: Row) => r.title },
              { header: "Category", value: (r: Row) => r.category },
              { header: "Priority", value: (r: Row) => r.priority },
              { header: "Status", value: (r: Row) => r.status },
              { header: "Reported by", value: (r: Row) => r.reporter_name ?? "" },
            ],
          },
          {
            key: "invoices",
            label: "Rental invoices",
            filename: "grow-link-invoices",
            rows: invoices.data ?? [],
            cols: [
              { header: "Reference", value: (r: Row) => r.reference ?? "" },
              { header: "Residence", value: (r: Row) => r.accommodations?.name ?? "" },
              { header: "Student", value: (r: Row) => name(r.students) },
              { header: "Period", value: (r: Row) => r.period_month },
              { header: "Due", value: (r: Row) => r.due_date },
              { header: "Amount", value: (r: Row) => Number(r.amount ?? 0) },
              { header: "Paid", value: (r: Row) => Number(r.amount_paid ?? 0) },
              { header: "Status", value: (r: Row) => r.status },
            ],
          },
        ]}
        templates={[
          {
            key: "students",
            label: "Students template",
            description: "Student master list for the bulk importer.",
            filename: "grow-link-students-template",
            headers: ["first_name", "last_name", "student_number", "email", "phone", "university_name"],
            sample: [["Thabo", "Mokoena", "202512345", "thabo@example.com", "0821234567", "University of Pretoria"]],
          },
          {
            key: "rooms",
            label: "Rooms template",
            description: "Room inventory per building, including shared beds (A/B).",
            filename: "grow-link-rooms-template",
            headers: ["accommodation_name", "room_number", "bed_label", "capacity", "monthly_rate", "room_type"],
            sample: [["Fulo 45 P", "101", "A", 2, 3500, "sharing"]],
          },
          {
            key: "allocations",
            label: "Allocations template",
            description: "Existing placements to load against rooms and beds.",
            filename: "grow-link-allocations-template",
            headers: ["student_number", "accommodation_name", "room_number", "bed_label", "lease_start", "lease_end", "monthly_rate"],
            sample: [["202512345", "Fulo 45 P", "101", "A", "2026-02-01", "2026-11-30", 3500]],
          },
          {
            key: "payments",
            label: "Payments template",
            description: "Bulk payment upload against rental invoices.",
            filename: "grow-link-payments-template",
            headers: ["invoice_reference", "student_number", "paid_at", "amount", "method", "reference"],
            sample: [["INV-0001", "202512345", "2026-02-03", 3500, "eft", "FNB-88213"]],
          },
        ]}
      />
    </div>
  );
}
