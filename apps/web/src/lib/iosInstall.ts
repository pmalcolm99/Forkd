/** iOS 26 moved Add to Home Screen behind Safari's address-bar menu. */
export const IOS_MENU_FLOW_MIN_VERSION = 26;

/** True for iPhone/iPod/iPad, including iPadOS that reports a Mac user agent. */
export function isIosUserAgent(ua: string, maxTouchPoints: number): boolean {
  if (/iphone|ipad|ipod/i.test(ua)) return true;
  // iPadOS 13+ reports itself as a Mac; a touch screen gives it away.
  return /Macintosh/.test(ua) && maxTouchPoints > 1;
}

/**
 * Major Safari/iOS version from the user agent, or null if it can't be read.
 *
 * Read the `Version/NN` token first: from iOS 26 Safari freezes the
 * "iPhone OS 18_6" part of the user agent, so only `Version/26.x` reveals the
 * real release. Safari's version matches the iOS version it ships with.
 */
export function iosMajorVersion(ua: string): number | null {
  const m = /Version\/(\d+)\.\d+/.exec(ua) ?? /OS (\d+)_\d+/.exec(ua);
  return m ? Number(m[1]) : null;
}

/** Which install instructions to show. Unknown versions get the current flow. */
export function iosInstallFlow(ua: string): "menu" | "legacy" {
  const v = iosMajorVersion(ua);
  return v !== null && v < IOS_MENU_FLOW_MIN_VERSION ? "legacy" : "menu";
}
