/**
 * Light vs dark theme visual-regression + token-consistency audit.
 *
 * For every static route (public, student portal, and authenticated admin) this
 * renders the page twice — once in light mode, once with `.dark` on <html> —
 * captures a screenshot pair, and diffs the *computed* colours of every visible
 * element between the two modes.
 *
 * It fails on two classes of token inconsistency:
 *   1. "frozen surface"  — a large near-white / near-black grey area whose
 *      colour is byte-identical in both modes, i.e. a hardcoded colour that
 *      never flips (bg-white, #fff, text-black …) instead of a semantic token.
 *   2. "low contrast"    — visible text under 4.5:1 against its backdrop in
 *      either mode.
 *
 * Run:  bun run test:theme            (add --only <substring> to narrow)
 * Env:  APP_URL, CHROMIUM_PATH, THEME_SHOTS (screenshot dir)
 * Auth: TEST_ADMIN_EMAIL / TEST_STUDENT_EMAIL / TEST_USER_PASSWORD, signed in
 *       against VITE_SUPABASE_URL with VITE_SUPABASE_PUBLISHABLE_KEY.
 */
import { mkdirSync } from "node:fs";
import { chromium, type Page } from "playwright";

const APP_URL = (process.env.APP_URL ?? "http://localhost:8080").replace(/\/$/, "");
const SHOTS = process.env.THEME_SHOTS ?? "/tmp/browser/theme-regression";
const SUPABASE_URL = (process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL ?? "").replace(
  /\/$/,
  "",
);
const SUPABASE_KEY =
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_PUBLISHABLE_KEY ?? "";
const STORAGE_KEY = `sb-${process.env.VITE_SUPABASE_PROJECT_ID ?? process.env.SUPABASE_PROJECT_ID}-auth-token`;

type Role = "anon" | "student" | "admin";

/** Every static route in the app, with the role needed to render it. */
const ROUTES: Array<{ path: string; role: Role }> = [
  // public
  ...[
    "/",
    "/about",
    "/auth",
    "/signup",
    "/contact",
    "/solutions",
    "/start",
    "/pay",
    "/funders",
    "/nexus",
    "/living",
    "/living/find",
    "/living/list-your-property",
    "/living/residences",
    "/opportunities",
    "/reset-password",
    "/change-password",
  ].map((path) => ({ path, role: "anon" as const })),
  // student
  ...[
    "/portal",
    "/portal/bursary",
    "/portal/housing",
    "/portal/housing/apply",
    "/portal/maintenance",
    "/portal/reports",
    "/portal/nexus",
    "/portal/nexus/academic-goals",
    "/portal/nexus/assignment-help",
    "/portal/nexus/coach",
    "/portal/nexus/gap-funding",
    "/portal/nexus/profile",
    "/portal/nexus/study-plan",
    "/settings/preferences",
    "/verification",
    "/onboarding",
  ].map((path) => ({ path, role: "student" as const })),
  // admin / super admin
  ...[
    "/admin",
    "/admin/dashboard",
    "/admin/accommodations",
    "/admin/accommodation-insights",
    "/admin/accreditation",
    "/admin/allocations",
    "/admin/applications",
    "/admin/application-funnel",
    "/admin/assets",
    "/admin/audit-log",
    "/admin/building-access",
    "/admin/bulk-accounts",
    "/admin/bulk-import",
    "/admin/bulk-run-history",
    "/admin/bursaries",
    "/admin/campuses",
    "/admin/coach-errors",
    "/admin/coach-messages",
    "/admin/design-tokens",
    "/admin/disbursements",
    "/admin/disbursement-requests",
    "/admin/export-templates",
    "/admin/funders",
    "/admin/funder-dashboard",
    "/admin/housing-audit",
    "/admin/invoices",
    "/admin/ledger",
    "/admin/maintenance",
    "/admin/nexus",
    "/admin/nexus/gap-funding",
    "/admin/nexus/opportunities",
    "/admin/nexus/sources",
    "/admin/noi",
    "/admin/notifications",
    "/admin/notifications/preferences",
    "/admin/notification-branding",
    "/admin/onboarding",
    "/admin/opportunity-analytics",
    "/admin/partner-verifications",
    "/admin/pdf-logs",
    "/admin/photo-audit",
    "/admin/platform-analytics",
    "/admin/providers",
    "/admin/provider-applications",
    "/admin/provider-dashboard",
    "/admin/provider-invoices",
    "/admin/provider-links",
    "/admin/reconciliation",
    "/admin/report-history",
    "/admin/rooms",
    "/admin/scorecards",
    "/admin/security-alerts",
    "/admin/students",
    "/admin/suspicious-activity",
    "/admin/universities",
    "/admin/users",
  ].map((path) => ({ path, role: "admin" as const })),
];

type Finding = { kind: "frozen-surface" | "low-contrast"; detail: string };

async function signIn(email: string, password: string) {
  const response = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!response.ok) throw new Error(`sign-in failed for ${email}: ${response.status}`);
  return JSON.stringify(await response.json());
}

/** Runs in the page: snapshot the computed colours of every visible element. */
const SNAPSHOT = `(() => {
  const out = [];
  const nodes = document.querySelectorAll('body *');
  for (let i = 0; i < nodes.length && out.length < 1500; i++) {
    const el = nodes[i];
    const rect = el.getBoundingClientRect();
    if (rect.width < 4 || rect.height < 4) continue;
    const cs = getComputedStyle(el);
    // resolve the real backdrop by walking ancestors, not document order
    let bd = 'rgb(255, 255, 255)';
    for (let a = el; a; a = a.parentElement) {
      const c = getComputedStyle(a).backgroundColor;
      const m = c.match(/rgba?\(([^)]+)\)/);
      const alpha = m ? Number((m[1].split(/[\s,/]+/).filter(Boolean)[3]) ?? 1) : 0;
      if (alpha > 0.85) { bd = c; break; }
    }
    if (cs.visibility === 'hidden' || cs.display === 'none' || cs.opacity === '0') continue;
    const text = Array.from(el.childNodes)
      .filter((n) => n.nodeType === 3)
      .map((n) => n.textContent.trim())
      .join(' ')
      .slice(0, 60);
    out.push({
      i,
      tag: el.tagName.toLowerCase(),
      cls: (typeof el.className === 'string' ? el.className : '').slice(0, 120),
      bg: cs.backgroundColor,
      bd,
      fg: cs.color,
      border: cs.borderTopColor,
      area: Math.round(rect.width * rect.height),
      size: parseFloat(cs.fontSize),
      weight: cs.fontWeight,
      text,
    });
  }
  return out;
})()`;

type Snap = {
  i: number;
  tag: string;
  cls: string;
  bg: string;
  bd: string;
  fg: string;
  border: string;
  area: number;
  size: number;
  weight: string;
  text: string;
};

function parse(color: string): [number, number, number, number] | null {
  const m = color.match(/rgba?\(([^)]+)\)/);
  if (!m) return null;
  const parts = m[1]
    .split(/[\s,/]+/)
    .filter(Boolean)
    .map(Number);
  return [parts[0], parts[1], parts[2], parts[3] ?? 1];
}
const channel = (v: number) => {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const luminance = ([r, g, b]: number[]) =>
  0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
function contrast(fg: number[], bg: number[]) {
  const a = luminance(fg);
  const b = luminance(bg);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
const isGrey = ([r, g, b]: number[]) => Math.max(r, g, b) - Math.min(r, g, b) <= 12;

function audit(light: Snap[], dark: Snap[]): Finding[] {
  const findings: Finding[] = [];
  const darkByIndex = new Map(dark.map((d) => [d.i, d]));
  const seen = new Set<string>();

  for (let idx = 0; idx < light.length; idx++) {
    const l = light[idx];
    const d = darkByIndex.get(l.i);
    const key = `${l.tag}.${l.cls}`;

    // 1. frozen surfaces
    if (d && l.bg === d.bg && l.area > 6000) {
      const c = parse(l.bg);
      if (c && c[3] > 0.85 && isGrey(c)) {
        const lum = luminance(c);
        if (lum > 0.85 || lum < 0.06) {
          const dedupe = `frozen:${key}:${l.bg}`;
          if (!seen.has(dedupe)) {
            seen.add(dedupe);
            findings.push({
              kind: "frozen-surface",
              detail: `<${l.tag} class="${l.cls}"> keeps ${l.bg} in both modes (${l.area}px²)`,
            });
          }
        }
      }
    }

    // 2. contrast of real text, in each mode
    for (const [mode, snap] of [["light", l] as const, ["dark", d] as const]) {
      if (!snap || !snap.text || snap.text.length < 2) continue;
      const fg = parse(snap.fg);
      if (!fg || fg[3] < 0.5) continue;
      const bg = parse(snap.bd) ?? [255, 255, 255];
      const ratio = contrast(fg, bg);
      const large = snap.size >= 24 || (snap.size >= 18.66 && Number(snap.weight) >= 700);
      const min = large ? 3 : 4.5;
      if (ratio < min) {
        const dedupe = `contrast:${mode}:${key}:${snap.fg}`;
        if (!seen.has(dedupe)) {
          seen.add(dedupe);
          findings.push({
            kind: "low-contrast",
            detail: `${mode}: "${snap.text}" ${snap.fg} on rgb(${bg.slice(0, 3).join(",")}) = ${ratio.toFixed(2)}:1 (needs ${min}:1) — <${l.tag} class="${l.cls}">`,
          });
        }
      }
    }
  }
  return findings;
}

async function renderAndSnapshot(page: Page, path: string, mode: "light" | "dark", slug: string) {
  await page.evaluate(
    (dark) => document.documentElement.classList.toggle("dark", dark),
    mode === "dark",
  );
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOTS}/${slug}.${mode}.png` });
  return (await page.evaluate(SNAPSHOT)) as Snap[];
}

async function main() {
  mkdirSync(SHOTS, { recursive: true });
  const args = process.argv.slice(2);
  const only = args.includes("--only") ? args[args.indexOf("--only") + 1] : undefined;
  const routes = only ? ROUTES.filter((r) => r.path.includes(only)) : ROUTES;

  const sessions: Partial<Record<Role, string>> = {};
  const password = process.env.TEST_USER_PASSWORD;
  if (password) {
    if (process.env.TEST_STUDENT_EMAIL)
      sessions.student = await signIn(process.env.TEST_STUDENT_EMAIL, password);
    if (process.env.TEST_ADMIN_EMAIL)
      sessions.admin = await signIn(process.env.TEST_ADMIN_EMAIL, password);
  }

  const browser = await chromium.launch(
    process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
  );
  const context = await browser.newContext({ viewport: { width: 1280, height: 1400 } });
  const page = await context.newPage();
  await page.goto(APP_URL);
  // consent so the app renders its real (post-banner) chrome
  await page.evaluate(() => localStorage.setItem("growlink.cookie-consent", "accepted"));

  let currentRole: Role | null = null;
  const report: Array<{ path: string; findings: Finding[] }> = [];
  let skipped = 0;

  for (const { path, role } of routes) {
    if (role !== currentRole) {
      const session = sessions[role];
      await page.evaluate(
        ([key, value]) => (value ? localStorage.setItem(key, value) : localStorage.removeItem(key)),
        [STORAGE_KEY, session ?? ""] as [string, string],
      );
      currentRole = role;
    }
    if (role !== "anon" && !sessions[role]) {
      skipped++;
      console.log(`  skip ${path} (no ${role} session)`);
      continue;
    }

    const slug = path === "/" ? "home" : path.slice(1).replace(/\//g, "_");
    try {
      await page.goto(`${APP_URL}${path}`, { waitUntil: "networkidle", timeout: 45_000 });
    } catch {
      await page.waitForTimeout(1500);
    }
    if (role !== "anon" && new URL(page.url()).pathname.startsWith("/auth")) {
      skipped++;
      console.log(`  skip ${path} (redirected to /auth)`);
      continue;
    }

    const light = await renderAndSnapshot(page, path, "light", slug);
    const dark = await renderAndSnapshot(page, path, "dark", slug);
    const findings = audit(light, dark);
    report.push({ path, findings });
    console.log(
      `  ${findings.length === 0 ? "ok  " : "FAIL"} ${path} (${light.length} nodes, ${findings.length} finding(s))`,
    );
    for (const f of findings) console.log(`       [${f.kind}] ${f.detail}`);
  }

  await browser.close();

  const total = report.reduce((n, r) => n + r.findings.length, 0);
  console.log(`\nScreenshots: ${SHOTS}`);
  console.log(`Routes checked: ${report.length}, skipped: ${skipped}, findings: ${total}`);
  if (total > 0) process.exit(1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
