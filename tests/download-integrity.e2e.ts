/**
 * Browser-side download integrity checks.
 *
 * Drives a real Chromium against the running app and, for every artefact the
 * app can hand a user — accreditation reports, asset intake/exit reports and
 * the CSV/XLSX bulk templates — asserts that:
 *
 *   • the anchor download actually fires (Playwright receives a `download`),
 *   • the file lands on disk with the right extension,
 *   • the blob carries the correct MIME type (never octet-stream),
 *   • the bytes match the format's real file signature (%PDF-, PK\x03\x04, UTF-8 text),
 *   • the on-disk bytes match what the in-page audit recorded.
 *
 * Artefacts are produced by importing the app's own generator modules in the
 * page, so the checks cover the exact code path the UI buttons use (all of them
 * funnel through `saveBlob` / `saveWorkbook`) without needing seeded data.
 *
 * Run:  bun run dev        # app must be reachable
 *       bun run test:downloads            (add --only <substring> to narrow)
 * Env:  APP_URL (default http://localhost:8080), CHROMIUM_PATH, DOWNLOAD_DIR
 */
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";
import { verifyArtifact, type FormatKind } from "./lib/file-signature";

const APP_URL = (process.env.APP_URL ?? "http://localhost:8080").replace(/\/$/, "");
const DOWNLOAD_DIR = process.env.DOWNLOAD_DIR ?? mkdtempSync(join(tmpdir(), "growlink-downloads-"));
const onlyArg = process.argv.indexOf("--only");
const ONLY = onlyArg > -1 ? process.argv[onlyArg + 1] : null;

type Case = {
  name: string;
  group: "accreditation" | "assets" | "template";
  kind: FormatKind;
  /** Runs in the page; must trigger exactly one saveBlob download. */
  trigger: string;
};

/** Fixture builders injected into the page before each trigger. */
const FIXTURES = `
window.__fx = {
  scorecard: () => ({
    app: {
      reference: "ACC-2026-0001",
      assessor_name: "Test Assessor",
      total_score: 82,
      pass_status: "accredit",
      has_critical_failure: false,
      score_computed_at: new Date().toISOString(),
      accommodations: { name: "Fulo 45 P", nsfas_reg_number: "REG-0001" },
      accreditation_scorecards: { name: "Residence Scorecard", version: "1.0", pass_threshold: 80, conditional_threshold: 60 },
      section_scores: [{ code: "A", name: "Safety", weight: 40, scored: 34, max: 40, percent: 85, criteria_scored: 4, criteria_total: 4 }],
    },
    areas: [{
      code: "Safety", name: "Safety", weight: 40, scored: 1, max: 2, percent: 50, criteria_scored: 2, criteria_total: 2,
      items: [
        { code: "A1", title: "Fire extinguishers serviced", is_mandatory: false, result: "Met", answer: "Compliant", points: "1 / 1", note: "Serviced 2026-01", failed: false },
        { code: "A2", title: "Emergency exits unobstructed", is_mandatory: false, result: "Not met", answer: "Non-compliant", points: "0 / 1", note: null, failed: true },
      ],
    }],
  }),
  verification: (type) => ({
    verification: { id: "11111111-2222-3333-4444-555555555555", verification_type: type, performed_at: new Date().toISOString(), notes: "Automated check fixture" },
    allocation: { lease_start: "2026-01-01", lease_end: "2026-12-31" },
    student: { first_name: "Test", last_name: "Student", email: "test.student@example.com", student_number: "ST12345" },
    room: { room_number: "12A", accommodation_name: "Fulo 45 P" },
    items: [
      { id: "i1", asset_name: "Bed base", quantity: 1, condition: "good", remarks: "No damage", photos: [], photo_urls: [] },
      { id: "i2", asset_name: "Study desk", quantity: 1, condition: "fair", remarks: null, photos: [], photo_urls: [] },
    ],
  }),
};
`;

const CASES: Case[] = [
  {
    name: "accreditation scorecard report (PDF)",
    group: "accreditation",
    kind: "pdf",
    trigger: `const m = await import("/src/lib/scorecard-pdf.tsx"); await m.downloadScorecardPdf(window.__fx.scorecard());`,
  },
  {
    name: "accreditation scorecard report (CSV)",
    group: "accreditation",
    kind: "csv",
    trigger: `
      const { downloadCSV } = await import("/src/lib/table-export.tsx");
      const fx = window.__fx.scorecard();
      const rows = fx.areas.flatMap((a) => a.items.map((c) => ({
        section: a.name, code: c.code, criterion: c.title, score: c.points,
      })));
      downloadCSV("growlink-accreditation-report.csv", rows, [
        { header: "Section", value: (r) => r.section },
        { header: "Code", value: (r) => r.code },
        { header: "Criterion", value: (r) => r.criterion },
        { header: "Score", value: (r) => r.score },
      ]);`,
  },
  {
    name: "accreditation table export (branded PDF)",
    group: "accreditation",
    kind: "pdf",
    trigger: `
      const { downloadPDF } = await import("/src/lib/table-export.tsx");
      await downloadPDF("growlink-accreditation-table.pdf", "Accreditation applications", [
        { reference: "ACC-2026-0001", residence: "Fulo 45 P", status: "accredit", score: 82 },
      ], [
        { header: "Reference", value: (r) => r.reference },
        { header: "Residence", value: (r) => r.residence },
        { header: "Status", value: (r) => r.status },
        { header: "Score", value: (r) => r.score },
      ]);`,
  },
  {
    name: "asset intake (check-in) report (PDF)",
    group: "assets",
    kind: "pdf",
    trigger: `
      const m = await import("/src/lib/verification-report.tsx");
      const { saveBlob } = await import("/src/lib/download.ts");
      const { blob, filename } = await m.renderVerificationPdf(window.__fx.verification("intake"));
      saveBlob(blob, filename);`,
  },
  {
    name: "asset exit (check-out) report (PDF)",
    group: "assets",
    kind: "pdf",
    trigger: `
      const m = await import("/src/lib/verification-report.tsx");
      const { saveBlob } = await import("/src/lib/download.ts");
      const { blob, filename } = await m.renderVerificationPdf(window.__fx.verification("exit"));
      saveBlob(blob, filename);`,
  },
  {
    name: "asset register export (CSV)",
    group: "assets",
    kind: "csv",
    trigger: `
      const { downloadCSV } = await import("/src/lib/table-export.tsx");
      downloadCSV("growlink-asset-register.csv", [
        { asset: "Bed base", room: "12A", condition: "good", qty: 1 },
        { asset: "Study desk", room: "12A", condition: "fair", qty: 1 },
      ], [
        { header: "Asset", value: (r) => r.asset },
        { header: "Room", value: (r) => r.room },
        { header: "Condition", value: (r) => r.condition },
        { header: "Qty", value: (r) => r.qty },
      ]);`,
  },
  ...(
    [
      ["students", "xlsx"],
      ["applications", "xlsx"],
      ["allocations", "xlsx"],
      ["assets", "xlsx"],
      ["rooms", "xlsx"],
      ["bulk-import", "xlsx"],
    ] as const
  ).map(([kindName, fmt]) => ({
    name: `${kindName} bulk template (.${fmt})`,
    group: "template" as const,
    kind: fmt as FormatKind,
    trigger: `
      const { saveSheet } = await import("/src/lib/workbook-download.ts");
      saveSheet([["column_a", "column_b"], ["value", 1]], "${kindName}-template.${fmt}", "Template");`,
  })),
  {
    name: "bulk template (.csv variant)",
    group: "template",
    kind: "csv",
    trigger: `
      const { saveSheet } = await import("/src/lib/workbook-download.ts");
      saveSheet([["column_a", "column_b"], ["value", 1]], "bulk-template.csv", "Template");`,
  },
];

let failures = 0;
function check(name: string, pass: boolean, detail = "") {
  if (!pass) failures++;
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

async function main() {
  const cases = ONLY ? CASES.filter((c) => c.name.includes(ONLY) || c.group === ONLY) : CASES;
  if (!cases.length) {
    console.error(`No cases match --only "${ONLY}"`);
    process.exit(1);
  }

  const browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  const context = await browser.newContext({ acceptDownloads: true });
  const page = await context.newPage();
  const pageErrors: string[] = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));

  try {
    const res = await page.goto(`${APP_URL}/`, { waitUntil: "domcontentloaded" });
    if (!res || !res.ok()) throw new Error(`App not reachable at ${APP_URL} (${res?.status() ?? "no response"})`);
    // Let hydration and any role-based redirect settle before evaluating in the page.
    await page.waitForLoadState("load");
    await page.waitForTimeout(2000);

    for (const c of cases) {
      const label = `[${c.group}] ${c.name}`;
      try {
        await page.evaluate(
          `window.__growlinkDownloadAudit = true; window.__growlinkDownloads = [];\n${FIXTURES}`,
        );
        // Chromium throttles rapid successive downloads; give it a beat.
        await page.waitForTimeout(500);
        const downloadPromise = page.waitForEvent("download", { timeout: 45_000 });
        const triggered = page
          .evaluate(`(async () => { ${c.trigger} })()`)
          .catch((e: unknown) => (e instanceof Error ? e.message : String(e)));
        const download = await downloadPromise;
        const triggerError = await triggered;
        if (typeof triggerError === "string") {
          check(label, false, `generator threw: ${triggerError}`);
          continue;
        }

        const suggested = download.suggestedFilename();
        const path = join(DOWNLOAD_DIR, `${Date.now()}-${suggested}`);
        await download.saveAs(path);
        const bytes = new Uint8Array(readFileSync(path));

        // The MIME type lives on the blob, not the download event — read it back
        // from the in-page audit record for the same file.
        const audited = (await page.evaluate(`(async () => {
          for (let i = 0; i < 60; i++) {
            const log = window.__growlinkDownloads ?? [];
            const e = log[log.length - 1];
            if (e && e.signature !== null) return e;
            await new Promise((r) => setTimeout(r, 50));
          }
          return (window.__growlinkDownloads ?? []).slice(-1)[0] ?? null;
        })()`)) as { filename: string; mime: string; size: number; signature: string | null } | null;

        if (!audited) {
          check(label, false, "saveBlob never ran (nothing recorded in the download audit)");
          continue;
        }

        const problems = verifyArtifact(c.kind, { filename: suggested, mime: audited.mime, bytes });

        if (audited.size !== bytes.length) {
          problems.push(`blob size ${audited.size} != bytes written ${bytes.length}`);
        }
        const diskSig = Array.from(bytes.slice(0, 8))
          .map((b) => b.toString(16).padStart(2, "0"))
          .join("");
        if (audited.signature && audited.signature !== diskSig) {
          problems.push(`in-page signature 0x${audited.signature} != on-disk 0x${diskSig}`);
        }
        if (audited.filename !== suggested) {
          problems.push(`audited name "${audited.filename}" != downloaded name "${suggested}"`);
        }

        check(
          label,
          problems.length === 0,
          problems.length
            ? problems.join("; ")
            : `${suggested} · ${audited.mime.split(";")[0]} · ${bytes.length} bytes · 0x${diskSig}`,
        );
      } catch (e) {
        check(label, false, e instanceof Error ? e.message : String(e));
      }
    }

    if (pageErrors.length) {
      check("no uncaught page errors during downloads", false, pageErrors.slice(0, 3).join(" | "));
    } else {
      check("no uncaught page errors during downloads", true);
    }
  } finally {
    await browser.close();
  }

  console.log(`\nFiles kept in ${DOWNLOAD_DIR}`);
  console.log(failures ? `\n${failures} check(s) failed` : `\nAll ${cases.length} download checks passed`);
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
