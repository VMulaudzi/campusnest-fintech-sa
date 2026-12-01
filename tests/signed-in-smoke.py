"""Drives a real browser through signed-in smoke checks.

Invoked by tests/signed-in-smoke.e2e.ts, which seeds/cleans the fixtures.
"""
import asyncio
import os
import sys
from pathlib import Path

from playwright.async_api import async_playwright

APP_URL = os.environ["APP_URL"].rstrip("/")
STUDENT_EMAIL = os.environ["TEST_STUDENT_EMAIL"]
ADMIN_EMAIL = os.environ["TEST_ADMIN_EMAIL"]
PASSWORD = os.environ["TEST_PASSWORD"]

SHOTS = Path("/tmp/browser/signed-in-smoke")
SHOTS.mkdir(parents=True, exist_ok=True)

failures: list[str] = []


def check(label: str, ok: bool, detail: str = "") -> None:
    print(("PASS  " if ok else "FAIL  ") + label + (f" — {detail}" if detail else ""))
    if not ok:
        failures.append(label)


async def sign_in(page, email: str) -> None:
    await page.goto(f"{APP_URL}/auth", wait_until="domcontentloaded")
    await page.get_by_label("Email", exact=False).first.fill(email)
    await page.get_by_label("Password", exact=False).first.fill(PASSWORD)
    await page.get_by_role("button", name="Sign in", exact=False).first.click()
    await page.wait_for_timeout(4000)


async def visit(page, path: str, slug: str, expect_text: list[str], expect_stay: bool = True) -> None:
    await page.goto(f"{APP_URL}{path}", wait_until="domcontentloaded")
    await page.wait_for_timeout(5000)
    await page.screenshot(path=str(SHOTS / f"{slug}.png"))
    body = (await page.inner_text("body")).lower()
    if expect_stay:
        check(f"{path} reachable while signed in", path.split("?")[0] in page.url, f"landed on {page.url}")
    for needle in expect_text:
        check(f"{path} shows '{needle}'", needle.lower() in body)
    check(f"{path} has no crash boundary", "something went wrong" not in body)


async def main() -> int:
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(headless=True)

        # ---------- student portal ----------
        ctx = await browser.new_context(viewport={"width": 1280, "height": 1800})
        page = await ctx.new_page()
        console_errors: list[str] = []
        page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)

        await sign_in(page, STUDENT_EMAIL)
        check("student lands outside admin console", "/admin" not in page.url, page.url)
        await visit(page, "/portal", "student_portal", ["portal"])
        await visit(page, "/admin/dashboard", "student_blocked_admin", [], expect_stay=False)
        check(
            "student cannot reach admin dashboard",
            "/admin/dashboard" not in page.url or "not authorized" in (await page.inner_text("body")).lower(),
            page.url,
        )
        await ctx.close()

        # ---------- admin console ----------
        ctx2 = await browser.new_context(viewport={"width": 1280, "height": 1800})
        page2 = await ctx2.new_page()
        await sign_in(page2, ADMIN_EMAIL)
        await visit(page2, "/admin/dashboard", "admin_dashboard", ["dashboard"])
        await visit(page2, "/admin/bulk-accounts", "admin_bulk_accounts", ["bulk"])
        await ctx2.close()

        await browser.close()

    if console_errors:
        print(f"note: {len(console_errors)} console error(s); first: {console_errors[0][:200]}")
    print(f"\nscreenshots in {SHOTS}")
    if failures:
        print(f"\n{len(failures)} check(s) failed: {failures}")
        return 1
    print("\nall signed-in smoke checks passed")
    return 0


sys.exit(asyncio.run(main()))
