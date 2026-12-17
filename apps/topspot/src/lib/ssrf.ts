import dns from "dns/promises";

export interface SsrfCheckResult {
  isSafe: boolean;
  resolvedIp?: string;
  error?: string;
}

/**
 * Checks if an IPv4 address is in a reserved/private/internal/cloud-metadata subnet.
 */
export function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some(isNaN)) {
    return false;
  }

  const [b0, b1, b2, b3] = parts;

  // 0.0.0.0/8 (Current network)
  if (b0 === 0) return true;

  // 10.0.0.0/8 (Private)
  if (b0 === 10) return true;

  // 127.0.0.0/8 (Loopback / Localhost)
  if (b0 === 127) return true;

  // 169.254.0.0/16 (Link-local / Cloud metadata AWS/GCP/Azure)
  if (b0 === 169 && b1 === 254) return true;

  // 172.16.0.0/12 (Private)
  if (b0 === 172 && b1 >= 16 && b1 <= 31) return true;

  // 192.168.0.0/16 (Private)
  if (b0 === 192 && b1 === 168) return true;

  // 224.0.0.0/4 (Multicast)
  if (b0 >= 224 && b0 <= 239) return true;

  // 240.0.0.0/4 (Reserved)
  if (b0 >= 240) return true;

  return false;
}

/**
 * Checks if an IPv6 address is private, loopback, or unique-local.
 */
export function isPrivateIpv6(ip: string): boolean {
  const normalized = ip.toLowerCase();
  if (normalized === "::1" || normalized === "0:0:0:0:0:0:0:1") return true;
  if (normalized.startsWith("fc") || normalized.startsWith("fd")) return true;
  if (normalized.startsWith("fe8") || normalized.startsWith("fe9") || normalized.startsWith("fea") || normalized.startsWith("feb")) {
    return true;
  }
  return false;
}

/**
 * Resolves hostname and verifies that it does not point to internal/private infrastructure.
 */
export async function validateHostForSsrf(hostname: string): Promise<SsrfCheckResult> {
  const lowerHost = hostname.toLowerCase();

  // Instant rejects for common internal names
  if (
    lowerHost === "localhost" ||
    lowerHost.endsWith(".localhost") ||
    lowerHost.endsWith(".local") ||
    lowerHost.endsWith(".internal") ||
    lowerHost.endsWith(".onion")
  ) {
    return {
      isSafe: false,
      error: "Local, internal, and .onion domains are forbidden.",
    };
  }

  try {
    const lookup = await dns.lookup(hostname, { all: true });
    if (!lookup || lookup.length === 0) {
      return {
        isSafe: false,
        error: `Could not resolve domain name "${hostname}".`,
      };
    }

    for (const entry of lookup) {
      const { address, family } = entry;
      if (family === 4 && isPrivateIpv4(address)) {
        return {
          isSafe: false,
          resolvedIp: address,
          error: `Domain resolves to a prohibited internal IP (${address}).`,
        };
      }
      if (family === 6 && isPrivateIpv6(address)) {
        return {
          isSafe: false,
          resolvedIp: address,
          error: `Domain resolves to a prohibited internal IPv6 (${address}).`,
        };
      }
    }

    return {
      isSafe: true,
      resolvedIp: lookup[0].address,
    };
  } catch (err: any) {
    return {
      isSafe: false,
      error: `DNS resolution failed: ${err.message || "Unknown error"}`,
    };
  }
}

/**
 * Performs SSRF-safe reachability check (HEAD or GET) with 5-second timeout.
 */
export async function verifyUrlReachable(
  url: string,
  hostname: string,
  timeoutMs: number = 5000
): Promise<{ isReachable: boolean; status?: number; error?: string }> {
  // First ensure host is safe from SSRF
  const ssrf = await validateHostForSsrf(hostname);
  if (!ssrf.isSafe) {
    return {
      isReachable: false,
      error: ssrf.error,
    };
  }

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    let res = await fetch(url, {
      method: "HEAD",
      headers: {
        "User-Agent": "TopSpot-Bot/1.0 (+https://topspot.live)",
      },
      signal: controller.signal,
    }).catch(async () => {
      // Some servers block HEAD; fallback to GET
      return await fetch(url, {
        method: "GET",
        headers: {
          "User-Agent": "TopSpot-Bot/1.0 (+https://topspot.live)",
        },
        signal: controller.signal,
      });
    });

    clearTimeout(timeoutId);

    // Any HTTP response (even 403/401/301/302) means the server physically exists and responded!
    return {
      isReachable: true,
      status: res.status,
    };
  } catch (err: any) {
    return {
      isReachable: false,
      error: err.name === "AbortError" ? "Destination website timed out after 5s." : "Could not reach target website.",
    };
  }
}
