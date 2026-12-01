/**
 * Saving a file from inside an embedded preview frame.
 *
 * The Lovable preview (and some in-app browsers) render the site in a
 * sandboxed frame that browsers do not allow to save files. In that context an
 * `<a download>` click, `window.open()` and even a link to a server file all
 * do nothing — silently, with no error we can catch. Two things still work:
 *
 *   • a user-clicked link with `target="_blank"` to an ordinary page, which
 *     opens a real top-level tab that is NOT sandboxed, and
 *   • ordinary network requests.
 *
 * The frame's storage is partitioned away from that new tab and the tab gets
 * no `window.opener`, so the bytes cannot be handed over in the browser. We
 * park the file in a private, per-user storage folder instead, put a
 * short-lived signed link in the bridge page's address, and let that
 * unrestricted tab fetch it and save it.
 */
import { supabase } from "@/integrations/supabase/client";

export const BRIDGE_PATH = "/download-bridge";
/** How long the signed link stays valid, in seconds. */
const LINK_TTL = 600;

/** True when the app is running inside another page's frame. */
export function isEmbedded() {
  if (typeof window === "undefined") return false;
  try {
    return window.self !== window.top;
  } catch {
    // Cross-origin parent — we can't read it, which means we are embedded.
    return true;
  }
}

/**
 * Parks the file and returns the bridge page address that will save it.
 * Do this ahead of the user's click: uploading takes long enough that a new
 * tab opened afterwards can be treated as an unwanted pop-up.
 */
export async function prepareHandoff(blob: Blob, filename: string): Promise<string | null> {
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) return null;

  const safe = filename.replace(/[^\w.\-]+/g, "-").slice(-80) || "download";
  const path = `${uid}/${crypto.randomUUID()}/${safe}`;

  const { error } = await supabase.storage
    .from("download-handoff")
    .upload(path, blob, { contentType: blob.type || "application/octet-stream", upsert: true });
  if (error) return null;

  const { data, error: signError } = await supabase.storage
    .from("download-handoff")
    .createSignedUrl(path, LINK_TTL, { download: filename });
  if (signError || !data?.signedUrl) return null;

  const url = new URL(BRIDGE_PATH, window.location.origin);
  url.searchParams.set("u", data.signedUrl);
  url.searchParams.set("n", filename);
  return url.toString();
}

/**
 * Opens the bridge page in a full browser tab. Must run inside the user's
 * click. Returns false when the browser refused to open the tab.
 */
export function openBridge(bridgeUrl: string): boolean {
  const a = document.createElement("a");
  a.href = bridgeUrl;
  a.target = "_blank";
  a.rel = "noopener";
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
  return true;
}
