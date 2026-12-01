"""Browser half of the role-based redirect e2e test.

Invoked by tests/auth-role-redirect.e2e.ts, which owns fixture setup/teardown
and passes credentials through the environment. Exits non-zero on any failure.
"""
import asyncio
import os
import sys

from playwright.async_api import async_playwright

APP_URL = os.environ.get("APP_URL", "http://localhost:8080")
STUDENT_EMAIL = os.environ["TEST_STUDENT_EMAIL"]
STAFF_EMAIL = os.environ["TEST_STAFF_EMAIL"]
PASSWORD = os.environ["TEST_PASSWORD"]

results = []


def check(name, passed, detail=""):
    results.append(passed)
    print(f"{'PASS' if passed else 'FAIL'}  {name}{f' — {detail}' if detail else ''}")


async def sign_in(page, email):
    await page.goto(f"{APP_URL}/auth", wait_until="domcontentloaded")
    await page.get_by_role("tab", name="Sign in").click()
    panel = page.locator('[role="tabpanel"]:visible')
    await panel.locator('input[name="email"]').fill(email)
    await panel.locator('input[name="password"]').fill(PASSWORD)
    await panel.locator('button[type="submit"]').click()
    # wait for the client-side navigation away from /auth
    try:
        await page.wait_for_url(lambda url: "/auth" not in url, timeout=20000)
    except Exception:
        pass
    await page.wait_for_timeout(1000)
    return page.url


async def main():
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(headless=True)

        # ---- student ----
        ctx = await browser.new_context(viewport={"width": 1280, "height": 1800})
        page = await ctx.new_page()
        url = await sign_in(page, STUDENT_EMAIL)
        check("student lands on /portal after sign-in", "/portal" in url, url)
        check("student is NOT sent to /admin/dashboard", "/admin" not in url, url)

        # revisiting /auth while signed in must also honour the role
        await page.goto(f"{APP_URL}/auth", wait_until="domcontentloaded")
        await page.wait_for_timeout(1500)
        check(
            "signed-in student revisiting /auth is redirected to /portal",
            "/portal" in page.url,
            page.url,
        )
        await ctx.close()

        # ---- staff (control) ----
        ctx2 = await browser.new_context(viewport={"width": 1280, "height": 1800})
        page2 = await ctx2.new_page()
        url2 = await sign_in(page2, STAFF_EMAIL)
        check("staff with campus_admin lands on /admin/dashboard", "/admin/dashboard" in url2, url2)
        await ctx2.close()

        await browser.close()

    failed = results.count(False)
    print(f"\n{len(results) - failed}/{len(results)} checks passed")
    sys.exit(1 if failed else 0)


asyncio.run(main())
