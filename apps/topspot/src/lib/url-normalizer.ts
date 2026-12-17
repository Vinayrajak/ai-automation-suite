export interface NormalizedUrlResult {
  normalizedUrl: string; // e.g. "github.com/torvalds"
  displayUrl: string;    // e.g. "https://github.com/torvalds"
  hostname: string;      // e.g. "github.com"
  protocol: string;      // "https:" or "http:"
  isValid: boolean;
  error?: string;
}

const TRACKING_PARAM_PREFIXES = ["utm_", "fbclid", "gclid", "msclkid", "mc_eid", "_ga", "_gl", "ref_src"];

/**
 * Normalizes input URLs to ensure canonical identity and prevent duplicate listings.
 * - Enforces http/https
 * - Strips 'www.' from hostname
 * - Converts hostname to lowercase
 * - Strips all tracking/marketing query parameters
 * - Strips hash/fragment
 * - Strips trailing slash from path
 */
export function normalizeUrl(rawUrl: string): NormalizedUrlResult {
  if (!rawUrl || typeof rawUrl !== "string") {
    return {
      normalizedUrl: "",
      displayUrl: "",
      hostname: "",
      protocol: "",
      isValid: false,
      error: "URL is required.",
    };
  }

  let trimmed = rawUrl.trim();
  if (!trimmed.startsWith("http://") && !trimmed.startsWith("https://")) {
    trimmed = "https://" + trimmed;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      normalizedUrl: "",
      displayUrl: "",
      hostname: "",
      protocol: "",
      isValid: false,
      error: "Invalid URL format.",
    };
  }

  // Only http and https permitted
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return {
      normalizedUrl: "",
      displayUrl: "",
      hostname: "",
      protocol: parsed.protocol,
      isValid: false,
      error: "Only HTTP and HTTPS URLs are allowed.",
    };
  }

  // Normalize hostname
  let hostname = parsed.hostname.toLowerCase();
  if (hostname.startsWith("www.")) {
    hostname = hostname.slice(4);
  }

  if (!hostname || hostname.length < 3 || !hostname.includes(".")) {
    return {
      normalizedUrl: "",
      displayUrl: "",
      hostname,
      protocol: parsed.protocol,
      isValid: false,
      error: "Invalid hostname or domain name.",
    };
  }

  // Filter out tracking parameters from query
  const cleanSearchParams = new URLSearchParams();
  parsed.searchParams.forEach((value, key) => {
    const isTracking = TRACKING_PARAM_PREFIXES.some(
      (prefix) => key.toLowerCase().startsWith(prefix) || key.toLowerCase() === prefix
    );
    if (!isTracking) {
      cleanSearchParams.append(key, value);
    }
  });

  // Normalize pathname: strip trailing slash (if not just "/")
  let pathname = parsed.pathname;
  if (pathname.length > 1 && pathname.endsWith("/")) {
    pathname = pathname.slice(0, -1);
  }

  const queryString = cleanSearchParams.toString();
  const searchPart = queryString ? `?${queryString}` : "";

  // displayUrl retains protocol
  const displayUrl = `${parsed.protocol}//${hostname}${pathname === "/" ? "" : pathname}${searchPart}`;

  // normalizedUrl is the unique database key without protocol and trailing slash
  const normalizedUrl = `${hostname}${pathname === "/" ? "" : pathname}${searchPart}`;

  return {
    normalizedUrl,
    displayUrl,
    hostname,
    protocol: parsed.protocol,
    isValid: true,
  };
}
