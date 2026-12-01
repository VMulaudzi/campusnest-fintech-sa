import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import type { SpeedHistory } from "@/lib/internet-speed.functions";

const d = (iso: string) => new Date(iso).toLocaleDateString("en-ZA", { day: "2-digit", month: "short", year: "numeric" });
const dt = (iso: string) => new Date(iso).toLocaleString("en-ZA");
const num = (v: number | null, unit: string, digits = 1) => (v == null ? "—" : `${v.toFixed(digits)} ${unit}`);

export function speedHistoryCsv(history: SpeedHistory) {
  const head = [
    "Date and time",
    "Residence",
    "Room",
    "Student",
    "Download Mbps",
    "Upload Mbps",
    "Delay ms",
    "Jitter ms",
    "Connection",
    "WiFi network",
    "Access point",
    "Result",
    "Recorded by",
  ];
  const esc = (v: string | number | null) => `"${String(v ?? "").replaceAll('"', '""')}"`;
  const lines = history.rows.map((r) =>
    [
      dt(r.createdAt),
      r.building,
      r.room,
      r.student,
      r.downloadMbps,
      r.uploadMbps,
      r.latencyMs,
      r.jitterMs,
      r.connectionType,
      r.wifiSsid,
      r.accessPoint,
      r.rating,
      r.source === "manual" ? "Speedtest" : "In-app test",
    ]
      .map(esc)
      .join(","),
  );
  return [head.map(esc).join(","), ...lines].join("\n");
}

export function downloadFile(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

/** Move-in / stay verification report of internet speed tests. */
export function downloadSpeedReportPdf(
  history: SpeedHistory,
  opts: { title?: string; subject?: string; fileName?: string } = {},
) {
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  const title = opts.title ?? "Internet speed verification report";
  const width = doc.internal.pageSize.getWidth();

  doc.setFontSize(16);
  doc.text(title, 40, 44);
  doc.setFontSize(10);
  doc.text(
    [
      opts.subject ?? history.building ?? "All residences",
      `Period: ${d(history.from)} – ${d(history.to)}`,
      `Generated: ${dt(new Date().toISOString())}`,
    ].join("   |   "),
    40,
    62,
  );

  const s = history.summary;
  doc.setFontSize(11);
  doc.text(
    [
      `Tests: ${s.tests}`,
      `Average download: ${num(s.avgDownload, "Mbps")}`,
      `Average upload: ${num(s.avgUpload, "Mbps")}`,
      `Average delay: ${num(s.avgLatency, "ms", 0)}`,
      `Average jitter: ${num(s.avgJitter, "ms")}`,
      `Below the ${s.target} Mbps target: ${s.belowTarget}`,
    ].join("    "),
    40,
    84,
  );

  autoTable(doc, {
    startY: 100,
    styles: { fontSize: 8, cellPadding: 4 },
    headStyles: { fillColor: [31, 41, 55] },
    head: [[
      "Date and time",
      "Residence",
      "Room",
      "Student",
      "Download",
      "Upload",
      "Delay",
      "Jitter",
      "Connection",
      "WiFi / AP",
      "Result",
      "Source",
    ]],
    body: history.rows.map((r) => [
      dt(r.createdAt),
      r.building ?? "—",
      r.room ?? "—",
      r.student ?? "—",
      num(r.downloadMbps, "Mbps"),
      num(r.uploadMbps, "Mbps"),
      num(r.latencyMs, "ms", 0),
      num(r.jitterMs, "ms"),
      r.connectionType,
      [r.wifiSsid, r.accessPoint].filter(Boolean).join(" / ") || "—",
      r.rating === "good" ? "Good" : r.rating === "fair" ? "Usable" : r.rating === "poor" ? "Too slow" : "Unknown",
      r.source === "manual" ? "Speedtest" : "In-app",
    ]),
  });

  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p += 1) {
    doc.setPage(p);
    doc.setFontSize(8);
    doc.text(
      `Grow-Link internet verification — page ${p} of ${pages}`,
      width - 40,
      doc.internal.pageSize.getHeight() - 20,
      { align: "right" },
    );
  }

  doc.save(opts.fileName ?? `internet-report-${history.from.slice(0, 10)}-to-${history.to.slice(0, 10)}.pdf`);
}
