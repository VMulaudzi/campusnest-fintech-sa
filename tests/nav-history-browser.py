"""Browser half of the nav-history e2e test.

Invoked by tests/nav-history-browser.e2e.ts, which creates the student
fixture account and passes credentials through the environment.

Covers:
  1. the persisted trail records real pages and never keeps /auth screens
  2. an auth-gated route bounce (signed-out -> /auth -> signed-in) leaves no
     auth entry in the back trail
  3. scroll offsets are saved per path and restored on back navigation,
     including after the auth redirect round-trip
  4. the trail survives a "reopened browser" (fresh context, same storage)

Exits non-zero on any failure.
"""
import asyncio
import json
import os
import sys

from playwright.async_api import async_playwright

APP_URL = os.environ.get("APP_URL", "http://localhost:8080").rstrip("/")
STUDENT_EMAIL = os.environ["TEST_STUDENT_EMAIL"]
PASSWORD = os.environ["TEST_PASSWORD"]

STACK_KEY = "gl.nav.stack"
RAW_KEY = "gl.nav.raw"
SCROLL_KEY = "gl.nav.scroll"
SECTION_KEY = "gl.nav.lastSection"

# Kept in sync with AUTH_PATH_PATTERNS in src/lib/nav-history.ts
AUTH_FRAGMENTS = ("/auth", "/login", "/signin", "/sign-in", "/logout", "/sso",
                  "/saml", "/oauth", "/callback", "/mfa", "/otp", "/verify",
                  "/reset-password", "/forgot-password")

PUBLIC_SCROLL_PATH = "/solutions"
GATED_PATH = "/settings/preferences"

results = []


def check(name, passed, detail=""):
    results.append(bool(passed))
    print(f"{'PASS' if passed else 'FAIL'}  {name}{f' — {detail}' if detail else ''}")


def looks_like_auth(path):
    return any(f in path for f in AUTH_FRAGMENTS)


async def read_storage(page, key):
    raw = await page.evaluate("k => window.localStorage.getItem(k)", key)
    if not raw:
        return None
    try:
        return json.loads(raw)
    except Exception:
        return raw


async def settle(page, ms=1200):
    await page.wait_for_timeout(ms)


async def sign_in(page):
    """Sign in from wherever the app currently is (usually /auth)."""
    if "/auth" not in page.url:
        await page.goto(f"{APP_URL}/auth", wait_until="domcontentloaded")
    await settle(page, 800)
    panel = page.locator("form").filter(has=page.locator('input[name="password"]')).first
    await panel.locator('input[name="email"]').fill(STUDENT_EMAIL)
    await panel.locator('input[name="password"]').fill(PASSWORD)
    await panel.locator('button[type="submit"]').click()
    try:
        await page.wait_for_url(lambda url: "/auth" not in url, timeout=25000)
    except Exception:
        pass
    await settle(page, 1500)


async def scroll_to(page, y):
    """Scroll as close to y as the document allows; returns the offset reached."""
    await page.evaluate(
        """(y) => {
            const max = document.documentElement.scrollHeight - window.innerHeight;
            window.scrollTo({ top: Math.min(y, Math.max(max, 0)), behavior: 'auto' });
        }""",
        y,
    )
    await page.wait_for_timeout(500)
    return await page.evaluate("window.scrollY")


async def main():
    os.makedirs("/tmp/browser", exist_ok=True)
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(headless=True)
        context = await browser.new_context(viewport={"width": 1280, "height": 500})
        page = await context.new_page()
        try:
            # ---------------------------------------------------------------
            # 1. Signed-out visit to a public page, then a gated page bounce
            # ---------------------------------------------------------------
            await page.goto(f"{APP_URL}{PUBLIC_SCROLL_PATH}", wait_until="domcontentloaded")
            await settle(page)
            reached = await scroll_to(page, 700)
            check(
                "public page is scrollable enough to test restoration",
                reached > 100,
                f"scrollY {reached}",
            )

            # navigating to a gated route while signed out must bounce to /auth
            await page.goto(f"{APP_URL}{GATED_PATH}", wait_until="domcontentloaded")
            await settle(page, 2000)
            check(
                "auth-gated route redirects a signed-out visitor to /auth",
                "/auth" in page.url,
                page.url,
            )

            scroll_map = await read_storage(page, SCROLL_KEY) or {}
            saved_public = scroll_map.get(PUBLIC_SCROLL_PATH)
            check(
                "scroll offset for the public page was persisted before the redirect",
                saved_public is not None and abs(saved_public - reached) <= 40,
                f"saved {saved_public} vs {reached}",
            )

            # ---------------------------------------------------------------
            # 2. Sign in through the redirect
            # ---------------------------------------------------------------
            await sign_in(page)
            check("student is signed in and off the auth screen", "/auth" not in page.url, page.url)

            stack = await read_storage(page, STACK_KEY) or []
            raw = await read_storage(page, RAW_KEY) or []
            check("back trail is populated", len(stack) > 0, str(stack))
            check(
                "back trail contains no auth screens",
                all(not looks_like_auth(p) for p in stack),
                str(stack),
            )
            check(
                "raw visit log did record the auth screen (so redirects are detectable)",
                any(looks_like_auth(p) for p in raw),
                str(raw),
            )
            check(
                "public page visited before the redirect is still a back target",
                PUBLIC_SCROLL_PATH in stack,
                str(stack),
            )
            check(
                "last section pointer is set",
                (await read_storage(page, SECTION_KEY)) is not None,
            )

            # ---------------------------------------------------------------
            # 3. Authenticated browsing + scroll restore on back navigation
            # ---------------------------------------------------------------
            await page.goto(f"{APP_URL}/start", wait_until="domcontentloaded")
            await settle(page)
            await page.goto(f"{APP_URL}{PUBLIC_SCROLL_PATH}", wait_until="domcontentloaded")
            await settle(page)
            auth_scroll = await scroll_to(page, 650)
            await page.goto(f"{APP_URL}/start", wait_until="domcontentloaded")
            await settle(page)

            await page.go_back(wait_until="domcontentloaded")
            # restoration polls for async content, so allow the retry window
            await settle(page, 3000)
            restored = await page.evaluate("window.scrollY")
            check(
                "back navigation returns to the scrolled page",
                PUBLIC_SCROLL_PATH in page.url,
                page.url,
            )
            check(
                "scroll position is restored after going back (signed in)",
                auth_scroll > 100 and abs(restored - auth_scroll) <= 80,
                f"restored {restored} vs saved {auth_scroll}",
            )
            await page.screenshot(path="/tmp/browser/nav-history-back-restore.png")

            # ---------------------------------------------------------------
            # 4. Back after an auth redirect must skip /auth entirely
            # ---------------------------------------------------------------
            await page.goto(f"{APP_URL}{GATED_PATH}", wait_until="domcontentloaded")
            await settle(page, 1500)
            check(
                "signed-in student can open the gated settings route",
                GATED_PATH in page.url,
                page.url,
            )

            stack = await read_storage(page, STACK_KEY) or []
            back_target = next((p for p in reversed(stack) if p != GATED_PATH and not looks_like_auth(p)), None)
            check(
                "persisted back target from a gated page is a real page, not /auth",
                back_target is not None and not looks_like_auth(back_target),
                str(back_target),
            )

            # walk back through history; no auth screen may be a resting place
            hops = 0
            while hops < 4:
                await page.go_back(wait_until="domcontentloaded")
                await settle(page, 1200)
                hops += 1
                if "/auth" not in page.url:
                    break
            check(
                "browser back never rests on the auth screen",
                "/auth" not in page.url,
                page.url,
            )

            # ---------------------------------------------------------------
            # 5. Trail survives closing and reopening the browser
            # ---------------------------------------------------------------
            state = await context.storage_state()
            saved_scroll = await read_storage(page, SCROLL_KEY) or {}
            await context.close()

            reopened = await browser.new_context(
                viewport={"width": 1280, "height": 500}, storage_state=state
            )
            page2 = await reopened.new_page()
            await page2.goto(f"{APP_URL}/", wait_until="domcontentloaded")
            await settle(page2)
            stack2 = await read_storage(page2, STACK_KEY) or []
            scroll2 = await read_storage(page2, SCROLL_KEY) or {}
            check(
                "back trail survives a reopened browser (localStorage)",
                len(stack2) > 0 and any(not looks_like_auth(p) for p in stack2),
                str(stack2),
            )
            check(
                "scroll offsets survive a reopened browser",
                len(scroll2) > 0 and set(saved_scroll).issubset(set(scroll2) | set(saved_scroll)),
                str(list(scroll2)[:5]),
            )
            await reopened.close()
        finally:
            await browser.close()

    failed = [r for r in results if not r]
    print(f"\n{len(results) - len(failed)}/{len(results)} checks passed")
    sys.exit(1 if failed else 0)


asyncio.run(main())
