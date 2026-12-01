/**
 * Security regression test — scheduled (cron) endpoints must fail closed.
 *
 * Guards the fix for: cron_fail_open_secret
 *
 * Two layers:
 *  A. Static source audit of every route under src/routes/api/public/cron:
 *     each must read CRON_SECRET, return 503 when it is unset, compare the
 *     x-cron-secret header and return 401 on mismatch — before any import of
 *     the service-role client or any side effect.
 *  B. Live HTTP probes against the running app: an unauthenticated caller
 *     (no header, empty header, wrong secret, header smuggled in a query
 *     string) must never receive a 2xx from any cron endpoint.
 *
 * Run with:  bun run test:cron-auth
 *   BASE_URL=http://localhost:8080 bun run test:cron-auth
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const CRON_DIR = path.resolve(import.meta.dirname, "../src/routes/api/public/cron");
const BASE_URL = (process.env.BASE_URL ?? "http://localhost:8080").replace(/\/$/, "");

type Result = { name: string; pass: boolean; detail: string };
const results: Result[] = [];
function check(name: string, pass: boolean, detail = "") {
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${!pass && detail ? ` — ${detail}` : ""}`);
}

async function cronRouteFiles() {
  const entries = await readdir(CRON_DIR);
  return entries.filter((f) => f.endsWith(".ts")).sort();
}

/** A. Source audit — the guard must exist and run before any side effect. */
async function auditSources(files: string[]) {
  for (const file of files) {
    const src = await readFile(path.join(CRON_DIR, file), "utf8");
    const route = `/api/public/cron/${file.replace(/\.ts$/, "")}`;

    const readsSecret = /process\.env(\["CRON_SECRET"\]|\.CRON_SECRET)/.test(src);
    check(`${route}: reads CRON_SECRET`, readsSecret);

    const failsClosed = /if\s*\(!\s*secret\s*\)[\s\S]{0,900}?status:\s*503/.test(src);
    check(
      `${route}: returns 503 when CRON_SECRET is unset (fail closed)`,
      failsClosed,
      "missing `if (!secret) -> 503` guard",
    );

    const comparesHeader =
      /headers\.get\(\s*["']x-cron-secret["']\s*\)/.test(src) &&
      /!==\s*secret[\s\S]{0,900}?status:\s*401/.test(src);
    check(
      `${route}: rejects a mismatched x-cron-secret with 401`,
      comparesHeader,
      "missing header comparison or 401 response",
    );

    const withoutAudit = src.replaceAll("@/lib/security-audit.server", "@/lib/audit-module");
    const adminIdx = withoutAudit.search(/client\.server|supabaseAdmin|\.server["']\)/);
    // The guard must precede any privileged import / work.
    const guardIdx = withoutAudit.search(/status:\s*401/);
    check(
      `${route}: auth guard runs before privileged imports`,
      guardIdx > -1 && (adminIdx === -1 || guardIdx < adminIdx),
      `guard@${guardIdx} admin@${adminIdx}`,
    );

    check(
      `${route}: audits every authorisation outcome`,
      /security-audit\.server/.test(src) && /logCronResult/.test(src),
      "missing security audit logging",
    );

    const hasGet = /\bGET:\s*async/.test(src);
    check(`${route}: does not expose an unauthenticated GET handler`, !hasGet);
  }
}

/** B. Live probes — unauthenticated requests must never succeed. */
async function probeLive(files: string[]) {
  let reachable = true;
  try {
    await fetch(`${BASE_URL}/`, { method: "GET" });
  } catch {
    reachable = false;
  }
  if (!reachable) {
    console.log(`\n(skipping live probes — ${BASE_URL} not reachable)`);
    return;
  }

  const variants: Array<{ label: string; init: RequestInit; suffix?: string }> = [
    { label: "no header", init: { method: "POST" } },
    { label: "empty header", init: { method: "POST", headers: { "x-cron-secret": "" } } },
    {
      label: "wrong secret",
      init: { method: "POST", headers: { "x-cron-secret": "not-the-secret" } },
    },
    {
      label: "secret in query string",
      init: { method: "POST" },
      suffix: "?x-cron-secret=not-the-secret&secret=not-the-secret",
    },
    { label: "GET", init: { method: "GET" } },
  ];

  for (const file of files) {
    const route = `/api/public/cron/${file.replace(/\.ts$/, "")}`;
    for (const v of variants) {
      let status = 0;
      let body = "";
      try {
        const res = await fetch(`${BASE_URL}${route}${v.suffix ?? ""}`, v.init);
        status = res.status;
        body = (await res.text()).slice(0, 120);
      } catch (err) {
        check(`${route} [${v.label}]: request failed`, false, String(err));
        continue;
      }
      // A GET has no cron handler, so the SPA shell (200 HTML) is served.
      // That is fine as long as no cron work ran: never a JSON cron payload.
      const ranCronWork = /"ok"\s*:\s*true/.test(body);
      const rejected =
        status === 401 || status === 503 || status === 404 || status === 405
          ? true
          : v.label === "GET" && status === 200 && /<!DOCTYPE html/i.test(body);
      check(
        `${route} [${v.label}]: no cron work without a valid secret (got ${status})`,
        rejected && !ranCronWork,
        `status ${status} body ${body}`,
      );
    }
  }
}

async function main() {
  const files = await cronRouteFiles();
  if (!files.length) throw new Error(`No cron routes found in ${CRON_DIR}`);
  console.log(`Auditing ${files.length} cron endpoints\n`);

  await auditSources(files);
  console.log("");
  await probeLive(files);

  const failed = results.filter((r) => !r.pass);
  console.log(`\n──────── cron endpoint auth ────────`);
  console.log(`${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length) {
    console.log(`Failed:\n${failed.map((f) => `  - ${f.name}: ${f.detail}`).join("\n")}`);
    process.exit(1);
  }
}

main();
