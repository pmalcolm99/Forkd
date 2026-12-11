/**
 * Helpers for rendering user-supplied URLs safely.
 *
 * `z.string().url()` accepts any scheme the WHATWG URL parser understands —
 * including `javascript:` — so a stored URL must never go straight into an
 * `href`. Everything we link to externally goes through `safeExternalUrl`.
 */

const SAFE_PROTOCOLS = new Set(["http:", "https:"]);

/** True when `raw` parses as an absolute http(s) URL. */
export function isHttpUrl(raw: string): boolean {
  try {
    return SAFE_PROTOCOLS.has(new URL(raw).protocol);
  } catch {
    return false;
  }
}

/**
 * Returns the normalized URL when it is http(s), otherwise null.
 * Use this for every external `href` built from stored data.
 */
export function safeExternalUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return SAFE_PROTOCOLS.has(url.protocol) ? url.toString() : null;
  } catch {
    return null;
  }
}

/** Hosts the social import accepts, grouped by platform. */
const SOCIAL_PLATFORMS: Array<{ hosts: string[]; label: string }> = [
  { hosts: ["tiktok.com", "www.tiktok.com", "vm.tiktok.com"], label: "Watch on TikTok" },
  {
    hosts: ["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"],
    label: "Watch on YouTube",
  },
  {
    hosts: ["facebook.com", "www.facebook.com", "m.facebook.com", "fb.watch"],
    label: "View on Facebook",
  },
  { hosts: ["instagram.com", "www.instagram.com"], label: "View on Instagram" },
];

/** Button label for a link back to the post a restaurant was imported from. */
export function socialPlatformLabel(raw: string): string {
  try {
    const host = new URL(raw).hostname.toLowerCase();
    return SOCIAL_PLATFORMS.find((p) => p.hosts.includes(host))?.label ?? "View original post";
  } catch {
    return "View original post";
  }
}
