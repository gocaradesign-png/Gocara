import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { deflateSync } from "node:zlib";
import { GocaraDatabase } from "../db/database.ts";
import { MemoryStorageAdapter } from "../db/adapters/memory-adapter.ts";
import { INITIAL_DATABASE_SCHEMA } from "../db/schema.ts";
import { DeterministicMockAuditProvider } from "../ai/mock-audit-provider.ts";
import type { AuditResponse } from "../ai/provider.ts";
import {
  buildFigmaPluginCorsHeaders,
  createFigmaPluginToken,
  verifyFigmaPluginToken,
} from "./plugin-token.ts";
import {
  executeFigmaPluginImport,
  FigmaPluginImportError,
  MAX_PLUGIN_NODE_TREE_COUNT,
  validateAndNormalizeFigmaPluginPayload,
} from "./plugin-import.ts";
import {
  issuePluginBrowserHandoff,
  PluginHandoffError,
  redeemPluginBrowserHandoff,
  resolveCanonicalPluginHandoffOrigin,
  resolveCanonicalPluginUser,
  signPluginHandoffToken,
} from "./plugin-handoff.ts";
import { PostgresStorageAdapter, type PostgresQueryExecutor, type PostgresQueryTransaction } from "../db/postgres-storage.ts";
import { ProjectService } from "../projects/service.ts";
import { isProjectAccessibleToUser } from "../projects/workspace-cookie.ts";
import { resolveProjectAccess } from "../collaboration/permissions.ts";
import { AuthService } from "../auth/service.ts";
import { InMemoryUserStore } from "../auth/store.ts";
import { verifySessionToken } from "../auth/crypto.ts";
import { isAdminSession } from "../auth/admin.ts";

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i]!;
    for (let k = 0; k < 8; k += 1) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i += 1) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  const crcInput = out.subarray(4, 8 + data.length);
  view.setUint32(8 + data.length, crc32(crcInput), false);
  return out;
}

function createSolidPngBytes(width: number, height: number): Uint8Array {
  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, width, false);
  ihdrView.setUint32(4, height, false);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = 1 + width * 4;
  const raw = new Uint8Array(stride * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * stride;
    raw[rowStart] = 0;
    for (let x = 0; x < width; x += 1) {
      const px = rowStart + 1 + x * 4;
      raw[px] = 255;
      raw[px + 1] = 255;
      raw[px + 2] = 255;
      raw[px + 3] = 255;
    }
  }

  const compressed = deflateSync(raw);
  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdrChunk = makePngChunk("IHDR", ihdr);
  const idatChunk = makePngChunk("IDAT", new Uint8Array(compressed));
  const iendChunk = makePngChunk("IEND", new Uint8Array(0));

  const out = new Uint8Array(sig.length + ihdrChunk.length + idatChunk.length + iendChunk.length);
  let offset = 0;
  for (const part of [sig, ihdrChunk, idatChunk, iendChunk]) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

const VALID_TEST_PNG_BASE64 = Buffer.from(createSolidPngBytes(16, 16)).toString("base64");

function createSampleValidPluginPayload() {
  return {
    source: "figma-plugin" as const,
    frameName: "Checkout Summary",
    fileName: "MoneyGo Mobile",
    fileKey: "file-key-123",
    pageName: "Payments",
    nodeId: "10:42",
    width: 390,
    height: 844,
    backgroundColor: "#FFFFFF",
    imageBase64: VALID_TEST_PNG_BASE64,
    nodeTree: [
      {
        nodeId: "10:42",
        nodeName: "Checkout Summary",
        nodeType: "FRAME",
        fills: ["#FFFFFF"],
        strokes: [],
        x: 0,
        y: 0,
        width: 390,
        height: 844,
        depth: 0,
      },
      {
        nodeId: "10:43",
        nodeName: "Heading",
        nodeType: "TEXT",
        characters: "Complete your order",
        fills: ["#111622"],
        strokes: [],
        fontSize: 22,
        fontWeight: 700,
        lineHeight: 28,
        textAlignHorizontal: "LEFT" as const,
        x: 24,
        y: 36,
        width: 300,
        height: 28,
        parentId: "10:42",
        depth: 1,
      },
      {
        nodeId: "10:44",
        nodeName: "Pay Now Button",
        nodeType: "FRAME",
        fills: ["#E5E7EB"],
        strokes: [],
        cornerRadius: 8,
        layoutMode: "HORIZONTAL",
        x: 24,
        y: 720,
        width: 342,
        height: 32,
        parentId: "10:42",
        depth: 1,
      },
      {
        nodeId: "10:45",
        nodeName: "Pay Label",
        nodeType: "TEXT",
        characters: "Pay $48",
        fills: ["#9CA3AF"],
        strokes: [],
        fontSize: 13,
        fontWeight: 600,
        textAlignHorizontal: "CENTER" as const,
        x: 150,
        y: 728,
        width: 90,
        height: 16,
        parentId: "10:44",
        depth: 2,
      },
    ],
  };
}

function passthroughValidateAuditResponse(
  response: AuditResponse,
  options: { projectId: string; inputIds: string[] },
): AuditResponse {
  return {
    ...response,
    audit: {
      ...response.audit,
      projectId: options.projectId,
      inputIds: options.inputIds,
    },
  };
}

test("Figma plugin HMAC token signs, verifies, and rejects tampered or expired tokens", async () => {
  const issued = await createFigmaPluginToken({
    id: "user-plugin-1",
    email: "designer@gocara.design",
    name: "Designer",
  });
  const verified = await verifyFigmaPluginToken(issued.token);
  assert.ok(verified);
  assert.equal(verified.userId, "user-plugin-1");
  assert.equal(verified.email, "designer@gocara.design");

  const tampered = `${issued.token.slice(0, -4)}xxxx`;
  assert.equal(await verifyFigmaPluginToken(tampered), null);

  const expired = await createFigmaPluginToken(
    { id: "user-plugin-1", email: "designer@gocara.design", name: "Designer" },
    { ttlMs: -1000 },
  );
  assert.equal(await verifyFigmaPluginToken(expired.token), null);

  // Environment and target project binding + cross-environment rejection
  const prodToken = await createFigmaPluginToken(
    { id: "user-plugin-1", email: "designer@gocara.design", name: "Designer" },
    { targetOrigin: "https://gocaradesign.in", projectId: "moneygo-prod-1" },
  );
  const localToken = await createFigmaPluginToken(
    { id: "user-plugin-1", email: "designer@gocara.design", name: "Designer" },
    { targetOrigin: "http://localhost:3000", projectId: "moneygo-local-1" },
  );

  const verifiedProd = await verifyFigmaPluginToken(prodToken.token, {
    expectedOrigin: "https://www.gocaradesign.in",
  });
  assert.equal(verifiedProd?.targetOrigin, "https://www.gocaradesign.in");
  assert.equal(verifiedProd?.projectId, "moneygo-prod-1");
  assert.equal(
    await verifyFigmaPluginToken(prodToken.token, { expectedOrigin: "http://localhost:3000" }),
    null,
  );
  assert.equal(
    await verifyFigmaPluginToken(localToken.token, { expectedOrigin: "https://www.gocaradesign.in" }),
    null,
  );
  const verifiedLocal = await verifyFigmaPluginToken(localToken.token, {
    expectedOrigin: "http://localhost:3000",
  });
  assert.equal(verifiedLocal?.targetOrigin, "http://localhost:3000");
  assert.equal(verifiedLocal?.projectId, "moneygo-local-1");
});

test("buildFigmaPluginCorsHeaders permits Figma Desktop null origin and Gocara origins without wildcard", () => {
  const nullOriginReq = new Request("https://www.gocaradesign.in/api/figma-plugin/import", {
    method: "OPTIONS",
    headers: { Origin: "null" },
  });
  const nullCors = buildFigmaPluginCorsHeaders(nullOriginReq);
  assert.equal(nullCors["Access-Control-Allow-Origin"], "null");
  assert.equal(nullCors["Access-Control-Allow-Credentials"], undefined);

  const figmaReq = new Request("https://www.gocaradesign.in/api/figma-plugin/import", {
    method: "OPTIONS",
    headers: { Origin: "https://www.figma.com" },
  });
  assert.equal(
    buildFigmaPluginCorsHeaders(figmaReq)["Access-Control-Allow-Origin"],
    "https://www.figma.com",
  );

  const evilReq = new Request("https://www.gocaradesign.in/api/figma-plugin/import", {
    method: "OPTIONS",
    headers: { Origin: "https://untrusted-origin.example" },
  });
  assert.equal(buildFigmaPluginCorsHeaders(evilReq)["Access-Control-Allow-Origin"], undefined);
});

test("validateAndNormalizeFigmaPluginPayload rejects invalid, empty nodeTree, invalid image, and oversized payloads", () => {
  assert.throws(
    () => validateAndNormalizeFigmaPluginPayload(null),
    (err: unknown) => err instanceof FigmaPluginImportError && err.status === 400,
  );

  const wrongSource = { ...createSampleValidPluginPayload(), source: "other" };
  assert.throws(
    () => validateAndNormalizeFigmaPluginPayload(wrongSource),
    (err: unknown) => err instanceof FigmaPluginImportError && err.status === 400,
  );

  const emptyNodes = { ...createSampleValidPluginPayload(), nodeTree: [] };
  assert.throws(
    () => validateAndNormalizeFigmaPluginPayload(emptyNodes),
    (err: unknown) => err instanceof FigmaPluginImportError && err.status === 400,
  );

  const invalidImage = {
    ...createSampleValidPluginPayload(),
    imageBase64: Buffer.from("not-a-png").toString("base64"),
  };
  assert.throws(
    () => validateAndNormalizeFigmaPluginPayload(invalidImage),
    (err: unknown) => err instanceof FigmaPluginImportError && err.status === 415,
  );

  const tooManyNodes = {
    ...createSampleValidPluginPayload(),
    nodeTree: Array.from({ length: MAX_PLUGIN_NODE_TREE_COUNT + 1 }, (_, i) => ({
      nodeId: `1:${i}`,
      nodeName: `Layer ${i}`,
      nodeType: "FRAME",
      x: 0,
      y: 0,
      width: 100,
      height: 100,
    })),
  };
  assert.throws(
    () => validateAndNormalizeFigmaPluginPayload(tooManyNodes),
    (err: unknown) => err instanceof FigmaPluginImportError && err.status === 413,
  );

  const oversizedBase64 = {
    ...createSampleValidPluginPayload(),
    imageBase64: "A".repeat(11_500_000),
  };
  assert.throws(
    () => validateAndNormalizeFigmaPluginPayload(oversizedBase64),
    (err: unknown) => err instanceof FigmaPluginImportError && err.status === 413,
  );
});

test("executeFigmaPluginImport persists project, designInput, EditorDocument, audit, and issues into canonical pipeline", async () => {
  const db = new GocaraDatabase(new MemoryStorageAdapter(INITIAL_DATABASE_SCHEMA));
  await db.init();

  const user = {
    id: "user-owner-1",
    email: "owner@gocara.design",
    name: "Owner",
  };
  await db.users.create({
    id: user.id,
    email: user.email,
    name: user.name,
    passwordHash: "hash",
    createdAt: new Date().toISOString(),
  });

  const payload = createSampleValidPluginPayload();
  const result = await executeFigmaPluginImport(payload, {
    db,
    user,
    aiSelection: {
      provider: new DeterministicMockAuditProvider(),
      state: "mock",
    },
    validateAuditResponse: passthroughValidateAuditResponse,
  });

  assert.equal(result.ok, true);
  assert.ok(result.projectId.startsWith("checkout-summary-"));
  assert.ok(result.auditUrl.startsWith(`/projects/${result.projectId}?auditId=`));
  assert.ok(
    result.handoffUrl.startsWith("https://www.gocaradesign.in/api/auth/plugin-handoff?handoff="),
  );
  assert.ok(Date.parse(result.handoffExpiresAt) > Date.now());
  assert.ok(result.issuesCount >= 1);

  const project = await db.projects.findById(result.projectId);
  assert.ok(project);
  assert.equal(project.ownerId, user.id);

  const inputs = await db.designInputs.findByProjectId(result.projectId);
  assert.equal(inputs.length, 1);
  assert.equal(inputs[0]?.figma?.source, "figma-plugin");
  assert.equal(inputs[0]?.figma?.figmaFrame?.rootNodeId, "10:42");
  assert.ok(inputs[0]?.figma?.imageDataUrl?.startsWith("data:image/png;base64,"));

  const audits = await db.audits.findByProjectId(result.projectId);
  assert.equal(audits.length, 1);
  assert.equal(audits[0]?.id, result.auditId);
  assert.equal(audits[0]?.inputSource, "figma-capture");

  const issues = await db.audits.findIssuesByAuditId(result.auditId);
  assert.equal(issues.length, result.issuesCount);

  const editorDoc = await db.versions.findEditorDocumentByProjectId(result.projectId);
  assert.ok(editorDoc);
  assert.equal(editorDoc.sourceDesignInputId, result.designInputId);
  assert.ok(editorDoc.elements.length >= 2);
});

test("executeFigmaPluginImport rejects importing into another user's project", async () => {
  const db = new GocaraDatabase(new MemoryStorageAdapter(INITIAL_DATABASE_SCHEMA));
  await db.init();

  await db.projects.create({
    id: "private-proj-1",
    name: "Private Project",
    initial: "P",
    type: "WEBSITE",
    status: "Draft",
    updated: "Just now",
    tone: "mint",
    ownerId: "user-other-99",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  const payload = {
    ...createSampleValidPluginPayload(),
    projectId: "private-proj-1",
  };

  await assert.rejects(
    () =>
      executeFigmaPluginImport(payload, {
        db,
        user: { id: "user-intruder", email: "intruder@gocara.design", name: "Intruder" },
        aiSelection: {
          provider: new DeterministicMockAuditProvider(),
          state: "mock",
        },
        validateAuditResponse: passthroughValidateAuditResponse,
      }),
    (err: unknown) => err instanceof FigmaPluginImportError && err.status === 403,
  );
});

test("Compiled figma-plugin/code.js handles selection states, extracts nodeTree, downscales large PNGs, and validates URLs", async () => {
  const codeJsPath = path.resolve(process.cwd(), "figma-plugin", "code.js");
  const codeSource = fs.readFileSync(codeJsPath, "utf8");

  const postedMessages: unknown[] = [];
  const externalUrls: string[] = [];
  const selectionRef: { current: unknown[] } = { current: [] };
  const mixedSymbol = Symbol("mixed");
  const storageMap = new Map<string, unknown>();

  const figmaMock = {
    mixed: mixedSymbol,
    root: { name: "Gocara Test File" },
    fileKey: "test-file-key",
    currentPage: {
      name: "Checkout Flow",
      get selection() {
        return selectionRef.current;
      },
    },
    clientStorage: {
      async getAsync(key: string) {
        return storageMap.get(key);
      },
      async setAsync(key: string, value: unknown) {
        storageMap.set(key, value);
      },
      async deleteAsync(key: string) {
        storageMap.delete(key);
      },
    },
    ui: {
      onmessage: undefined as ((msg: unknown) => void) | undefined,
      postMessage(msg: unknown) {
        postedMessages.push(msg);
      },
    },
    showUI() {},
    on() {},
    openExternal(url: string) {
      externalUrls.push(url);
    },
    notify() {},
    closePlugin() {},
  };

  const sandbox = {
    figma: figmaMock,
    __html__: "<html></html>",
    console,
  };
  vm.runInNewContext(codeSource, sandbox);

  assert.equal(typeof figmaMock.ui.onmessage, "function");

  // 1. Empty selection state
  figmaMock.ui.onmessage!({ type: "ui-ready" });
  await new Promise((r) => setTimeout(r, 15));
  const emptyState = postedMessages.find(
    (m) => typeof m === "object" && m !== null && (m as { type?: string }).type === "selection-state",
  ) as { status?: string; message?: string } | undefined;
  assert.equal(emptyState?.status, "empty");
  assert.equal(emptyState?.message, "Select a frame in Figma to continue.");

  // 2. Multi selection state
  postedMessages.length = 0;
  selectionRef.current = [{ id: "1:1" }, { id: "1:2" }];
  figmaMock.ui.onmessage!({ type: "inspect-selection" });
  const multiState = postedMessages[0] as { status?: string };
  assert.equal(multiState.status, "multiple");

  // 3. Valid selection with children + oversized 2x export triggering 1x fallback
  postedMessages.length = 0;
  const exportScales: Array<{ type: string; value: number }> = [];
  const samplePng = createSolidPngBytes(8, 8);
  selectionRef.current = [
    {
      id: "20:1",
      name: "Login Screen",
      type: "FRAME",
      visible: true,
      absoluteBoundingBox: { x: 100, y: 200, width: 390, height: 844 },
      fills: [{ type: "SOLID", visible: true, color: { r: 1, g: 1, b: 1 } }],
      strokes: [],
      children: [
        {
          id: "20:2",
          name: "Welcome Text",
          type: "TEXT",
          visible: true,
          characters: "Welcome back",
          fontSize: 24,
          fontName: { family: "Inter", style: "SemiBold" },
          lineHeight: { unit: "PIXELS", value: 32 },
          textAlignHorizontal: "LEFT",
          fills: [{ type: "SOLID", visible: true, color: { r: 0.067, g: 0.086, b: 0.133 } }],
          strokes: [],
          absoluteBoundingBox: { x: 124, y: 260, width: 220, height: 32 },
        },
        {
          id: "20:3",
          name: "Hidden Helper",
          type: "TEXT",
          visible: false,
          characters: "Should skip",
          fills: [],
          strokes: [],
          absoluteBoundingBox: { x: 124, y: 300, width: 100, height: 20 },
        },
      ],
      async exportAsync(settings: { constraint?: { type: string; value: number } }) {
        if (settings.constraint) exportScales.push(settings.constraint);
        if (settings.constraint?.value === 2) {
          return new Uint8Array(6_000_000); // Simulate oversized 2x export
        }
        return samplePng;
      },
    },
  ];

  figmaMock.ui.onmessage!({ type: "prepare-design" });
  await new Promise((r) => setTimeout(r, 25));

  assert.deepEqual(JSON.parse(JSON.stringify(exportScales)), [
    { type: "SCALE", value: 2 },
    { type: "SCALE", value: 1 },
  ]);

  const prepared = postedMessages.find(
    (m) => typeof m === "object" && m !== null && (m as { type?: string }).type === "design-prepared",
  ) as {
    payload: {
      source: string;
      frameName: string;
      width: number;
      height: number;
      nodeTree: Array<{ nodeId: string; x: number; y: number; fontWeight?: number }>;
      imageBase64: string;
    };
  };
  assert.ok(prepared);
  assert.equal(prepared.payload.source, "figma-plugin");
  assert.equal(prepared.payload.frameName, "Login Screen");
  assert.equal(prepared.payload.nodeTree.length, 2); // Skipped hidden layer
  assert.equal(prepared.payload.nodeTree[1]?.x, 24);
  assert.equal(prepared.payload.nodeTree[1]?.y, 60);
  assert.equal(prepared.payload.nodeTree[1]?.fontWeight, 600);
  assert.equal(prepared.payload.imageBase64, Buffer.from(samplePng).toString("base64"));

  // 4. Per-environment token & project persistence under "gocara_token", clear-token, legacy migration, and expired pruning
  figmaMock.ui.onmessage!({
    type: "save-token",
    apiBaseUrl: "https://www.gocaradesign.in",
    pluginToken: "  tok_prod_123  ",
  });
  figmaMock.ui.onmessage!({
    type: "save-token",
    apiBaseUrl: "http://localhost:3000",
    pluginToken: "  tok_local_456  ",
  });
  figmaMock.ui.onmessage!({
    type: "save-settings",
    apiBaseUrl: "http://localhost:3000",
    projectId: "proj-local-9",
  });
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(JSON.parse(JSON.stringify(storageMap.get("gocara_token"))), {
    tokensByEnv: {
      "https://www.gocaradesign.in": "tok_prod_123",
      "http://localhost:3000": "tok_local_456",
    },
  });

  postedMessages.length = 0;
  figmaMock.ui.onmessage!({ type: "ui-ready" });
  await new Promise((r) => setTimeout(r, 20));
  const localLoadedMsg = postedMessages.find(
    (m) => typeof m === "object" && m !== null && (m as { type?: string }).type === "settings-loaded",
  ) as { settings?: { apiBaseUrl?: string; projectId?: string; pluginToken?: string } } | undefined;
  assert.equal(localLoadedMsg?.settings?.apiBaseUrl, "http://localhost:3000");
  assert.equal(localLoadedMsg?.settings?.projectId, "proj-local-9");
  assert.equal(localLoadedMsg?.settings?.pluginToken, "tok_local_456");

  // Clearing local keeps Production token isolated and intact
  figmaMock.ui.onmessage!({ type: "clear-token", apiBaseUrl: "http://localhost:3000" });
  await new Promise((r) => setTimeout(r, 15));
  assert.deepEqual(JSON.parse(JSON.stringify(storageMap.get("gocara_token"))), {
    tokensByEnv: {
      "https://www.gocaradesign.in": "tok_prod_123",
    },
  });

  // Clearing remaining token removes "gocara_token" key cleanly
  figmaMock.ui.onmessage!({ type: "clear-token", apiBaseUrl: "https://www.gocaradesign.in" });
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(storageMap.has("gocara_token"), false);

  // Legacy migration & expired JWT pruning
  const expiredPayload = Buffer.from(
    JSON.stringify({ kind: "gocara-figma-plugin-token", targetOrigin: "https://www.gocaradesign.in", exp: Date.now() - 60_000 }),
  ).toString("base64url");
  storageMap.set("gocara_token", `hdr.${expiredPayload}.sig`);
  postedMessages.length = 0;
  figmaMock.ui.onmessage!({ type: "ui-ready" });
  await new Promise((r) => setTimeout(r, 15));
  const expiredLoadedMsg = postedMessages.find(
    (m) => typeof m === "object" && m !== null && (m as { type?: string }).type === "settings-loaded",
  ) as { settings?: { pluginToken?: string } } | undefined;
  assert.equal(expiredLoadedMsg?.settings?.pluginToken, "");

  storageMap.set("gocara_plugin_settings", {
    apiBaseUrl: "https://www.gocaradesign.in",
    pluginToken: "legacy_tok_456",
    projectId: "proj-legacy",
  });
  postedMessages.length = 0;
  figmaMock.ui.onmessage!({ type: "ui-ready" });
  await new Promise((r) => setTimeout(r, 15));
  assert.deepEqual(JSON.parse(JSON.stringify(storageMap.get("gocara_token"))), {
    tokensByEnv: {
      "https://www.gocaradesign.in": "legacy_tok_456",
    },
  });
  assert.equal(
    (storageMap.get("gocara_plugin_settings") as Record<string, unknown>)?.pluginToken,
    undefined,
  );

  // 5. External URL validation guard
  figmaMock.ui.onmessage!({ type: "open-external", url: "javascript:alert(1)" });
  figmaMock.ui.onmessage!({
    type: "open-external",
    url: "https://www.gocaradesign.in/api/auth/plugin-handoff?handoff=sample",
  });
  figmaMock.ui.onmessage!({
    type: "open-external",
    url: "http://localhost:3000/api/auth/plugin-handoff?handoff=local",
  });
  assert.deepEqual(externalUrls, [
    "https://www.gocaradesign.in/api/auth/plugin-handoff?handoff=sample",
    "http://localhost:3000/api/auth/plugin-handoff?handoff=local",
  ]);
});

test("figma-plugin/ui.html inline script parses cleanly and contains required workflow states", () => {
  const uiPath = path.resolve(process.cwd(), "figma-plugin", "ui.html");
  const html = fs.readFileSync(uiPath, "utf8");
  const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch?.[1]);
  assert.doesNotThrow(() => new Function(scriptMatch[1]));

  for (const requiredText of [
    "Gocara",
    "AI UX Audit",
    "Send your selected frame directly to Gocara.",
    "● Connected",
    "Connect",
    "Reconnect",
    "Your Gocara connection has expired.",
    "Send to Gocara Audit",
    "Preparing design…",
    "Sending to Gocara…",
    "Audit ready",
    "Design sent to Gocara successfully. Opening your Gocara audit…",
    "Open Gocara Audit ↗",
    "Select a frame in Figma to continue.",
    "https://www.gocaradesign.in",
    "openGocaraAuthBtn",
    "/api/figma-plugin/handoff",
  ]) {
    assert.ok(html.includes(requiredText), `Expected ui.html to include '${requiredText}'`);
  }
  assert.ok(
    !html.includes('<option value="https://gocara-pi.vercel.app">'),
    "ui.html should not advertise vercel.app as a user-facing dropdown preset",
  );
  assert.ok(!/\bunlimited\b/i.test(html), "ui.html must not contain unlimited-audit claims");
  assert.ok(!/\bno limits\b/i.test(html), "ui.html must not contain no-limits claims");
});

test("Plugin handoff resolves canonical origin and safely exchanges single-use handoff for a real session", async () => {
  const prevVercelEnv = process.env.VERCEL_ENV;
  try {
    process.env.VERCEL_ENV = "production";
    assert.equal(
      resolveCanonicalPluginHandoffOrigin("https://gocara-pi.vercel.app/api/figma-plugin/import"),
      "https://www.gocaradesign.in",
    );

    process.env.VERCEL_ENV = "development";
    assert.equal(
      resolveCanonicalPluginHandoffOrigin("http://localhost:3000/api/figma-plugin/import"),
      "http://localhost:3000",
    );
  } finally {
    process.env.VERCEL_ENV = prevVercelEnv;
  }

  const db = new GocaraDatabase(new MemoryStorageAdapter(INITIAL_DATABASE_SCHEMA));
  await db.init();
  const user = {
    id: "user-handoff-1",
    email: "designer@gocara.design",
    name: "Designer",
  };
  await db.users.create({
    id: user.id,
    email: user.email,
    name: user.name,
    passwordHash: "hash",
    createdAt: new Date().toISOString(),
  });

  const pluginToken = await createFigmaPluginToken(user);
  const imported = await executeFigmaPluginImport(createSampleValidPluginPayload(), {
    db,
    user,
    handoffOrigin: "https://www.gocaradesign.in",
    aiSelection: {
      provider: new DeterministicMockAuditProvider(),
      state: "mock",
    },
    validateAuditResponse: passthroughValidateAuditResponse,
  });

  assert.ok(!imported.handoffUrl.includes(pluginToken.token));
  assert.ok(!imported.auditUrl.includes(pluginToken.token));

  const handoffQuery = new URL(imported.handoffUrl).searchParams.get("handoff");
  assert.ok(handoffQuery);

  const authService = new AuthService(new InMemoryUserStore(db.users));

  // Wrong existing browser session must fail closed WITHOUT consuming the handoff
  await assert.rejects(
    () =>
      redeemPluginBrowserHandoff(db, {
        rawToken: handoffQuery,
        existingSession: {
          user: {
            id: "other-user-99",
            email: "other@gocara.design",
            name: "Other",
            createdAt: new Date().toISOString(),
            isGuest: false,
          },
          issuedAt: Date.now(),
          expiresAt: Date.now() + 60_000,
          sessionId: "sess-other",
          authMethod: "password",
        },
        issueSession: (u) => authService.issueSessionForVerifiedUser(u),
      }),
    (err: unknown) => err instanceof PluginHandoffError && err.code === "wrong_user" && err.status === 403,
  );

  // Concurrent redemption with no session: exactly one succeeds, one fails atomically
  const [r1, r2] = await Promise.allSettled([
    redeemPluginBrowserHandoff(db, {
      rawToken: handoffQuery,
      existingSession: null,
      issueSession: (u) => authService.issueSessionForVerifiedUser(u),
    }),
    redeemPluginBrowserHandoff(db, {
      rawToken: handoffQuery,
      existingSession: null,
      issueSession: (u) => authService.issueSessionForVerifiedUser(u),
    }),
  ]);

  const fulfilled = [r1, r2].filter((r) => r.status === "fulfilled");
  const rejected = [r1, r2].filter((r) => r.status === "rejected");
  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);

  const okResult = (fulfilled[0] as PromiseFulfilledResult<
    Awaited<ReturnType<typeof redeemPluginBrowserHandoff>>
  >).value;
  assert.equal(okResult.userId, user.id);
  assert.equal(okResult.redirectPath, imported.auditUrl);
  assert.ok(okResult.sessionToSet?.sessionToken);

  const failReason = (rejected[0] as PromiseRejectedResult).reason;
  assert.ok(failReason instanceof PluginHandoffError);
  assert.equal(failReason.code, "already_consumed");
  assert.equal(failReason.status, 401);

  // Verify issued session is NOT elevated to Google admin authMethod
  const sessionInfo = await verifySessionToken(okResult.sessionToSet!.sessionToken);
  assert.ok(sessionInfo);
  assert.equal(sessionInfo.user.id, user.id);
  assert.equal(isAdminSession(sessionInfo), false);

  // Fresh fallback handoff WITH matching existing session reuses existing session
  const fallback = await issuePluginBrowserHandoff(db, {
    userId: user.id,
    projectId: imported.projectId,
    auditId: imported.auditId,
    origin: "https://www.gocaradesign.in",
  });
  const fallbackToken = new URL(fallback.handoffUrl).searchParams.get("handoff");
  const matchingRedeem = await redeemPluginBrowserHandoff(db, {
    rawToken: fallbackToken,
    existingSession: sessionInfo,
    issueSession: (u) => authService.issueSessionForVerifiedUser(u),
  });
  assert.equal(matchingRedeem.sessionToSet, null);
  assert.equal(matchingRedeem.redirectPath, imported.auditUrl);

  // Expired, tampered, and missing handoff tokens fail closed
  const expiredSigned = await signPluginHandoffToken({
    handoffId: "expired-id-1",
    userId: user.id,
    projectId: imported.projectId,
    auditId: imported.auditId,
    ttlMs: -5_000,
  });
  await assert.rejects(
    () =>
      redeemPluginBrowserHandoff(db, {
        rawToken: expiredSigned.token,
        existingSession: null,
        issueSession: (u) => authService.issueSessionForVerifiedUser(u),
      }),
    (err: unknown) => err instanceof PluginHandoffError && err.code === "expired_handoff",
  );
  await assert.rejects(
    () =>
      redeemPluginBrowserHandoff(db, {
        rawToken: `${fallbackToken!.slice(0, -3)}zzz`,
        existingSession: null,
        issueSession: (u) => authService.issueSessionForVerifiedUser(u),
      }),
    (err: unknown) => err instanceof PluginHandoffError && err.code === "invalid_signature",
  );
  await assert.rejects(
    () =>
      redeemPluginBrowserHandoff(db, {
        rawToken: "",
        existingSession: null,
        issueSession: (u) => authService.issueSessionForVerifiedUser(u),
      }),
    (err: unknown) => err instanceof PluginHandoffError && err.code === "missing_handoff",
  );
});

test("Plugin handoff uses atomic single-use SQL UPDATE when Postgres executor is present", async () => {
  const executedSql: Array<{ text: string; params?: unknown[] }> = [];
  let rowUsed = false;
  let storedRow: {
    handoff_id: string;
    user_id: string;
    project_id: string;
    audit_id: string;
    expires_at: string;
    used: boolean;
  } | null = null;

  const baseDb = new GocaraDatabase(new MemoryStorageAdapter(INITIAL_DATABASE_SCHEMA));
  await baseDb.init();
  const user = {
    id: "pg-user-1",
    email: "pg@gocara.design",
    name: "PG Designer",
  };
  await baseDb.users.create({
    id: user.id,
    email: user.email,
    name: user.name,
    passwordHash: "hash",
    createdAt: new Date().toISOString(),
  });

  const pgExecutorDb = Object.assign(baseDb, {
    adapter: Object.assign(baseDb.adapter, {
      executor: {
        async query(text: string, params?: unknown[]) {
          executedSql.push({ text, params });
          if (text.includes("INSERT INTO plugin_handoffs")) {
            storedRow = {
              handoff_id: String(params?.[0] ?? ""),
              user_id: String(params?.[1] ?? ""),
              project_id: String(params?.[2] ?? ""),
              audit_id: String(params?.[3] ?? ""),
              expires_at: String(params?.[4] ?? new Date(Date.now() + 60_000).toISOString()),
              used: false,
            };
            return [];
          }
          if (text.includes("UPDATE plugin_handoffs")) {
            if (rowUsed || !storedRow) return [];
            rowUsed = true;
            storedRow.used = true;
            return [storedRow];
          }
          if (text.includes("SELECT user_id, project_id, audit_id, used, expires_at FROM plugin_handoffs")) {
            return storedRow ? [storedRow] : [];
          }
          return [];
        },
      },
    }),
  });

  const imported = await executeFigmaPluginImport(createSampleValidPluginPayload(), {
    db: pgExecutorDb,
    user,
    handoffOrigin: "https://www.gocaradesign.in",
    aiSelection: {
      provider: new DeterministicMockAuditProvider(),
      state: "mock",
    },
    validateAuditResponse: passthroughValidateAuditResponse,
  });

  const handoffToken = new URL(imported.handoffUrl).searchParams.get("handoff");
  const authService = new AuthService(new InMemoryUserStore(pgExecutorDb.users));

  const first = await redeemPluginBrowserHandoff(pgExecutorDb, {
    rawToken: handoffToken,
    existingSession: null,
    issueSession: (u) => authService.issueSessionForVerifiedUser(u),
  });
  assert.ok(first.sessionToSet?.sessionToken);

  await assert.rejects(
    () =>
      redeemPluginBrowserHandoff(pgExecutorDb, {
        rawToken: handoffToken,
        existingSession: null,
        issueSession: (u) => authService.issueSessionForVerifiedUser(u),
      }),
    (err: unknown) => err instanceof PluginHandoffError && err.code === "already_consumed",
  );

  assert.ok(executedSql.some((q) => q.text.includes("CREATE TABLE IF NOT EXISTS plugin_handoffs")));
  assert.ok(executedSql.some((q) => q.text.includes("INSERT INTO plugin_handoffs")));
  assert.ok(
    executedSql.some(
      (q) =>
        q.text.includes("UPDATE plugin_handoffs") &&
        q.text.includes("used = FALSE") &&
        q.text.includes("expires_at > NOW()"),
    ),
  );
});

test("Canonical user resolution & project/audit lookup resolve /projects/[projectId]?auditId=... without Project unavailable (Memory)", async () => {
  const db = new GocaraDatabase(new MemoryStorageAdapter(INITIAL_DATABASE_SCHEMA));
  await db.init();

  const canonicalUser = {
    id: "user-google-108888888888",
    email: "gocara.design@gmail.com",
    name: "Gocara Owner",
    passwordHash: "hash",
    createdAt: new Date().toISOString(),
  };
  await db.users.create(canonicalUser);

  // Token claims created with a different userId for the same email (e.g. cross-session/id alignment)
  const resolvedUser = await resolveCanonicalPluginUser(db, {
    userId: "user-temp-mismatch",
    email: "gocara.design@gmail.com",
    name: "Gocara Owner",
  });
  assert.equal(resolvedUser.id, canonicalUser.id);

  const imported = await executeFigmaPluginImport(
    { ...createSampleValidPluginPayload(), frameName: "MoneyGo Login" },
    {
      db,
      user: resolvedUser,
      handoffOrigin: "https://www.gocaradesign.in",
      aiSelection: { provider: new DeterministicMockAuditProvider(), state: "mock" },
      validateAuditResponse: passthroughValidateAuditResponse,
    },
  );

  // Canonical DB project ID returned directly (never separate slug vs UUID)
  assert.ok(imported.projectId.startsWith("moneygo-login-"));
  const projectService = new ProjectService(db);
  const loaded = await projectService.getProject(imported.projectId);
  assert.ok(loaded);
  assert.equal(loaded.project.id, imported.projectId);
  assert.equal(loaded.project.ownerId, canonicalUser.id);

  // Audit & design input persisted & linked to canonical projectId
  const [audits, inputs, issues] = await Promise.all([
    db.audits.findByProjectId(imported.projectId),
    db.designInputs.findByProjectId(imported.projectId),
    db.audits.findIssuesByAuditId(imported.auditId),
  ]);
  assert.equal(audits.length, 1);
  assert.equal(audits[0]?.id, imported.auditId);
  assert.equal(audits[0]?.projectId, imported.projectId);
  assert.equal(inputs.length, 1);
  assert.equal(issues.length, imported.issuesCount);

  // Access check: canonical owner succeeds, wrong user fails closed
  assert.equal(isProjectAccessibleToUser(loaded.project, canonicalUser.id), true);
  assert.equal(isProjectAccessibleToUser(loaded.project, "user-other-999"), false);
  const ownerAccess = await resolveProjectAccess(db, imported.projectId, canonicalUser);
  assert.equal(ownerAccess.allowed, true);
  assert.equal(ownerAccess.role, "owner");
  const intruderAccess = await resolveProjectAccess(db, imported.projectId, {
    id: "user-other-999",
    email: "intruder@example.com",
  });
  assert.equal(intruderAccess.allowed, false);

  // Handoff redirects to canonical /projects/{projectId}?auditId={auditId}
  const authService = new AuthService(new InMemoryUserStore(db.users));
  const handoffToken = new URL(imported.handoffUrl).searchParams.get("handoff");
  const redeemed = await redeemPluginBrowserHandoff(db, {
    rawToken: handoffToken,
    existingSession: null,
    issueSession: (u) => authService.issueSessionForVerifiedUser(u),
  });
  assert.equal(redeemed.projectId, imported.projectId);
  assert.equal(redeemed.auditId, imported.auditId);
  assert.equal(redeemed.redirectPath, `/projects/${imported.projectId}?auditId=${imported.auditId}`);
});

test("Cross-instance Postgres repositories persist Figma plugin project, audit, and handoff for immediate /projects/[projectId] lookup", async () => {
  const tables = {
    users: [] as Array<Record<string, unknown>>,
    projects: [] as Array<Record<string, unknown>>,
    design_inputs: [] as Array<Record<string, unknown>>,
    audits: [] as Array<Record<string, unknown>>,
    issues: [] as Array<Record<string, unknown>>,
    editor_documents: [] as Array<Record<string, unknown>>,
    plugin_handoffs: [] as Array<Record<string, unknown>>,
  };

  function runSql(text: string, params: unknown[] = []): Record<string, unknown>[] {
    const sql = text.replace(/\s+/g, " ").trim();
    if (sql.startsWith("SELECT version FROM _schema_migrations")) return [{ version: 1 }];
    if (sql.startsWith("INSERT INTO users")) {
      const [id, email, name, passwordHash, avatarUrl, createdAt, isGuest] = params;
      const row = {
        id,
        email,
        name,
        password_hash: passwordHash,
        avatar_url: avatarUrl ?? null,
        created_at: createdAt,
        is_guest: Boolean(isGuest),
      };
      if (!tables.users.some((u) => u.id === id)) tables.users.push(row);
      return [row];
    }
    if (sql.startsWith("SELECT * FROM users WHERE id = $1")) {
      return tables.users.filter((u) => u.id === params[0]).slice(0, 1);
    }
    if (sql.startsWith("SELECT * FROM users WHERE LOWER(email) = LOWER($1)")) {
      const target = String(params[0] ?? "").toLowerCase();
      return tables.users.filter((u) => String(u.email).toLowerCase() === target).slice(0, 1);
    }
    if (sql.startsWith("INSERT INTO projects")) {
      const [id, name, initial, type, status, updated, tone, description, ownerId, createdAt, updatedAt, tags] = params;
      const row = {
        id,
        name,
        initial,
        type,
        status,
        updated,
        tone,
        description: description ?? null,
        owner_id: ownerId ?? null,
        created_at: createdAt,
        updated_at: updatedAt,
        tags: typeof tags === "string" ? JSON.parse(tags) : (tags ?? null),
      };
      tables.projects.push(row);
      return [row];
    }
    if (sql.startsWith("SELECT * FROM projects WHERE id = $1")) {
      return tables.projects.filter((p) => p.id === params[0]).slice(0, 1);
    }
    if (sql.startsWith("INSERT INTO design_inputs")) {
      const [id, projectId, kind, status, createdAt, updatedAt, source, file, website, figma, errorMessage] = params;
      const row = {
        id,
        project_id: projectId,
        kind,
        status,
        created_at: createdAt,
        updated_at: updatedAt ?? null,
        source: source ?? null,
        file: typeof file === "string" ? JSON.parse(file) : (file ?? null),
        website: typeof website === "string" ? JSON.parse(website) : (website ?? null),
        figma: typeof figma === "string" ? JSON.parse(figma) : (figma ?? null),
        error_message: errorMessage ?? null,
      };
      tables.design_inputs.push(row);
      return [row];
    }
    if (sql.startsWith("SELECT * FROM design_inputs WHERE project_id = $1")) {
      return tables.design_inputs.filter((d) => d.project_id === params[0]);
    }
    if (sql.startsWith("INSERT INTO audits")) {
      const [id, projectId, inputIds, inputSource, userId, status, score, issueIds, recIds, provider, createdAt, completedAt, errorMessage] = params;
      const row = {
        id,
        project_id: projectId,
        input_ids: typeof inputIds === "string" ? JSON.parse(inputIds) : inputIds,
        input_source: inputSource ?? null,
        user_id: userId ?? null,
        status,
        score: typeof score === "string" ? JSON.parse(score) : (score ?? null),
        issue_ids: typeof issueIds === "string" ? JSON.parse(issueIds) : issueIds,
        recommendation_ids: typeof recIds === "string" ? JSON.parse(recIds) : recIds,
        provider: provider ?? null,
        created_at: createdAt,
        completed_at: completedAt ?? null,
        error_message: errorMessage ?? null,
      };
      tables.audits.push(row);
      return [row];
    }
    if (sql.startsWith("SELECT * FROM audits WHERE id = $1")) {
      return tables.audits.filter((a) => a.id === params[0]).slice(0, 1);
    }
    if (sql.startsWith("SELECT * FROM audits WHERE project_id = $1")) {
      return tables.audits.filter((a) => a.project_id === params[0]);
    }
    if (sql.startsWith("INSERT INTO issues")) {
      const [id, auditId, category, severity, title, summary, problem, whyItMatters, evidence, createdAt] = params;
      const row = {
        id,
        audit_id: auditId,
        category,
        severity,
        title,
        summary,
        problem,
        why_it_matters: whyItMatters,
        evidence: typeof evidence === "string" ? JSON.parse(evidence) : (evidence ?? null),
        created_at: createdAt,
      };
      tables.issues.push(row);
      return [row];
    }
    if (sql.startsWith("SELECT * FROM issues WHERE audit_id = $1")) {
      return tables.issues.filter((i) => i.audit_id === params[0]);
    }
    if (sql.startsWith("INSERT INTO activity_events")) {
      const [id, projectId, actorUserId, actorName, actorRole, eventType, summary, metadataJson, createdAt] = params;
      return [
        {
          id,
          project_id: projectId,
          actor_user_id: actorUserId ?? null,
          actor_name: actorName,
          actor_role: actorRole ?? null,
          event_type: eventType,
          summary,
          metadata_json:
            typeof metadataJson === "string" ? JSON.parse(metadataJson) : (metadataJson ?? null),
          created_at: createdAt,
        },
      ];
    }
    if (sql.startsWith("INSERT INTO editor_documents")) {
      const [id, projectId, versionId, width, height, bg, elements, sourceInputId, updatedAt] = params;
      tables.editor_documents.push({
        id,
        project_id: projectId,
        version_id: versionId ?? null,
        width,
        height,
        background_color: bg,
        elements: typeof elements === "string" ? JSON.parse(elements) : elements,
        source_design_input_id: sourceInputId ?? null,
        updated_at: updatedAt,
      });
      return [];
    }
    if (sql.startsWith("SELECT * FROM editor_documents WHERE project_id = $1")) {
      return tables.editor_documents.filter((e) => e.project_id === params[0]).slice(-1);
    }
    if (sql.startsWith("INSERT INTO plugin_handoffs")) {
      const [handoffId, userId, projectId, auditId, expiresAt, createdAt] = params;
      const row = {
        handoff_id: handoffId,
        user_id: userId,
        project_id: projectId,
        audit_id: auditId,
        expires_at: expiresAt,
        used: false,
        consumed_at: null,
        created_at: createdAt,
      };
      tables.plugin_handoffs.push(row);
      return [row];
    }
    if (sql.startsWith("UPDATE plugin_handoffs")) {
      const [handoffId, userId, projectId, auditId] = params;
      const match = tables.plugin_handoffs.find(
        (h) =>
          h.handoff_id === handoffId &&
          h.user_id === userId &&
          h.project_id === projectId &&
          h.audit_id === auditId &&
          !h.used,
      );
      if (!match) return [];
      match.used = true;
      match.consumed_at = new Date().toISOString();
      return [match];
    }
    return [];
  }

  const executor: PostgresQueryExecutor = {
    async query<T extends Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]> {
      return runSql(text, params) as T[];
    },
    async transaction<T extends Record<string, unknown>>(
      buildQueries: (tx: PostgresQueryTransaction) => Array<{ text: string; params: unknown[] }>,
    ): Promise<T[][]> {
      const queued = buildQueries({
        query<R extends Record<string, unknown>>(text: string, params: unknown[] = []) {
          return { text, params } as { text: string; params: unknown[]; __rowType?: R };
        },
      });
      return queued.map((q) => runSql(q.text, q.params) as T[]);
    },
  };

  // Separate serverless DB instances sharing Postgres
  const dbImport = new GocaraDatabase(new PostgresStorageAdapter(executor));
  const dbProjectPage = new GocaraDatabase(new PostgresStorageAdapter(executor));
  await dbImport.init();

  const owner = {
    id: "user-google-prod-owner",
    email: "gocara.design@gmail.com",
    name: "Gocara Designer",
    passwordHash: "hash",
    createdAt: new Date().toISOString(),
  };
  await dbImport.users.create(owner);

  const resolved = await resolveCanonicalPluginUser(dbImport, {
    userId: "user-stale-token-id",
    email: "gocara.design@gmail.com",
    name: "Gocara Designer",
  });
  assert.equal(resolved.id, owner.id);

  const imported = await executeFigmaPluginImport(
    { ...createSampleValidPluginPayload(), frameName: "MoneyGo Login" },
    {
      db: dbImport,
      user: resolved,
      handoffOrigin: "https://www.gocaradesign.in",
      aiSelection: { provider: new DeterministicMockAuditProvider(), state: "mock" },
      validateAuditResponse: passthroughValidateAuditResponse,
    },
  );

  // Separate instance reads immediately via ProjectService + resolveProjectAccess
  const pageService = new ProjectService(dbProjectPage);
  const pageProject = await pageService.getProject(imported.projectId);
  assert.ok(pageProject);
  assert.equal(pageProject.project.id, imported.projectId);
  assert.equal(pageProject.project.ownerId, owner.id);

  const access = await resolveProjectAccess(dbProjectPage, imported.projectId, owner);
  assert.equal(access.allowed, true);
  assert.equal(access.role, "owner");

  const denied = await resolveProjectAccess(dbProjectPage, imported.projectId, {
    id: "user-other",
    email: "other@example.com",
  });
  assert.equal(denied.allowed, false);

  const pageAudits = await dbProjectPage.audits.findByProjectId(imported.projectId);
  assert.equal(pageAudits.some((a) => a.id === imported.auditId), true);

  const authService = new AuthService(new InMemoryUserStore(dbProjectPage.users));
  const handoffToken = new URL(imported.handoffUrl).searchParams.get("handoff");
  const redeemed = await redeemPluginBrowserHandoff(dbProjectPage, {
    rawToken: handoffToken,
    existingSession: null,
    issueSession: (u) => authService.issueSessionForVerifiedUser(u),
  });
  assert.equal(redeemed.redirectPath, `/projects/${imported.projectId}?auditId=${imported.auditId}`);
});

test("executeFigmaPluginImport preserves bound target project ID and matches selected environment handoff origin", async () => {
  const db = new GocaraDatabase(new MemoryStorageAdapter(INITIAL_DATABASE_SCHEMA));
  await db.init();

  const owner = {
    id: "user-moneygo-owner",
    email: "gocara.design@gmail.com",
    name: "Owner",
    passwordHash: "hash",
    createdAt: new Date().toISOString(),
  };
  await db.users.create(owner);

  const moneyGo = await new ProjectService(db).createProject({
    name: "MoneyGo",
    type: "MOBILE APP",
    ownerId: owner.id,
  });

  const token = await createFigmaPluginToken(owner, {
    targetOrigin: "http://localhost:3000",
    projectId: moneyGo.id,
  });
  const claims = await verifyFigmaPluginToken(token.token, {
    expectedOrigin: "http://localhost:3000",
  });
  assert.ok(claims);
  assert.equal(claims.projectId, moneyGo.id);
  assert.equal(claims.targetOrigin, "http://localhost:3000");

  const imported = await executeFigmaPluginImport(
    {
      ...createSampleValidPluginPayload(),
      projectId: claims.projectId,
      frameName: "Checkout Frame",
    },
    {
      db,
      user: owner,
      handoffOrigin: claims.targetOrigin,
      aiSelection: { provider: new DeterministicMockAuditProvider(), state: "mock" },
      validateAuditResponse: passthroughValidateAuditResponse,
    },
  );

  // Must land inside existing MoneyGo project, never create a duplicate project
  assert.equal(imported.projectId, moneyGo.id);
  assert.ok(imported.handoffUrl.startsWith("http://localhost:3000/api/auth/plugin-handoff?handoff="));
  assert.equal(imported.auditUrl, `/projects/${moneyGo.id}?auditId=${imported.auditId}`);
  const allProjects = await db.projects.list();
  assert.equal(allProjects.filter((p) => p.name === "Checkout Frame").length, 0);
});
