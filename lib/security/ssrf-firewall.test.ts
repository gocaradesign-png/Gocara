import test from "node:test";
import assert from "node:assert/strict";
import {
  isPrivateOrReservedIp,
  validateSafeUrlSyntax,
  validateSafeWebsiteDestination,
} from "./ssrf-firewall.ts";

test("isPrivateOrReservedIp accurately identifies loopback, private, and metadata IPs", () => {
  // Loopback
  assert.equal(isPrivateOrReservedIp("127.0.0.1"), true);
  assert.equal(isPrivateOrReservedIp("127.0.1.100"), true);
  assert.equal(isPrivateOrReservedIp("0.0.0.0"), true);
  assert.equal(isPrivateOrReservedIp("::1"), true);
  assert.equal(isPrivateOrReservedIp("::ffff:127.0.0.1"), true);

  // Private RFC 1918
  assert.equal(isPrivateOrReservedIp("10.0.0.1"), true);
  assert.equal(isPrivateOrReservedIp("10.255.255.254"), true);
  assert.equal(isPrivateOrReservedIp("172.16.0.1"), true);
  assert.equal(isPrivateOrReservedIp("172.24.10.5"), true);
  assert.equal(isPrivateOrReservedIp("172.31.255.255"), true);
  assert.equal(isPrivateOrReservedIp("192.168.1.1"), true);
  assert.equal(isPrivateOrReservedIp("192.168.100.254"), true);

  // Cloud metadata & link-local
  assert.equal(isPrivateOrReservedIp("169.254.169.254"), true);
  assert.equal(isPrivateOrReservedIp("169.254.1.1"), true);
  assert.equal(isPrivateOrReservedIp("fe80::1"), true);

  // Multicast & broadcast
  assert.equal(isPrivateOrReservedIp("224.0.0.1"), true);
  assert.equal(isPrivateOrReservedIp("255.255.255.255"), true);

  // Public IPs
  assert.equal(isPrivateOrReservedIp("8.8.8.8"), false);
  assert.equal(isPrivateOrReservedIp("1.1.1.1"), false);
  assert.equal(isPrivateOrReservedIp("93.184.216.34"), false); // example.com
  assert.equal(isPrivateOrReservedIp("172.15.255.255"), false); // Just outside 172.16.0.0/12
  assert.equal(isPrivateOrReservedIp("172.32.0.1"), false); // Just outside 172.16.0.0/12
});

test("validateSafeUrlSyntax blocks non-HTTP/HTTPS protocols", () => {
  const disallowedProtocols = [
    "file:///etc/passwd",
    "ftp://ftp.example.com/file",
    "gopher://gopher.example.com",
    "data:text/html,<h1>Hello</h1>",
    "javascript:alert(1)",
    "ws://example.com/socket",
    "wss://example.com/socket",
  ];

  for (const url of disallowedProtocols) {
    const result = validateSafeUrlSyntax(url);
    assert.equal(result.ok, false);
    assert.equal(result.errorCode, "UNSUPPORTED_PROTOCOL");
  }
});

test("validateSafeUrlSyntax blocks credentials in URLs", () => {
  const result = validateSafeUrlSyntax("https://admin:supersecret@example.com");
  assert.equal(result.ok, false);
  assert.equal(result.errorCode, "CREDENTIALS_DISALLOWED");
});

test("validateSafeUrlSyntax blocks localhost and internal domain names", () => {
  const blockedHosts = [
    "http://localhost",
    "http://localhost:8080",
    "http://sub.localhost",
    "http://myapp.local",
    "http://service.internal",
    "http://metadata.google.internal",
  ];

  for (const host of blockedHosts) {
    const result = validateSafeUrlSyntax(host);
    assert.equal(result.ok, false);
    assert.equal(result.errorCode, "LOCALHOST_BLOCKED");
  }
});

test("validateSafeUrlSyntax blocks direct private/reserved IP addresses", () => {
  const blockedIps = [
    "http://127.0.0.1",
    "http://127.0.0.1:80",
    "http://10.0.1.5",
    "http://172.16.0.2",
    "http://192.168.0.1",
    "http://169.254.169.254/latest/meta-data/",
    "http://0.0.0.0",
  ];

  for (const ipUrl of blockedIps) {
    const result = validateSafeUrlSyntax(ipUrl);
    assert.equal(result.ok, false);
    assert.equal(result.errorCode, "PRIVATE_IP_BLOCKED");
  }
});

test("validateSafeUrlSyntax blocks restricted/internal service ports", () => {
  const restrictedPorts = [
    "http://example.com:22", // SSH
    "http://example.com:25", // SMTP
    "http://example.com:3306", // MySQL
    "http://example.com:5432", // PostgreSQL
    "http://example.com:6379", // Redis
    "http://example.com:2375", // Docker
  ];

  for (const url of restrictedPorts) {
    const result = validateSafeUrlSyntax(url);
    assert.equal(result.ok, false);
    assert.equal(result.errorCode, "RESTRICTED_PORT");
  }
});

test("validateSafeUrlSyntax accepts valid public HTTP/HTTPS URLs", () => {
  const validUrls = [
    "https://example.com",
    "http://example.org",
    "https://sub.domain.co.uk/path/to/page?q=test#hash",
    "https://example.com:443",
    "http://example.com:8080",
  ];

  for (const url of validUrls) {
    const result = validateSafeUrlSyntax(url);
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.ok(result.url);
      assert.ok(result.hostname);
    }
  }
});

test("validateSafeWebsiteDestination resolves destination and rejects resolution to loopback", async () => {
  // localhost always resolves to loopback
  const result = await validateSafeWebsiteDestination("http://localhost");
  assert.equal(result.ok, false);
});
