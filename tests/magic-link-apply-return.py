"""Browser half of the magic-link -> accommodation application e2e test.

Invoked by tests/magic-link-apply-return.e2e.ts, which creates the student
fixture, verifies the emailed link's redirect target and passes the session
the link hands back through the environment.

Covers:
  1. signed-out visit to /portal/housing/apply shows the "Sign in to apply"
     wall (not a generic portal wall) and offers account creation
  2. the magic-link request sent from that wall carries a redirect_to that
     points back at the application form
  3. with the session the link hands back, the apply path renders the
     application form instead of the sign-in wall
  4. reloading afterwards keeps them on the form

Exits non-zero on any failure.
"""
import asyncio
import os
import sys
from pathlib import Path
from urllib.parse import unquote

from playwright.async_api import async_playwright

APP_URL = os.environ.get("APP_URL", "http://localhost:8080").rstrip("/")
STORAGE_KEY = os.environ["TEST_STORAGE_KEY"]
SESSION_JSON = os.environ["TEST_SESSION_JSON"]
APPLY_PATH = "/portal/housing/apply"

SHOTS = Path("/tmp/browser/magic-link-apply/screenshots")
SHOTS.mkdir(parents=True, exist_ok=True)

results = []


def check(name, passed, detail=""):
    results.append(bool(passed))
    print(f"{'PASS' if passed else 'FAIL'}  {name}{f' — {detail}' if detail else ''}")


async def main():
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(headless=True)
        context = await browser.new_context(viewport={"width": 1280, "height": 1800})
        page = await context.new_page()

        otp_requests = []
        page.on(
            "request",
            lambda r: otp_requests.append({"url": r.url, "body": r.post_data or ""})
            if "/auth/v1/otp" in r.url
            else None,
        )

        # 1. signed-out apply route -> contextual sign-in wall
        await page.goto(f"{APP_URL}{APPLY_PATH}", wait_until="networkidle")
        body = await page.inner_text("body")
        check("signed-out apply shows 'Sign in to apply'", "Sign in to apply" in body, page.url)
        check("sign-in wall offers account creation", "Create a student account" in body)
        await page.screenshot(path=str(SHOTS / "1_signin_wall.png"))

        # 2. the magic link requested here must return to the apply form
        await page.fill("#me", "redirect-probe@grow-link-test.local")
        await page.click("button[type=submit]")
        await page.wait_for_timeout(2500)
        redirect_ok = bool(otp_requests) and any(
            APPLY_PATH in unquote(r["url"]) or APPLY_PATH in unquote(r["body"])
            for r in otp_requests
        )
        check(
            "magic-link request carries the apply form as redirect target",
            redirect_ok,
            f"{len(otp_requests)} otp request(s)",
        )

        # 3. the state the magic link produces: signed-in session on the
        #    apply path (the session was minted from the link's own token)
        await page.goto(f"{APP_URL}/", wait_until="domcontentloaded")
        await page.evaluate(
            "([k, v]) => window.localStorage.setItem(k, v)",
            [STORAGE_KEY, SESSION_JSON],
        )
        await page.goto(f"{APP_URL}{APPLY_PATH}", wait_until="networkidle")
        await page.wait_for_timeout(3500)
        check("magic link lands on the application form", APPLY_PATH in page.url, page.url)
        after = await page.inner_text("body")
        check(
            "application form rendered, not the sign-in wall",
            "Sign in to apply" not in after and "Send sign-in link" not in after,
        )
        await page.screenshot(path=str(SHOTS / "2_after_magic_link.png"))

        # 4. reload keeps the authenticated student on the form
        await page.goto(f"{APP_URL}{APPLY_PATH}", wait_until="networkidle")
        await page.wait_for_timeout(2500)
        reloaded = await page.inner_text("body")
        check("session persists — reload stays on the form", "Sign in to apply" not in reloaded, page.url)
        await page.screenshot(path=str(SHOTS / "3_after_reload.png"))

        await browser.close()

    failed = results.count(False)
    print(f"\n{len(results) - failed}/{len(results)} checks passed")
    sys.exit(1 if failed else 0)


asyncio.run(main())
