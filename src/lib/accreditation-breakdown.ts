/** Item-by-item accreditation breakdown (every checklist item, incl. NSFAS ratios, safety & Wi-Fi) for housing officials. */
import {
  formatRatio,
  ratioOutcome,
  statusLabel,
  type AnswerType,
  type ItemStatus,
} from "@/lib/accreditation-ratios";
import { wifiOutcome } from "@/lib/accreditation-wifi";

/** Category display order; anything unknown goes last alphabetically. */
export const CATEGORY_ORDER = [
  "Building Compliance",
  "Safety",
  "Facility ratios (NSFAS)",
  "Room compliance",
  "Habitability",
  "Health",
  "ICT",
  "Management",
  "Catering",
  "Transport",
];
export const CATEGORY_LABEL: Record<string, string> = { Safety: "Safety & security" };
export const categoryLabel = (c: string) => CATEGORY_LABEL[c] ?? c;

export type Requirement = {
  id: string;
  category: string;
  title: string;
  answer_type: AnswerType | string;
  is_mandatory: boolean;
  ratio_students_per_unit: number | string | null;
  min_value: number | string | null;
  unit_label: string | null;
  sort_order: number | null;
};
export type Item = {
  application_id: string;
  requirement_id: string;
  status: ItemStatus | string;
  provided_value: number | string | null;
  evidence_note: string | null;
};
export type Wifi = {
  application_id: string;
  point_no: number;
  location: string;
  download_mbps: number | string;
};

export function sortRequirements<T extends Pick<Requirement, "category" | "sort_order" | "title">>(
  reqs: T[],
): T[] {
  const idx = (c: string) => {
    const i = CATEGORY_ORDER.indexOf(c);
    return i < 0 ? 99 : i;
  };
  return [...reqs].sort(
    (a, b) =>
      idx(a.category) - idx(b.category) ||
      a.category.localeCompare(b.category) ||
      (a.sort_order ?? 0) - (b.sort_order ?? 0) ||
      a.title.localeCompare(b.title),
  );
}

export const WIFI_DEFAULT_MIN = 10;

/** What the standard asks for, in plain words. */
export function requirementText(q: Requirement): string {
  const per = Number(q.ratio_students_per_unit),
    min = Number(q.min_value);
  switch (q.answer_type) {
    case "ratio":
      return `1 per ${per} students`;
    case "minimum":
      return `At least ${min} ${q.unit_label ?? "m²"}`;
    case "wifi_points":
      return `4 points, each ≥ ${q.min_value != null ? min : WIFI_DEFAULT_MIN} Mbps`;
    case "yes_no":
      return "Yes / No";
    default:
      return q.is_mandatory ? "Certificate / evidence required" : "Inspector check";
  }
}

export type Cell = {
  status: ItemStatus;
  label: string;
  value: string | null;
  detail: string | null;
};

/** One residence's answer to one requirement. Ratio, minimum and Wi-Fi are recalculated the same way the database does. */
export function cellFor(
  q: Requirement,
  item: Item | undefined,
  students: number | null,
  wifi: Wifi[],
): Cell {
  const type = q.answer_type as AnswerType;
  if (!item) return { status: "pending", label: "Not assessed", value: null, detail: null };
  const stored = item.status as ItemStatus;
  if (stored === "not_applicable")
    return { status: stored, label: "N/A", value: null, detail: item.evidence_note };
  if (type === "ratio") {
    const provided = item.provided_value == null ? null : Number(item.provided_value);
    const o = ratioOutcome(students, provided, Number(q.ratio_students_per_unit));
    if (provided == null) return { status: "pending", label: "Pending", value: null, detail: null };
    const need = o.required != null ? `needs ${o.required}` : "students not recorded";
    return {
      status: o.status,
      label:
        o.status === "compliant" ? "Met" : o.status === "non_compliant" ? "Not met" : "Pending",
      value: `${provided} · ${formatRatio(o.studentsPerUnit)}`,
      detail: `${provided} provided, ${need}${o.shortfall ? ` — short by ${o.shortfall}` : ""}`,
    };
  }
  if (type === "minimum") {
    const v = item.provided_value == null ? null : Number(item.provided_value);
    if (v == null) return { status: "pending", label: "Pending", value: null, detail: null };
    const ok = v >= Number(q.min_value);
    return {
      status: ok ? "compliant" : "non_compliant",
      label: ok ? "Met" : "Not met",
      value: `${v} ${q.unit_label ?? "m²"}`,
      detail: `Measured ${v} ${q.unit_label ?? "m²"}, minimum ${Number(q.min_value)}`,
    };
  }
  if (type === "wifi_points") {
    const min = q.min_value != null ? Number(q.min_value) : WIFI_DEFAULT_MIN;
    const o = wifiOutcome(
      wifi.map((w) => ({ point_no: w.point_no, download_mbps: Number(w.download_mbps) })),
      min,
    );
    if (o.recorded === 0)
      return {
        status: "pending",
        label: "Pending",
        value: null,
        detail: "No speed tests recorded",
      };
    return {
      status: o.status,
      label:
        o.status === "compliant"
          ? "Met"
          : o.status === "non_compliant"
            ? "Not met"
            : `${o.recorded}/4 points`,
      value: `slowest ${o.lowestDownload} Mbps`,
      detail: wifi
        .slice()
        .sort((a, b) => a.point_no - b.point_no)
        .map((w) => `${w.point_no}. ${w.location}: ${Number(w.download_mbps)} Mbps`)
        .join(" · "),
    };
  }
  return {
    status: stored,
    label:
      stored === "pending"
        ? "Pending"
        : statusLabel(type === "yes_no" ? "yes_no" : "status", stored),
    value: null,
    detail: item.evidence_note,
  };
}

/** Met out of assessed items; pending items are counted separately and N/A items are left out. */
export function tally(cells: Cell[]) {
  const met = cells.filter((c) => c.status === "compliant").length;
  const notMet = cells.filter((c) => c.status === "non_compliant").length;
  return {
    met,
    notMet,
    pending: cells.filter((c) => c.status === "pending").length,
    total: met + notMet,
  };
}
