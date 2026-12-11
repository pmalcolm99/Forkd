import { describe, expect, it } from "vitest";
import { isHttpUrl, safeExternalUrl, socialPlatformLabel } from "./url";

describe("safeExternalUrl", () => {
  it("passes http and https URLs through", () => {
    expect(safeExternalUrl("https://example.com/a?b=1")).toBe("https://example.com/a?b=1");
    expect(safeExternalUrl("http://example.com")).toBe("http://example.com/");
  });

  it("rejects script and other non-web schemes", () => {
    expect(safeExternalUrl("javascript:alert(1)")).toBeNull();
    expect(safeExternalUrl("JAVASCRIPT:alert(1)")).toBeNull();
    expect(safeExternalUrl(" javascript:alert(1)")).toBeNull();
    expect(safeExternalUrl("data:text/html,<script>alert(1)</script>")).toBeNull();
    expect(safeExternalUrl("vbscript:msgbox(1)")).toBeNull();
    expect(safeExternalUrl("file:///etc/passwd")).toBeNull();
  });

  it("rejects empty and unparseable input", () => {
    expect(safeExternalUrl(null)).toBeNull();
    expect(safeExternalUrl(undefined)).toBeNull();
    expect(safeExternalUrl("")).toBeNull();
    expect(safeExternalUrl("not a url")).toBeNull();
  });
});

describe("isHttpUrl", () => {
  it("matches only http(s)", () => {
    expect(isHttpUrl("https://www.tiktok.com/@a/video/1")).toBe(true);
    expect(isHttpUrl("javascript:alert(1)")).toBe(false);
    expect(isHttpUrl("nope")).toBe(false);
  });
});

describe("socialPlatformLabel", () => {
  it("names the platform for known hosts", () => {
    expect(socialPlatformLabel("https://www.tiktok.com/@user/video/1")).toBe("Watch on TikTok");
    expect(socialPlatformLabel("https://youtu.be/abc")).toBe("Watch on YouTube");
    expect(socialPlatformLabel("https://www.youtube.com/shorts/abc")).toBe("Watch on YouTube");
    expect(socialPlatformLabel("https://fb.watch/abc")).toBe("View on Facebook");
  });

  it("falls back to a generic label", () => {
    expect(socialPlatformLabel("https://example.com/post")).toBe("View original post");
    expect(socialPlatformLabel("garbage")).toBe("View original post");
  });
});
