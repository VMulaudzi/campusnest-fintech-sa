import { useQuery } from "@tanstack/react-query";
import { effectiveDepartments, departmentAllowsModule } from "@/lib/university-departments";
import { supabase } from "@/integrations/supabase/client";

export type AppRole =
  | "super_admin"
  | "campus_admin"
  | "finance_officer"
  | "university_staff"
  | "accommodation_provider"
  | "manager"
  | "student"
  | "funder"
  | "employer"
  | "reseller"
  | "payment_approver"
  | "university_approver"
  | "grow_link_admin"
  | "alumni_officer";

export const ROLE_LABELS: Record<AppRole, string> = {
  super_admin: "Super admin",
  campus_admin: "Campus admin",
  finance_officer: "Finance officer",
  university_staff: "University staff",
  accommodation_provider: "Accommodation provider",
  manager: "Manager",
  student: "Student",
  funder: "Funder",
  employer: "Employer / recruiter",
  reseller: "Reseller / channel partner",
  payment_approver: "Payment approver",
  university_approver: "University fund approver",
  grow_link_admin: "Grow-Link administrator",
  alumni_officer: "Graduate & alumni office",
};

// Module keys used across the admin app
export type ModuleKey =
  | "dashboard"
  | "provider_dashboard"
  | "funder_dashboard"
  | "funded_lists"
  | "onboarding"
  | "universities"
  | "campuses"
  | "accommodations"
  | "provider_applications"
  | "partner_verifications"
  | "accreditation"
  | "self_accreditation"
  | "scorecards"
  | "rooms"
  | "maintenance"
  | "providers"
  | "students"
  | "applications"
  | "allocations"
  | "assets"
  | "invoices"
  | "funders"
  | "bursaries"
  | "pay_batches"
  | "support_programmes"
  | "disbursements"
  | "ledger"
  | "nexus"
  | "opportunity_analytics"
  | "application_funnel"
  | "ai_insights"
  | "audit_log"
  | "platform_analytics"
  | "provider_team"
  | "data_grants"
  | "reseller_portal"
  | "resellers"
  | "payment_requests"
  | "university_portal"
  | "alumni_office"
  | "internet_performance"
  | "residence_map"
  | "enquiries"
  | "whatsapp"
  | "users"
  | "access_check";

// Access map: which roles may VIEW each module. super_admin is implicit-all.
export const MODULE_ACCESS: Record<ModuleKey, AppRole[]> = {
  funded_lists: [
    "super_admin",
    "manager",
    "campus_admin",
    "university_staff",
    "funder",
    "accommodation_provider",
  ],
  dashboard: ["super_admin", "campus_admin", "finance_officer", "manager", "university_staff"],
  // university_staff: Student Housing is the landlord of university-owned residences (department-gated to housing).
  provider_dashboard: [
    "super_admin",
    "manager",
    "campus_admin",
    "accommodation_provider",
    "university_staff",
  ],
  funder_dashboard: ["super_admin", "finance_officer", "funder"],
  onboarding: ["super_admin"],
  universities: ["super_admin", "campus_admin"],
  campuses: ["super_admin", "campus_admin", "manager", "university_staff"],
  accommodations: [
    "super_admin",
    "campus_admin",
    "manager",
    "university_staff",
    "accommodation_provider",
  ],
  provider_applications: ["super_admin", "manager", "campus_admin"],
  partner_verifications: ["super_admin", "manager", "campus_admin"],
  invoices: ["super_admin", "finance_officer", "manager", "accommodation_provider"],

  accreditation: [
    "super_admin",
    "campus_admin",
    "manager",
    "university_staff",
    "accommodation_provider",
  ],
  self_accreditation: ["super_admin", "campus_admin", "manager", "accommodation_provider"],
  scorecards: ["super_admin"],
  rooms: ["super_admin", "campus_admin", "manager", "university_staff", "accommodation_provider"],
  maintenance: [
    "super_admin",
    "campus_admin",
    "manager",
    "university_staff",
    "finance_officer",
    "accommodation_provider",
    "funder",
  ],
  providers: [
    "super_admin",
    "campus_admin",
    "manager",
    "university_staff",
    "accommodation_provider",
  ],
  students: [
    "super_admin",
    "campus_admin",
    "manager",
    "university_staff",
    "accommodation_provider",
  ],
  applications: [
    "super_admin",
    "campus_admin",
    "manager",
    "university_staff",
    "accommodation_provider",
  ],
  allocations: [
    "super_admin",
    "campus_admin",
    "manager",
    "university_staff",
    "accommodation_provider",
  ],
  assets: ["super_admin", "campus_admin", "manager", "university_staff", "accommodation_provider"],
  funders: ["super_admin", "finance_officer"],
  bursaries: ["super_admin", "finance_officer", "grow_link_admin"],
  pay_batches: [
    "super_admin",
    "grow_link_admin",
    "finance_officer",
    "campus_admin",
    "university_staff",
    "university_approver",
  ],
  support_programmes: ["super_admin", "finance_officer", "manager", "funder", "university_staff"],
  disbursements: ["super_admin", "finance_officer"],
  ledger: ["super_admin", "finance_officer"],
  nexus: ["super_admin", "finance_officer", "manager", "employer"],
  opportunity_analytics: ["super_admin", "finance_officer", "manager", "employer"],
  application_funnel: [
    "super_admin",
    "campus_admin",
    "manager",
    "university_staff",
    "finance_officer",
  ],
  ai_insights: ["super_admin", "campus_admin", "manager", "university_staff"],
  audit_log: ["super_admin"],
  platform_analytics: ["super_admin"],
  users: ["super_admin"],
  access_check: ["super_admin"],
  provider_team: ["super_admin", "accommodation_provider"],
  data_grants: ["super_admin"],
  reseller_portal: ["super_admin", "reseller"],
  resellers: ["super_admin", "manager"],
  // Only finance approves payments; payment approvers remain the second sign-off.
  payment_requests: ["super_admin", "finance_officer", "payment_approver"],
  university_portal: ["super_admin", "campus_admin", "university_staff", "university_approver"],
  // Alumni officers work only here; RLS scopes every row to their own institution.
  alumni_office: ["super_admin", "campus_admin", "university_staff", "alumni_officer"],
  internet_performance: [
    "super_admin",
    "campus_admin",
    "manager",
    "university_staff",
    "university_approver",
    "accommodation_provider",
  ],
  residence_map: [
    "super_admin",
    "campus_admin",
    "manager",
    "university_staff",
    "university_approver",
    "accommodation_provider",
  ],
  enquiries: ["super_admin"],
  whatsapp: ["super_admin", "manager", "campus_admin", "accommodation_provider"],
};

// Which roles may WRITE (create / edit / delete) within a module.
// Defaults to same as view minus read-only roles.
export const MODULE_WRITE: Partial<Record<ModuleKey, AppRole[]>> = {
  // finance officers can only view maintenance costs, not edit tickets
  // Grow-Link side: only managers log/edit jobs; landlords keep their own residences.
  maintenance: ["super_admin", "manager", "accommodation_provider"],
  // university staff and providers see their portfolio but don't edit master data
  universities: ["super_admin"],
  campuses: ["super_admin", "campus_admin"],
  accommodations: ["super_admin", "campus_admin", "manager", "accommodation_provider"],
  // providers may edit students living in their own residences (scoped by RLS)
  students: ["super_admin", "campus_admin", "manager", "accommodation_provider"],
  applications: ["super_admin", "campus_admin", "manager", "accommodation_provider"],
  allocations: [
    "super_admin",
    "campus_admin",
    "manager",
    "university_staff",
    "accommodation_provider",
  ],
  accreditation: ["super_admin", "campus_admin", "manager", "university_staff"],
  self_accreditation: ["super_admin", "campus_admin", "manager", "accommodation_provider"],
  invoices: ["super_admin", "finance_officer", "accommodation_provider"],
  // funders monitor their disbursements; only finance may create them
  funder_dashboard: ["super_admin", "finance_officer"],
  disbursements: ["super_admin", "finance_officer"],
  bursaries: ["super_admin", "finance_officer", "grow_link_admin"],
  pay_batches: ["super_admin", "grow_link_admin", "university_staff", "university_approver"],
  support_programmes: ["super_admin", "finance_officer", "manager"],
  ledger: ["super_admin", "finance_officer"],
  // employers manage only their own listings (RLS scopes the rows)
  nexus: ["super_admin", "manager", "employer"],
  opportunity_analytics: ["super_admin", "manager"],
  // Only finance approves payments; payment approvers remain the second sign-off.
  payment_requests: ["super_admin", "finance_officer", "payment_approver"],
  university_portal: ["super_admin", "university_staff"],
  alumni_office: ["super_admin", "campus_admin", "university_staff", "alumni_officer"],
  whatsapp: ["super_admin", "manager", "campus_admin", "accommodation_provider"],
};

/** Map the first path segment after /admin/ to the module that governs it. */
export const PATH_TO_MODULE: Record<string, ModuleKey> = {
  dashboard: "dashboard",
  hub: "dashboard",
  "action-centre": "dashboard",
  enquiries: "enquiries",
  whatsapp: "whatsapp",
  reports: "dashboard",
  "funder-dashboard": "funder_dashboard",
  "provider-dashboard": "provider_dashboard",
  onboarding: "onboarding",
  universities: "universities",
  campuses: "campuses",
  accommodations: "accommodations",
  "funded-lists": "funded_lists",
  "provider-applications": "provider_applications",
  "provider-links": "users",
  "building-access": "data_grants",
  "partner-verifications": "partner_verifications",
  invoices: "invoices",
  billing: "invoices",
  noi: "invoices",
  accreditation: "accreditation",
  "self-accreditation": "self_accreditation",
  rooms: "rooms",
  maintenance: "maintenance",
  providers: "providers",
  "service-provider-applications": "providers",
  students: "students",
  "student-onboarding": "students",
  applications: "applications",
  allocations: "allocations",
  "allocation-conflicts": "allocations",
  "student-linking": "allocations",
  assets: "assets",
  "bulk-verification": "assets",
  approvals: "provider_applications",

  funders: "funders",
  bursaries: "bursaries",
  "growlink-pay": "bursaries",
  "pay-batches": "pay_batches",
  "pay-bulk-upload": "pay_batches",
  "pay-merchants-upload": "pay_batches",
  "pay-merchants": "pay_batches",
  "pay-overview": "bursaries",
  "pay-funding-audit": "bursaries",
  "pay-approval-audit": "audit_log",

  "pay-payments": "pay_batches",
  "pay-fees": "pay_batches",
  "pay-categories": "bursaries",
  "pay-bank-partner": "bursaries",
  "pay-bank-accounts": "bursaries",
  "pay-load-student": "pay_batches",
  "pay-student-funding": "bursaries",
  "pay-statements": "pay_batches",
  "escrow-accounts": "bursaries",
  "escrow-programmes": "bursaries",
  "pay-funding": "bursaries",

  "support-programme": "support_programmes",
  thrive: "support_programmes",
  "thrive-roi": "support_programmes",
  "thrive-alerts": "support_programmes",
  disbursements: "disbursements",
  "disbursement-requests": "disbursements",
  ledger: "ledger",
  revenue: "ledger",
  nexus: "nexus",
  "opportunity-analytics": "opportunity_analytics",
  "report-history": "opportunity_analytics",
  "export-templates": "opportunity_analytics",
  "application-funnel": "application_funnel",
  "accommodation-insights": "ai_insights",
  "bulk-import": "students",
  scorecards: "scorecards",
  "notification-branding": "maintenance",
  "audit-log": "audit_log",
  "security-alerts": "audit_log",
  "security-companies": "users",
  "suspicious-activity": "audit_log",
  "coach-errors": "audit_log",
  users: "users",
  "access-check": "access_check",
  "role-matrix": "users",
  "privacy-requests": "users",
  transport: "maintenance",
  "reseller-dashboard": "reseller_portal",
  resellers: "resellers",
  "reseller-onboarding": "resellers",
  "reseller-payouts": "resellers",
  "payment-requests": "payment_requests",
  "university-portal": "university_portal",
  "alumni-office": "alumni_office",
  "internet-performance": "internet_performance",
  "residence-map": "residence_map",
  "platform-analytics": "platform_analytics",
  "site-visitors": "platform_analytics",
  "provider-team": "provider_team",
  "provider-team-checks": "audit_log",
  "student-preview": "dashboard",
};

export function useMyRoles() {
  return useQuery({
    queryKey: ["my-roles"],
    staleTime: 5 * 60 * 1000,
    queryFn: async (): Promise<AppRole[]> => {
      const { data: userRes } = await supabase.auth.getUser();
      const uid = userRes.user?.id;
      if (!uid) return [];
      const { data, error } = await supabase.from("user_roles").select("role").eq("user_id", uid);
      if (error) throw error;
      return (data ?? []).map((r) => r.role as AppRole);
    },
  });
}

/** University departments of the signed-in staff member (null = not university staff). */
export function useMyDepartments() {
  return useQuery({
    queryKey: ["my-departments"],
    staleTime: 5 * 60 * 1000,
    queryFn: async (): Promise<string[] | null> => {
      const { data, error } = await supabase.rpc("my_staff_departments" as never);
      if (error) return null;
      return (data as string[] | null) ?? null;
    },
  });
}

export function useCan() {
  const { data: roles = [], isLoading: rolesLoading } = useMyRoles();
  const { data: rawDepartments, isLoading: deptLoading } = useMyDepartments();
  const isLoading = rolesLoading || deptLoading;
  const isSuper = roles.includes("super_admin");
  // University staff only see their own department's modules (housing, finance, facilities, student success).
  const departments = effectiveDepartments(roles, rawDepartments);
  const has = (r: AppRole) => isSuper || roles.includes(r);
  const canView = (m: ModuleKey) =>
    isSuper ||
    (MODULE_ACCESS[m].some((r) => roles.includes(r)) && departmentAllowsModule(m, departments));
  const canWrite = (m: ModuleKey) => {
    if (isSuper) return true;
    const list = MODULE_WRITE[m] ?? MODULE_ACCESS[m];
    return list.some((r) => roles.includes(r)) && departmentAllowsModule(m, departments);
  };
  return { roles, departments, isLoading, isSuper, has, canView, canWrite };
}

/** Fire-and-forget audit log for a restricted-access attempt. */
export async function logAccessDenied(params: {
  action: "view" | "write";
  module: ModuleKey;
  path?: string;
  roles?: AppRole[];
}) {
  try {
    const { data: userRes } = await supabase.auth.getUser();
    const user = userRes.user;
    if (!user) return;
    await supabase.from("access_audit_log").insert({
      event_type: params.action === "write" ? "denied_write" : "denied_view",
      actor_user_id: user.id,
      actor_email: user.email ?? null,
      module: params.module,
      path: params.path ?? (typeof window !== "undefined" ? window.location.pathname : null),
      details: { roles: params.roles ?? [] },
    });
  } catch {
    // never let audit failures block the UI
  }
}

/** Roles that have access to the admin console. */
export const ADMIN_ROLES: AppRole[] = [
  "super_admin",
  "campus_admin",
  "finance_officer",
  "university_staff",
  "accommodation_provider",
  "manager",
  "funder",
  "employer",
  "reseller",
  "payment_approver",
  "university_approver",
  "grow_link_admin",
  "alumni_officer",
];

/** Roles allowed inside the student portal. */
export const PORTAL_ROLES: AppRole[] = ["student", "super_admin"];

/* -------------------------------------------------------------------------
 * Personas — the "which portal am I?" layer sitting on top of raw roles.
 * ---------------------------------------------------------------------- */

export type Persona =
  | "student"
  | "graduate"
  | "university"
  | "funder"
  | "provider"
  | "employer"
  | "admin"
  | "guest";

export const PERSONA_LABELS: Record<Persona, string> = {
  student: "Student",
  graduate: "Graduate",
  university: "University / institution",
  funder: "Bursary funder",
  provider: "Accommodation provider",
  employer: "Employer / recruiter",
  admin: "Grow-Link administrator",
  guest: "Guest",
};

/** Resolve a single persona from roles (+ student type for student accounts). */
export function resolvePersona(roles: AppRole[], studentType?: string | null): Persona {
  if (
    roles.includes("super_admin") ||
    roles.includes("campus_admin") ||
    roles.includes("manager") ||
    roles.includes("finance_officer")
  ) {
    return "admin";
  }
  if (roles.includes("university_staff") || roles.includes("alumni_officer")) return "university";
  if (roles.includes("accommodation_provider")) return "provider";
  if (roles.includes("funder")) return "funder";
  if (roles.includes("employer")) return "employer";
  if (roles.includes("student")) return studentType === "graduate" ? "graduate" : "student";
  // A signed-in account with no role row yet is an ordinary student: every
  // student account starts this way, and treating it as a guest locked people
  // out of their own portal (My funding, reports, lease) after signing in.
  if (!roles.length) return studentType === "graduate" ? "graduate" : "student";
  return "guest";
}

/** Sections of the student portal. */
export type PortalArea =
  | "home"
  | "housing"
  | "nexus"
  | "reports"
  | "bursary"
  | "pay"
  | "maintenance"
  | "internet"
  | "lease"
  | "thrive";

/** Which portal sections each persona may open. */
export const PORTAL_AREA_ACCESS: Record<Persona, PortalArea[]> = {
  student: [
    "home",
    "housing",
    "nexus",
    "reports",
    "bursary",
    "pay",
    "maintenance",
    "internet",
    "lease",
    "thrive",
  ],
  // Graduates are Nexus-only: no residence, no reports, no maintenance.
  graduate: ["home", "nexus"],
  admin: [
    "home",
    "housing",
    "nexus",
    "reports",
    "bursary",
    "pay",
    "maintenance",
    "internet",
    "lease",
    "thrive",
  ],
  university: [],
  funder: [],
  provider: [],
  employer: [],
  guest: [],
};

export function canOpenPortalArea(persona: Persona, area: PortalArea) {
  return PORTAL_AREA_ACCESS[persona].includes(area);
}

/** Roles + student type + resolved persona for the signed-in user. */
export function useMyPersona() {
  return useQuery({
    queryKey: ["my-persona"],
    staleTime: 5 * 60 * 1000,
    queryFn: async (): Promise<{
      roles: AppRole[];
      studentType: string | null;
      persona: Persona;
    }> => {
      const { data: userRes } = await supabase.auth.getUser();
      const uid = userRes.user?.id;
      if (!uid) return { roles: [], studentType: null, persona: "guest" };
      const [rolesRes, profileRes] = await Promise.all([
        supabase.from("user_roles").select("role").eq("user_id", uid),
        supabase.from("student_profiles").select("student_type").eq("user_id", uid).maybeSingle(),
      ]);
      const roles = (rolesRes.data ?? []).map((r) => r.role) as AppRole[];
      const studentType = (profileRes.data?.student_type ?? null) as string | null;
      return { roles, studentType, persona: resolvePersona(roles, studentType) };
    },
  });
}

/** Fetch the signed-in user's roles without React. */
export async function fetchMyRoles(): Promise<AppRole[]> {
  const { data: userRes } = await supabase.auth.getUser();
  const uid = userRes.user?.id;
  if (!uid) return [];
  const { data } = await supabase.from("user_roles").select("role").eq("user_id", uid);
  return (data ?? []).map((r) => r.role) as AppRole[];
}

/** Where a signed-in user should land based on their roles. */
export function landingPathForRoles(
  roles: AppRole[],
):
  | "/admin/dashboard"
  | "/admin/funder-dashboard"
  | "/admin/opportunity-analytics"
  | "/admin/provider-dashboard"
  | "/admin/maintenance"
  | "/admin/reseller-dashboard"
  | "/admin/accommodations"
  | "/admin/alumni-office"
  | "/portal" {
  const isEmployerOnly =
    roles.includes("employer") && !roles.some((r) => r !== "employer" && ADMIN_ROLES.includes(r));
  if (isEmployerOnly) return "/admin/opportunity-analytics";
  const isFunderOnly =
    roles.includes("funder") && !roles.some((r) => r !== "funder" && ADMIN_ROLES.includes(r));
  if (isFunderOnly) return "/admin/funder-dashboard";
  // Providers can't view the global dashboard module — send them to their portfolio.
  const isProviderOnly =
    roles.includes("accommodation_provider") &&
    !roles.some((r) => r !== "accommodation_provider" && ADMIN_ROLES.includes(r));
  // Providers land on the maintenance log — that's the screen they work in daily.
  if (isProviderOnly) return "/admin/maintenance";
  const isResellerOnly =
    roles.includes("reseller") && !roles.some((r) => r !== "reseller" && ADMIN_ROLES.includes(r));
  if (isResellerOnly) return "/admin/reseller-dashboard";
  const isAlumniOfficeOnly =
    roles.includes("alumni_officer") &&
    !roles.some((r) => r !== "alumni_officer" && ADMIN_ROLES.includes(r));
  if (isAlumniOfficeOnly) return "/admin/alumni-office";
  return roles.some((r) => ADMIN_ROLES.includes(r)) ? "/admin/dashboard" : "/portal";
}

/** Landing routes a signed-in user can be sent to. */
export type LandingPath =
  | "/admin/dashboard"
  | "/admin/funder-dashboard"
  | "/admin/opportunity-analytics"
  | "/admin/provider-dashboard"
  | "/admin/maintenance"
  | "/admin/reseller-dashboard"
  | "/admin/accommodations"
  | "/admin/alumni-office"
  | "/admin/university-portal"
  | "/portal"
  | "/providers/portal"
  | "/campus-repairs"
  | "/partner-portal"
  | "/verification";

/**
 * Accounts created by bulk sign-in provisioning start with a guessable temporary
 * password (student number / cell number) and are flagged so the app can force a
 * change before anything else loads.
 */
export async function mustChangePassword(): Promise<boolean> {
  try {
    const { data } = await supabase.auth.getUser();
    return data.user?.user_metadata?.must_change_password === true;
  } catch {
    return false;
  }
}

/** Set the user's own password and clear the forced-change flag in one call. */
export async function clearForcedPasswordChange(
  password: string,
): Promise<{ error: string | null }> {
  const { error } = await supabase.auth.updateUser({
    password,
    data: { must_change_password: false, password_changed_at: new Date().toISOString() },
  });
  return { error: error ? error.message : null };
}

/** Fetch the current user's roles (no React) and resolve their landing route. */
export async function resolveLandingPath(): Promise<LandingPath> {
  try {
    const { data: userRes } = await supabase.auth.getUser();
    const uid = userRes.user?.id;
    if (!uid) return "/portal";
    const { data } = await supabase.from("user_roles").select("role").eq("user_id", uid);
    const roles = (data ?? []).map((r) => r.role) as AppRole[];
    // Contractors (service providers) have no console role — send them to
    // their own portal, never the landlord console.
    if (!roles.some((r) => ADMIN_ROLES.includes(r))) {
      const { data: cid } = await supabase.rpc("current_contractor_id");
      if (cid) return "/providers/portal";
      // University staff without a console role (general staff, maintenance technicians) report and work campus repairs.
      if (!roles.includes("student")) {
        const { data: depts } = await supabase.rpc("my_staff_departments" as never);
        const staffDepts = depts as unknown as string[] | null;
        if (Array.isArray(staffDepts) && staffDepts.length > 0) return "/campus-repairs";
        const { data: partner } = await supabase
          .from("alumni_partner_members")
          .select("id")
          .eq("user_id", uid)
          .limit(1);
        if ((partner ?? []).length > 0) return "/partner-portal";
      }
    }
    // University staff narrowed to departments open their department's portal screen.
    if (roles.includes("university_staff")) {
      const { data: depts } = await supabase.rpc("my_staff_departments" as never);
      if (effectiveDepartments(roles, depts as string[] | null)) return "/admin/university-portal";
    }
    const path = landingPathForRoles(roles);
    // Partners (providers / funders) must pass the eligibility check first.
    if (path.startsWith("/admin")) {
      const { data: verified } = await supabase.rpc("partner_is_verified", { _user_id: uid });
      if (verified === false) return "/verification";
    }
    return path;
  } catch {
    return "/portal";
  }
}

/** Start pages a user may pin as their dashboard starting point. */
export const START_PATH_OPTIONS = [
  { value: "/start", label: "Start hub (action cards)", roles: null as AppRole[] | null },
  { value: "/portal", label: "Student portal", roles: null },
  { value: "/portal/housing", label: "Student Living (accommodation)", roles: null },
  { value: "/portal/nexus", label: "Grow-Link Nexus (opportunities)", roles: null },
  { value: "/admin/dashboard", label: "Admin console", roles: ADMIN_ROLES },
  {
    value: "/admin/funder-dashboard",
    label: "Grow-Link Pay dashboard",
    roles: ["funder", "super_admin", "finance_officer"] as AppRole[],
  },
  {
    value: "/admin/opportunity-analytics",
    label: "Opportunity analytics",
    roles: ["employer", "super_admin", "manager"] as AppRole[],
  },
] as const;

/** Only offer start pages the user's roles can actually open. */
export function startPathOptionsForRoles(roles: AppRole[]) {
  return START_PATH_OPTIONS.filter((o) => !o.roles || o.roles.some((r) => roles.includes(r)));
}

/**
 * Where to send a user right after signing in: first-timers get the onboarding
 * wizard, unverified partners get the eligibility check, and everyone else
 * lands on their preferred start page (or the role-specific hub).
 */
export type StartPath = (typeof START_PATH_OPTIONS)[number]["value"];

export async function resolvePostAuthPath(): Promise<
  LandingPath | "/onboarding" | "/change-password" | StartPath
> {
  if (await mustChangePassword()) return "/change-password";
  let preferredStart: string | null = null;
  try {
    const { data: userRes } = await supabase.auth.getUser();
    const uid = userRes.user?.id;
    if (!uid) return "/portal";
    const [profileRes, rolesRes] = await Promise.all([
      supabase
        .from("profiles")
        .select("onboarded_at, onboarding_prefs")
        .eq("id", uid)
        .maybeSingle(),
      supabase.from("user_roles").select("role").eq("user_id", uid),
    ]);
    const roles = (rolesRes.data ?? []).map((r) => r.role) as AppRole[];
    // Console users skip the student onboarding wizard — it collects nothing they need,
    // and forcing it made admin sign-in look broken.
    const isConsoleUser = roles.some((r) => ADMIN_ROLES.includes(r));
    if (!isConsoleUser && !profileRes.data?.onboarded_at) return "/onboarding";
    const prefs = (profileRes.data?.onboarding_prefs ?? null) as { start_path?: string } | null;
    if (prefs?.start_path) preferredStart = prefs.start_path;
  } catch {
    // fall through to the role-based landing path
  }
  const path = await resolveLandingPath();
  if (
    path === "/verification" ||
    path === "/providers/portal" ||
    path === "/campus-repairs" ||
    path === "/partner-portal"
  )
    return path;
  const match = START_PATH_OPTIONS.find((o) => o.value === preferredStart);
  if (match) return match.value;
  return path.startsWith("/admin") ? (path as LandingPath) : "/start";
}
