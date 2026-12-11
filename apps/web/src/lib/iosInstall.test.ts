import { describe, expect, it } from "vitest";
import { iosInstallFlow, iosMajorVersion, isIosUserAgent } from "./iosInstall";

const IOS26_IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1";
const IOS18_IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
const IPADOS26_DESKTOP =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15";
const ANDROID =
  "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36";

describe("iosMajorVersion", () => {
  it("reads iOS 26 from the Safari Version token despite the frozen OS token", () => {
    expect(iosMajorVersion(IOS26_IPHONE)).toBe(26);
  });
  it("reads older releases", () => {
    expect(iosMajorVersion(IOS18_IPHONE)).toBe(18);
  });
});

describe("iosInstallFlow", () => {
  it("uses the menu flow on iOS 26", () => {
    expect(iosInstallFlow(IOS26_IPHONE)).toBe("menu");
    expect(iosInstallFlow(IPADOS26_DESKTOP)).toBe("menu");
  });
  it("uses the share-button flow before iOS 26", () => {
    expect(iosInstallFlow(IOS18_IPHONE)).toBe("legacy");
  });
  it("defaults to the current flow when the version is unreadable", () => {
    expect(iosInstallFlow("Mozilla/5.0 (iPhone)")).toBe("menu");
  });
});

describe("isIosUserAgent", () => {
  it("detects iPhone and desktop-mode iPad, not Macs or Android", () => {
    expect(isIosUserAgent(IOS26_IPHONE, 5)).toBe(true);
    expect(isIosUserAgent(IPADOS26_DESKTOP, 5)).toBe(true);
    expect(isIosUserAgent(IPADOS26_DESKTOP, 0)).toBe(false);
    expect(isIosUserAgent(ANDROID, 5)).toBe(false);
  });
});
