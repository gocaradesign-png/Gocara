import { test } from "node:test";
import assert from "node:assert/strict";
import {
  hashPassword,
  verifyPassword,
  createSessionToken,
  verifySessionToken,
  base64UrlEncode,
  base64UrlDecode,
} from "./crypto.ts";
import { AuthService, getAuthService, validateEmail, validatePassword } from "./service.ts";
import { getUserStore, InMemoryUserStore } from "./store.ts";
import {
  GocaraDatabase,
  INITIAL_DATABASE_SCHEMA,
  MemoryStorageAdapter,
  seedDemoData,
} from "../db/index.ts";
import type { UserSession } from "./types.ts";

test("password hashing generates a PBKDF2 salt-hash string and verifies correctly", async () => {
  const password = "SuperSecretPassword123!";
  const hash = await hashPassword(password);

  assert.ok(hash.startsWith("pbkdf2$sha256$100000$"));
  const parts = hash.split("$");
  assert.equal(parts.length, 5);

  const isValid = await verifyPassword(password, hash);
  assert.equal(isValid, true);

  const isInvalid = await verifyPassword("WrongPassword!", hash);
  assert.equal(isInvalid, false);
});

test("salting ensures identical passwords have unique hash representations", async () => {
  const password = "ConsistentPassword123!";
  const hashA = await hashPassword(password);
  const hashB = await hashPassword(password);

  assert.notEqual(hashA, hashB);
  assert.equal(await verifyPassword(password, hashA), true);
  assert.equal(await verifyPassword(password, hashB), true);
});

test("password verification safely rejects malformed or truncated hashes", async () => {
  assert.equal(await verifyPassword("password", ""), false);
  assert.equal(await verifyPassword("password", "invalid$hash"), false);
  assert.equal(await verifyPassword("password", "pbkdf2$sha256$notanumber$abc$def"), false);
  assert.equal(await verifyPassword("password", "pbkdf2$sha512$1000$abc$def"), false);
});

test("session tokens are signed with HMAC-SHA256 and verified successfully", async () => {
  const now = Date.now();
  const session: UserSession = {
    user: {
      id: "usr-456",
      email: "designer@example.com",
      name: "Alex Designer",
      createdAt: new Date().toISOString(),
      isGuest: false,
    },
    sessionId: "sess-123",
    issuedAt: now,
    expiresAt: now + 3600_000,
  };

  const secret = "test-hmac-secret-key-32-bytes-minimum!!";
  const token = await createSessionToken(session, secret);

  assert.equal(typeof token, "string");
  const parts = token.split(".");
  assert.equal(parts.length, 3);

  const decoded = await verifySessionToken(token, secret);
  assert.ok(decoded !== null);
  assert.equal(decoded.user.id, "usr-456");
  assert.equal(decoded.user.email, "designer@example.com");
  assert.equal(decoded.user.name, "Alex Designer");
  assert.equal(decoded.sessionId, "sess-123");
});

test("session token verification rejects tampered payloads", async () => {
  const now = Date.now();
  const session: UserSession = {
    user: {
      id: "usr-normal",
      email: "normal@example.com",
      name: "Normal User",
      createdAt: new Date().toISOString(),
    },
    sessionId: "sess-normal",
    issuedAt: now,
    expiresAt: now + 3600_000,
  };

  const secret = "secure-secret-key-for-test-32bytes!";
  const token = await createSessionToken(session, secret);
  const [headerB64, payloadB64, signatureB64] = token.split(".");

  // Tamper payload to elevate or change user id
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const payloadObj = JSON.parse(decoder.decode(base64UrlDecode(payloadB64!)));
  payloadObj.user.id = "usr-admin";
  const tamperedPayloadB64 = base64UrlEncode(encoder.encode(JSON.stringify(payloadObj)));

  const tamperedToken = `${headerB64}.${tamperedPayloadB64}.${signatureB64}`;
  const result = await verifySessionToken(tamperedToken, secret);
  assert.equal(result, null);
});

test("session token verification rejects tampered signatures", async () => {
  const now = Date.now();
  const session: UserSession = {
    user: {
      id: "usr-1",
      email: "user@example.com",
      name: "User",
      createdAt: new Date().toISOString(),
    },
    sessionId: "sess-1",
    issuedAt: now,
    expiresAt: now + 3600_000,
  };

  const secret = "secure-secret-key-for-test-32bytes!";
  const token = await createSessionToken(session, secret);
  const [headerB64, payloadB64] = token.split(".");

  const fakeSignature = base64UrlEncode(new TextEncoder().encode("invalid-signature-bytes"));
  const badToken = `${headerB64}.${payloadB64}.${fakeSignature}`;

  const result = await verifySessionToken(badToken, secret);
  assert.equal(result, null);
});

test("session token verification rejects tokens signed with a different secret", async () => {
  const session: UserSession = {
    user: {
      id: "usr-1",
      email: "user@example.com",
      name: "User",
      createdAt: new Date().toISOString(),
    },
    sessionId: "sess-1",
    issuedAt: Date.now(),
    expiresAt: Date.now() + 3600_000,
  };

  const token = await createSessionToken(session, "secret-one-32-bytes-long-padding!");
  const result = await verifySessionToken(token, "secret-two-32-bytes-long-padding!");
  assert.equal(result, null);
});

test("session token verification rejects expired tokens", async () => {
  const now = Date.now();
  const session: UserSession = {
    user: {
      id: "usr-expired",
      email: "expired@example.com",
      name: "Expired User",
      createdAt: new Date().toISOString(),
    },
    sessionId: "sess-expired",
    issuedAt: now - 7200_000,
    expiresAt: now - 3600_000, // Expired 1 hour ago
  };

  const secret = "secure-secret-key-for-test-32bytes!";
  const token = await createSessionToken(session, secret);
  const result = await verifySessionToken(token, secret);
  assert.equal(result, null);
});

test("email and password validation helpers enforce security constraints", () => {
  assert.equal(validateEmail("").ok, false);
  assert.equal(validateEmail("notanemail").ok, false);
  assert.equal(validateEmail("user@").ok, false);
  assert.equal(validateEmail("valid@example.com").ok, true);

  assert.equal(validatePassword("").ok, false);
  assert.equal(validatePassword("short").ok, false);
  assert.equal(validatePassword("1234567").ok, false);
  assert.equal(validatePassword("12345678").ok, true);
});

test("AuthService handles demo login, bad credentials, and user lifecycle", async () => {
  const store = new InMemoryUserStore();
  const service = new AuthService(store);

  // 1. Pre-seeded demo user sign in
  const demoResult = await service.signIn({
    email: "demo@gocara.design",
    password: "DemoPassword123!",
  });
  assert.equal(demoResult.status, "authenticated");
  if (demoResult.status === "authenticated") {
    assert.equal(demoResult.user.email, "demo@gocara.design");
    assert.equal(demoResult.user.isGuest, false);

    const verified = await service.verifySession(demoResult.sessionToken);
    assert.ok(verified !== null);
    assert.equal(verified.user.email, "demo@gocara.design");
  }

  // 2. Bad password rejection
  const badPwResult = await service.signIn({
    email: "demo@gocara.design",
    password: "WrongPassword!",
  });
  assert.equal(badPwResult.status, "unauthenticated");

  // 3. Unknown user rejection
  const unknownResult = await service.signIn({
    email: "unknown@example.com",
    password: "AnyPassword123!",
  });
  assert.equal(unknownResult.status, "unauthenticated");

  // 4. Guest bypass rejection (mandatory authentication policy)
  const guestResult = await service.createGuestSession();
  assert.equal(guestResult.status, "unauthenticated");

  const guestSignInResult = await service.signIn({ isGuest: true });
  assert.equal(guestSignInResult.status, "unauthenticated");

  const now = Date.now();
  const forgedGuestToken = await createSessionToken({
    user: {
      id: "guest-123",
      email: "guest@guest.gocara.design",
      name: "Guest",
      createdAt: new Date().toISOString(),
      isGuest: true,
    },
    sessionId: "sess-guest",
    issuedAt: now,
    expiresAt: now + 3600_000,
  });
  const guestVerified = await service.verifySession(forgedGuestToken);
  assert.equal(guestVerified, null);

  // 5. Sign up new account
  const signUpResult = await service.signUp({
    email: "newdesigner@company.org",
    password: "NewPassword123!",
    name: "New Designer",
  });
  assert.equal(signUpResult.status, "authenticated");
  if (signUpResult.status === "authenticated") {
    assert.equal(signUpResult.user.email, "newdesigner@company.org");
    assert.equal(signUpResult.user.name, "New Designer");
    assert.equal(signUpResult.user.isGuest, false);
  }

  // 6. Duplicate sign up rejection
  const dupResult = await service.signUp({
    email: "newdesigner@company.org",
    password: "AnotherPassword123!",
    name: "Duplicate",
  });
  assert.equal(dupResult.status, "error");
  if (dupResult.status === "error") {
    assert.ok(dupResult.reason.includes("already registered"));
  }
});

test("InMemoryUserStore treats db.users as authoritative for create, update, delete, and cross-instance isolation", async () => {
  const dbA = new GocaraDatabase(new MemoryStorageAdapter(seedDemoData(INITIAL_DATABASE_SCHEMA)));
  await dbA.init();
  const storeA = new InMemoryUserStore(dbA.users);
  const authA = new AuthService(storeA);

  // 1. User created directly through db.users is immediately visible via storeA and AuthService
  const passwordHash = await hashPassword("SharedDbPass123!");
  const createdOutside = await dbA.users.create({
    id: "usr-shared-1",
    email: "shared.user@example.com",
    name: "Shared User",
    passwordHash,
    createdAt: "2026-12-18T10:00:00.000Z",
    isGuest: false,
  });

  const foundByEmail = await storeA.getUserByEmail("SHARED.USER@EXAMPLE.COM");
  assert.equal(foundByEmail?.id, createdOutside.id);
  const foundById = await storeA.getUserById(createdOutside.id);
  assert.equal(foundById?.email, "shared.user@example.com");

  const signInResult = await authA.signIn({
    email: "shared.user@example.com",
    password: "SharedDbPass123!",
  });
  assert.equal(signInResult.status, "authenticated");

  // Even after hydrating/caching, external updates via db.users and store.updateUser are reflected immediately
  await dbA.users.update(createdOutside.id, {
    name: "Updated Externally",
    email: "renamed.external@example.com",
  });
  assert.equal(await storeA.getUserByEmail("shared.user@example.com"), null);
  const afterExternalUpdate = await storeA.getUserByEmail("renamed.external@example.com");
  assert.equal(afterExternalUpdate?.name, "Updated Externally");

  const afterStoreUpdate = await storeA.updateUser(createdOutside.id, {
    name: "Updated Via Store",
  });
  assert.equal(afterStoreUpdate?.name, "Updated Via Store");
  assert.equal((await storeA.getUserById(createdOutside.id))?.name, "Updated Via Store");

  // Deleting via storeUser or db.users removes user immediately from subsequent lookups
  assert.equal(await storeA.deleteUser(createdOutside.id), true);
  assert.equal(await storeA.getUserById(createdOutside.id), null);
  assert.equal(await storeA.getUserByEmail("renamed.external@example.com"), null);

  const createdViaStore = await storeA.createUser({
    id: "usr-store-2",
    email: "store.two@example.com",
    name: "Store Two",
    passwordHash,
    createdAt: "2026-12-18T10:05:00.000Z",
    isGuest: false,
  });
  assert.equal((await storeA.getUserByEmail("store.two@example.com"))?.id, "usr-store-2");

  // Hydrated stateless user in DB-backed mode must not leak into authoritative lookups when deleted from DB
  storeA.hydrateVerifiedUser({
    id: createdViaStore.id,
    email: createdViaStore.email,
    name: createdViaStore.name,
    createdAt: createdViaStore.createdAt,
    isGuest: false,
  });
  await dbA.users.delete(createdViaStore.id);
  assert.equal(await storeA.getUserByEmail("store.two@example.com"), null);
  assert.equal(await storeA.getUserById("usr-store-2"), null);

  // Separate database/store instance does not see stale users from dbA/storeA
  const dbB = new GocaraDatabase(new MemoryStorageAdapter(seedDemoData(INITIAL_DATABASE_SCHEMA)));
  await dbB.init();
  const storeB = new InMemoryUserStore(dbB.users);
  assert.equal(await storeB.getUserByEmail("shared.user@example.com"), null);

  // Global getUserStore / getAuthService recreate cached instance when database instance changes
  const prevDb = globalThis.__gocaraDatabase;
  const prevStore = globalThis.__gocaraUserStore;
  try {
    globalThis.__gocaraDatabase = dbA;
    globalThis.__gocaraUserStore = undefined;
    const globalStoreA = getUserStore();
    const globalAuthA = getAuthService();
    assert.equal(globalStoreA.usesRepository(dbA.users), true);
    assert.equal(globalAuthA.usesStore(globalStoreA), true);

    await dbA.users.create({
      id: "usr-only-in-a",
      email: "only.in.a@example.com",
      name: "Only In A",
      passwordHash,
      createdAt: "2026-12-18T10:10:00.000Z",
      isGuest: false,
    });
    assert.ok((await globalStoreA.getUserByEmail("only.in.a@example.com")) !== null);

    globalThis.__gocaraDatabase = dbB;
    const globalStoreB = getUserStore();
    const globalAuthB = getAuthService();
    assert.notEqual(globalStoreB, globalStoreA);
    assert.notEqual(globalAuthB, globalAuthA);
    assert.equal(globalStoreB.usesRepository(dbB.users), true);
    assert.equal(await globalStoreB.getUserByEmail("only.in.a@example.com"), null);
  } finally {
    globalThis.__gocaraDatabase = prevDb;
    globalThis.__gocaraUserStore = prevStore;
  }
});
