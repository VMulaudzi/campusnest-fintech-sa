"""Browser half of the /opportunities/$id head-metadata e2e test.

Invoked by tests/opportunity-detail-metadata.e2e.ts, which owns fixture setup
and teardown and passes ids/credentials through the environment.

Reads the metadata after hydration: opportunity reads are authenticated-only,
so the server render carries no session and the client loader fills the head in
once the signed-in session is available.

Exits non-zero on any failure.
"""
import asyncio
import json
import os
import sys

from playwright.async_api import async_playwright

APP_URL = os.environ.get("APP_URL", "http://localhost:8080").rstrip("/")
SITE_URL = "https://campusnest-fintech-sa.lovable.app"

VISIBLE_ID = os.environ["TEST_VISIBLE_ID"]
VISIBLE_TITLE = os.environ["TEST_VISIBLE_TITLE"]
HIDDEN_ID = os.environ["TEST_HIDDEN_ID"]
HIDDEN_TITLE = os.environ["TEST_HIDDEN_TITLE"]
PROVIDER_ORG = os.environ["TEST_PROVIDER_ORG"]
DESCRIPTION = os.environ["TEST_DESCRIPTION"]
STUDENT_EMAIL = os.environ["TEST_STUDENT_EMAIL"]
PASSWORD = os.environ["TEST_PASSWORD"]

NOT_FOUND_HEADING = "Opportunity not available"

results = []


def check(name, passed, detail=""):
    results.append(passed)
    print(f"{'PASS' if passed else 'FAIL'}  {name}{f' — {detail}' if detail else ''}")


async def sign_in(page):
    await page.goto(f"{APP_URL}/auth", wait_until="domcontentloaded")
    await page.get_by_role("tab", name="Sign in").click()
    panel = page.locator('[role="tabpanel"]:visible')
    await panel.locator('input[name="email"]').fill(STUDENT_EMAIL)
    await panel.locator('input[name="password"]').fill(PASSWORD)
    await panel.locator('button[type="submit"]').click()
    try:
        await page.wait_for_url(lambda url: "/auth" not in url, timeout=20000)
    except Exception:
        pass
    await page.wait_for_timeout(1000)


async def read_head(page, opportunity_id, expect_title_contains):
    """Load a detail page and return its resolved head metadata."""
    await page.goto(f"{APP_URL}/opportunities/{opportunity_id}", wait_until="domcontentloaded")
    # The head is rewritten after the client loader resolves; wait for it.
    try:
        await page.wait_for_function(
            "expected => document.title.includes(expected)",
            arg=expect_title_contains,
            timeout=20000,
        )
    except Exception:
        pass
    await page.wait_for_timeout(500)
    return await page.evaluate(
        """() => {
          const metas = {};
          document.querySelectorAll('meta[name], meta[property]').forEach((m) => {
            const key = m.getAttribute('name') || m.getAttribute('property');
            if (key && !(key in metas)) metas[key] = m.getAttribute('content') || '';
          });
          const canonical = document.querySelector('link[rel="canonical"]');
          const canonicals = [...document.querySelectorAll('link[rel="canonical"]')].map(l => l.href);
          const ld = [...document.querySelectorAll('script[type="application/ld+json"]')]
            .map((s) => s.textContent || '');
          return {
            title: document.title,
            metas,
            canonical: canonical ? canonical.getAttribute('href') : null,
            canonicalCount: canonicals.length,
            jsonLd: ld,
            body: document.body.innerText,
          };
        }"""
    )


def find_job_posting(json_ld_blocks):
    for raw in json_ld_blocks:
        try:
            parsed = json.loads(raw)
        except Exception:
            continue
        if isinstance(parsed, dict) and parsed.get("@type") == "JobPosting":
            return parsed
    return None


async def check_visible(page):
    head = await read_head(page, VISIBLE_ID, VISIBLE_TITLE)
    metas = head["metas"]
    url = f"{SITE_URL}/opportunities/{VISIBLE_ID}"

    check("visible: page renders the listing (not the not-found boundary)",
          VISIBLE_TITLE in head["body"] and NOT_FOUND_HEADING not in head["body"])
    check("visible: <title> contains the opportunity title", VISIBLE_TITLE in head["title"],
          head["title"])
    check("visible: <title> contains the provider org", PROVIDER_ORG in head["title"])
    check("visible: <title> is Grow-Link branded", "Grow-Link" in head["title"])

    desc = metas.get("description", "")
    check("visible: description comes from the listing", desc[:40] in DESCRIPTION and len(desc) > 0,
          desc)
    check("visible: description is under 160 chars", 0 < len(desc) <= 160, str(len(desc)))

    check("visible: og:title matches the page title", metas.get("og:title") == head["title"],
          str(metas.get("og:title")))
    check("visible: og:description matches the description",
          metas.get("og:description") == desc)
    check("visible: og:type is article", metas.get("og:type") == "article",
          str(metas.get("og:type")))
    check("visible: og:url self-references this opportunity", metas.get("og:url") == url,
          str(metas.get("og:url")))
    check("visible: og:image is an absolute https URL",
          (metas.get("og:image") or "").startswith("https://"), str(metas.get("og:image")))
    check("visible: og:site_name is set", metas.get("og:site_name") == "Grow-Link")
    check("visible: twitter:card is summary_large_image",
          metas.get("twitter:card") == "summary_large_image", str(metas.get("twitter:card")))
    check("visible: twitter:title matches the page title", metas.get("twitter:title") == head["title"])
    check("visible: twitter:image is absolute",
          (metas.get("twitter:image") or "").startswith("https://"))

    check("visible: canonical self-references this opportunity", head["canonical"] == url,
          str(head["canonical"]))
    check("visible: exactly one canonical link", head["canonicalCount"] == 1,
          str(head["canonicalCount"]))
    check("visible: not marked noindex", "noindex" not in (metas.get("robots") or ""))

    job = find_job_posting(head["jsonLd"])
    check("visible: JSON-LD JobPosting is present", job is not None)
    if job:
        check("visible: JSON-LD title matches the listing", job.get("title") == VISIBLE_TITLE)
        check("visible: JSON-LD url self-references the page", job.get("url") == url)
        check("visible: JSON-LD hiringOrganization is the provider",
              (job.get("hiringOrganization") or {}).get("name") == PROVIDER_ORG)

    await page.screenshot(path="/tmp/browser/opp-metadata-visible.png")


async def check_hidden(page):
    head = await read_head(page, HIDDEN_ID, "unavailable")
    metas = head["metas"]

    check("hidden: not-found boundary renders", NOT_FOUND_HEADING in head["body"])
    check("hidden: listing title is not rendered", HIDDEN_TITLE not in head["body"])
    check("hidden: <title> marks the listing unavailable",
          "unavailable" in head["title"].lower(), head["title"])
    check("hidden: <title> does not leak the listing title", HIDDEN_TITLE not in head["title"])
    check("hidden: robots is noindex", "noindex" in (metas.get("robots") or ""),
          str(metas.get("robots")))
    check("hidden: no listing description is exposed",
          DESCRIPTION not in (metas.get("description") or ""))
    check("hidden: no listing og:title is exposed",
          HIDDEN_TITLE not in (metas.get("og:title") or ""))
    check("hidden: no JobPosting JSON-LD is emitted", find_job_posting(head["jsonLd"]) is None)

    await page.screenshot(path="/tmp/browser/opp-metadata-hidden.png")


async def main():
    os.makedirs("/tmp/browser", exist_ok=True)
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(headless=True)
        try:
            context = await browser.new_context(viewport={"width": 1280, "height": 1800})
            page = await context.new_page()
            await sign_in(page)
            await check_visible(page)
            await check_hidden(page)
            await context.close()
        finally:
            await browser.close()

    failed = [r for r in results if not r]
    print(f"\n{len(results) - len(failed)}/{len(results)} checks passed")
    sys.exit(1 if failed else 0)


asyncio.run(main())
