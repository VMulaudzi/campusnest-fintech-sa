import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";

import { ECOSYSTEM_PILLARS } from "@/config/ecosystem";

const BASE_URL = "https://campusnest-fintech-sa.lovable.app";

interface SitemapEntry {
  path: string;
  changefreq?: "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never";
  priority?: string;
  lastmod?: string;
}

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: async () => {
        // Sub-brand landing pages come straight from the ecosystem config so a
        // new pillar (or a changed href) is discoverable without editing this file.
        const pillarPaths = new Set(ECOSYSTEM_PILLARS.map((p) => p.href));

        const staticEntries: SitemapEntry[] = [
          { path: "/", changefreq: "weekly", priority: "1.0" },
          { path: "/solutions", changefreq: "monthly", priority: "0.9" },
          ...[...pillarPaths].map(
            (path): SitemapEntry => ({ path, changefreq: "monthly", priority: "0.9" }),
          ),
          { path: "/living/find", changefreq: "weekly", priority: "0.8" },
          { path: "/living/list-your-property", changefreq: "monthly", priority: "0.7" },
          { path: "/funders", changefreq: "monthly", priority: "0.8" },
          { path: "/about", changefreq: "monthly", priority: "0.7" },
          { path: "/contact", changefreq: "monthly", priority: "0.7" },
          { path: "/terms-of-use", changefreq: "monthly", priority: "0.5" },
          { path: "/privacy-policy", changefreq: "monthly", priority: "0.5" },
          { path: "/opportunities", changefreq: "daily", priority: "0.9" },
          { path: "/living/residences", changefreq: "weekly", priority: "0.9" },
        ];

        const entries: SitemapEntry[] = staticEntries.filter(
          (e, i, all) => all.findIndex((x) => x.path === e.path) === i,
        );



        const urls = entries.map((e) =>
          [
            `  <url>`,
            `    <loc>${BASE_URL}${e.path}</loc>`,
            e.lastmod ? `    <lastmod>${e.lastmod}</lastmod>` : null,
            e.changefreq ? `    <changefreq>${e.changefreq}</changefreq>` : null,
            e.priority ? `    <priority>${e.priority}</priority>` : null,
            `  </url>`,
          ]
            .filter(Boolean)
            .join("\n"),
        );

        const xml = [
          `<?xml version="1.0" encoding="UTF-8"?>`,
          `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
          ...urls,
          `</urlset>`,
        ].join("\n");

        return new Response(xml, {
          headers: {
            "Content-Type": "application/xml",
            "Cache-Control": "public, max-age=3600",
          },
        });
      },
    },
  },
});
