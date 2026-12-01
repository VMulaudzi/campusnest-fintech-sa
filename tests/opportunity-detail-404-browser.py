"""Browser half of the deleted-opportunity 404 e2e test.

Invoked by tests/opportunity-detail-404-browser.e2e.ts, which owns fixture
setup, deletion and teardown and passes ids/credentials through the
environment.

TEST_PHASE=live     -> the listing exists; a signed-in student must see it.
TEST_PHASE=deleted  -> the listing is gone; an anonymous visitor AND a
                       signed-in student must both get an HTTP 404 and the
                       rendered "Opportunity not available" page, with no
                       listing content leaked.

Exits non-zero on any failure.
"""
import asyncio
import os
import sys

from playwright.async_api import async_playwright

APP_URL = os.environ.get("APP_URL", "http://localhost:8080").rstrip("/")
PHASE = os.environ.get("TEST_PHASE", "deleted")
OPP_ID = os.environ["TEST_OPPORTUNITY_ID"]
OPP_TITLE = os.environ["TEST_OPPORTUNITY_TITLE"]
STUDENT_EMAIL = os.environ["TEST_STUDENT_EMAIL"]
PASSWORD = os.environ["TEST_PASSWORD"]

DETAIL_URL = f"{APP_URL}/opportunities/{OPP_ID}"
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


async def open_detail(page):
    """Navigate to the detail page and return (http_status, body_text)."""
    response = await page.goto(DETAIL_URL, wait_until="domcontentloaded")
    await page.wait_for_timeout(1200)
    status = response.status if response else 0
    body = await page.locator("body").inner_text()
    return status, body


async def assert_not_found(page, who):
    status, body = await open_detail(page)
    check(f"{who}: detail page responds 404", status == 404, f"status {status}")
    check(f"{who}: renders the not-found heading", NOT_FOUND_HEADING in body)
    check(f"{who}: deleted listing title is not rendered", OPP_TITLE not in body)
    title = await page.title()
    check(
        f"{who}: page title marks the listing unavailable",
        "unavailable" in title.lower(),
        title,
    )
    robots = await page.locator('meta[name="robots"]').first.get_attribute("content")
    check(f"{who}: not-found page is noindex", (robots or "").find("noindex") >= 0, str(robots))
    await page.screenshot(path=f"/tmp/browser/opp404-{who.replace(' ', '-')}.png")


async def main():
    os.makedirs("/tmp/browser", exist_ok=True)
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(headless=True)
        try:
            if PHASE == "live":
                context = await browser.new_context(viewport={"width": 1280, "height": 1800})
                page = await context.new_page()
                await sign_in(page)
                status, body = await open_detail(page)
                # Reads on `opportunities` are authenticated-only and the server
                # render carries no session, so the SSR pass 404s and the client
                # loader fills the page in after hydration. What matters here is
                # that the live listing IS rendered for the signed-in student.
                check("live page shows the listing title", OPP_TITLE in body, f"ssr status {status}")
                check(
                    "live page does not show the not-found state",
                    NOT_FOUND_HEADING not in body,
                )
                await context.close()
            else:
                # anonymous visitor
                anon_ctx = await browser.new_context(viewport={"width": 1280, "height": 1800})
                anon_page = await anon_ctx.new_page()
                await assert_not_found(anon_page, "anonymous visitor")
                await anon_ctx.close()

                # signed-in student
                stu_ctx = await browser.new_context(viewport={"width": 1280, "height": 1800})
                stu_page = await stu_ctx.new_page()
                await sign_in(stu_page)
                await assert_not_found(stu_page, "signed-in student")
                await stu_ctx.close()
        finally:
            await browser.close()

    failed = [r for r in results if not r]
    print(f"\n{len(results) - len(failed)}/{len(results)} checks passed ({PHASE} phase)")
    sys.exit(1 if failed else 0)


asyncio.run(main())
