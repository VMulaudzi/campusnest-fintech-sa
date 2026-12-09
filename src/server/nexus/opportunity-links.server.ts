/**
 * Server-side lookup of a listing's own page on the site it was collected from.
 * Tries links already found on the source page, then the site's WordPress
 * search (most South African bursary directories run WordPress).
 */
import {
  extractLinks,
  isSpecificListingUrl,
  pickListingLink,
  type LinkCandidate,
} from "@/lib/opportunity-links";

export const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";

export async function fetchPageLinks(
  url: string,
): Promise<{ html: string; links: LinkCandidate[] }> {
  const res = await fetch(url, {
    headers: { "User-Agent": BROWSER_UA },
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`Source responded ${res.status}`);
  const html = await res.text();
  return { html, links: extractLinks(html, url) };
}

async function wordpressSearch(siteUrl: string, query: string): Promise<LinkCandidate[]> {
  try {
    const origin = new URL(siteUrl).origin;
    const res = await fetch(
      `${origin}/wp-json/wp/v2/search?per_page=10&search=${encodeURIComponent(query.slice(0, 120))}`,
      {
        headers: { "User-Agent": BROWSER_UA, Accept: "application/json" },
        signal: AbortSignal.timeout(12000),
      },
    );
    if (!res.ok) return [];
    const rows = (await res.json()) as Array<{ title?: string; url?: string }>;
    return Array.isArray(rows)
      ? rows.filter((r) => r?.url).map((r) => ({ url: String(r.url), text: String(r.title ?? "") }))
      : [];
  } catch {
    return [];
  }
}

/**
 * The listing's own page, or null when it cannot be found with confidence.
 * Never returns the directory's home, search or category page.
 */
export async function findListingUrl(input: {
  title: string;
  provider_org?: string | null;
  proposedUrl?: string | null;
  sourceUrl?: string | null;
  links?: LinkCandidate[];
}): Promise<string | null> {
  const { title, provider_org, proposedUrl, sourceUrl } = input;
  const links = input.links ?? [];

  // A link the extractor proposed is trusted only if it really appears on the page and matches the title.
  if (proposedUrl && isSpecificListingUrl(proposedUrl, sourceUrl)) {
    const onPage = links.find((l) => l.url.replace(/\/+$/, "") === proposedUrl.replace(/\/+$/, ""));
    if (onPage && pickListingLink(title, provider_org, [onPage], sourceUrl)) return onPage.url;
  }

  const fromPage = pickListingLink(title, provider_org, links, sourceUrl);
  if (fromPage) return fromPage;

  const site = sourceUrl ?? proposedUrl;
  if (site) {
    // Full title first, then the title without years and punctuation.
    const short = title
      .replace(/\b(19|20)\d\d\b/g, " ")
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .replace(/\s+/g, " ")
      .trim();
    for (const q of [...new Set([title, short])]) {
      const found = await wordpressSearch(site, q);
      const fromSearch = pickListingLink(title, provider_org, found, sourceUrl);
      if (fromSearch) return fromSearch;
    }
  }
  return null;
}
