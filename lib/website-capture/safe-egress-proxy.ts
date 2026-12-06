import "server-only";

import { BlockList, isIP } from "node:net";
import { createServer, request as httpRequest, type IncomingMessage, type Server } from "node:http";
import { connect as tcpConnect, type Socket } from "node:net";
import { lookup } from "node:dns/promises";
import { pipeline } from "node:stream";

const UPSTREAM_TIMEOUT_MS = 10_000;

const blockedAddresses = new BlockList();
const globalUnicastAddresses = new BlockList();
const nat64Addresses = new BlockList();
globalUnicastAddresses.addSubnet("2000::", 3, "ipv6");
nat64Addresses.addSubnet("64:ff9b::", 96, "ipv6");
for (const subnet of [
  "0.0.0.0/8",
  "10.0.0.0/8",
  "100.64.0.0/10",
  "127.0.0.0/8",
  "169.254.0.0/16",
  "172.16.0.0/12",
  "192.0.0.0/24",
  "192.0.2.0/24",
  "192.88.99.0/24",
  "192.168.0.0/16",
  "198.18.0.0/15",
  "198.51.100.0/24",
  "203.0.113.0/24",
  "224.0.0.0/4",
  "240.0.0.0/4",
]) {
  blockedAddresses.addSubnet(subnet.split("/")[0], Number(subnet.split("/")[1]), "ipv4");
}

for (const subnet of [
  ["::", 128],
  ["::1", 128],
  ["64:ff9b::", 96],
  ["64:ff9b:1::", 48],
  ["100::", 64],
  ["2001::", 23],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
] as const) {
  blockedAddresses.addSubnet(subnet[0], subnet[1], "ipv6");
}

export class UnsafeWebsiteDestinationError extends Error {
  constructor() {
    super("Website destination is not permitted.");
    this.name = "UnsafeWebsiteDestinationError";
  }
}

function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !blockedAddresses.check(address, "ipv4");
  if (family === 6) {
    if (nat64Addresses.check(address, "ipv6")) {
      const embeddedIpv4 = extractNat64Ipv4(address);
      return embeddedIpv4 !== null && isPublicAddress(embeddedIpv4);
    }
    return globalUnicastAddresses.check(address, "ipv6") && !blockedAddresses.check(address, "ipv6");
  }
  return false;
}

function extractNat64Ipv4(address: string): string | null {
  const halves = address.toLowerCase().split("::");
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(":") : [];
  const right = halves[1] ? halves[1].split(":") : [];
  const missingGroups = 8 - left.length - right.length;
  if (missingGroups < 0 || (halves.length === 1 && missingGroups !== 0)) return null;
  const groups = [...left, ...Array(missingGroups).fill("0"), ...right];
  const first = Number.parseInt(groups[6], 16);
  const second = Number.parseInt(groups[7], 16);
  if (!Number.isFinite(first) || !Number.isFinite(second)) return null;
  return [
    first >> 8,
    first & 255,
    second >> 8,
    second & 255,
  ].join(".");
}

function normalizedHostname(url: URL): string {
  return url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
}

function hostHeader(url: URL): string {
  const hostname = normalizedHostname(url);
  const formattedHostname = isIP(hostname) === 6 ? `[${hostname}]` : hostname;
  return url.port ? `${formattedHostname}:${url.port}` : formattedHostname;
}

export async function resolvePublicWebsiteUrl(value: string): Promise<{ url: URL; address: string }> {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new UnsafeWebsiteDestinationError();
  }
  if ((url.protocol !== "http:" && url.protocol !== "https:") ||
    !url.hostname || url.username || url.password ||
    (url.port && (url.protocol === "http:" ? url.port !== "80" : url.port !== "443"))) {
    throw new UnsafeWebsiteDestinationError();
  }

  const hostname = normalizedHostname(url);
  let addresses: { address: string; family: number }[];
  try {
    const family = isIP(hostname);
    addresses = family
      ? [{ address: hostname, family }]
      : await lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw new UnsafeWebsiteDestinationError();
  }
  if (!addresses.length || addresses.some(({ address }) => !isPublicAddress(address))) {
    throw new UnsafeWebsiteDestinationError();
  }
  return { url, address: addresses.find(({ family }) => family === 4)?.address ?? addresses[0].address };
}

function failProxyResponse(response: import("node:http").ServerResponse) {
  response.writeHead(502, { "Connection": "close", "Content-Length": "0" });
  response.end();
}

function cleanHeaders(headers: IncomingMessage["headers"], url: URL) {
  const outgoing = { ...headers };
  delete outgoing["proxy-authorization"];
  delete outgoing["proxy-connection"];
  outgoing.host = hostHeader(url);
  return outgoing;
}

function parseProxyTarget(request: IncomingMessage): Promise<{ url: URL; address: string }> {
  if (!request.url) throw new UnsafeWebsiteDestinationError();
  return resolvePublicWebsiteUrl(request.url);
}

export async function createSafeEgressProxy(): Promise<{ server: Server; url: string }> {
  const server = createServer((incoming, response) => {
    void (async () => {
      try {
        const destination = await parseProxyTarget(incoming);
        const { url, address } = destination;
        const port = url.port || (url.protocol === "https:" ? "443" : "80");
        if (url.protocol !== "http:") throw new UnsafeWebsiteDestinationError();
        const upstream = httpRequest({
          host: address,
          port,
          method: incoming.method,
          path: `${url.pathname}${url.search}`,
          headers: cleanHeaders(incoming.headers, url),
          agent: false,
        }, (upstreamResponse) => {
          response.writeHead(upstreamResponse.statusCode ?? 502, upstreamResponse.headers);
          pipeline(upstreamResponse, response, () => undefined);
        });
        upstream.setTimeout(UPSTREAM_TIMEOUT_MS, () => upstream.destroy());
        upstream.on("error", () => failProxyResponse(response));
        incoming.on("error", () => upstream.destroy());
        incoming.pipe(upstream);
      } catch {
        failProxyResponse(response);
      }
    })();
  });

  server.on("connect", (request, clientSocket, head) => {
    void (async () => {
      let upstream: Socket | undefined;
      try {
        if (!request.url || request.url.includes("@")) throw new UnsafeWebsiteDestinationError();
        const destination = await resolvePublicWebsiteUrl(`https://${request.url}`);
        const port = Number(destination.url.port || "443");
        upstream = tcpConnect({ host: destination.address, port });
        const connectTimeout = setTimeout(() => upstream?.destroy(), UPSTREAM_TIMEOUT_MS);
        upstream.once("error", () => {
          clearTimeout(connectTimeout);
          clientSocket.destroy();
        });
        upstream.once("connect", () => {
          clearTimeout(connectTimeout);
          clientSocket.write("HTTP/1.1 200 Connection Established\r\n\r\n");
          if (head.length) upstream?.write(head);
          pipeline(clientSocket, upstream!, () => undefined);
          pipeline(upstream!, clientSocket, () => undefined);
        });
        clientSocket.once("close", () => {
          clearTimeout(connectTimeout);
          upstream?.destroy();
        });
      } catch {
        clientSocket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
        upstream?.destroy();
      }
    })();
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.removeListener("error", reject);
      resolve();
    });
  });
  const address = server.address();
  if (!address || typeof address === "string") {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    throw new Error("Unable to create the capture network proxy.");
  }
  return { server, url: `http://127.0.0.1:${address.port}` };
}
