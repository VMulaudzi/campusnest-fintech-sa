import type { AppRole } from "@/lib/rbac";
import { useMyRoles } from "@/lib/rbac";

/**
 * Central policy for who may read each audit surface, and how much of it.
 *
 * - "full"   → sees actor identities, student names, free-text notes, raw ids
 * - "masked" → may audit *what* happened, but personal / free-text detail is
 *              redacted (emails, names, ids, notes)
 * - "none"   → may not open the surface at all
 *
 * Database RLS remains the hard boundary; this layer stops privileged detail
 * from being rendered to admin roles that only need oversight.
 */
export type AuditSurface = "access" | "housing" | "application" | "nexus";

export type AuditClearance = "full" | "masked" | "none";

type SurfacePolicy = {
  label: string;
  /** Roles that see every field. */
  full: AppRole[];
  /** Roles that may view the surface with sensitive fields masked. */
  masked: AppRole[];
};

export const AUDIT_POLICY: Record<AuditSurface, SurfacePolicy> = {
  access: {
    label: "Access & role audit log",
    full: ["super_admin"],
    masked: [],
  },
  housing: {
    label: "Student Housing audit trail",
    full: ["super_admin", "campus_admin", "manager"],
    masked: ["university_staff", "finance_officer"],
  },
  application: {
    label: "Application status history",
    full: ["super_admin", "campus_admin", "manager"],
    masked: ["university_staff", "finance_officer"],
  },
  nexus: {
    label: "Nexus audit log",
    full: ["super_admin", "finance_officer"],
    masked: ["campus_admin", "manager", "employer"],
  },
};

export function auditClearance(roles: AppRole[], surface: AuditSurface): AuditClearance {
  if (roles.includes("super_admin")) return "full";
  const policy = AUDIT_POLICY[surface];
  if (policy.full.some((r) => roles.includes(r))) return "full";
  if (policy.masked.some((r) => roles.includes(r))) return "masked";
  return "none";
}

/** React helper: clearance for the signed-in user on a given audit surface. */
export function useAuditClearance(surface: AuditSurface) {
  const { data: roles = [], isLoading } = useMyRoles();
  const clearance = auditClearance(roles, surface);
  return {
    roles,
    isLoading,
    clearance,
    canView: clearance !== "none",
    isMasked: clearance === "masked",
  };
}

/* ------------------------------------------------------------------ */
/* Field-level masking helpers                                         */
/* ------------------------------------------------------------------ */

export const REDACTED = "•••••";

/** andy.matakanye@grow.co.za → a•••@grow.co.za */
export function maskEmail(value: string | null | undefined): string | null {
  if (!value) return null;
  const [local, domain] = String(value).split("@");
  if (!domain) return REDACTED;
  return `${local.slice(0, 1)}•••@${domain}`;
}

/** Andy Matakanye → A. M. */
export function maskPersonName(value: string | null | undefined): string | null {
  if (!value) return null;
  const parts = String(value).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return null;
  return parts.map((p) => `${p[0].toUpperCase()}.`).join(" ");
}

/** UUIDs and reference ids are reduced to a short, non-resolvable stub. */
export function maskId(value: string | null | undefined): string | null {
  if (!value) return null;
  return `${String(value).slice(0, 4)}••••`;
}

/** Free text (notes, reasons, summaries) may contain personal detail. */
export function maskFreeText(value: string | null | undefined): string | null {
  if (!value) return null;
  return REDACTED;
}

/**
 * Apply the clearance to a single field.
 * `kind` picks the masking strategy; "full" clearance always passes through.
 */
export function maskField(
  clearance: AuditClearance,
  kind: "email" | "name" | "id" | "text",
  value: string | null | undefined,
): string | null {
  if (clearance === "full") return value ?? null;
  switch (kind) {
    case "email":
      return maskEmail(value);
    case "name":
      return maskPersonName(value);
    case "id":
      return maskId(value);
    default:
      return maskFreeText(value);
  }
}
