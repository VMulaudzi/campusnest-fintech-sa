import { Document, Page, Text, View, StyleSheet, pdf } from "@react-pdf/renderer";
import { supabase } from "@/integrations/supabase/client";
import { saveBlob } from "@/lib/download";
import { downloadCSV } from "@/lib/table-export";
import { ITEM_RESULT, type AreaResult } from "@/lib/accreditation-scoring";
import { statusLabel as answerLabel, type AnswerType, type ItemStatus } from "@/lib/accreditation-ratios";
import { categoryLabel } from "@/lib/accreditation-breakdown";


const BRAND = "#0f766e";
const MUTED = "#64748b";
const BORDER = "#e2e8f0";
const RED = "#b91c1c";
const AMBER = "#b45309";
const GREEN = "#047857";

const styles = StyleSheet.create({
  page: { padding: 36, fontSize: 10, fontFamily: "Helvetica", color: "#0f172a" },
  brandBar: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingBottom: 10, borderBottomWidth: 2, borderBottomColor: BRAND, marginBottom: 14 },
  brand: { fontSize: 16, fontFamily: "Helvetica-Bold", color: BRAND },
  brandSub: { fontSize: 9, color: MUTED, marginTop: 2 },
  h1: { fontSize: 18, fontFamily: "Helvetica-Bold", marginTop: 6 },
  h2: { fontSize: 12, fontFamily: "Helvetica-Bold", marginTop: 14, marginBottom: 6, color: BRAND },
  meta: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 6 },
  metaItem: { flexDirection: "column", marginRight: 18, marginBottom: 4 },
  metaLabel: { fontSize: 8, color: MUTED, textTransform: "uppercase", letterSpacing: 0.5 },
  metaValue: { fontSize: 10, fontFamily: "Helvetica-Bold" },
  summary: { flexDirection: "row", marginTop: 12, borderWidth: 1, borderColor: BORDER, borderRadius: 4 },
  summaryCell: { flex: 1, padding: 10, borderRightWidth: 1, borderRightColor: BORDER },
  summaryLast: { borderRightWidth: 0 },
  bigNum: { fontSize: 22, fontFamily: "Helvetica-Bold" },
  badge: { alignSelf: "flex-start", paddingHorizontal: 6, paddingVertical: 2, borderRadius: 3, fontSize: 9, fontFamily: "Helvetica-Bold", color: "#fff", marginTop: 4 },
  critAlert: { marginTop: 10, padding: 8, borderWidth: 1, borderColor: RED, backgroundColor: "#fef2f2", color: RED, borderRadius: 3 },
  table: { borderWidth: 1, borderColor: BORDER, borderRadius: 3, marginTop: 4 },
  tr: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: BORDER },
  trLast: { borderBottomWidth: 0 },
  th: { backgroundColor: "#f1f5f9", padding: 6, fontFamily: "Helvetica-Bold", fontSize: 9 },
  td: { padding: 6, fontSize: 9 },
  colCode: { width: "12%" },
  colName: { width: "48%" },
  colScore: { width: "15%", textAlign: "right" },
  colPct: { width: "12%", textAlign: "right" },
  colWt: { width: "13%", textAlign: "right" },
  secHeader: { flexDirection: "row", justifyContent: "space-between", backgroundColor: "#f8fafc", padding: 6, borderWidth: 1, borderColor: BORDER, borderBottomWidth: 0, marginTop: 10 },
  secTitle: { fontFamily: "Helvetica-Bold", fontSize: 10 },
  critFlag: { color: RED, fontFamily: "Helvetica-Bold", fontSize: 8 },
  evidence: { color: MUTED, fontSize: 8, marginTop: 2 },
  footer: { position: "absolute", bottom: 20, left: 36, right: 36, borderTopWidth: 1, borderTopColor: BORDER, paddingTop: 6, flexDirection: "row", justifyContent: "space-between", fontSize: 8, color: MUTED },
  signRow: { flexDirection: "row", marginTop: 24, gap: 24 },
  signBox: { flex: 1, borderTopWidth: 1, borderTopColor: "#0f172a", paddingTop: 4, fontSize: 9 },
});

const statusColor = (s: string | null) => s === "accredit" ? GREEN : s === "conditional" ? AMBER : s === "reject" ? RED : MUTED;
const statusLabel = (s: string | null) => s === "accredit" ? "ACCREDIT" : s === "conditional" ? "CONDITIONAL PASS" : s === "reject" ? "REJECT" : "IN PROGRESS";

export type ScorecardPdfItem = {
  code: string | null; title: string; is_mandatory: boolean;
  result: string; answer: string; points: string; note: string | null; failed: boolean;
};
export type ScorecardPdfData = {
  app: {
    reference: string | null;
    assessor_name: string | null;
    total_score: number | null;
    pass_status: "accredit" | "conditional" | "reject" | null;
    has_critical_failure: boolean;
    score_computed_at: string | null;
    accommodations?: { name: string; nsfas_reg_number: string | null } | null;
    accreditation_scorecards?: { name: string; version: string; pass_threshold: number; conditional_threshold: number } | null;
    section_scores: AreaResult[] | null;
  };
  /** Score-card areas = checklist areas, each with its checklist items. */
  areas: (AreaResult & { items: ScorecardPdfItem[] })[];
};

function ScorecardDoc({ data }: { data: ScorecardPdfData }) {
  const { app, areas } = data;
  const passT = app.accreditation_scorecards?.pass_threshold ?? 80;
  const condT = app.accreditation_scorecards?.conditional_threshold ?? 60;
  const generatedAt = new Date().toLocaleString();
  const scored = areas.filter((a) => !a.is_mandatory && Number(a.weight) > 0 && a.max > 0);
  const wTotal = scored.reduce((n, a) => n + Number(a.weight), 0);

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <View style={styles.brandBar} fixed>
          <View>
            <Text style={styles.brand}>Grow-Link</Text>
            <Text style={styles.brandSub}>Residence Accreditation Report</Text>
          </View>
          <View>
            <Text style={{ fontSize: 9, color: MUTED, textAlign: "right" }}>Score card calculated from the inspection checklist</Text>
            {app.accreditation_scorecards?.name ? <Text style={{ fontSize: 9, color: MUTED, textAlign: "right" }}>Thresholds: {app.accreditation_scorecards.name}</Text> : null}
          </View>
        </View>

        <Text style={styles.h1}>{app.accommodations?.name ?? "Accommodation"}</Text>
        <View style={styles.meta}>
          <View style={styles.metaItem}><Text style={styles.metaLabel}>Reference</Text><Text style={styles.metaValue}>{app.reference ?? "—"}</Text></View>
          <View style={styles.metaItem}><Text style={styles.metaLabel}>Reg #</Text><Text style={styles.metaValue}>{app.accommodations?.nsfas_reg_number ?? "—"}</Text></View>
          <View style={styles.metaItem}><Text style={styles.metaLabel}>Assessor</Text><Text style={styles.metaValue}>{app.assessor_name ?? "—"}</Text></View>
          <View style={styles.metaItem}><Text style={styles.metaLabel}>Assessed</Text><Text style={styles.metaValue}>{app.score_computed_at ? new Date(app.score_computed_at).toLocaleDateString() : "—"}</Text></View>
        </View>

        <View style={styles.summary}>
          <View style={styles.summaryCell}>
            <Text style={styles.metaLabel}>Overall Score</Text>
            <Text style={styles.bigNum}>{Number(app.total_score ?? 0).toFixed(1)}%</Text>
            <View style={[styles.badge, { backgroundColor: statusColor(app.pass_status) }]}>
              <Text>{statusLabel(app.pass_status)}</Text>
            </View>
          </View>
          <View style={styles.summaryCell}>
            <Text style={styles.metaLabel}>Pass Threshold</Text>
            <Text style={styles.bigNum}>{passT}%</Text>
            <Text style={styles.brandSub}>Conditional {condT}–{passT}%</Text>
          </View>
          <View style={[styles.summaryCell, styles.summaryLast]}>
            <Text style={styles.metaLabel}>Mandatory items</Text>
            <Text style={[styles.bigNum, { color: app.has_critical_failure ? RED : GREEN }]}>{app.has_critical_failure ? "MISSING" : "ALL MET"}</Text>
            <Text style={styles.brandSub}>Any mandatory item not met = auto reject</Text>
          </View>
        </View>

        {app.has_critical_failure && (
          <View style={styles.critAlert}>
            <Text style={{ fontFamily: "Helvetica-Bold" }}>Mandatory item not met</Text>
            <Text style={{ marginTop: 2 }}>One or more mandatory certificates are not met or have no evidence. Remediation required before re-inspection.</Text>
          </View>
        )}

        <Text style={styles.h2}>Score by checklist area</Text>
        <View style={styles.table}>
          <View style={styles.tr}>
            <Text style={[styles.th, styles.colName]}>Area</Text>
            <Text style={[styles.th, styles.colWt]}>Weight</Text>
            <Text style={[styles.th, styles.colScore]}>Items met</Text>
            <Text style={[styles.th, styles.colPct]}>Percent</Text>
            <Text style={[styles.th, styles.colPct]}>Adds</Text>
          </View>
          {areas.map((a, i) => {
            const counts = !a.is_mandatory && Number(a.weight) > 0 && a.max > 0;
            const contrib = counts && wTotal > 0 ? (Number(a.percent) * Number(a.weight)) / wTotal : null;
            return (
              <View key={a.code} style={[styles.tr, i === areas.length - 1 ? styles.trLast : {}]}>
                <Text style={[styles.td, styles.colName]}>{categoryLabel(a.name)}</Text>
                <Text style={[styles.td, styles.colWt]}>{a.is_mandatory ? "Pass/fail" : `${Number(a.weight)}%`}</Text>
                <Text style={[styles.td, styles.colScore]}>{a.scored}/{a.max}</Text>
                <Text style={[styles.td, styles.colPct]}>{Number(a.percent).toFixed(1)}%</Text>
                <Text style={[styles.td, styles.colPct]}>{contrib === null ? "—" : contrib.toFixed(2)}</Text>
              </View>
            );
          })}
        </View>

        <Text style={styles.h2} break>Checklist items</Text>
        {areas.map((a) => (
          <View key={a.code}>
            <View style={styles.secHeader} wrap={false}>
              <Text style={styles.secTitle}>{categoryLabel(a.name)} · {a.is_mandatory ? "Pass / fail" : `Weight ${Number(a.weight)}%`}</Text>
              <Text style={styles.secTitle}>{Number(a.percent).toFixed(1)}% ({a.scored}/{a.max})</Text>
            </View>
            <View style={[styles.table, { borderTopWidth: 0 }]}>
              <View style={styles.tr}>
                <Text style={[styles.th, styles.colCode]}>Code</Text>
                <Text style={[styles.th, styles.colName]}>Item</Text>
                <Text style={[styles.th, styles.colScore]}>Result</Text>
                <Text style={[styles.th, { width: "25%" }]}>Note</Text>
              </View>
              {a.items.map((it, i) => (
                <View key={`${a.code}-${i}`} wrap={false} style={[styles.tr, i === a.items.length - 1 ? styles.trLast : {}, it.failed ? { backgroundColor: "#fef2f2" } : {}]}>
                  <Text style={[styles.td, styles.colCode]}>{it.code ?? "—"}</Text>
                  <View style={[styles.td, styles.colName]}>
                    <Text>{it.title} {it.is_mandatory ? <Text style={styles.critFlag}>[MANDATORY]</Text> : null}</Text>
                    {it.answer !== it.result ? <Text style={styles.evidence}>Checklist: {it.answer}</Text> : null}
                  </View>
                  <Text style={[styles.td, styles.colScore, it.failed ? { color: RED, fontFamily: "Helvetica-Bold" } : {}]}>{it.result} · {it.points}</Text>
                  <Text style={[styles.td, { width: "25%" }]}>{it.note ?? "—"}</Text>
                </View>
              ))}
            </View>
          </View>
        ))}

        <View style={styles.signRow} wrap={false}>
          <Text style={styles.signBox}>Assessor signature · {app.assessor_name ?? ""}</Text>
          <Text style={styles.signBox}>Property representative</Text>
          <Text style={styles.signBox}>Date</Text>
        </View>

        <View style={styles.footer} fixed>
          <Text>Grow-Link · Confidential accreditation report</Text>
          <Text render={({ pageNumber, totalPages }) => `Generated ${generatedAt} · Page ${pageNumber} of ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

export async function downloadScorecardPdf(data: ScorecardPdfData) {
  const blob = await pdf(<ScorecardDoc data={data} />).toBlob();
  const name = data.app.accommodations?.name?.replace(/[^a-z0-9]+/gi, "-").toLowerCase() ?? "accreditation";
  const ref = data.app.reference ?? "scorecard";
  saveBlob(blob, `growlink-accreditation-${name}-${ref}.pdf`);
}

/** Score card for one application, built from its checklist (the only source of scores). */
export async function loadScorecardData(appId: string): Promise<ScorecardPdfData> {
  const { data: app, error: e1 } = await supabase
    .from("accreditation_applications")
    .select("id, reference, assessor_name, total_score, section_scores, pass_status, has_critical_failure, score_computed_at, accommodations(name, nsfas_reg_number), accreditation_scorecards(name, version, pass_threshold, conditional_threshold)")
    .eq("id", appId).single();
  if (e1 || !app) throw e1 ?? new Error("Application not found");

  const [{ data: items, error: e2 }, { data: docs, error: e3 }] = await Promise.all([
    supabase.from("accreditation_checklist_items")
      .select("status, provided_value, evidence_note, requirement:accreditation_requirements(id, code, title, category, is_mandatory, answer_type, unit_label, sort_order)")
      .eq("application_id", appId),
    supabase.from("accreditation_documents").select("requirement_id").eq("application_id", appId).not("requirement_id", "is", null),
  ]);
  if (e2) throw e2;
  if (e3) throw e3;
  const withEvidence = new Set((docs ?? []).map((d: { requirement_id: string | null }) => d.requirement_id));

  type Row = { status: ItemStatus; provided_value: number | null; evidence_note: string | null; requirement: { id: string; code: string | null; title: string; category: string; is_mandatory: boolean; answer_type: string | null; unit_label: string | null; sort_order: number | null } | null };
  const rows = ((items ?? []) as unknown as Row[]).filter((r) => r.requirement)
    .sort((a, b) => (a.requirement!.sort_order ?? 0) - (b.requirement!.sort_order ?? 0));
  const areaList = ((app as unknown as { section_scores: AreaResult[] | null }).section_scores ?? []);
  const areas = areaList.map((a) => ({
    ...a,
    items: rows.filter((r) => r.requirement!.category === a.code).map((r): ScorecardPdfItem => {
      const q = r.requirement!;
      const type = (q.answer_type ?? "status") as AnswerType;
      const res = ITEM_RESULT[r.status];
      const noEvidence = q.is_mandatory && !withEvidence.has(q.id);
      const valueText = r.provided_value != null && r.status !== "not_applicable" ? ` (${r.provided_value}${q.unit_label ? ` ${q.unit_label}` : ""})` : "";
      return {
        code: q.code, title: q.title, is_mandatory: q.is_mandatory,
        result: res.label, answer: answerLabel(type, r.status) + valueText,
        points: a.is_mandatory ? (r.status === "compliant" && !noEvidence ? "Pass" : "Fail") : res.points,
        note: [r.evidence_note, noEvidence ? "No evidence attached" : null].filter(Boolean).join(" · ") || null,
        failed: r.status === "non_compliant" || (q.is_mandatory && (r.status !== "compliant" || noEvidence)),
      };
    }),
  }));
  return { app: app as unknown as ScorecardPdfData["app"], areas };
}

/** Fetch full scorecard data for an application id and trigger a PDF download. */
export async function downloadScorecardPdfForApp(appId: string) {
  await downloadScorecardPdf(await loadScorecardData(appId));
}

/** Download the same accreditation report as a CSV (one row per checklist item). */
export async function downloadScorecardCsvForApp(appId: string) {
  const { app, areas } = await loadScorecardData(appId);
  const rows = areas.flatMap((a) => a.items.map((it) => ({ area: categoryLabel(a.name), weight: a.is_mandatory ? "Pass/fail" : a.weight, ...it })));
  const name = app.accommodations?.name?.replace(/[^a-z0-9]+/gi, "-").toLowerCase() ?? "accreditation";
  downloadCSV(`growlink-accreditation-${name}-${app.reference ?? "scorecard"}.csv`, rows, [
    { header: "Area", value: (r) => r.area },
    { header: "Area weight", value: (r) => r.weight },
    { header: "Item code", value: (r) => r.code ?? "" },
    { header: "Checklist item", value: (r) => r.title },
    { header: "Mandatory", value: (r) => (r.is_mandatory ? "Yes" : "No") },
    { header: "Checklist answer", value: (r) => r.answer },
    { header: "Result", value: (r) => r.result },
    { header: "Points", value: (r) => r.points },
    { header: "Note", value: (r) => r.note ?? "" },
  ]);
}


/* --------- Inspection log PDF --------- */
export type InspectionPdfData = {
  inspection: {
    id: string; scheduled_on: string; inspector_name: string | null;
    outcome: string; findings: string | null; follow_up_on: string | null;
    created_at?: string | null;
  };
  app: {
    reference: string | null;
    total_score: number | null;
    pass_status: "accredit" | "conditional" | "reject" | null;
    has_critical_failure: boolean;
    accommodations?: { name: string; nsfas_reg_number: string | null } | null;
  };
};

const outcomeColor = (o: string) =>
  o === "passed" ? GREEN : o === "failed" ? RED : o === "conditional" ? AMBER : MUTED;

function InspectionDoc({ data }: { data: InspectionPdfData }) {
  const { inspection, app } = data;
  const generatedAt = new Date().toLocaleString();
  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <View style={styles.brandBar} fixed>
          <View>
            <Text style={styles.brand}>Grow-Link</Text>
            <Text style={styles.brandSub}>Site Inspection Report</Text>
          </View>
          <View>
            <Text style={{ fontSize: 9, color: MUTED, textAlign: "right" }}>Inspection #{inspection.id.slice(0, 8)}</Text>
            <Text style={{ fontSize: 9, color: MUTED, textAlign: "right" }}>{inspection.scheduled_on}</Text>
          </View>
        </View>

        <Text style={styles.h1}>{app.accommodations?.name ?? "Accommodation"}</Text>
        <View style={styles.meta}>
          <View style={styles.metaItem}><Text style={styles.metaLabel}>Application ref</Text><Text style={styles.metaValue}>{app.reference ?? "—"}</Text></View>
          <View style={styles.metaItem}><Text style={styles.metaLabel}>Reg #</Text><Text style={styles.metaValue}>{app.accommodations?.nsfas_reg_number ?? "—"}</Text></View>
          <View style={styles.metaItem}><Text style={styles.metaLabel}>Inspector</Text><Text style={styles.metaValue}>{inspection.inspector_name ?? "—"}</Text></View>
          <View style={styles.metaItem}><Text style={styles.metaLabel}>Scheduled</Text><Text style={styles.metaValue}>{inspection.scheduled_on}</Text></View>
          <View style={styles.metaItem}><Text style={styles.metaLabel}>Follow-up</Text><Text style={styles.metaValue}>{inspection.follow_up_on ?? "—"}</Text></View>
        </View>

        <View style={styles.summary}>
          <View style={styles.summaryCell}>
            <Text style={styles.metaLabel}>Outcome</Text>
            <View style={[styles.badge, { backgroundColor: outcomeColor(inspection.outcome) }]}>
              <Text>{inspection.outcome.toUpperCase()}</Text>
            </View>
          </View>
          <View style={styles.summaryCell}>
            <Text style={styles.metaLabel}>Current score</Text>
            <Text style={styles.bigNum}>{app.total_score !== null ? `${app.total_score.toFixed(1)}%` : "—"}</Text>
            <Text style={styles.brandSub}>{statusLabel(app.pass_status)}</Text>
          </View>
          <View style={[styles.summaryCell, styles.summaryLast]}>
            <Text style={styles.metaLabel}>Critical failures</Text>
            <Text style={[styles.bigNum, { color: app.has_critical_failure ? RED : GREEN }]}>{app.has_critical_failure ? "YES" : "NONE"}</Text>
          </View>
        </View>

        <Text style={styles.h2}>Findings</Text>
        <View style={{ borderWidth: 1, borderColor: BORDER, borderRadius: 3, padding: 10, minHeight: 120 }}>
          <Text style={{ fontSize: 10, lineHeight: 1.5 }}>{inspection.findings ?? "No findings recorded."}</Text>
        </View>

        <View style={styles.signRow} wrap={false}>
          <Text style={styles.signBox}>Inspector signature · {inspection.inspector_name ?? ""}</Text>
          <Text style={styles.signBox}>Property representative</Text>
          <Text style={styles.signBox}>Date</Text>
        </View>

        <View style={styles.footer} fixed>
          <Text>Grow-Link · Confidential inspection report</Text>
          <Text render={({ pageNumber, totalPages }) => `Generated ${generatedAt} · Page ${pageNumber} of ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

export async function downloadInspectionPdf(inspectionId: string) {
  const { data: ins, error } = await supabase
    .from("accreditation_inspections")
    .select("id, scheduled_on, inspector_name, outcome, findings, follow_up_on, created_at, application_id")
    .eq("id", inspectionId).single();
  if (error || !ins) throw error ?? new Error("Inspection not found");

  const { data: app, error: e2 } = await supabase
    .from("accreditation_applications")
    .select("reference, total_score, pass_status, has_critical_failure, accommodations(name, nsfas_reg_number)")
    .eq("id", ins.application_id).single();
  if (e2 || !app) throw e2 ?? new Error("Application not found");

  const blob = await pdf(<InspectionDoc data={{ inspection: ins, app: app as unknown as InspectionPdfData["app"] }} />).toBlob();
  const name = app.accommodations?.name?.replace(/[^a-z0-9]+/gi, "-").toLowerCase() ?? "accommodation";
  saveBlob(blob, `growlink-inspection-${name}-${ins.scheduled_on}.pdf`);
}
