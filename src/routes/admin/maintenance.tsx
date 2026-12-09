import { ProviderMaintenanceRequestDialog } from "@/components/provider-maintenance-request-dialog";
import { createFileRoute, Link } from "@tanstack/react-router";
import { PageHeader } from "@/components/page-header";
import { CrudTable, useFkOptions, type FieldDef } from "@/components/crud-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AssignProviderDialog } from "@/components/assign-provider-dialog";
import { ResendNotificationDialog } from "@/components/resend-notification-dialog";
import { MaintenanceWorkflowDialog } from "@/components/maintenance-workflow-dialog";
import { MaintenancePhotosDialog } from "@/components/maintenance-photos-dialog";
import { MaintenanceCostsDialog } from "@/components/maintenance-costs-dialog";
import { MessageTimelineDialog } from "@/components/message-timeline-dialog";
import { MaintenanceQuotesDialog } from "@/components/maintenance-quotes-dialog";
import { JobDocumentsDialog } from "@/components/job-documents-dialog";
import { RateContractorButton } from "@/components/contractor-reviews";
import { JobStatusTimeline } from "@/components/job-status-timeline";
import { CloseIssueDialog } from "@/components/close-issue-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  UserPlus,
  FileSpreadsheet,
  Download,
  Send,
  ClipboardCheck,
  Camera,
  ReceiptText,
  History,
  Activity,
  FileSignature,
  CircleX,
} from "lucide-react";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { downloadCSV, downloadPDF, type ExportCol } from "@/lib/table-export";
import { useCan } from "@/lib/rbac";
import { formatDateTimeSA, formatDueDate, isNewRequest, isOverdue } from "@/lib/dates";
import { useQuery } from "@tanstack/react-query";

export const Route = createFileRoute("/admin/maintenance")({
  head: () => ({
    meta: [{ title: "Maintenance — Grow-Link Admin" }, { name: "robots", content: "noindex" }],
  }),
  component: Page,
});

type Row = {
  id: string;
  title: string;
  priority: string;
  status: string;
  category: string;
  area_type: string;
  common_area: string | null;
  reporter_role: string;
  reporter_name: string | null;
  assigned_provider_id: string | null;
  quoted_cost: number | null;
  final_cost: number | null;
  quote_amount: number | null;
  quote_notes: string | null;
  quote_status: string | null;
  quote_submitted_at: string | null;
  job_card_number: string | null;
  invoice_number: string | null;
  invoice_submitted_at: string | null;
  payment_request_id: string | null;
  due_at: string | null;
  completed_at: string | null;
  assigned_at: string | null;
  scheduled_for: string | null;
  work_started_at: string | null;
  completion_approved_at: string | null;
  completion_approval_notes: string | null;
  provider_notes: string | null;
  completed_by_name: string | null;
  created_at: string;
  photo_paths: string[] | null;
  completion_submitted_at: string | null;
  quote_decided_at: string | null;
  paid_at: string | null;

  service_providers: { name: string; trade: string | null } | null;
};

const CATEGORY_OPTIONS = [
  { value: "electrical", label: "Electrical" },
  { value: "plumbing", label: "Plumbing" },
  { value: "hot_water", label: "Hot water" },
  { value: "cleaning", label: "Cleaning" },
  { value: "waste", label: "Waste & bins" },
  { value: "doors_windows", label: "Doors & windows" },
  { value: "appliances", label: "Appliances" },
  { value: "carpentry", label: "Carpentry" },
  { value: "security", label: "Security" },
  { value: "ict", label: "ICT" },
  { value: "other", label: "Other" },
];

const STATUS_OPTIONS = [
  { value: "open", label: "Open" },
  { value: "assigned", label: "Assigned" },
  { value: "in_progress", label: "In progress" },
  { value: "awaiting_parts", label: "Awaiting parts" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
  { value: "paid", label: "Paid" },
];

function Page() {
  const qc = useQueryClient();
  const accs = useFkOptions("accommodations", "name");
  const { roles, isSuper } = useCan();
  // A provider may only log requests against residences they own (enforced by RLS too).
  const providerOnly =
    !isSuper &&
    roles.includes("accommodation_provider") &&
    !roles.some((r) => ["campus_admin", "manager", "university_staff"].includes(r));
  // Owners AND the team members / delegates an owner has given access to.
  const ownAccs = useQuery({
    enabled: providerOnly,
    queryKey: ["my-maintenance-buildings"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("my_maintenance_buildings");
      if (error) throw error;
      return ((data ?? []) as { id: string; name: string }[]).map((a) => ({
        value: a.id,
        label: a.name,
      }));
    },
  });
  const buildingOptions = providerOnly ? (ownAccs.data ?? []) : (accs.data ?? []);
  const rooms = useFkOptions("rooms", "room_number");
  const students = useFkOptions("students", "last_name");
  const providers = useFkOptions("service_providers", "name");
  const fields: FieldDef[] = [
    {
      name: "accommodation_id",
      label: "Building",
      type: "select",
      required: true,
      options: buildingOptions,
    },
    {
      name: "area_type",
      label: "Area",
      type: "select",
      defaultValue: "room",
      options: [
        { value: "room", label: "Room" },
        { value: "common_area", label: "Common area" },
      ],
    },
    { name: "room_id", label: "Room", type: "select", options: rooms.data ?? [] },
    { name: "common_area", label: "Common area label", type: "text" },
    {
      name: "category",
      label: "Category",
      type: "select",
      required: true,
      defaultValue: "other",
      options: CATEGORY_OPTIONS,
    },
    {
      name: "reporter_role",
      label: "Reporter role",
      type: "select",
      required: true,
      defaultValue: providerOnly ? "staff" : "student",
      options: [
        { value: "student", label: "Student" },
        { value: "house_rep", label: "House rep" },
        { value: "staff", label: "Staff" },
      ],
    },
    { name: "reporter_name", label: "Reporter name", type: "text" },
    { name: "reporter_contact", label: "Reporter email", type: "text" },
    {
      name: "student_id",
      label: "Linked student (optional)",
      type: "select",
      options: students.data ?? [],
    },
    { name: "title", label: "Title", required: true },
    { name: "description", label: "Description", type: "textarea" },
    {
      name: "priority",
      label: "Priority",
      type: "select",
      defaultValue: "medium",
      options: [
        { value: "low", label: "Low" },
        { value: "medium", label: "Medium" },
        { value: "high", label: "High" },
        { value: "urgent", label: "Urgent" },
      ],
    },
    {
      name: "status",
      label: "Status",
      type: "select",
      defaultValue: "open",
      options: [
        { value: "open", label: "Open" },
        { value: "assigned", label: "Assigned" },
        { value: "in_progress", label: "In progress" },
        { value: "awaiting_parts", label: "Awaiting parts" },
        { value: "completed", label: "Completed" },
        { value: "cancelled", label: "Cancelled" },
        { value: "paid", label: "Paid" },
      ],
    },
    {
      name: "assigned_provider_id",
      label: "Assigned provider",
      type: "select",
      options: providers.data ?? [],
    },
    { name: "due_at", label: "Due date", type: "date" },
    { name: "scheduled_for", label: "Visit booked for", type: "date" },
    { name: "quoted_cost", label: "Quoted cost (ZAR)", type: "number", step: "0.01" },
    { name: "final_cost", label: "Final cost (ZAR)", type: "number", step: "0.01" },
  ];
  const pColor = (p: string) =>
    p === "urgent"
      ? "bg-destructive-soft text-destructive-soft-foreground"
      : p === "high"
        ? "bg-warning-soft text-warning"
        : "bg-muted text-foreground";
  const sColor = (s: string) =>
    s === "completed" || s === "paid"
      ? "bg-success-soft text-success-ink"
      : s === "in_progress"
        ? "bg-info-soft text-info"
        : s === "awaiting_parts"
          ? "bg-warning-soft text-warning"
          : s === "cancelled"
            ? "bg-muted text-foreground"
            : "bg-warning-soft text-warning";
  const buildingsQ = useQuery({
    queryKey: ["maintenance-building-options"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_maintenance_accommodation_options");
      if (error) throw error;
      return (data ?? []) as { id: string; name: string }[];
    },
  });
  const catLabel = (c: string) => CATEGORY_OPTIONS.find((o) => o.value === c)?.label ?? c;

  const exportCols: ExportCol<Row>[] = [
    { header: "Date", value: (r) => formatDateTimeSA(r.created_at, "") },
    { header: "Category", value: (r) => catLabel(r.category) },
    { header: "Title", value: (r) => r.title },
    {
      header: "Area",
      value: (r) => (r.area_type === "room" ? "Room" : (r.common_area ?? "Common area")),
    },
    { header: "Reporter", value: (r) => `${r.reporter_name ?? ""} (${r.reporter_role})` },
    { header: "Provider", value: (r) => r.service_providers?.name ?? "" },
    { header: "Priority", value: (r) => r.priority },
    { header: "Status", value: (r) => r.status.replaceAll("_", " ") },
    { header: "Due", value: (r) => formatDueDate(r.due_at, "") },
    {
      header: "Quoted (ZAR)",
      value: (r) => (r.quoted_cost != null ? Number(r.quoted_cost).toFixed(2) : ""),
    },
    {
      header: "Final (ZAR)",
      value: (r) => (r.final_cost != null ? Number(r.final_cost).toFixed(2) : ""),
    },
  ];

  const bulkUpdate = async (
    ids: string[],
    patch: Record<string, unknown>,
    label: string,
    clear: () => void,
  ) => {
    const { error } = await supabase
      .from("maintenance_requests")
      .update(patch as never)
      .in("id", ids);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`${label} for ${ids.length} request${ids.length === 1 ? "" : "s"}`);
    qc.invalidateQueries({ queryKey: ["table", "maintenance_requests"] });
    clear();
  };
  return (
    <div>
      <PageHeader
        title="Maintenance"
        description="Requests grouped by category, with reporter and location. Assign providers and track completion."
        actions={
          <div className="flex flex-wrap gap-2">
            {buildingOptions.length > 0 ? (
              <ProviderMaintenanceRequestDialog
                key={buildingOptions.map((b) => b.value).join(",")}
                buildings={buildingOptions.map((b) => ({ id: b.value, name: b.label }))}
              />
            ) : null}
            <Button variant="outline" asChild>
              <Link to="/admin/maintenance-insights">
                <Activity className="mr-2 h-4 w-4" aria-hidden="true" />
                Demand insights
              </Link>
            </Button>
          </div>
        }
      />

      <CrudTable<Row>
        table="maintenance_requests"
        title="Requests"
        fields={fields}
        creatable={false}
        select="*, service_providers(name, trade)"
        exportFilename="maintenance-history"
        exportColumns={exportCols}
        searchPlaceholder="Search title, reporter, room, provider…"
        searchText={(r) =>
          [
            r.title,
            r.reporter_name,
            r.reporter_role,
            r.common_area,
            r.category,
            r.status,
            r.priority,
            r.service_providers?.name,
            r.service_providers?.trade,
          ]
            .filter(Boolean)
            .join(" ")
        }
        filters={[
          {
            key: "status",
            label: "Status",
            options: STATUS_OPTIONS,
            match: (r, v) => r.status === v,
          },
          {
            key: "category",
            label: "Trade",
            options: CATEGORY_OPTIONS,
            match: (r, v) => r.category === v,
          },
          {
            key: "priority",
            label: "Priority",
            options: [
              { value: "urgent", label: "Urgent" },
              { value: "high", label: "High" },
              { value: "medium", label: "Medium" },
              { value: "low", label: "Low" },
            ],
            match: (r, v) => r.priority === v,
          },
          {
            key: "area_type",
            label: "Area",
            options: [
              { value: "room", label: "Room" },
              { value: "common_area", label: "Common area" },
            ],
            match: (r, v) => r.area_type === v,
          },
          {
            key: "assignment",
            label: "Assignment",
            options: [
              { value: "assigned", label: "Assigned" },
              { value: "unassigned", label: "Unassigned" },
            ],
            match: (r, v) =>
              v === "assigned" ? !!r.assigned_provider_id : !r.assigned_provider_id,
          },
          {
            key: "attention",
            label: "Needs attention",
            options: [
              { value: "new", label: "New (last 48h)" },
              { value: "overdue", label: "Overdue" },
            ],
            match: (r, v) =>
              v === "new" ? isNewRequest(r.created_at, r.status) : isOverdue(r.due_at, r.status),
          },
        ]}
        columns={[
          {
            header: "Reported",
            render: (r) => (
              <div className="whitespace-nowrap">
                <div className="text-xs">{formatDateTimeSA(r.created_at)}</div>
                <div className="mt-1 flex gap-1">
                  {isNewRequest(r.created_at, r.status) ? (
                    <Badge className="bg-info-soft text-info">New</Badge>
                  ) : null}
                  {isOverdue(r.due_at, r.status) ? (
                    <Badge className="bg-destructive-soft text-destructive-soft-foreground">
                      Overdue
                    </Badge>
                  ) : null}
                </div>
                <div className="mt-2">
                  <CloseIssueButton requestId={r.id} status={r.status} />
                </div>
              </div>
            ),
          },
          {
            header: "Category",
            render: (r) => <Badge variant="outline">{catLabel(r.category)}</Badge>,
          },
          {
            header: "Title",
            render: (r) => (
              <div>
                <div className="font-medium">{r.title}</div>
                <div className="text-xs text-muted-foreground">
                  {r.area_type === "room" ? "Room" : (r.common_area ?? "Common area")} ·{" "}
                  {r.reporter_name ?? "—"} ({r.reporter_role.replace("_", " ")})
                </div>
              </div>
            ),
          },
          {
            header: "Priority",
            render: (r) => <Badge className={pColor(r.priority)}>{r.priority}</Badge>,
          },
          {
            header: "Status",
            render: (r) => (
              <Badge className={sColor(r.status)}>{r.status.replaceAll("_", " ")}</Badge>
            ),
          },
          {
            header: "Provider",
            render: (r) =>
              r.service_providers?.name ? (
                <div className="text-xs">
                  <div className="font-medium text-foreground">{r.service_providers.name}</div>
                  {r.service_providers.trade ? (
                    <div className="text-muted-foreground">{r.service_providers.trade}</div>
                  ) : null}
                </div>
              ) : (
                <span className="text-xs text-muted-foreground">Unassigned</span>
              ),
          },
          {
            header: "Due",
            render: (r) =>
              r.due_at ? (
                <span
                  className={`text-xs ${isOverdue(r.due_at, r.status) ? "font-medium text-destructive" : ""}`}
                >
                  {formatDueDate(r.due_at)}
                </span>
              ) : (
                <span className="text-xs text-muted-foreground">Not set</span>
              ),
          },
          {
            header: "Quoted",
            render: (r) =>
              r.quoted_cost ? `R ${Number(r.quoted_cost).toLocaleString("en-ZA")}` : "—",
          },
          {
            header: "Final",
            render: (r) =>
              r.final_cost ? `R ${Number(r.final_cost).toLocaleString("en-ZA")}` : "—",
          },
          {
            header: "Quote",
            render: (r) =>
              r.quote_status && r.quote_status !== "none" ? (
                <Badge variant="outline" className="capitalize">
                  {r.quote_status === "submitted" ? "awaiting decision" : r.quote_status}
                </Badge>
              ) : (
                <span className="text-xs text-muted-foreground">—</span>
              ),
          },
          {
            header: "Invoice",
            render: (r) =>
              r.invoice_submitted_at ? (
                <span className="text-xs">{r.invoice_number ?? "Submitted"}</span>
              ) : (
                <span className="text-xs text-muted-foreground">—</span>
              ),
          },
        ]}
        rowActions={(r) => (
          <>
            <MaintenanceQuotesDialog
              requestId={r.id}
              requestTitle={r.title}
              jobCardNumber={r.job_card_number}
              trigger={
                <Button variant="ghost" size="icon" title="Quotations">
                  <FileSignature
                    className={`h-4 w-4 ${r.quote_status === "submitted" ? "text-warning" : r.quote_status === "approved" || r.quote_status === "accepted" ? "text-primary" : "text-muted-foreground"}`}
                  />
                </Button>
              }
            />
            <JobDocumentsDialog
              requestId={r.id}
              requestTitle={r.title}
              side="landlord"
              trigger={
                <Button variant="ghost" size="sm">
                  Quotes &amp; invoices
                </Button>
              }
            />
            <RateContractorButton
              requestId={r.id}
              status={r.status}
              hasContractor={Boolean(r.service_providers?.name)}
              contractorName={r.service_providers?.name}
            />

            <MaintenancePhotosDialog
              requestId={r.id}
              requestTitle={r.title}
              trigger={
                <Button variant="ghost" size="icon" title="Photos">
                  <Camera
                    className={`h-4 w-4 ${r.photo_paths?.length ? "text-primary" : "text-muted-foreground"}`}
                  />
                </Button>
              }
            />

            <MessageTimelineDialog
              requestId={r.id}
              requestTitle={r.title}
              trigger={
                <Button variant="ghost" size="icon" title="Notification delivery timeline">
                  <History className="h-4 w-4 text-muted-foreground" />
                </Button>
              }
            />

            <AssignProviderDialog
              requestId={r.id}
              requestTitle={r.title}
              category={r.category}
              currentProviderId={r.assigned_provider_id}
              currentDueAt={r.due_at}
              trigger={
                <Button
                  variant="ghost"
                  size="icon"
                  title={r.assigned_provider_id ? "Reassign provider" : "Assign provider"}
                >
                  <UserPlus
                    className={`h-4 w-4 ${r.assigned_provider_id ? "text-muted-foreground" : "text-primary"}`}
                  />
                </Button>
              }
            />
            <MaintenanceWorkflowDialog
              requestId={r.id}
              requestTitle={r.title}
              status={r.status}
              dueAt={r.due_at}
              completedAt={r.completed_at}
              completionApprovedAt={r.completion_approved_at}
              completionApprovalNotes={r.completion_approval_notes}
              providerNotes={r.provider_notes}
              completedByName={r.completed_by_name}
              finalCost={r.final_cost}
              trigger={
                <Button variant="ghost" size="icon" title="Workflow and audit history">
                  <ClipboardCheck
                    className={`h-4 w-4 ${r.completion_approved_at ? "text-primary" : "text-muted-foreground"}`}
                  />
                </Button>
              }
            />
            <ResendNotificationDialog
              requestId={r.id}
              requestTitle={r.title}
              status={r.status}
              providerId={r.assigned_provider_id}
              trigger={
                <Button
                  variant="ghost"
                  size="icon"
                  disabled={!r.assigned_provider_id}
                  title={r.assigned_provider_id ? "Resend notification" : "Assign a provider first"}
                >
                  <Send
                    className={`h-4 w-4 ${r.assigned_provider_id ? "text-primary" : "text-muted-foreground"}`}
                  />
                </Button>
              }
            />
            <Dialog>
              <DialogTrigger asChild>
                <Button variant="ghost" size="icon" title="Job progress timeline">
                  <Activity className="h-4 w-4 text-muted-foreground" />
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Job progress</DialogTitle>
                  <DialogDescription>
                    {r.job_card_number ? `${r.job_card_number} — ` : ""}
                    {r.title}
                  </DialogDescription>
                </DialogHeader>
                <JobStatusTimeline job={r} />
              </DialogContent>
            </Dialog>
            <MaintenanceCostsDialog
              requestId={r.id}
              requestTitle={r.title}
              status={r.status}
              providerId={r.assigned_provider_id}
              providerName={r.service_providers?.name ?? null}
              trigger={
                <Button variant="ghost" size="icon" title="Job costs and provider invoice">
                  <ReceiptText
                    className={`h-4 w-4 ${r.final_cost ? "text-primary" : "text-muted-foreground"}`}
                  />
                </Button>
              }
            />
          </>
        )}
        bulkActions={(selected, clear) => {
          const ids = selected.map((r) => r.id);
          return (
            <>
              <Select
                onValueChange={(v) =>
                  bulkUpdate(ids, { status: v }, `Status set to ${v.replaceAll("_", " ")}`, clear)
                }
              >
                <SelectTrigger className="h-8 w-[160px]">
                  <SelectValue placeholder="Set status…" />
                </SelectTrigger>
                <SelectContent>
                  {STATUS_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select
                onValueChange={(v) =>
                  bulkUpdate(
                    ids,
                    { assigned_provider_id: v, status: "assigned" },
                    "Assigned provider",
                    clear,
                  )
                }
              >
                <SelectTrigger className="h-8 w-[200px]">
                  <SelectValue placeholder="Assign provider…" />
                </SelectTrigger>
                <SelectContent>
                  {(providers.data ?? []).map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  downloadCSV("maintenance-selected", selected, exportCols);
                  toast.success(`Exported ${selected.length} to CSV`);
                }}
              >
                <FileSpreadsheet className="mr-1 h-4 w-4" /> CSV
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={async () => {
                  try {
                    await downloadPDF(
                      "maintenance-selected",
                      "Selected requests",
                      selected,
                      exportCols,
                    );
                    toast.success(`Exported ${selected.length} to PDF`);
                  } catch (e) {
                    toast.error(e instanceof Error ? e.message : "PDF export failed");
                  }
                }}
              >
                <Download className="mr-1 h-4 w-4" /> PDF
              </Button>
            </>
          );
        }}
      />
    </div>
  );
}

function CloseIssueButton({ requestId, status }: { requestId: string; status: string }) {
  if (["cancelled", "completed", "paid"].includes(status)) return null;
  return (
    <CloseIssueDialog
      requestId={requestId}
      status={status}
      trigger={
        <Button
          variant="destructive"
          size="sm"
          className="h-8"
          title="Close this issue with a reason"
        >
          <CircleX className="mr-1 h-4 w-4" />
          Close issue
        </Button>
      }
    />
  );
}
