import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  cameFromAuthRedirect,
  clearNavTrail,
  getLastSection,
  getPersistedBackTarget,
  getSavedScrollPosition,
  getSectionLabel,
  hasNavTrail,
  isAuthPath,
  markBackNavigation,
  popPersistedEntry,
  recordVisit,
  saveScrollPosition,
} from "@/lib/nav-history";

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
  window.localStorage.clear();
});

describe("isAuthPath", () => {
  it("detects auth screens", () => {
    for (const p of [
      "/auth",
      "/auth/callback",
      "/login",
      "/signup",
      "/sign-in",
      "/reset-password?token=abc",
      "/verify-email#x",
    ]) {
      expect(isAuthPath(p), p).toBe(true);
    }
  });

  it("detects multi-step SSO / MFA / password-reset steps", () => {
    for (const p of [
      "/sso",
      "/sso/university-of-cape-town",
      "/saml/acs",
      "/oauth/authorize",
      "/oidc/callback",
      "/consent",
      "/authorize?client_id=abc",
      "/mfa",
      "/mfa/challenge",
      "/2fa/verify",
      "/otp",
      "/totp/enroll",
      "/challenge/sms",
      "/verify-otp",
      "/verify-code",
      "/enroll-mfa",
      "/magic-link",
      "/new-password",
      "/change-password",
      "/password-reset/confirm",
      "/confirm-email",
      "/email-confirmed",
      "/portal/callback",
    ]) {
      expect(isAuthPath(p), p).toBe(true);
    }
  });

  it("treats app paths carrying auth handoff params as auth screens", () => {
    for (const p of [
      "/portal?code=xyz",
      "/admin/dashboard?access_token=abc",
      "/living?token_hash=h&type=recovery",
      "/start?error_code=otp_expired",
      "/portal?saml_response=zzz",
    ]) {
      expect(isAuthPath(p), p).toBe(true);
    }
  });

  it("does not flag normal app paths", () => {
    for (const p of [
      "/",
      "/portal",
      "/admin/dashboard",
      "/authors",
      "/living/rooms/12",
      "/admin/users?page=2",
      "/nexus/opportunities?search=code",
      "/admin/reports#section",
      "/portal/callbacks",
    ]) {
      expect(isAuthPath(p), p).toBe(false);
    }
  });
});

describe("multi-step flows in the back trail", () => {
  it("skips an entire SSO + MFA chain when building the back target", () => {
    recordVisit("/portal/maintenance");
    recordVisit("/login");
    recordVisit("/sso/uct");
    recordVisit("/mfa/challenge");
    recordVisit("/auth/callback");
    recordVisit("/portal");

    expect(getPersistedBackTarget("/portal", "/")).toBe("/portal/maintenance");
  });

  it("flags arrival after a password-reset flow as an auth redirect", () => {
    recordVisit("/portal");
    recordVisit("/forgot-password");
    recordVisit("/reset-password?token_hash=abc");
    recordVisit("/new-password");
    recordVisit("/portal");

    expect(cameFromAuthRedirect("/portal")).toBe(true);
    // every intermediate reset step was skipped, so nothing but the current page remains
    expect(getPersistedBackTarget("/portal", "/")).toBe("/");
  });
});

describe("recordVisit", () => {
  it("keeps auth screens out of the back trail", () => {
    recordVisit("/portal/maintenance");
    recordVisit("/login");
    recordVisit("/auth/callback");
    recordVisit("/portal");

    expect(getPersistedBackTarget("/portal", "/")).toBe("/portal/maintenance");
  });

  it("tracks the last visited section across tabs", () => {
    recordVisit("/admin/dashboard");
    expect(getLastSection()).toBe("/admin");
    recordVisit("/login");
    expect(getLastSection()).toBe("/admin");
  });

  it("does not push duplicate consecutive entries", () => {
    recordVisit("/portal");
    recordVisit("/portal");
    recordVisit("/portal/reports");
    popPersistedEntry("/portal/reports");
    expect(getPersistedBackTarget("/portal/reports", "/")).toBe("/portal");
  });
});

describe("cameFromAuthRedirect", () => {
  it("is true when the previous entry was an auth screen", () => {
    recordVisit("/portal");
    recordVisit("/login");
    recordVisit("/admin/dashboard");
    expect(cameFromAuthRedirect("/admin/dashboard")).toBe(true);
  });

  it("is false for a normal in-app navigation", () => {
    recordVisit("/portal");
    recordVisit("/portal/reports");
    expect(cameFromAuthRedirect("/portal/reports")).toBe(false);
  });

  it("ignores repeated entries for the current path", () => {
    recordVisit("/login");
    recordVisit("/portal");
    recordVisit("/portal");
    expect(cameFromAuthRedirect("/portal")).toBe(true);
  });
});

describe("getPersistedBackTarget", () => {
  it("skips the current path and auth screens", () => {
    recordVisit("/living");
    recordVisit("/auth");
    recordVisit("/living/rooms/4");
    expect(getPersistedBackTarget("/living/rooms/4", "/")).toBe("/living");
  });

  it("falls back to the last section when the stack is exhausted", () => {
    recordVisit("/nexus/opportunities");
    popPersistedEntry("/nexus/opportunities");
    expect(getPersistedBackTarget("/nexus/opportunities", "/")).toBe("/nexus");
  });

  it("never returns an auth path as the fallback", () => {
    expect(getPersistedBackTarget("/somewhere", "/login")).toBe("/");
  });

  it("returns the provided fallback when nothing is persisted", () => {
    expect(getPersistedBackTarget("/somewhere", "/portal")).toBe("/portal");
  });
});

describe("popPersistedEntry", () => {
  it("walks backwards on repeated back presses", () => {
    recordVisit("/admin");
    recordVisit("/admin/users");
    recordVisit("/admin/users/1");

    expect(getPersistedBackTarget("/admin/users/1", "/")).toBe("/admin/users");
    popPersistedEntry("/admin/users/1");
    expect(getPersistedBackTarget("/admin/users", "/")).toBe("/admin");
  });
});

describe("scroll persistence", () => {
  it("saves and restores an offset per path", () => {
    saveScrollPosition("/portal", 820);
    saveScrollPosition("/admin", 120);
    expect(getSavedScrollPosition("/portal")).toBe(820);
    expect(getSavedScrollPosition("/admin")).toBe(120);
    expect(getSavedScrollPosition("/unknown")).toBeNull();
  });

  it("rounds the stored offset", () => {
    saveScrollPosition("/portal", 42.6);
    expect(getSavedScrollPosition("/portal")).toBe(43);
  });

  it("reads window.scrollY when no value is passed", () => {
    Object.defineProperty(window, "scrollY", { value: 333, configurable: true });
    saveScrollPosition("/living");
    expect(getSavedScrollPosition("/living")).toBe(333);
  });

  it("keeps the offset available after a back-navigation marker", () => {
    saveScrollPosition("/portal/reports", 640);
    markBackNavigation("/portal/reports");
    expect(window.localStorage.getItem("gl.nav.restoreIntent")).toBe("/portal/reports");
    expect(getSavedScrollPosition("/portal/reports")).toBe(640);
  });
});

describe("clearNavTrail", () => {
  it("removes the stack, section, and scroll offsets and notifies listeners", () => {
    recordVisit("/admin/dashboard");
    saveScrollPosition("/admin/dashboard", 500);
    markBackNavigation("*");
    expect(hasNavTrail()).toBe(true);

    const listener = vi.fn();
    window.addEventListener("gl.nav.cleared", listener);
    clearNavTrail();
    window.removeEventListener("gl.nav.cleared", listener);

    expect(listener).toHaveBeenCalledTimes(1);
    expect(hasNavTrail()).toBe(false);
    expect(getLastSection()).toBeNull();
    expect(getSavedScrollPosition("/admin/dashboard")).toBeNull();
    expect(getPersistedBackTarget("/admin/dashboard", "/portal")).toBe("/portal");
  });
});

describe("getSectionLabel", () => {
  it("maps known sections to friendly names", () => {
    expect(getSectionLabel("/admin/users")).toBe("Admin");
    expect(getSectionLabel("/living/rooms/2")).toBe("Student Living");
    expect(getSectionLabel("/pay")).toBe("Grow-Link Pay");
    expect(getSectionLabel("/unknown")).toBe("previous page");
  });
});
