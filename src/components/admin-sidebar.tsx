import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  Handshake,
  LayoutDashboard,
  Building2,
  DoorOpen,
  GraduationCap,
  Banknote,
  FileText,
  KeyRound,
  ClipboardCheck,
  HandCoins,
  Landmark,
  Scale,
  Wallet,
  ReceiptText,
  Wrench,
  Users,
  LogOut,
  ChevronDown,
  Eye,
  ShieldCheck,
  School,
  MapPin,
  Sparkles,
  TrendingUp,
  ListChecks,
  ScrollText,
  Brain,
  Compass,
  LifeBuoy,
  RefreshCw,
  BarChart3,
  ShieldAlert,
  History,
  SlidersHorizontal,
  FileWarning,
  Upload,
  Store,
} from "lucide-react";
import { Camera, CreditCard, FileDown, Mail, MessageCircle, Wifi } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { useQueryClient } from "@tanstack/react-query";
import { useCan, ROLE_LABELS, landingPathForRoles, type ModuleKey } from "@/lib/rbac";
import { Badge } from "@/components/ui/badge";
import { BRAND_LOGO_URL } from "@/lib/brand";

type NavItem = {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  module: ModuleKey;
};
type SubGroup = {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  items: NavItem[];
};

const groups: Array<{
  label: string;
  items?: NavItem[];
  subgroups?: SubGroup[];
}> = [
  {
    label: "Overview",
    items: [
      { to: "/admin/dashboard", label: "Dashboard", icon: LayoutDashboard, module: "dashboard" },
      { to: "/admin/action-centre", label: "Action centre", icon: ClipboardCheck, module: "dashboard" },
      { to: "/admin/alumni-office", label: "Alumni Office", icon: GraduationCap, module: "alumni_office" },
      {
        to: "/admin/provider-dashboard",
        label: "Residence dashboard",
        icon: Building2,
        module: "provider_dashboard",
      },
      {
        to: "/admin/funder-dashboard",
        label: "Funder dashboard",
        icon: HandCoins,
        module: "funder_dashboard",
      },
      {
        to: "/admin/reseller-dashboard",
        label: "Reseller portal",
        icon: Handshake,
        module: "reseller_portal",
      },
      { to: "/admin/onboarding", label: "Onboarding wizard", icon: Sparkles, module: "onboarding" },
      { to: "/admin/reports", label: "Reports & templates", icon: FileDown, module: "dashboard" },
      { to: "/admin/access-check", label: "Data access check", icon: ShieldCheck, module: "access_check" },
      { to: "/admin/role-matrix", label: "Staff role matrix", icon: ShieldCheck, module: "users" },
      { to: "/admin/privacy-requests", label: "Privacy & ID access", icon: ShieldCheck, module: "users" },
    ],
  },
  {
    label: "1 · Student Living",
    items: [
      {
        to: "/admin/approvals",
        label: "Application approval",
        icon: ClipboardCheck,
        module: "provider_applications",
      },
    ],
    subgroups: [
      {
        label: "Institutions",
        icon: School,
        items: [
          {
            to: "/admin/universities",
            label: "Universities",
            icon: School,
            module: "universities",
          },
          { to: "/admin/campuses", label: "Campuses", icon: MapPin, module: "campuses" },
          {
            to: "/admin/university-portal",
            label: "University portal",
            icon: School,
            module: "university_portal",
          },
          {
            to: "/admin/data-grants",
            label: "University & funder access",
            icon: Building2,
            module: "data_grants",
          },
        ],
      },
      {
        label: "Properties",
        icon: Building2,
        items: [
          {
            to: "/admin/provider-links",
            label: "Provider building links",
            icon: Building2,
            module: "users",
          },
          {
            to: "/admin/building-access",
            label: "Grant building access",
            icon: Building2,
            module: "data_grants",
          },
          {
            to: "/admin/accommodations",
            label: "Accommodations",
            icon: Building2,
            module: "accommodations",
          },
          {
            to: "/admin/funded-lists",
            label: "Funded list check",
            icon: ScrollText,
            module: "funded_lists",
          },
          {
            to: "/admin/lease-documents",
            label: "Lease & house rules",
            icon: ScrollText,
            module: "accommodations",
          },
          { to: "/admin/rooms", label: "Rooms", icon: DoorOpen, module: "rooms" },
        ],
      },
      {
        label: "Accreditation",
        icon: ShieldCheck,
        items: [
          {
            to: "/admin/provider-applications",
            label: "Provider applications",
            icon: ClipboardCheck,
            module: "provider_applications",
          },
          {
            to: "/admin/partner-verifications",
            label: "Partner verifications",
            icon: ShieldCheck,
            module: "partner_verifications",
          },
          {
            to: "/admin/accreditation",
            label: "Accreditation",
            icon: ShieldCheck,
            module: "accreditation",
          },
          {
            to: "/admin/accreditation/reports",
            label: "Accreditation reports",
            icon: BarChart3,
            module: "accreditation",
          },
          {
            to: "/admin/self-accreditation",
            label: "Self-assessment (R500)",
            icon: ClipboardCheck,
            module: "self_accreditation",
          },
          {
            to: "/admin/scorecards",
            label: "Scoring rubric",
            icon: ListChecks,
            module: "scorecards",
          },
        ],
      },
      {
        label: "Student Onboarding Portal",
        icon: FileText,
        items: [
          {
            to: "/admin/student-onboarding",
            label: "Onboarding overview",
            icon: ListChecks,
            module: "students",
          },
          {
            to: "/admin/bulk-import",
            label: "1 · Bulk import (Excel)",
            icon: FileText,
            module: "students",
          },
          {
            to: "/admin/students",
            label: "2 · Resident students",
            icon: GraduationCap,
            module: "students",
          },
          {
            to: "/admin/applications",
            label: "3 · Student Housing applications",
            icon: FileText,
            module: "applications",
          },
          {
            to: "/admin/allocations",
            label: "4 · Allocations",
            icon: KeyRound,
            module: "allocations",
          },
          {
            to: "/admin/allocation-conflicts",
            label: "5 · Placement conflicts",
            icon: ShieldAlert,
            module: "allocations",
          },
          {
            to: "/admin/student-linking",
            label: "Link & add students",
            icon: KeyRound,
            module: "allocations",
          },
          {
            to: "/admin/bulk-accounts",
            label: "6 · Bulk sign-in accounts",
            icon: KeyRound,
            module: "students",
          },
          {
            to: "/admin/bulk-run-history",
            label: "Bulk run history",
            icon: History,
            module: "students",
          },
          {
            to: "/admin/bulk-verification",
            label: "7 · Bulk asset verification",
            icon: ListChecks,
            module: "assets",
          },
          {
            to: "/admin/application-funnel",
            label: "Application funnel",
            icon: BarChart3,
            module: "application_funnel",
          },
        ],
      },
      {

        label: "Billing",
        icon: CreditCard,
        items: [
          { to: "/admin/hub", label: "Admin hub", icon: CreditCard, module: "dashboard" },
          { to: "/admin/revenue", label: "Revenue", icon: CreditCard, module: "ledger" },
          {
            to: "/admin/enquiries",
            label: "Partner enquiries",
            icon: Mail,
            module: "enquiries",
          },
          {
            to: "/admin/invoices",
            label: "Rental invoices",
            icon: ReceiptText,
            module: "invoices",
          },
          { to: "/admin/billing", label: "Billing & plans", icon: CreditCard, module: "invoices" },
          { to: "/admin/pricing", label: "Pricing control", icon: CreditCard, module: "invoices" },
          { to: "/admin/resellers", label: "Resellers", icon: Handshake, module: "resellers" },
          {
            to: "/admin/reseller-onboarding",
            label: "Reseller onboarding",
            icon: Handshake,
            module: "resellers",
          },
          {
            to: "/admin/reseller-payouts",
            label: "Reseller payouts",
            icon: Handshake,
            module: "resellers",
          },
          {
            to: "/admin/payment-requests",
            label: "Payment requests",
            icon: ReceiptText,
            module: "payment_requests",
          },
          {
            to: "/admin/payments",
            label: "Payment records",
            icon: CreditCard,
            module: "audit_log",
          },
        ],
      },
    ],
  },


  {
    label: "2 · Grow-Link Pay",
    subgroups: [
      {
        label: "1 · Set up funding",
        icon: HandCoins,
        items: [
          { to: "/admin/growlink-pay", label: "Pay overview", icon: Wallet, module: "bursaries" },
          { to: "/admin/funders", label: "1 · Funders", icon: HandCoins, module: "funders" },
          { to: "/admin/bursaries", label: "2 · Bursaries", icon: Wallet, module: "bursaries" },
          {
            to: "/admin/pay-funding",
            label: "3 · Funder allowances & loading",
            icon: Wallet,
            module: "bursaries",
          },
          { to: "/admin/pay-fees", label: "4 · Fee rules", icon: Scale, module: "pay_batches" },
          { to: "/admin/pay-categories", label: "5 · Funding categories", icon: Scale, module: "bursaries" },
          {
            to: "/admin/pay-student-funding",
            label: "6 · Student funding profiles",
            icon: Wallet,
            module: "bursaries",
          },
        ],
      },
      {
        label: "2 · Escrow accounts",
        icon: Landmark,
        items: [
          {
            to: "/admin/escrow-programmes",
            label: "1 · Programme escrow accounts",
            icon: Landmark,
            module: "bursaries",
          },
          {
            to: "/admin/escrow-accounts",
            label: "2 · Escrow accounts",
            icon: Landmark,
            module: "bursaries",
          },
          {
            to: "/admin/escrow-reconciliation",
            label: "3 · Escrow reconciliation",
            icon: Scale,
            module: "bursaries",
          },
          {
            to: "/admin/pay-bank-partner",
            label: "4 · Banking partner",
            icon: Landmark,
            module: "bursaries",
          },
          {
            to: "/admin/pay-bank-accounts",
            label: "5 · Bank accounts",
            icon: Landmark,
            module: "bursaries",
          },
        ],
      },
      {
        label: "3 · Monthly run",
        icon: ClipboardCheck,
        items: [
          {
            to: "/admin/pay-overview",
            label: "0 · Funding overview",
            icon: ClipboardCheck,
            module: "bursaries",
          },
          {
            to: "/admin/pay-funding-audit",
            label: "0b · Funded student audit",
            icon: ClipboardCheck,
            module: "bursaries",
          },
          {
            to: "/admin/pay-approval-audit",
            label: "0c · Payment approval history",
            icon: ClipboardCheck,
            module: "audit_log",
          },

          {
            to: "/admin/pay-bulk-upload",
            label: "1 · Funded student bulk upload",
            icon: Upload,
            module: "pay_batches",
          },
          {
            to: "/admin/pay-load-student",
            label: "1b · Load a single student",
            icon: Upload,
            module: "pay_batches",
          },
          {
            to: "/admin/pay-merchants-upload",
            label: "2 · Merchant bulk upload",
            icon: Upload,
            module: "pay_batches",
          },
          {
            to: "/admin/pay-merchants",
            label: "3 · Merchants",
            icon: Store,
            module: "pay_batches",
          },
          {
            to: "/admin/pay-batches",
            label: "4 · Monthly funding batches",
            icon: ClipboardCheck,
            module: "pay_batches",
          },
          {
            to: "/admin/payout-approvals",
            label: "5 · Payout approvals",
            icon: ShieldCheck,
            module: "bursaries",
          },
          {
            to: "/admin/pay-payments",
            label: "6 · Student payment release",
            icon: Banknote,
            module: "pay_batches",
          },
          {
            to: "/admin/disbursement-requests",
            label: "7 · Disbursement approvals",
            icon: ClipboardCheck,
            module: "disbursements",
          },
          {
            to: "/admin/disbursements",
            label: "8 · Disbursements",
            icon: Wallet,
            module: "disbursements",
          },
        ],
      },
      {
        label: "4 · Reporting & reconciliation",
        icon: FileText,
        items: [
          {
            to: "/admin/pay-statements",
            label: "1 · Statements & reconciliation",
            icon: FileText,
            module: "pay_batches",
          },
          { to: "/admin/ledger", label: "2 · Ledger", icon: ReceiptText, module: "ledger" },
          {
            to: "/admin/reconciliation",
            label: "3 · Recon flags",
            icon: ClipboardCheck,
            module: "ledger",
          },
        ],
      },
    ],
  },

  {
    label: "Facility Management Portal",
    subgroups: [
      {
        label: "1 · Maintenance",
        icon: Wrench,
        items: [
          { to: "/admin/maintenance", label: "1 · Maintenance requests", icon: Wrench, module: "maintenance" },
          {
            to: "/admin/whatsapp",
            label: "2 · WhatsApp messages",
            icon: MessageCircle,
            module: "whatsapp",
          },
          {
            to: "/admin/maintenance-insights",
            label: "3 · Maintenance demand insights",
            icon: Brain,
            module: "maintenance",
          },
          {
            to: "/admin/internet-performance",
            label: "4 · Internet performance",
            icon: Wifi,
            module: "internet_performance",
          },
          {
            to: "/admin/residence-map",
            label: "5 · Residence map",
            icon: MapPin,
            module: "residence_map",
          },
          {
            to: "/admin/photo-check",
            label: "Check a Photo ID",
            icon: Camera,
            module: "dashboard",
          },
          {
            to: "/admin/transport",
            label: "6 · Bus schedules & student reps",
            icon: Users,
            module: "maintenance",
          },
          {
            to: "/admin/cleaning",
            label: "7 · Cleaning",
            icon: Sparkles,
            module: "maintenance",
          },
          {
            to: "/admin/emergency-alerts",
            label: "8 · Emergency alerts",
            icon: ShieldAlert,
            module: "maintenance",
          },
        ],
      },
      {
        label: "2 · Service providers",
        icon: Users,
        items: [
          { to: "/admin/providers", label: "1 · Service providers", icon: Users, module: "providers" },
          {
            to: "/admin/service-provider-applications",
            label: "1b · Provider applications",
            icon: ClipboardCheck,
            module: "providers",
          },
          {
            to: "/admin/provider-team",
            label: "2 · Residence team & access",
            icon: Users,
            module: "provider_team",
          },
          {
            to: "/admin/provider-team-checks",
            label: "3 · Provider access checklist",
            icon: ClipboardCheck,
            module: "audit_log",
          },
          {
            to: "/admin/provider-invoices",
            label: "4 · Provider invoices",
            icon: ReceiptText,
            module: "maintenance",
          },
        ],
      },
      {
        label: "3 · Condition & insights",
        icon: ClipboardCheck,
        items: [
          {
            to: "/admin/assets",
            label: "1 · Intake & exit verification",
            icon: ClipboardCheck,
            module: "assets",
          },
          {
            to: "/admin/accommodation-insights",
            label: "2 · Accommodation insights",
            icon: Brain,
            module: "ai_insights",
          },
        ],
      },
      {
        label: "4 · Building finances",
        icon: BarChart3,
        items: [
          {
            to: "/admin/noi",
            label: "1 · Income, expenses & NOI",
            icon: BarChart3,
            module: "invoices",
          },
        ],
      },
    ],
  },



  {
    label: "3 · Nexus",
    items: [
      { to: "/admin/nexus", label: "Nexus overview", icon: Brain, module: "nexus" },
      { to: "/admin/nexus/opportunities", label: "Opportunities", icon: Compass, module: "nexus" },
      {
        to: "/admin/nexus/sources",
        label: "Scrape sources & drafts",
        icon: RefreshCw,
        module: "nexus",
      },
      {
        to: "/admin/nexus/gap-funding",
        label: "Gap funding requests",
        icon: LifeBuoy,
        module: "nexus",
      },
      {
        to: "/admin/opportunity-analytics",
        label: "Opportunity analytics",
        icon: BarChart3,
        module: "opportunity_analytics",
      },
      {
        to: "/admin/report-history",
        label: "Report delivery history",
        icon: History,
        module: "opportunity_analytics",
      },
      {
        to: "/admin/export-templates",
        label: "Export templates",
        icon: SlidersHorizontal,
        module: "opportunity_analytics",
      },
      {
        to: "/admin/pdf-logs",
        label: "PDF generation logs",
        icon: FileWarning,
        module: "opportunity_analytics",
      },
    ],
  },

  {
    label: "4 · Grow-Link Thrive",
    items: [
      { to: "/admin/thrive", label: "Thrive overview", icon: Sparkles, module: "support_programmes" },
      {
        to: "/admin/thrive-alerts",
        label: "Risk alerts",
        icon: ShieldAlert,
        module: "support_programmes",
      },
      {
        to: "/admin/thrive-advisors",
        label: "Advisor workload & SLA",
        icon: Users,
        module: "support_programmes",
      },
      {
        to: "/admin/thrive-reports",
        label: "Monthly sponsor reports",
        icon: FileWarning,
        module: "support_programmes",
      },
      {
        to: "/admin/thrive-roi",
        label: "Thrive ROI",
        icon: TrendingUp,
        module: "support_programmes",
      },

      {
        to: "/admin/support-programme",
        label: "Student success programmes",
        icon: LifeBuoy,
        module: "support_programmes",
      },
    ],
  },

  {
    label: "Settings",
    items: [
      {
        to: "/admin/platform-analytics",
        label: "Platform analytics",
        icon: BarChart3,
        module: "platform_analytics",
      },
      { to: "/admin/site-visitors", label: "Website visitors", icon: BarChart3, module: "platform_analytics" },
      { to: "/admin/users", label: "Users & roles", icon: Users, module: "users" },
      { to: "/admin/security-companies", label: "Security companies (U-Alert)", icon: ShieldAlert, module: "users" },
      {
        to: "/admin/notification-branding",
        label: "Notification branding",
        icon: Sparkles,
        module: "maintenance",
      },
    ],
  },

  {
    label: "Security",
    items: [
      { to: "/admin/audit-log", label: "Access audit log", icon: ScrollText, module: "audit_log" },
      {
        to: "/admin/photo-audit",
        label: "Residence photo access",
        icon: ScrollText,
        module: "audit_log",
      },
      {
        to: "/admin/housing-audit",
        label: "Student Housing audit trail",
        icon: ScrollText,
        module: "audit_log",
      },
      {
        to: "/admin/security-alerts",
        label: "Permission alerts",
        icon: ShieldAlert,
        module: "audit_log",
      },
      {
        to: "/admin/suspicious-activity",
        label: "Suspicious requests",
        icon: ShieldAlert,
        module: "audit_log",
      },
      {
        to: "/admin/coach-errors",
        label: "Coach error log",
        icon: ShieldAlert,
        module: "audit_log",
      },
      {
        to: "/admin/coach-messages",
        label: "Coach messages",
        icon: ScrollText,
        module: "audit_log",
      },
    ],
  },
];

export function AdminSidebar() {
  const { state } = useSidebar();
  const collapsed = state === "collapsed";
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { canView, roles, departments, isLoading } = useCan();
  // Facilities and finance staff have no student-facing work, so no student portal preview.
  const showStudentPreview = !departments || departments.some((d) => d === "housing" || d === "student_success");
  // While roles load, show everything (super_admin default) — RequireModule guards routes.
  const allow = (i: NavItem) => isLoading || canView(i.module);
  const visibleGroups = groups
    .map((g) => ({
      ...g,
      items: (g.items ?? []).filter(allow),
      subgroups: (g.subgroups ?? [])
        .map((s) => ({ ...s, items: s.items.filter(allow) }))
        .filter((s) => s.items.length > 0),
    }))
    .filter((g) => g.items.length > 0 || g.subgroups.length > 0);

  const roleLabel =
    roles.length > 0 ? roles.map((r) => ROLE_LABELS[r]).join(" · ") : "No role assigned";

  const signOut = async () => {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  };

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="border-b border-sidebar-border">
        <Link to={landingPathForRoles(roles)} className="flex items-center gap-2 px-2 py-1.5">
          <img src={BRAND_LOGO_URL} alt="Grow-Link" className="h-8 w-auto object-contain" />
        </Link>
      </SidebarHeader>
      <SidebarContent>
        {visibleGroups.map((g) => (
          <SidebarGroup key={g.label}>
            <SidebarGroupLabel>{g.label}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {g.items.map((item) => {
                  const active = pathname === item.to || pathname.startsWith(item.to + "/");
                  return (
                    <SidebarMenuItem key={item.to}>
                      <SidebarMenuButton asChild isActive={active}>
                        <Link to={item.to} className="flex items-center gap-2">
                          <item.icon className="h-4 w-4" />
                          {!collapsed && <span>{item.label}</span>}
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
                {g.subgroups.map((sub) => {
                  const hasActive = sub.items.some(
                    (i) => pathname === i.to || pathname.startsWith(i.to + "/"),
                  );
                  return (
                    <Collapsible key={sub.label} defaultOpen={hasActive} className="group/sub">
                      <SidebarMenuItem>
                        <CollapsibleTrigger asChild>
                          <SidebarMenuButton isActive={hasActive && collapsed} tooltip={sub.label}>
                            <sub.icon className="h-4 w-4" />
                            {!collapsed && (
                              <>
                                <span className="flex-1 text-left">{sub.label}</span>
                                <span className="text-[10px] tabular-nums opacity-60">
                                  {sub.items.length}
                                </span>
                                <ChevronDown className="h-4 w-4 transition-transform group-data-[state=open]/sub:rotate-180" />
                              </>
                            )}
                          </SidebarMenuButton>
                        </CollapsibleTrigger>
                        {!collapsed && (
                          <CollapsibleContent>
                            <SidebarMenuSub>
                              {sub.items.map((item) => {
                                const active =
                                  pathname === item.to || pathname.startsWith(item.to + "/");
                                return (
                                  <SidebarMenuSubItem key={item.to}>
                                    <SidebarMenuSubButton asChild isActive={active}>
                                      <Link to={item.to} className="flex items-center gap-2">
                                        <item.icon className="h-3.5 w-3.5" />
                                        <span>{item.label}</span>
                                      </Link>
                                    </SidebarMenuSubButton>
                                  </SidebarMenuSubItem>
                                );
                              })}
                            </SidebarMenuSub>
                          </CollapsibleContent>
                        )}
                      </SidebarMenuItem>
                    </Collapsible>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarFooter className="border-t border-sidebar-border">
        {!collapsed && (
          <div className="px-2 pb-2 pt-1">
            <Badge variant="secondary" className="text-[10px] font-normal">
              {roleLabel}
            </Badge>
          </div>
        )}
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild>
              <Link to="/security">
                <ShieldCheck className="h-4 w-4" />
                {!collapsed && <span>Security &amp; 2FA</span>}
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
          {showStudentPreview && (
          <SidebarMenuItem>
            <SidebarMenuButton asChild tooltip="Preview the student portal">
              <Link to="/admin/student-preview">
                <Eye className="h-4 w-4" />
                {!collapsed && <span>Student view preview</span>}
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
          )}
          <SidebarMenuItem>
            <SidebarMenuButton onClick={signOut}>
              <LogOut className="h-4 w-4" />
              {!collapsed && <span>Sign out</span>}
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
