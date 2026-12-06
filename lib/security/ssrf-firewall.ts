import { isIP, BlockList } from "node:net";
import { lookup } from "node:dns/promises";

export type SsrfErrorCode =
  | "INVALID_URL"
  | "UNSUPPORTED_PROTOCOL"
  | "CREDENTIALS_DISALLOWED"
  | "EMPTY_HOSTNAME"
  | "LOCALHOST_BLOCKED"
  | "PRIVATE_IP_BLOCKED"
  | "DNS_RESOLUTION_FAILED"
  | "RESTRICTED_PORT";

export type SafeUrlValidationResult =
  | { ok: true; url: URL; normalizedUrl: string; hostname: string; port: number }
  | { ok: false; reason: string; errorCode: SsrfErrorCode };

const blockedAddresses = new BlockList();
const nat64Addresses = new BlockList();
const globalUnicastAddresses = new BlockList();

globalUnicastAddresses.addSubnet("2000::", 3, "ipv6");
nat64Addresses.addSubnet("64:ff9b::", 96, "ipv6");

// Private, reserved, loopback, link-local, multicast, and broadcast IPv4 ranges
const BLOCKED_IPV4_SUBNETS = [
  "0.0.0.0/8", // Current network
  "10.0.0.0/8", // RFC 1918 private
  "100.64.0.0/10", // RFC 6598 carrier-grade NAT
  "127.0.0.0/8", // Loopback
  "169.254.0.0/16", // Link-local / AWS / cloud metadata (169.254.169.254)
  "172.16.0.0/12", // RFC 1918 private
  "192.0.0.0/24", // IETF protocol assignments
  "192.0.2.0/24", // TEST-NET-1
  "192.88.99.0/24", // 6to4 relay
  "192.168.0.0/16", // RFC 1918 private
  "198.18.0.0/15", // Benchmarking
  "198.51.100.0/24", // TEST-NET-2
  "203.0.113.0/24", // TEST-NET-3
  "224.0.0.0/4", // Multicast
  "240.0.0.0/4", // Reserved
  "255.255.255.255/32", // Limited broadcast
];

for (const subnet of BLOCKED_IPV4_SUBNETS) {
  const [addr, prefix] = subnet.split("/");
  blockedAddresses.addSubnet(addr!, Number(prefix), "ipv4");
}

// Blocked IPv6 subnets
const BLOCKED_IPV6_SUBNETS: readonly [string, number][] = [
  ["::", 128], // Unspecified
  ["::1", 128], // Loopback
  ["64:ff9b::", 96], // IPv4/IPv6 translation
  ["64:ff9b:1::", 48], // Local-use translation
  ["100::", 64], // Discard-only
  ["2001::", 23], // IETF protocol assignments
  ["2001:db8::", 32], // Documentation
  ["2002::", 16], // 6to4
  ["fc00::", 7], // Unique local (private)
  ["fe80::", 10], // Link-local
  ["ff00::", 8], // Multicast
];

for (const [addr, prefix] of BLOCKED_IPV6_SUBNETS) {
  blockedAddresses.addSubnet(addr, prefix, "ipv6");
}

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "local",
  "broadcasthost",
  "metadata.google.internal",
  "instance-data",
]);

/**
 * Checks if an IP address (IPv4 or IPv6) belongs to a private, loopback, link-local,
 * or reserved range.
 */
export function isPrivateOrReservedIp(ip: string): boolean {
  const trimmed = ip.trim();
  const family = isIP(trimmed);
  if (family === 4) {
    return blockedAddresses.check(trimmed, "ipv4");
  }
  if (family === 6) {
    // Check for IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1)
    if (trimmed.toLowerCase().startsWith("::ffff:")) {
      const embeddedIpv4 = trimmed.slice(7);
      if (isIP(embeddedIpv4) === 4) {
        return blockedAddresses.check(embeddedIpv4, "ipv4");
      }
    }
    return blockedAddresses.check(trimmed, "ipv6") || !globalUnicastAddresses.check(trimmed, "ipv6");
  }
  return true; // Non-IP strings are not valid public IPs
}

/**
 * Validates whether a URL target is safe against SSRF attacks synchronously
 * (syntax, protocol, hostname patterns, ports, and direct IP literals).
 */
export function validateSafeUrlSyntax(inputUrl: string): SafeUrlValidationResult {
  if (!inputUrl || typeof inputUrl !== "string") {
    return { ok: false, reason: "A valid URL string is required.", errorCode: "INVALID_URL" };
  }

  const trimmed = inputUrl.trim();
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return { ok: false, reason: "The specified URL is malformed.", errorCode: "INVALID_URL" };
  }

  // 1. Disallow non-HTTP/HTTPS protocols
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return {
      ok: false,
      reason: `Protocol '${url.protocol}' is disallowed. Only http: and https: are permitted.`,
      errorCode: "UNSUPPORTED_PROTOCOL",
    };
  }

  // 2. Disallow credentials
  if (url.username || url.password) {
    return {
      ok: false,
      reason: "User credentials in URLs are not permitted for security reasons.",
      errorCode: "CREDENTIALS_DISALLOWED",
    };
  }

  // 3. Validate hostname
  const hostname = url.hostname.replace(/^\[|\]$/g, "").toLowerCase().trim();
  if (!hostname) {
    return { ok: false, reason: "URL hostname cannot be empty.", errorCode: "EMPTY_HOSTNAME" };
  }

  // 4. Block localhost & internal domains
  if (
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal")
  ) {
    return {
      ok: false,
      reason: "Access to localhost and internal domain names is blocked.",
      errorCode: "LOCALHOST_BLOCKED",
    };
  }

  // 5. Block direct IP literals in private/reserved ranges
  const ipFamily = isIP(hostname);
  if (ipFamily !== 0 && isPrivateOrReservedIp(hostname)) {
    return {
      ok: false,
      reason: `Direct access to private or reserved IP address '${hostname}' is prohibited.`,
      errorCode: "PRIVATE_IP_BLOCKED",
    };
  }

  // 6. Validate ports (restrict to standard web ports 80, 443, or safe alt-web ports 8080, 8443)
  const port = url.port ? Number(url.port) : (url.protocol === "https:" ? 443 : 80);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    return { ok: false, reason: "Invalid port number.", errorCode: "RESTRICTED_PORT" };
  }

  const allowedPorts = new Set([80, 443, 8080, 8443]);
  if (!allowedPorts.has(port)) {
    return {
      ok: false,
      reason: `Port ${port} is restricted. Only standard web ports (80, 443, 8080, 8443) are allowed.`,
      errorCode: "RESTRICTED_PORT",
    };
  }

  return {
    ok: true,
    url,
    normalizedUrl: url.toString(),
    hostname,
    port,
  };
}

/**
 * Validates a target URL against SSRF attacks with asynchronous DNS resolution
 * to ensure hostname does not resolve to a private or internal IP address.
 */
export async function validateSafeWebsiteDestination(inputUrl: string): Promise<SafeUrlValidationResult> {
  const syntaxCheck = validateSafeUrlSyntax(inputUrl);
  if (!syntaxCheck.ok) {
    return syntaxCheck;
  }

  const { hostname } = syntaxCheck;
  const ipFamily = isIP(hostname);

  // If already an IP address, syntax check already verified it's public
  if (ipFamily !== 0) {
    return syntaxCheck;
  }

  // Resolve hostname via DNS to prevent DNS rebinding / internal resolution
  try {
    const addresses = await lookup(hostname, { all: true, verbatim: true });
    if (!addresses || addresses.length === 0) {
      return {
        ok: false,
        reason: `Could not resolve IP address for hostname '${hostname}'.`,
        errorCode: "DNS_RESOLUTION_FAILED",
      };
    }

    for (const { address } of addresses) {
      if (isPrivateOrReservedIp(address)) {
        return {
          ok: false,
          reason: `Hostname '${hostname}' resolved to private IP address '${address}', which is prohibited.`,
          errorCode: "PRIVATE_IP_BLOCKED",
        };
      }
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : "DNS resolution failed";
    return {
      ok: false,
      reason: `DNS lookup failed for '${hostname}': ${message}`,
      errorCode: "DNS_RESOLUTION_FAILED",
    };
  }

  return syntaxCheck;
}
