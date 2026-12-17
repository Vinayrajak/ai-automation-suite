import { describe, it, expect } from "vitest";
import { isPrivateIpv4, isPrivateIpv6, validateHostForSsrf } from "@/lib/ssrf";

describe("SSRF Protection (Unit Tests)", () => {
  describe("isPrivateIpv4", () => {
    it("identifies loopback addresses (127.0.0.0/8)", () => {
      expect(isPrivateIpv4("127.0.0.1")).toBe(true);
      expect(isPrivateIpv4("127.0.0.254")).toBe(true);
    });

    it("identifies cloud metadata service IP (169.254.169.254)", () => {
      expect(isPrivateIpv4("169.254.169.254")).toBe(true);
      expect(isPrivateIpv4("169.254.1.1")).toBe(true);
    });

    it("identifies standard RFC 1918 private subnets", () => {
      expect(isPrivateIpv4("10.0.0.1")).toBe(true);
      expect(isPrivateIpv4("10.255.255.255")).toBe(true);
      expect(isPrivateIpv4("172.16.0.1")).toBe(true);
      expect(isPrivateIpv4("172.31.255.255")).toBe(true);
      expect(isPrivateIpv4("192.168.1.1")).toBe(true);
    });

    it("allows valid public IP addresses", () => {
      expect(isPrivateIpv4("8.8.8.8")).toBe(false);
      expect(isPrivateIpv4("1.1.1.1")).toBe(false);
      expect(isPrivateIpv4("142.250.190.46")).toBe(false);
    });
  });

  describe("isPrivateIpv6", () => {
    it("identifies IPv6 loopback and unique-local addresses", () => {
      expect(isPrivateIpv6("::1")).toBe(true);
      expect(isPrivateIpv6("0:0:0:0:0:0:0:1")).toBe(true);
      expect(isPrivateIpv6("fc00::1")).toBe(true);
      expect(isPrivateIpv6("fe80::1")).toBe(true);
    });
  });

  describe("validateHostForSsrf", () => {
    it("blocks localhost, internal, and onion domains immediately", async () => {
      expect((await validateHostForSsrf("localhost")).isSafe).toBe(false);
      expect((await validateHostForSsrf("service.local")).isSafe).toBe(false);
      expect((await validateHostForSsrf("backend.internal")).isSafe).toBe(false);
      expect((await validateHostForSsrf("hidden.onion")).isSafe).toBe(false);
    });

    it("allows safe public domains (e.g. google.com)", async () => {
      const res = await validateHostForSsrf("google.com");
      expect(res.isSafe).toBe(true);
      expect(res.resolvedIp).toBeDefined();
    });
  });
});
