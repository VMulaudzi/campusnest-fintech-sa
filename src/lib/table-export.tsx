import { Document, Page, Text, View, Image, StyleSheet, pdf } from "@react-pdf/renderer";
import { normalizeBranding, type ReportBranding } from "@/lib/report-branding";
import { saveBlob } from "@/lib/download";


export type ExportCol<T> = { header: string; value: (row: T) => string | number | null | undefined };

const csvEscape = (v: unknown): string => {
  if (v == null) return "";
  let s = String(v);
  // Neutralise spreadsheet formula triggers.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};

export function buildCSV<T>(rows: T[], cols: ExportCol<T>[]): string {
  const header = cols.map((c) => csvEscape(c.header)).join(",");
  const body = rows.map((r) => cols.map((c) => csvEscape(c.value(r))).join(",")).join("\n");
  return "\uFEFF" + header + "\n" + body;
}

export function downloadCSV<T>(filename: string, rows: T[], cols: ExportCol<T>[]) {
  const blob = new Blob([buildCSV(rows, cols)], { type: "text/csv;charset=utf-8;" });
  saveBlob(blob, filename.endsWith(".csv") ? filename : `${filename}.csv`);
}


const BRAND = "#0f766e";
const BORDER = "#e2e8f0";
const MUTED = "#64748b";

const styles = StyleSheet.create({
  page: { padding: 28, fontSize: 9, fontFamily: "Helvetica", color: "#0f172a" },
  brandBar: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", paddingBottom: 8, borderBottomWidth: 2, borderBottomColor: BRAND, marginBottom: 12 },
  brand: { fontSize: 14, fontFamily: "Helvetica-Bold", color: BRAND },
  brandSub: { fontSize: 8, color: MUTED, marginTop: 2 },
  title: { fontSize: 13, fontFamily: "Helvetica-Bold" },
  meta: { fontSize: 8, color: MUTED, marginTop: 2 },
  table: { borderWidth: 1, borderColor: BORDER, borderRadius: 2 },
  tr: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: BORDER },
  trLast: { borderBottomWidth: 0 },
  th: { backgroundColor: "#f1f5f9", padding: 5, fontFamily: "Helvetica-Bold", fontSize: 8 },
  td: { padding: 5, fontSize: 8 },
  footer: { position: "absolute", bottom: 16, left: 28, right: 28, flexDirection: "row", justifyContent: "space-between", fontSize: 7, color: MUTED },
  sectionTitle: { fontSize: 10, fontFamily: "Helvetica-Bold", marginBottom: 6 },
  kpiRow: { flexDirection: "row", gap: 8, marginBottom: 12 },
  kpi: { flexGrow: 1, flexBasis: 0, borderWidth: 1, borderColor: BORDER, borderRadius: 2, padding: 6 },
  kpiLabel: { fontSize: 7, color: MUTED, textTransform: "uppercase" },
  kpiValue: { fontSize: 13, fontFamily: "Helvetica-Bold", marginTop: 2 },
  kpiHint: { fontSize: 7, color: MUTED, marginTop: 2 },
  stageRow: { flexDirection: "row", alignItems: "center", marginBottom: 4 },
  stageLabel: { width: 90, fontSize: 8 },
  barTrack: { height: 8, backgroundColor: "#f1f5f9", borderRadius: 2, flexGrow: 1, flexBasis: 0 },
  barFill: { height: 8, backgroundColor: BRAND, borderRadius: 2 },
  stageMeta: { width: 150, fontSize: 7, color: MUTED, textAlign: "right" },
  brandLeft: { flexDirection: "row", alignItems: "center", gap: 8 },
  logo: { height: 26, maxWidth: 120, objectFit: "contain" },
  watermarkWrap: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  watermark: { fontSize: 78, fontFamily: "Helvetica-Bold", transform: "rotate(-30deg)", textAlign: "center" },

});

export type ExportKPI = { label: string; value: string; hint?: string };
export type ExportStage = { label: string; count: number; note?: string };
export type PDFExtras = {
  subtitle?: string;
  kpis?: ExportKPI[];
  funnel?: ExportStage[];
  funnelTitle?: string;
  notes?: { title?: string; body: string };
  branding?: Partial<ReportBranding>;
};

function TablePDF<T>({ title, rows, cols, extras }: { title: string; rows: T[]; cols: ExportCol<T>[]; extras?: PDFExtras }) {
  const colWidth = `${100 / cols.length}%`;
  const funnelMax = extras?.funnel?.length ? Math.max(...extras.funnel.map((s) => s.count), 1) : 1;
  const b = normalizeBranding(extras?.branding);
  const accent = b.brandColor || BRAND;
  return (
    <Document>
      <Page size="A4" orientation="landscape" style={styles.page}>
        {b.watermarkText ? (
          <View style={styles.watermarkWrap} fixed>
            <Text style={[styles.watermark, { color: accent, opacity: b.watermarkOpacity }]}>
              {b.watermarkText}
            </Text>
          </View>
        ) : null}

        <View style={[styles.brandBar, { borderBottomColor: accent }]} fixed>
          <View style={styles.brandLeft}>
            {b.logoUrl ? <Image src={b.logoUrl} style={styles.logo} /> : null}
            <View>
              <Text style={[styles.brand, { color: accent }]}>{b.brandName}</Text>
              {b.brandTagline ? <Text style={styles.brandSub}>{b.brandTagline}</Text> : null}
            </View>
          </View>
          <View>
            <Text style={styles.title}>{title}</Text>
            <Text style={styles.meta}>
              Exported {new Date().toLocaleString("en-ZA")} · {rows.length} records
              {extras?.subtitle ? ` · ${extras.subtitle}` : ""}
            </Text>
          </View>
        </View>

        {extras?.kpis?.length ? (
          <View style={styles.kpiRow}>
            {extras.kpis.map((k) => (
              <View key={k.label} style={styles.kpi}>
                <Text style={styles.kpiLabel}>{k.label}</Text>
                <Text style={styles.kpiValue}>{k.value}</Text>
                {k.hint ? <Text style={styles.kpiHint}>{k.hint}</Text> : null}
              </View>
            ))}
          </View>
        ) : null}

        {extras?.funnel?.length ? (
          <View style={{ marginBottom: 12 }}>
            <Text style={styles.sectionTitle}>{extras.funnelTitle ?? "Conversion funnel"}</Text>
            {extras.funnel.map((s) => (
              <View key={s.label} style={styles.stageRow}>
                <Text style={styles.stageLabel}>{s.label}</Text>
                <View style={styles.barTrack}>
                  <View style={[styles.barFill, { backgroundColor: accent, width: `${Math.max((s.count / funnelMax) * 100, 1)}%` }]} />
                </View>
                <Text style={styles.stageMeta}>
                  {s.count.toLocaleString()}{s.note ? ` · ${s.note}` : ""}
                </Text>
              </View>
            ))}
          </View>
        ) : null}

        {extras?.notes?.body ? (
          <View style={{ marginBottom: 12 }}>
            <Text style={styles.sectionTitle}>{extras.notes.title ?? "Analysis"}</Text>
            <Text style={{ fontSize: 8, lineHeight: 1.5 }}>{extras.notes.body}</Text>
          </View>
        ) : null}






        <View style={styles.table}>
          <View style={styles.tr} fixed>
            {cols.map((c) => (
              <Text key={c.header} style={[styles.th, { width: colWidth }]}>{c.header}</Text>
            ))}
          </View>
          {rows.map((r, i) => (
            <View key={i} style={[styles.tr, i === rows.length - 1 ? styles.trLast : {}]} wrap={false}>
              {cols.map((c) => {
                const v = c.value(r);
                return (
                  <Text key={c.header} style={[styles.td, { width: colWidth }]}>
                    {v == null || v === "" ? "—" : String(v)}
                  </Text>
                );
              })}
            </View>
          ))}
        </View>

        <View style={styles.footer} fixed>
          <Text>{b.footerText}</Text>
          {b.showPageNumbers ? (
            <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
          ) : (
            <Text />
          )}
        </View>
      </Page>
    </Document>
  );
}


export async function downloadPDF<T>(filename: string, title: string, rows: T[], cols: ExportCol<T>[], extras?: PDFExtras) {
  const blob = await pdf(<TablePDF title={title} rows={rows} cols={cols} extras={extras} />).toBlob();
  saveBlob(blob, filename.endsWith(".pdf") ? filename : `${filename}.pdf`);
}
