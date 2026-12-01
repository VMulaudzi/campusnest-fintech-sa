/**
 * Automated accessibility regression suite (axe-core + Playwright).
 *
 * Crawls the public routes in both light and dark mode and fails the build on
 * any WCAG 2.1 A/AA violation — this is what guards the colour-contrast and
 * ARIA work (labels, names, live regions, focus indicators) from regressing.
 *
 * Run with:  bun run test:a11y
 * Requires the app on http://localhost:8080 (override with APP_URL).
 *   local dev:  bun run dev
 *   CI:         bun run build && bun run preview
 *
 * Options:
 *   --only <substring>   only run routes whose path matches
 *   --light | --dark     restrict to one colour scheme
 */
import AxeBuilder from "@axe-core/playwright";
import { chromium, type Page } from "playwright";

const APP_URL = (process.env.APP_URL ?? "http://localhost:8080").replace(/\/$/, "");

/** Public routes an unauthenticated visitor can reach. */
const ROUTES = [
  "/",
  "/auth",
  "/contact",
  "/solutions",
  "/living",
  "/living/find",
  "/opportunities",
  "/nexus",
] as const;

/** WCAG 2.1 A + AA — the ruleset the design system is held to. */
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

/**
 * Rules we deliberately do not fail on, with the reason. Keep this list short
 * and always justified — every entry is a known, accepted gap.
 */
const DISABLED_RULES: Record<string, string> = {
  // Third-party embedded widgets render their own regions we cannot restructure.
  "region": "content outside landmarks comes from third-party embeds only",
};

type Violation = {
  id: string;
  impact?: string | null;
  help: string;
  helpUrl: string;
  nodes: Array<{ target: unknown[]; failureSummary?: string }>;
};

const args = process.argv.slice(2);
const only = args.includes("--only") ? args[args.indexOf("--only") + 1] : undefined;
const schemes: Array<"light" | "dark"> = args.includes("--light")
  ? ["light"]
  : args.includes("--dark")
    ? ["dark"]
    : ["light", "dark"];

const routes = only ? ROUTES.filter((r) => r.includes(only)) : [...ROUTES];

async function analyse(page: Page, path: string, scheme: "light" | "dark") {
  await page.goto(`${APP_URL}${path}`, { waitUntil: "networkidle", timeout: 45_000 });
  await page.evaluate(
    (dark) => document.documentElement.classList.toggle("dark", dark),
    scheme === "dark",
  );
  // let transitions settle so colour-contrast reads final values
  await page.waitForTimeout(600);

  let builder = new AxeBuilder({ page }).withTags(TAGS);
  for (const rule of Object.keys(DISABLED_RULES)) builder = builder.disableRules(rule);
  const results = await builder.analyze();
  return results.violations as unknown as Violation[];
}

async function main() {
  // CI installs its own Chromium; CHROMIUM_PATH lets a sandbox reuse an
  // already-downloaded build instead of re-downloading one.
  const browser = await chromium.launch(
    process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
  );
  const context = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
  const page = await context.newPage();

  let total = 0;
  const failures: string[] = [];

  for (const scheme of schemes) {
    for (const path of routes) {
      let violations: Violation[] = [];
      try {
        violations = await analyse(page, path, scheme);
      } catch (error) {
        failures.push(`${scheme} ${path}: could not be analysed — ${(error as Error).message}`);
        continue;
      }

      if (violations.length === 0) {
        console.log(`  ok   ${scheme.padEnd(5)} ${path}`);
        continue;
      }

      total += violations.length;
      console.log(`  FAIL ${scheme.padEnd(5)} ${path}`);
      for (const v of violations) {
        console.log(`       [${v.impact ?? "n/a"}] ${v.id} — ${v.help}`);
        console.log(`       ${v.helpUrl}`);
        for (const node of v.nodes.slice(0, 5)) {
          console.log(`         at ${JSON.stringify(node.target)}`);
          if (node.failureSummary) {
            console.log(`         ${node.failureSummary.replace(/\n/g, "\n         ")}`);
          }
        }
        if (v.nodes.length > 5) console.log(`         …and ${v.nodes.length - 5} more nodes`);
      }
      failures.push(`${scheme} ${path}: ${violations.length} violation(s)`);
    }
  }

  await browser.close();

  console.log("");
  if (failures.length > 0) {
    console.log(`Accessibility check failed — ${total} violation(s):`);
    for (const f of failures) console.log(`  - ${f}`);
    process.exit(1);
  }
  console.log(
    `Accessibility check passed: ${routes.length} route(s) x ${schemes.length} colour scheme(s), 0 WCAG 2.1 A/AA violations.`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
