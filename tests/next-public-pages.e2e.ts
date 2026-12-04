/**
 * Smoke test for the Next.js public slices: legal, about and funders pages, health check, 404.
 *
 * Run against a built Next.js server:
 *   bun run build:next && bun run start:next      (in one terminal)
 *   bun run test:next-public-pages                (in another)
 * Override the target with NEXT_APP_URL (default http://localhost:3000).
 *
 * Needs no credentials and no database.
 */
const BASE = (process.env.NEXT_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");

type Result = { name: string; pass: boolean; detail: string };
const results: Result[] = [];
function check(name: string, pass: boolean, detail = "") {
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

async function get(path: string) {
  const res = await fetch(`${BASE}${path}`, { redirect: "manual" });
  return { status: res.status, type: res.headers.get("content-type") ?? "", body: await res.text(), res };
}

const pages = [
  { path: "/solutions", title: "G-Solutions — Grow-Link", mustContain: ["Grow-Link Student Living", "Grow-Link Pay", "Grow-Link Thrive"] },
  { path: "/pay", title: "", mustContain: ["Explore the rest of the ecosystem", "href=\"/funders\"", "href=\"/auth?mode=signup\""] },
  { path: "/nexus", title: "", mustContain: ["Explore the rest of the ecosystem", "href=\"/opportunities?page=1&amp;per=10&amp;q=&amp;type=all\"", "field="] },
  { path: "/thrive", title: "", mustContain: ["Explore the rest of the ecosystem", "href=\"/contact\""] },
  {
    path: "/about",
    title: "About — Grow-Link",
    mustContain: ["Our Vision", "Our Mission", "Our Values"],
  },
  {
    path: "/funders",
    title: "For funders — Grow-Link",
    mustContain: ["Fund students. Trace every rand.", "Disbursement categories", "Partner with Grow-Link"],
  },
  {
    path: "/privacy-policy",
    title: "POPIA Privacy Policy — Grow-Link",
    mustContain: ["Privacy Policy", "1. Who we are", "Information Regulator", "Version 2026-10-05"],
  },
  {
    path: "/terms-of-use",
    title: "Terms of Use &amp; Disclaimer — Grow-Link",
    mustContain: ["Terms of Use", "9. Contact us", "1 August 2026"],
  },
];

for (const page of pages) {
  const r = await get(page.path);
  check(`${page.path} returns 200 HTML`, r.status === 200 && r.type.includes("text/html"), `${r.status} ${r.type}`);
  check(`${page.path} has its own <title>`, /<title>[^<]+<\/title>/.test(r.body) && r.body.includes(page.title ? `<title>${page.title}</title>` : "<title>"));
  check(`${page.path} is not using the default site title`, !r.body.includes("<title>Grow-Link — Student housing, bursaries &amp; operations</title>"));
  for (const text of page.mustContain) check(`${page.path} contains "${text}"`, r.body.includes(text));
  check(`${page.path} renders the shared header and footer`, r.body.includes("Grow-Link home") && r.body.includes("Cookie settings"));
  check(`${page.path} has the main-content landmark`, r.body.includes('id="main-content"'));
  check(`${page.path} does not use the Lovable asset path`, !r.body.includes("/__l5e/"));
  check(`${page.path} has a single h1`, (r.body.match(/<h1[ >]/g) ?? []).length === 1);
}

const logo = await get("/brand/grow-link-g-logo-fitted.png");
check("brand logo is served from public/", logo.status === 200 && logo.type.includes("image/png"), `${logo.status} ${logo.type}`);

const health = await get("/api/health");
let healthJson: Record<string, unknown> = {};
try {
  healthJson = JSON.parse(health.body);
} catch {
  /* reported below */
}
check("/api/health returns 200 JSON", health.status === 200 && health.type.includes("application/json"), `${health.status}`);
check(
  "/api/health reports only status fields",
  JSON.stringify(Object.keys(healthJson).sort()) === JSON.stringify(["auth", "database", "ok", "platform"]),
  health.body,
);
check("/api/health identifies the Next.js platform", healthJson.platform === "nextjs");
check("/api/health does not expose connection strings", !/postgres(ql)?:\/\//i.test(health.body));

const missing = await get("/this-page-does-not-exist");
check("unknown path returns 404", missing.status === 404, `${missing.status}`);
check("404 page shows the friendly message", missing.body.includes("Page not found"));

check("no x-powered-by header", !(await get("/privacy-policy")).res.headers.has("x-powered-by"));

const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) process.exit(1);
