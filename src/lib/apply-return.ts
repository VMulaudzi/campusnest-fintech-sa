/**
 * Remembers that a visitor was on their way to the accommodation application form
 * when we sent them off to sign up or finish onboarding, so we can drop them back
 * on the form the moment their account is ready.
 */
const KEY = "gl.apply.returnTo";

export function rememberApplyReturn(path = "/portal/housing/apply") {
  try {
    window.localStorage.setItem(KEY, path);
  } catch {
    /* private mode — the fallback landing path still works */
  }
}

/** Reads and clears the stored return path. */
export function consumeApplyReturn(): string | null {
  const v = peekApplyReturn();
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
  return v;
}

/** Reads the stored return path without clearing it (for messaging before sign-in). */
export function peekApplyReturn(): string | null {
  try {
    const v = window.localStorage.getItem(KEY);
    return v && v.startsWith("/") ? v : null;
  } catch {
    return null;
  }
}

