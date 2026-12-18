import type { UserSession } from "./types.ts";

const DEFAULT_SECRET = "gocara-stateless-session-hmac-sha256-key-default-in-dev-32b";
const PBKDF2_ITERATIONS = 100_000;
const SALT_BYTE_LENGTH = 16;
const KEY_BYTE_LENGTH = 32;

function getCrypto(): Crypto {
  if (typeof globalThis.crypto !== "undefined") {
    return globalThis.crypto;
  }
  throw new Error("Web Crypto API is not available in the current environment.");
}

export function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

export function base64UrlDecode(base64Url: string): Uint8Array {
  let base64 = base64Url.replaceAll("-", "+").replaceAll("_", "/");
  while (base64.length % 4 !== 0) {
    base64 += "=";
  }
  const binary = atob(base64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function bytesToHex(bytes: Uint8Array): string {
  let hex = "";
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i]!.toString(16).padStart(2, "0");
  }
  return hex;
}

function hexToBytes(hex: string): Uint8Array {
  if (hex.length % 2 !== 0) {
    throw new Error("Invalid hex string length");
  }
  const buffer = new ArrayBuffer(hex.length / 2);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = Number.parseInt(hex.slice(i, i + 2), 16);
  }
  return bytes;
}

export function getSessionSecret(): string {
  return (
    process.env.AUTH_SECRET?.trim() ||
    process.env.SESSION_SECRET?.trim() ||
    DEFAULT_SECRET
  );
}

export function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) return false;
  let diff = 0;
  for (let i = 0; i < a.byteLength; i++) {
    diff |= a[i]! ^ b[i]!;
  }
  return diff === 0;
}

/**
 * Hash a password using PBKDF2 with SHA-256 and a random salt.
 * Output format: pbkdf2$sha256$<iterations>$<saltHex>$<hashHex>
 */
export async function hashPassword(password: string): Promise<string> {
  const crypto = getCrypto();
  const encoder = new TextEncoder();
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTE_LENGTH));

  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    { name: "PBKDF2" },
    false,
    ["deriveBits"],
  );

  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: "SHA-256",
    },
    keyMaterial,
    KEY_BYTE_LENGTH * 8,
  );

  const hashBytes = new Uint8Array(derivedBits);
  const saltHex = bytesToHex(salt);
  const hashHex = bytesToHex(hashBytes);

  return `pbkdf2$sha256$${PBKDF2_ITERATIONS}$${saltHex}$${hashHex}`;
}

/**
 * Verify a password against a stored PBKDF2 hash string.
 */
export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  try {
    const parts = storedHash.split("$");
    if (parts.length !== 5) return false;
    const [scheme, algorithm, iterationsStr, saltHex, expectedHashHex] = parts;
    if (scheme !== "pbkdf2" || algorithm !== "sha256" || !iterationsStr || !saltHex || !expectedHashHex) {
      return false;
    }

    const iterations = Number.parseInt(iterationsStr, 10);
    if (!Number.isFinite(iterations) || iterations <= 0) return false;

    const salt = hexToBytes(saltHex);
    const expectedHash = hexToBytes(expectedHashHex);

    const crypto = getCrypto();
    const encoder = new TextEncoder();
    const keyMaterial = await crypto.subtle.importKey(
      "raw",
      encoder.encode(password),
      { name: "PBKDF2" },
      false,
      ["deriveBits"],
    );

    const derivedBits = await crypto.subtle.deriveBits(
      {
        name: "PBKDF2",
        salt: salt as unknown as BufferSource,
        iterations,
        hash: "SHA-256",
      },
      keyMaterial,
      expectedHash.byteLength * 8,
    );

    const derivedBytes = new Uint8Array(derivedBits);
    return constantTimeEqual(derivedBytes, expectedHash);
  } catch {
    return false;
  }
}

async function getHmacKey(secret: string): Promise<CryptoKey> {
  const crypto = getCrypto();
  const encoder = new TextEncoder();
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

/**
 * Sign an arbitrary JSON-serializable payload with HMAC-SHA256 (<header>.<payload>.<sig>).
 */
export async function signHmacPayload(
  payload: Record<string, unknown>,
  secret: string = getSessionSecret(),
): Promise<string> {
  const crypto = getCrypto();
  const encoder = new TextEncoder();

  const header = { alg: "HS256", typ: "JWT" };
  const headerB64 = base64UrlEncode(encoder.encode(JSON.stringify(header)));
  const payloadB64 = base64UrlEncode(encoder.encode(JSON.stringify(payload)));
  const signingInput = `${headerB64}.${payloadB64}`;

  const key = await getHmacKey(secret);
  const signatureBytes = await crypto.subtle.sign("HMAC", key, encoder.encode(signingInput));
  const signatureB64 = base64UrlEncode(new Uint8Array(signatureBytes));

  return `${signingInput}.${signatureB64}`;
}

/**
 * Verify an HMAC-SHA256 signed payload and return its parsed object if valid and unexpired.
 */
export async function verifyHmacPayload(
  token: string,
  secret: string = getSessionSecret(),
): Promise<Record<string, unknown> | null> {
  if (!token || typeof token !== "string") return null;

  const parts = token.split(".");
  if (parts.length !== 3) return null;

  const [headerB64, payloadB64, signatureB64] = parts;
  if (!headerB64 || !payloadB64 || !signatureB64) return null;

  try {
    const crypto = getCrypto();
    const encoder = new TextEncoder();
    const decoder = new TextDecoder();

    const signingInput = `${headerB64}.${payloadB64}`;
    const signatureBytes = base64UrlDecode(signatureB64);
    const key = await getHmacKey(secret);

    const isValid = await crypto.subtle.verify(
      "HMAC",
      key,
      signatureBytes as unknown as BufferSource,
      encoder.encode(signingInput),
    );

    if (!isValid) return null;

    const payloadJson = decoder.decode(base64UrlDecode(payloadB64));
    const payload = JSON.parse(payloadJson) as unknown;

    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
    const record = payload as Record<string, unknown>;
    if (typeof record.exp !== "number" || record.exp < Date.now()) {
      return null; // Expired
    }

    return record;
  } catch {
    return null;
  }
}

/**
 * Create a cryptographically signed, stateless session token using HMAC-SHA256.
 * Format: <header>.<payload>.<signature> (base64url encoded)
 */
export async function createSessionToken(
  session: UserSession,
  secret: string = getSessionSecret(),
): Promise<string> {
  return signHmacPayload(
    {
      sub: session.user.id,
      user: session.user,
      sessionId: session.sessionId,
      iat: session.issuedAt,
      exp: session.expiresAt,
      ...(session.authMethod ? { authMethod: session.authMethod } : {}),
      ...(session.provider ? { provider: session.provider } : {}),
      ...(session.googleSub ? { googleSub: session.googleSub } : {}),
    },
    secret,
  );
}

/**
 * Verify a stateless session token, validate signature and expiration, and return the UserSession.
 * Returns null if the token is invalid, tampered, or expired.
 */
export async function verifySessionToken(
  token: string,
  secret: string = getSessionSecret(),
): Promise<UserSession | null> {
  const payload = await verifyHmacPayload(token, secret);
  if (!payload) return null;

  const user = payload.user as UserSession["user"] | undefined;
  const sessionId = payload.sessionId;
  if (!user || typeof user !== "object" || !user.id || typeof sessionId !== "string") {
    return null;
  }

  const authMethod =
    payload.authMethod === "google" || payload.authMethod === "password"
      ? payload.authMethod
      : undefined;
  const provider =
    payload.provider === "google" || payload.provider === "password"
      ? payload.provider
      : undefined;
  const googleSub =
    typeof payload.googleSub === "string" && payload.googleSub.trim()
      ? payload.googleSub.trim()
      : undefined;

  return {
    user,
    sessionId,
    issuedAt: typeof payload.iat === "number" ? payload.iat : Date.now(),
    expiresAt: payload.exp as number,
    ...(authMethod ? { authMethod } : {}),
    ...(provider ? { provider } : {}),
    ...(googleSub ? { googleSub } : {}),
  };
}

async function getAesGcmKey(secret: string): Promise<CryptoKey> {
  const crypto = getCrypto();
  const encoder = new TextEncoder();
  const keyDigest = await crypto.subtle.digest(
    "SHA-256",
    encoder.encode(`gocara-aes-gcm:${secret}`),
  );
  return crypto.subtle.importKey(
    "raw",
    keyDigest,
    { name: "AES-GCM" },
    false,
    ["encrypt", "decrypt"],
  );
}

/**
 * Encrypt a sensitive JSON payload using AES-256-GCM so tokens stored inside
 * server-readable HttpOnly cookies are confidential and integrity-protected.
 * Format: enc1.<ivB64Url>.<ciphertextB64Url>
 */
export async function encryptSensitivePayload(
  payload: Record<string, unknown>,
  secret: string = getSessionSecret(),
): Promise<string> {
  const crypto = getCrypto();
  const encoder = new TextEncoder();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await getAesGcmKey(secret);
  const plaintext = encoder.encode(JSON.stringify(payload));
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    plaintext,
  );
  return `enc1.${base64UrlEncode(iv)}.${base64UrlEncode(new Uint8Array(encrypted))}`;
}

/**
 * Decrypt and verify an AES-256-GCM envelope. Returns null if invalid, tampered, or expired.
 */
export async function decryptSensitivePayload(
  token: string,
  secret: string = getSessionSecret(),
): Promise<Record<string, unknown> | null> {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "enc1") return null;
  const [, ivB64, cipherB64] = parts;
  if (!ivB64 || !cipherB64) return null;

  try {
    const crypto = getCrypto();
    const decoder = new TextDecoder();
    const iv = base64UrlDecode(ivB64);
    const cipherBytes = base64UrlDecode(cipherB64);
    const key = await getAesGcmKey(secret);
    const decrypted = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: iv as unknown as BufferSource },
      key,
      cipherBytes as unknown as BufferSource,
    );
    const parsed = JSON.parse(decoder.decode(new Uint8Array(decrypted))) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const record = parsed as Record<string, unknown>;
    if (typeof record.exp === "number" && record.exp < Date.now()) {
      return null;
    }
    return record;
  } catch {
    return null;
  }
}
