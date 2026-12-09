/**
 * Precise "Apply" links for Nexus listings.
 *
 * Listings are collected from directory sites (bursary lists, job boards). The
 * Apply button must open the page for that one listing — never the directory's
 * home page or a search page — so these helpers find the listing's own link and
 * tell generic links apart. Browser-safe: no server imports.
 */

export type LinkCandidate = { url: string; text: string };

const STOP = new Set([
  "the",
  "and",
  "for",
  "of",
  "in",
  "to",
  "a",
  "an",
  "at",
  "on",
  "with",
  "south",
  "africa",
  "african",
  "sa",
  "programme",
  "program",
  "programmes",
  "programs",
  "opportunity",
  "opportunities",
  "apply",
  "now",
  "online",
]);

/** Meaningful lower-case words of a title, slug or link text (years dropped). */
export function titleTokens(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/&amp;/g, "&")
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .map((w) =>
      w.replace(/(ships|ship|ies|s)$/, (m) =>
        m === "ies" ? "y" : m.startsWith("ship") ? "ship" : "",
      ),
    )
    .filter((w) => w.length > 1 && !STOP.has(w) && !/^\d+$/.test(w));
}

/** True when a link points at one listing rather than a home, search or category page. */
export function isSpecificListingUrl(
  url: string | null | undefined,
  sourceUrl?: string | null,
): boolean {
  if (!url) return false;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (!/^https?:$/.test(u.protocol)) return false;
  const path = u.pathname.replace(/\/+$/, "");
  if (!path) return false;
  if (
    u.searchParams.has("s") ||
    /\/(search|tag|category|page)(\/|$)/i.test(path) ||
    /\/kw-/i.test(path)
  )
    return false;
  if (sourceUrl) {
    try {
      const s = new URL(sourceUrl);
      if (
        s.host.replace(/^www\./, "") === u.host.replace(/^www\./, "") &&
        s.pathname.replace(/\/+$/, "") === path
      )
        return false;
    } catch {
      /* ignore bad source url */
    }
  }
  return true;
}

/**
 * How well a candidate link matches a listing title (0..1). Both sides must
 * agree: most title words appear in the link, and most of the link's own page
 * name is about that title (so "Graduate Engineer" never lands on "Junior
 * Design Engineer Graduate").
 */
export function linkMatchScore(
  title: string,
  provider: string | null | undefined,
  c: LinkCandidate,
): number {
  const want = [...new Set(titleTokens(title))];
  if (!want.length) return 0;
  let path = "";
  try {
    path = decodeURIComponent(new URL(c.url).pathname);
  } catch {
    path = c.url;
  }
  const lastSegment = path.replace(/\/+$/, "").split("/").pop() ?? "";
  const have = new Set([...titleTokens(c.text), ...titleTokens(path)]);
  const cover = (words: string[]) => {
    const u = [...new Set(words)];
    return u.length ? u.filter((w) => want.includes(w)).length / u.length : 0;
  };
  // The page's own name: its last path segment, or its link text, whichever fits better.
  const own = [...new Set([...titleTokens(lastSegment), ...titleTokens(c.text)])];
  const titleCover = want.filter((w) => have.has(w)).length / want.length;
  const linkCover = Math.max(cover(titleTokens(lastSegment)), cover(titleTokens(c.text)));
  if (want.length < 2 && own.length > 1) return 0; // one-word titles like "Graduate" are too vague
  if (linkCover < 0.5) return 0;
  let score = titleCover;
  // Unless every title word matched, the organisation's name must appear too,
  // so "Takealot Learnership" never lands on another company's page.
  const org = titleTokens(provider ?? "").filter((w) => w.length > 2);
  if ((score < 1 || want.length < 2) && org.length && !org.some((w) => have.has(w))) score *= 0.4;
  return score;
}

export const LINK_MATCH_THRESHOLD = 0.8;

/** Best specific link for a listing, or null when nothing matches closely enough. */
export function pickListingLink(
  title: string,
  provider: string | null | undefined,
  candidates: LinkCandidate[],
  sourceUrl?: string | null,
): string | null {
  let best: { url: string; score: number; len: number } | null = null;
  for (const c of candidates) {
    if (!isSpecificListingUrl(c.url, sourceUrl)) continue;
    const score = linkMatchScore(title, provider, c);
    const len = c.url.length;
    if (score < LINK_MATCH_THRESHOLD) continue;
    if (!best || score > best.score || (score === best.score && len < best.len))
      best = { url: c.url, score, len };
  }
  return best?.url ?? null;
}

/** Every <a href> on a page as absolute same-site links with their visible text. */
export function extractLinks(html: string, baseUrl: string): LinkCandidate[] {
  let base: URL;
  try {
    base = new URL(baseUrl);
  } catch {
    return [];
  }
  const host = base.host.replace(/^www\./, "");
  const out = new Map<string, LinkCandidate>();
  const re = /<a\b[^>]*href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    let abs: URL;
    try {
      abs = new URL(m[1]!.replace(/&amp;/g, "&"), base);
    } catch {
      continue;
    }
    if (abs.host.replace(/^www\./, "") !== host) continue;
    abs.hash = "";
    // Tracking-only query strings (e.g. ?jobindex=3) do not change the page.
    abs.searchParams.delete("jobindex");
    const url = abs.toString();
    const text = m[2]!
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 160);
    const prev = out.get(url);
    if (!prev || text.length > prev.text.length) out.set(url, { url, text });
  }
  return [...out.values()];
}

/** Site name for a "Find it on …" fallback button. */
export function linkSiteName(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return "the website";
  }
}
