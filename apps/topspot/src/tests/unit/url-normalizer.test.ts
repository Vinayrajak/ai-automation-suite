import { describe, it, expect } from "vitest";
import { normalizeUrl } from "@/lib/url-normalizer";

describe("URL Normalization (Unit Tests)", () => {
  it("normalizes basic URLs by lowercasing host and stripping trailing slash", () => {
    const res = normalizeUrl("https://Example.COM/my-product/");
    expect(res.isValid).toBe(true);
    expect(res.hostname).toBe("example.com");
    expect(res.normalizedUrl).toBe("example.com/my-product");
    expect(res.displayUrl).toBe("https://example.com/my-product");
  });

  it("strips www. prefix", () => {
    const res = normalizeUrl("https://www.topspot.live/about");
    expect(res.isValid).toBe(true);
    expect(res.hostname).toBe("topspot.live");
    expect(res.normalizedUrl).toBe("topspot.live/about");
  });

  it("prepends https:// if protocol is omitted", () => {
    const res = normalizeUrl("stripe.com/docs");
    expect(res.isValid).toBe(true);
    expect(res.displayUrl).toBe("https://stripe.com/docs");
    expect(res.normalizedUrl).toBe("stripe.com/docs");
  });

  it("strips tracking parameters (UTM, fbclid, gclid)", () => {
    const raw = "https://example.com/app?utm_source=twitter&utm_medium=cpc&fbclid=12345&important_param=true";
    const res = normalizeUrl(raw);

    expect(res.isValid).toBe(true);
    expect(res.normalizedUrl).toBe("example.com/app?important_param=true");
    expect(res.displayUrl).toBe("https://example.com/app?important_param=true");
  });

  it("strips hash fragment", () => {
    const res = normalizeUrl("https://example.com/section#pricing");
    expect(res.isValid).toBe(true);
    expect(res.normalizedUrl).toBe("example.com/section");
  });

  it("rejects non-http/https protocols", () => {
    expect(normalizeUrl("ftp://example.com").isValid).toBe(false);
    expect(normalizeUrl("javascript:alert(1)").isValid).toBe(false);
    expect(normalizeUrl("data:text/html,bad").isValid).toBe(false);
  });

  it("rejects invalid hosts without top-level domain", () => {
    expect(normalizeUrl("just-a-string").isValid).toBe(false);
  });
});
