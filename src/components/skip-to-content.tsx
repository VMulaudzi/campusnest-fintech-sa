"use client";

/**
 * Keyboard-only "skip to main content" link.
 * Visually hidden until focused, then pinned to the top-left of the viewport.
 * Targets the `#main-content` landmark rendered by each app layout.
 *
 * Focus is moved programmatically because some routes swap their layout while
 * loading, which can drop the browser's default hash-target focus.
 */
export function SkipToContent() {
  return (
    <a
      href="#main-content"
      onClick={(event) => {
        const target = document.getElementById("main-content");
        if (!target) return;
        event.preventDefault();
        if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
        target.focus({ preventScroll: true });
        target.scrollIntoView({ block: "start" });
      }}
      className="sr-only rounded-md bg-primary px-4 py-3 text-sm font-medium text-primary-foreground shadow-lg focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
    >
      Skip to main content
    </a>
  );
}
