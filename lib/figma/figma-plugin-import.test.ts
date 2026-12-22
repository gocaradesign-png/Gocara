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

  // 4. External URL validation guard
  figmaMock.ui.onmessage!({ type: "open-external", url: "javascript:alert(1)" });
  figmaMock.ui.onmessage!({ type: "open-external", url: "https://www.gocaradesign.in/projects/p1" });
  assert.deepEqual(externalUrls, ["https://www.gocaradesign.in/projects/p1"]);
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
    "Analyze your selected design with Gocara.",
    "Send to Gocara Audit",
    "Preparing design…",
    "Sending to Gocara…",
    "Audit ready",
    "Design sent to Gocara successfully.",
    "Open Gocara Audit",
    "Select a frame in Figma to continue.",
    "https://www.gocaradesign.in",
    "openGocaraAuthBtn",
  ]) {
    assert.ok(html.includes(requiredText), `Expected ui.html to include '${requiredText}'`);
  }
  assert.ok(
    !html.includes('<option value="https://gocara-pi.vercel.app">'),
    "ui.html should not advertise vercel.app as a user-facing dropdown preset",
  );
});
