/**
 * Downloadable PDF of the Student Housing occupancy comparison: private vs university-owned
 * residences, with beds, students, empty beds and vacancy rates per residence. Figures come from
 * occupancyByOwnership() so the PDF always matches the dashboard chart.
 */
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { OWNERSHIP_LABEL, OWNERSHIPS, occupancyByOwnership, type OwnershipOccupancy } from "@/lib/accommodation-ownership";

type Rgb = [number, number, number];
const NAVY: Rgb = [27, 42, 74];
const MINT: Rgb = [143, 203, 155];
const TRACK: Rgb = [228, 233, 241];
const GREY: Rgb = [96, 108, 128];
const BAR: Record<"private" | "university", Rgb> = { private: [104, 178, 124], university: NAVY };

export type OccupancyReportRow = { id: string; name: string; ownership?: string | null; beds: number; occupied: number };
export type OccupancyReportOptions = { universityName?: string | null; scopeLabel?: string; generatedAt?: Date };

const when = (d: Date) =>
  d.toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const pctText = (v: number | null) => (v == null ? "—" : `${v}%`);

export function occupancyReportFileName(universityName: string | null | undefined, d = new Date()) {
  const slug = (universityName ?? "student-housing").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "student-housing";
  const day = d.toLocaleDateString("en-CA", { timeZone: "Africa/Johannesburg" });
  return `occupancy-private-vs-university-${slug}-${day}.pdf`;
}

/** One sentence comparing vacancy between the two kinds of residence, or null when one side is missing. */
export function occupancyHeadline(groups: Record<"private" | "university", OwnershipOccupancy>): string | null {
  const p = groups.private.vacancyPct;
  const u = groups.university.vacancyPct;
  if (p == null || u == null) return null;
  if (p === u) return `Private and university-owned residences both have ${p}% of beds empty.`;
  const [low, high] = u < p ? ["University-owned residences", "private accommodation"] : ["Private accommodation", "university-owned residences"];
  return `${low} have ${Math.abs(p - u)} percentage points fewer empty beds than ${high} (${Math.min(p, u)}% vs ${Math.max(p, u)}% vacant).`;
}

export function buildOccupancyReportPdf(rows: OccupancyReportRow[], opts: OccupancyReportOptions = {}): jsPDF {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 40;
  const groups = occupancyByOwnership(rows);
  const shown = OWNERSHIPS.map((o) => groups[o]).filter((g) => g.residences.length > 0);

  // Header band
  doc.setFillColor(...NAVY);
  doc.rect(0, 0, W, 64, "F");
  doc.setTextColor(255, 255, 255).setFont("helvetica", "bold").setFontSize(18).text("Grow-Link", M, 32);
  doc.setTextColor(...MINT).setFont("helvetica", "normal").setFontSize(9).text("One campus. Connected.", M, 47);
  doc.setTextColor(255, 255, 255).setFontSize(10).text("Student Housing", W - M, 37, { align: "right" });

  let y = 98;
  doc.setTextColor(...NAVY).setFont("helvetica", "bold").setFontSize(16).text("Occupancy report: private vs university-owned", M, y);
  y += 17;
  doc.setTextColor(...GREY).setFont("helvetica", "normal").setFontSize(9)
    .text([opts.universityName ?? "Student Housing", opts.scopeLabel ?? "All residences", `Generated ${when(opts.generatedAt ?? new Date())}`].join("   ·   "), M, y);
  y += 16;

  // Summary cards
  const gap = 12;
  const cardW = shown.length > 1 ? (W - 2 * M - gap) / 2 : W - 2 * M;
  shown.forEach((g, i) => {
    const x = M + i * (cardW + gap);
    doc.setDrawColor(...TRACK).setLineWidth(1).roundedRect(x, y, cardW, 84, 6, 6, "S");
    doc.setTextColor(...NAVY).setFont("helvetica", "bold").setFontSize(10).text(OWNERSHIP_LABEL[g.ownership], x + 12, y + 18);
    doc.setTextColor(...GREY).setFont("helvetica", "normal").setFontSize(8)
      .text(`${g.residences.length} ${g.residences.length === 1 ? "residence" : "residences"}`, x + cardW - 12, y + 18, { align: "right" });
    doc.setTextColor(...NAVY).setFont("helvetica", "bold").setFontSize(24).text(pctText(g.vacancyPct), x + 12, y + 48);
    doc.setTextColor(...GREY).setFont("helvetica", "normal").setFontSize(8).text("vacancy rate", x + 12, y + 60);
    doc.setTextColor(...NAVY).setFontSize(10).text(`${g.occupied} of ${g.beds} beds filled`, x + cardW - 12, y + 42, { align: "right" });
    doc.setTextColor(...GREY).setFontSize(8).text(`${g.vacant} empty`, x + cardW - 12, y + 55, { align: "right" });
    const barW = cardW - 24;
    const filled = g.beds ? Math.min(1, g.occupied / g.beds) : 0;
    doc.setFillColor(...TRACK).roundedRect(x + 12, y + 69, barW, 6, 3, 3, "F");
    if (filled > 0) doc.setFillColor(...BAR[g.ownership]).roundedRect(x + 12, y + 69, Math.max(6, barW * filled), 6, 3, 3, "F");
  });
  y += 84 + 18;

  const headline = occupancyHeadline(groups);
  if (headline) {
    doc.setTextColor(...NAVY).setFont("helvetica", "normal").setFontSize(10);
    const lines = doc.splitTextToSize(headline, W - 2 * M) as string[];
    doc.text(lines, M, y);
    y += lines.length * 13 + 8;
  }

  // Bars per residence, one shared scale
  const maxBeds = Math.max(1, ...shown.flatMap((g) => g.residences.map((r) => r.beds)));
  const labelW = 170;
  const tagW = 120;
  const barAreaW = W - 2 * M - labelW - tagW;
  const rowH = 20;
  const ensure = (need: number) => {
    if (y + need > H - 56) { doc.addPage(); y = 56; }
  };
  for (const g of shown) {
    ensure(24 + rowH * Math.min(3, g.residences.length));
    doc.setTextColor(...NAVY).setFont("helvetica", "bold").setFontSize(11).text(`${OWNERSHIP_LABEL[g.ownership]}: beds filled and empty`, M, y);
    y += 14;
    for (const r of g.residences) {
      ensure(rowH);
      const name = r.name.replace(/^\[Demo\]\s*/, "");
      const label = doc.setFont("helvetica", "normal").setFontSize(9).getTextWidth(name) > labelW - 10
        ? `${(doc.splitTextToSize(name, labelW - 18) as string[])[0]}…` : name;
      doc.setTextColor(...NAVY).text(label, M + labelW - 10, y + 10, { align: "right" });
      const bx = M + labelW;
      const full = (barAreaW * r.beds) / maxBeds;
      const occW = r.beds ? (full * Math.min(r.occupied, r.beds)) / r.beds : 0;
      if (r.beds > 0) {
        doc.setFillColor(...TRACK).rect(bx, y + 3, full, 11, "F");
        if (occW > 0) doc.setFillColor(...BAR[g.ownership]).rect(bx, y + 3, occW, 11, "F");
      }
      doc.setTextColor(...GREY).setFontSize(8)
        .text(r.beds ? `${r.occupied}/${r.beds} · ${r.vacancyPct}% vacant` : "No beds recorded", bx + (r.beds ? full : 0) + 6, y + 11);
      y += rowH;
    }
    y += 10;
  }

  // Legend
  ensure(20);
  let lx = M + labelW;
  doc.setFontSize(8);
  for (const g of shown) {
    doc.setFillColor(...BAR[g.ownership]).rect(lx, y - 7, 8, 8, "F");
    const t = `Occupied (${OWNERSHIP_LABEL[g.ownership].toLowerCase()})`;
    doc.setTextColor(...GREY).text(t, lx + 12, y);
    lx += doc.getTextWidth(t) + 26;
  }
  doc.setFillColor(...TRACK).rect(lx, y - 7, 8, 8, "F");
  doc.text("Empty beds", lx + 12, y);
  y += 18;

  // Detail table
  const body: (string | number)[][] = [];
  for (const g of shown) {
    for (const r of g.residences) {
      body.push([r.name, OWNERSHIP_LABEL[g.ownership], r.beds, r.occupied, r.vacant, pctText(r.occupancyPct), pctText(r.vacancyPct)]);
    }
  }
  const foot = shown.map((g) => [
    `Total — ${OWNERSHIP_LABEL[g.ownership].toLowerCase()}`, `${g.residences.length} residences`, g.beds, g.occupied, g.vacant,
    pctText(g.beds ? Math.round((Math.min(g.occupied, g.beds) / g.beds) * 100) : null), pctText(g.vacancyPct),
  ]);
  autoTable(doc, {
    startY: y,
    margin: { left: M, right: M, top: 56, bottom: 50 },
    styles: { fontSize: 8.5, cellPadding: 5, textColor: NAVY, lineColor: TRACK, lineWidth: 0.5 },
    headStyles: { fillColor: NAVY, textColor: [255, 255, 255], fontStyle: "bold" },
    footStyles: { fillColor: [244, 247, 251], textColor: NAVY, fontStyle: "bold" },
    alternateRowStyles: { fillColor: [250, 251, 253] },
    columnStyles: { 2: { halign: "right" }, 3: { halign: "right" }, 4: { halign: "right" }, 5: { halign: "right" }, 6: { halign: "right" } },
    head: [["Residence", "Type", "Beds", "Students", "Empty beds", "Occupancy", "Vacancy"]],
    body,
    foot,
    showFoot: "lastPage",
    didParseCell: (c) => { if (c.column.index >= 2) c.cell.styles.halign = "right"; },
  });

  // Footer on every page
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setDrawColor(...TRACK).setLineWidth(0.5).line(M, H - 34, W - M, H - 34);
    doc.setTextColor(...GREY).setFont("helvetica", "normal").setFontSize(8)
      .text("Grow-Link · Student Housing occupancy report · Vacancy = empty beds ÷ beds", M, H - 22)
      .text(`Page ${i} of ${pages}`, W - M, H - 22, { align: "right" });
  }
  return doc;
}

/** Builds and saves the PDF; on phones offers the share sheet ("Save to Files") when available. */
export async function downloadOccupancyReportPdf(rows: OccupancyReportRow[], opts: OccupancyReportOptions = {}) {
  const doc = buildOccupancyReportPdf(rows, opts);
  const name = occupancyReportFileName(opts.universityName, opts.generatedAt);
  const blob = doc.output("blob");
  const file = new File([blob], name, { type: "application/pdf" });
  const touch = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
  if (touch && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return; }
    catch (e) { if ((e as DOMException).name === "AbortError") return; }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
