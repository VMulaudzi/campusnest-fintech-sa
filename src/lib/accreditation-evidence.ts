// Rules for accreditation evidence (certificates, photos) and mandatory checklist items.

export const EVIDENCE_MAX_BYTES = 25 * 1024 * 1024;
/** File picker: documents only — photos come from the stamped in-app camera. */
export const EVIDENCE_ACCEPT = ".pdf,.doc,.docx,application/pdf";

const ALLOWED_EXT = ["pdf", "doc", "docx", "jpg", "jpeg", "png", "webp", "heic", "heif"];

export function isAllowedEvidence(file: {
  name: string;
  type: string;
  size: number;
}): { ok: true } | { ok: false; reason: string } {
  if (file.size <= 0) return { ok: false, reason: "file is empty" };
  if (file.size > EVIDENCE_MAX_BYTES) return { ok: false, reason: "larger than 25 MB" };
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  const typeOk =
    file.type.startsWith("image/") ||
    file.type === "application/pdf" ||
    file.type === "application/msword" ||
    file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  if (!typeOk && !ALLOWED_EXT.includes(ext))
    return { ok: false, reason: "only PDF, Word or photos are accepted" };
  return { ok: true };
}

/** Storage path: first folder must be the application id (storage access rule). */
export function evidencePath(
  applicationId: string,
  criterionId: string,
  fileName: string,
  now: number,
): string {
  const safe = fileName.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(-80) || "evidence";
  return `${applicationId}/evidence/${criterionId}/${now}_${safe}`;
}

export type MandatoryState = "provided" | "missing" | "unset";

/** A mandatory certificate counts as provided only with a positive score; N/A is never allowed. */
export function mandatoryState(score: {
  score: number | null;
  is_not_applicable: boolean;
}): MandatoryState {
  if (score.is_not_applicable) return "missing";
  if (score.score === null) return "unset";
  return score.score > 0 ? "provided" : "missing";
}

/** Marking a mandatory certificate as provided needs at least one evidence file. */
export function canMarkProvided(evidenceCount: number): boolean {
  return evidenceCount > 0;
}

export type OutstandingChecklistItem = {
  itemId: string;
  requirementId: string;
  code: string;
  title: string;
  category: string;
  mandatory: boolean;
};

/**
 * Checklist items still "pending" — these block submission. Mandatory items come first,
 * then the checklist's own order, so the list reads the same as the Checklist tab.
 */
export function outstandingChecklistItems(
  items: { id: string; requirement_id: string; status: string }[],
  reqs: {
    id: string;
    code: string;
    title: string;
    category: string;
    is_mandatory: boolean;
    sort_order: number;
  }[],
): OutstandingChecklistItem[] {
  const reqById = new Map(reqs.map((r) => [r.id, r]));
  return items
    .filter((i) => i.status === "pending")
    .map((i) => {
      const r = reqById.get(i.requirement_id);
      return {
        itemId: i.id,
        requirementId: i.requirement_id,
        code: r?.code ?? "",
        title: r?.title ?? "Checklist item",
        category: r?.category ?? "Other",
        mandatory: r?.is_mandatory ?? false,
        order: r?.sort_order ?? Number.MAX_SAFE_INTEGER,
      };
    })
    .sort((a, b) => Number(b.mandatory) - Number(a.mandatory) || a.order - b.order)
    .map(({ order: _order, ...rest }) => rest);
}

/** What every certificate file must show so an assessor can accept it. */
export const CERTIFICATE_MUST_SHOW =
  "It must show this residence's address or erf number, who issued it (name, signature and registration number), and the date issued.";

/** Exactly what to provide for each standard certificate (keyed by standard_code). */
export const STANDARD_EVIDENCE: Record<string, string> = {
  PLANS:
    "Building plans with the municipality's approval stamp and approval date, covering the building as it is used today.",
  ZONING:
    "The municipal zoning certificate or special-consent letter that allows student / residential accommodation on this property.",
  COO: "The Certificate of Occupancy issued by the municipal building control officer for this building.",
  COC: "The Electrical Certificate of Compliance signed by a registered electrician, covering the whole building and any electrical work since.",
  FIRE: "The fire safety certificate (SANS 10400-T) or fire compliance letter from the local fire department, current for this year.",
  STRUCT:
    "The Structural Integrity Certificate signed by a registered Professional Engineer — the ECSA Pr Eng number must be visible.",
  ROOF: "The Roof Loading Certificate signed by a registered Professional Engineer — the ECSA Pr Eng number must be visible.",
};

type EvidenceReq = {
  standard_code?: string | null;
  is_mandatory: boolean;
  requires_document?: boolean | null;
  answer_type?: string | null;
  min_value?: number | string | null;
  unit_label?: string | null;
};

/** Plain-language "Evidence needed" line for one checklist item. */
export function evidenceNeeded(r: EvidenceReq): string {
  const std = r.standard_code ? STANDARD_EVIDENCE[r.standard_code] : undefined;
  if (std)
    return `${std} ${CERTIFICATE_MUST_SHOW} Upload the PDF/Word file or photograph it with the in-app camera.`;
  if (r.is_mandatory || r.requires_document) {
    return `Upload the document (PDF/Word) or photograph it with the in-app camera. ${CERTIFICATE_MUST_SHOW}`;
  }
  switch (r.answer_type) {
    case "ratio":
      return "Count the working units on site and enter the number — the ratio is calculated from Students housed. A camera photo is recommended.";
    case "minimum":
      return `Measure on site and enter the smallest value${r.unit_label ? ` in ${r.unit_label}` : ""}. A camera photo of the measurement is recommended.`;
    case "wifi_points":
      return `Run the speed test at 4 points in the building; each must reach ${Number(r.min_value ?? 10)} Mbps.`;
    case "yes_no":
      return "Check it on site and answer Yes or No. A camera photo is recommended.";
    default:
      return "Check it on site and record the result. Attach a camera photo or document if you have one.";
  }
}

export type ApprovalBlockerReason = "not_on_checklist" | "not_answered" | "not_met" | "no_evidence";

export const APPROVAL_BLOCKER_LABEL: Record<ApprovalBlockerReason, string> = {
  not_on_checklist: "Not on this checklist yet",
  not_answered: "Not checked yet",
  not_met: "Marked not met",
  no_evidence: "Marked Compliant, but no certificate attached",
};

export type ApprovalBlocker = {
  requirementId: string;
  title: string;
  reason: ApprovalBlockerReason;
};

/**
 * Mandatory items that stop approval — mirrors the database's accreditation_missing_mandatory():
 * every mandatory item must be Compliant AND have at least one evidence file, and every standard
 * certificate must be on the checklist.
 */
export function approvalBlockers(
  items: { requirement_id: string; status: string }[],
  reqs: {
    id: string;
    title: string;
    is_mandatory: boolean;
    standard_code?: string | null;
    university_id?: string | null;
    active?: boolean;
    sort_order?: number;
  }[],
  evidenceCount: (requirementId: string) => number,
): ApprovalBlocker[] {
  const byReq = new Map(items.map((i) => [i.requirement_id, i]));
  const out: (ApprovalBlocker & { order: number })[] = [];
  for (const r of reqs) {
    const item = byReq.get(r.id);
    const order = r.sort_order ?? Number.MAX_SAFE_INTEGER;
    if (!item) {
      if (r.standard_code && !r.university_id && r.active !== false)
        out.push({ requirementId: r.id, title: r.title, reason: "not_on_checklist", order });
      continue;
    }
    if (!r.is_mandatory) continue;
    if (item.status === "compliant") {
      if (evidenceCount(r.id) === 0)
        out.push({ requirementId: r.id, title: r.title, reason: "no_evidence", order });
    } else {
      out.push({
        requirementId: r.id,
        title: r.title,
        reason: item.status === "pending" ? "not_answered" : "not_met",
        order,
      });
    }
  }
  return out.sort((a, b) => a.order - b.order).map(({ order: _o, ...b }) => b);
}
