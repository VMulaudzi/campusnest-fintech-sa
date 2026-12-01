// University staff departments. Each university login belongs to one or more departments and
// sees only that department's screens and data. The database enforces the same split
// (staff_in_department / *_dept functions); this file drives menus, portal tabs and first screens.

import type { ModuleKey } from "@/lib/rbac";

export const DEPARTMENTS = ["housing", "finance", "facilities", "student_success"] as const;
export type Department = (typeof DEPARTMENTS)[number];

export const DEPARTMENT_LABELS: Record<Department, string> = {
  housing: "Student Housing",
  finance: "Finance",
  facilities: "Facilities & maintenance",
  student_success: "Student success",
};

export const DEPARTMENT_DESCRIPTIONS: Record<Department, string> = {
  housing: "Private and university-owned residences, accreditation, student issues, applications and leases",
  finance: "Funding, Grow-Link Pay, funded lists and payments",
  facilities: "Campus maintenance for institutional buildings and staff accommodation",
  student_success: "Nexus, opportunities, alumni and Thrive",
};

/** Admin-console modules that belong to one department. Modules not listed are shared. */
export const MODULE_DEPARTMENT: Partial<Record<ModuleKey, Department>> = {
  dashboard: "housing",
  accommodations: "housing",
  accreditation: "housing",
  rooms: "housing",
  maintenance: "housing",
  providers: "housing",
  students: "housing",
  applications: "housing",
  allocations: "housing",
  assets: "housing",
  application_funnel: "housing",
  ai_insights: "housing",
  internet_performance: "housing",
  residence_map: "housing",
  provider_dashboard: "housing",
  self_accreditation: "housing",
  provider_applications: "housing",
  whatsapp: "housing",
  funded_lists: "finance",
  pay_batches: "finance",
  funder_dashboard: "finance",
  invoices: "finance",
  funders: "finance",
  bursaries: "finance",
  disbursements: "finance",
  ledger: "finance",
  payment_requests: "finance",
  alumni_office: "student_success",
  nexus: "student_success",
  opportunity_analytics: "student_success",
  support_programmes: "student_success",
};

/** University portal tabs, in order, and the department each belongs to (null = shared). */
export const PORTAL_TABS: { value: string; label: string; department: Department | null }[] = [
  { value: "overview", label: "Student Housing dashboard", department: "housing" },
  { value: "residences", label: "Residences", department: "housing" },
  { value: "repairs", label: "Repairs dashboard", department: "housing" },
  { value: "issues", label: "Issues & trends", department: "housing" },
  { value: "accreditation-trends", label: "Accreditation reports", department: "housing" },
  { value: "approvals", label: "Approvals", department: "housing" },
  { value: "accreditation-checklist", label: "Accreditation checklist", department: "housing" },
  { value: "applications", label: "Applications", department: "housing" },
  { value: "leases", label: "Leases", department: "housing" },
  { value: "bulk-applications", label: "Upload applications", department: "housing" },
  { value: "funding", label: "Funding", department: "finance" },
  { value: "funded-report", label: "Funded list report", department: "finance" },
  { value: "campus-maintenance", label: "Campus maintenance", department: "facilities" },
  { value: "opportunities", label: "Opportunities", department: "student_success" },
  { value: "nexus", label: "Nexus", department: "student_success" },
  { value: "alumni", label: "Alumni", department: "student_success" },
  { value: "accounts", label: "Accounts", department: null },
];

/** Roles that run the platform and are never narrowed by a university department. */
const PLATFORM_ROLES = ["super_admin", "grow_link_admin", "manager", "campus_admin"];

/** Departments that apply to this user, or null when no department filter applies. */
export function effectiveDepartments(roles: string[], departments: string[] | null | undefined): Department[] | null {
  if (!departments || departments.length === 0) return null;
  if (roles.some((r) => PLATFORM_ROLES.includes(r))) return null;
  return departments.filter((d): d is Department => (DEPARTMENTS as readonly string[]).includes(d));
}

export function departmentAllowsModule(module: ModuleKey, depts: Department[] | null): boolean {
  if (!depts) return true;
  const d = MODULE_DEPARTMENT[module];
  return !d || depts.includes(d);
}

export function visiblePortalTabs(depts: Department[] | null) {
  return PORTAL_TABS.filter((t) => !t.department || !depts || depts.includes(t.department));
}

/** First screen of the university portal for this user: their department's main tab. */
export function firstPortalTab(depts: Department[] | null): string {
  return visiblePortalTabs(depts)[0]?.value ?? "accounts";
}

/** Departments someone may grant when creating a colleague's login: only their own (admins: any). */
export function grantableDepartments(roles: string[], own: string[] | null | undefined): Department[] {
  if (roles.some((r) => r === "super_admin" || r === "grow_link_admin")) return [...DEPARTMENTS];
  return (own ?? []).filter((d): d is Department => (DEPARTMENTS as readonly string[]).includes(d));
}
