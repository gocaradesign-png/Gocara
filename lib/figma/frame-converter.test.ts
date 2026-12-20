import test from "node:test";
import assert from "node:assert/strict";
import {
  convertFigmaExtractedFrameToEditorDocument,
  convertFigmaFrameToEditorDocument,
} from "./frame-converter.ts";
import type { FigmaExtractedFrameData } from "../domain/figma.ts";
import { validateRedesignEditorDocument } from "../ai/redesign-response-validator.ts";

test("convertFigmaFrameToEditorDocument creates a valid EditorDocument from Figma frame metadata", () => {
  const doc = convertFigmaFrameToEditorDocument({
    fileKey: "AbCdEfGh123456",
    nodeId: "10:24",
    name: "Hero Section",
    width: 1440,
    height: 900,
    sourceDesignInputId: "input-figma-hero",
  });

  assert.equal(doc.id, "doc-figma-AbCdEfGh123456-10_24");
  assert.equal(doc.width, 1440);
  assert.equal(doc.height, 900);
  assert.equal(doc.backgroundColor, "#ffffff");
  assert.equal(doc.sourceDesignInputId, "input-figma-hero");
  assert.equal(doc.elements.length, 5);

  for (const element of doc.elements) {
    assert.equal(element.figmaNodeId, "10:24");
  }

  const titleElement = doc.elements.find((el) => el.id === "figma-frame-title");
  assert.ok(titleElement);
  assert.equal(titleElement.text, "Figma: Hero Section");

  // Verify it passes strict domain validation
  const validated = validateRedesignEditorDocument(doc);
  assert.equal(validated.id, doc.id);
  assert.equal(validated.elements.length, 5);
});

test("convertFigmaFrameToEditorDocument falls back safely without a nodeId or name", () => {
  const doc = convertFigmaFrameToEditorDocument({
    fileKey: "FileXYZ789",
  });

  assert.equal(doc.id, "doc-figma-FileXYZ789");
  assert.equal(doc.width, 1280);
  assert.equal(doc.height, 800);
  assert.equal(doc.elements.length, 5);

  for (const element of doc.elements) {
    assert.equal(element.figmaNodeId, undefined);
  }

  const titleElement = doc.elements.find((el) => el.id === "figma-frame-title");
  assert.ok(titleElement);
  assert.equal(titleElement.text, "Figma Design Frame");

  const validated = validateRedesignEditorDocument(doc);
  assert.equal(validated.id, doc.id);
});

test("convertFigmaFrameToEditorDocument clamps invalid and extreme dimensions", () => {
  const docNegative = convertFigmaFrameToEditorDocument({
    fileKey: "FileKey123",
    width: -50,
    height: 0,
  });
  assert.equal(docNegative.width, 1280);
  assert.equal(docNegative.height, 800);

  const docHuge = convertFigmaFrameToEditorDocument({
    fileKey: "FileKey123",
    width: 50000,
    height: 30000,
  });
  assert.equal(docHuge.width, 20000);
  assert.equal(docHuge.height, 20000);

  const docSmall = convertFigmaFrameToEditorDocument({
    fileKey: "FileKey123",
    width: 20,
    height: 10,
  });
  assert.equal(docSmall.width, 100);
  assert.equal(docSmall.height, 100);
});

test("convertFigmaFrameToEditorDocument rejects missing or empty fileKey", () => {
  assert.throws(() => {
    convertFigmaFrameToEditorDocument({
      fileKey: "",
    });
  }, /fileKey is required/);

  assert.throws(() => {
    // @ts-expect-error test invalid argument
    convertFigmaFrameToEditorDocument(null);
  }, /fileKey is required/);
});

test("convertFigmaExtractedFrameToEditorDocument preserves MoneyGo hierarchy, distinguishes inputs from CTA buttons, and keeps logo intact", () => {
  const moneyGoFrame: FigmaExtractedFrameData = {
    fileKey: "MoneyGoFigmaKey1",
    fileName: "MoneyGo App",
    rootNodeId: "0:1",
    rootNodeName: "MoneyGo Login",
    width: 1440,
    height: 900,
    backgroundColor: "#f3f4f6",
    nodes: [
      {
        nodeId: "0:1",
        nodeName: "MoneyGo Login",
        nodeType: "FRAME",
        depth: 0,
        x: 0,
        y: 0,
        width: 1440,
        height: 900,
        fills: ["#f3f4f6"],
        strokes: [],
      },
      {
        nodeId: "1:10",
        parentId: "0:1",
        nodeName: "Login Card",
        nodeType: "FRAME",
        depth: 1,
        x: 480,
        y: 120,
        width: 480,
        height: 640,
        fills: ["#ffffff"],
        strokes: ["#e5e7eb"],
        cornerRadius: 20,
      },
      {
        nodeId: "1:20",
        parentId: "1:10",
        nodeName: "MoneyGo Logo",
        nodeType: "GROUP",
        depth: 2,
        x: 620,
        y: 176,
        width: 200,
        height: 48,
        fills: [],
        strokes: [],
      },
      {
        nodeId: "1:21",
        parentId: "1:20",
        nodeName: "Logo Mark Vector",
        nodeType: "VECTOR",
        depth: 3,
        x: 620,
        y: 180,
        width: 40,
        height: 40,
        fills: ["#10b981"],
        strokes: [],
      },
      {
        nodeId: "1:22",
        parentId: "1:20",
        nodeName: "Logo Wordmark",
        nodeType: "TEXT",
        depth: 3,
        x: 672,
        y: 184,
        width: 148,
        height: 32,
        fills: ["#0f766e"],
        strokes: [],
        characters: "MoneyGo",
        fontSize: 24,
        fontWeight: 700,
      },
      {
        nodeId: "1:30",
        parentId: "1:10",
        nodeName: "Welcome Heading",
        nodeType: "TEXT",
        depth: 2,
        x: 528,
        y: 260,
        width: 384,
        height: 36,
        fills: ["#111827"],
        strokes: [],
        characters: "Welcome back",
        fontSize: 28,
        fontWeight: 700,
        textAlignHorizontal: "CENTER",
      },
      {
        nodeId: "1:31",
        parentId: "1:10",
        nodeName: "Subtitle",
        nodeType: "TEXT",
        depth: 2,
        x: 528,
        y: 304,
        width: 384,
        height: 22,
        fills: ["#6b7280"],
        strokes: [],
        characters: "Sign in to manage your MoneyGo account",
        fontSize: 14,
        fontWeight: 400,
        textAlignHorizontal: "CENTER",
      },
      {
        nodeId: "1:40",
        parentId: "1:10",
        nodeName: "Email Input",
        nodeType: "FRAME",
        depth: 2,
        x: 528,
        y: 362,
        width: 384,
        height: 48,
        fills: ["#f9fafb"],
        strokes: ["#d1d5db"],
        cornerRadius: 10,
      },
      {
        nodeId: "1:41",
        parentId: "1:40",
        nodeName: "Placeholder",
        nodeType: "TEXT",
        depth: 3,
        x: 544,
        y: 376,
        width: 240,
        height: 20,
        fills: ["#9ca3af"],
        strokes: [],
        characters: "Enter your email",
        fontSize: 14,
        fontWeight: 400,
        textAlignHorizontal: "LEFT",
      },
      {
        nodeId: "1:50",
        parentId: "1:10",
        nodeName: "Password Field",
        nodeType: "FRAME",
        depth: 2,
        x: 528,
        y: 428,
        width: 384,
        height: 48,
        fills: ["#f9fafb"],
        strokes: ["#d1d5db"],
        cornerRadius: 10,
      },
      {
        nodeId: "1:51",
        parentId: "1:50",
        nodeName: "Password Placeholder",
        nodeType: "TEXT",
        depth: 3,
        x: 544,
        y: 442,
        width: 220,
        height: 20,
        fills: ["#9ca3af"],
        strokes: [],
        characters: "Enter your password",
        fontSize: 14,
        fontWeight: 400,
        textAlignHorizontal: "LEFT",
      },
      {
        nodeId: "1:52",
        parentId: "1:50",
        nodeName: "Eye Icon",
        nodeType: "VECTOR",
        depth: 3,
        x: 878,
        y: 442,
        width: 18,
        height: 18,
        fills: ["#6b7280"],
        strokes: [],
      },
      {
        nodeId: "1:60",
        parentId: "1:10",
        nodeName: "Login Button",
        nodeType: "FRAME",
        depth: 2,
        x: 528,
        y: 512,
        width: 384,
        height: 48,
        fills: ["#10b981"],
        strokes: [],
        cornerRadius: 12,
      },
      {
        nodeId: "1:61",
        parentId: "1:60",
        nodeName: "Button Label",
        nodeType: "TEXT",
        depth: 3,
        x: 690,
        y: 526,
        width: 60,
        height: 20,
        fills: ["#ffffff"],
        strokes: [],
        characters: "Login",
        fontSize: 16,
        fontWeight: 600,
        textAlignHorizontal: "CENTER",
      },
      {
        nodeId: "1:70",
        parentId: "1:10",
        nodeName: "Forgot Password Link",
        nodeType: "TEXT",
        depth: 2,
        x: 528,
        y: 576,
        width: 160,
        height: 20,
        fills: ["#2563eb"],
        strokes: [],
        characters: "Forgot Password?",
        fontSize: 14,
        fontWeight: 500,
        textAlignHorizontal: "LEFT",
      },
      {
        nodeId: "1:80",
        parentId: "1:10",
        nodeName: "Sign Up Link",
        nodeType: "TEXT",
        depth: 2,
        x: 780,
        y: 576,
        width: 132,
        height: 20,
        fills: ["#2563eb"],
        strokes: [],
        characters: "Sign Up",
        fontSize: 14,
        fontWeight: 600,
        textAlignHorizontal: "RIGHT",
      },
    ],
  };

  const doc = convertFigmaExtractedFrameToEditorDocument(moneyGoFrame);
  assert.equal(doc.source, "figma");
  const validated = validateRedesignEditorDocument(doc);
  assert.equal(validated.elements.length, doc.elements.length);

  const card = doc.elements.find((el) => el.id === "figma-node-1_10");
  const logo = doc.elements.find((el) => el.id === "figma-node-1_20");
  const heading = doc.elements.find((el) => el.id === "figma-node-1_30");
  const subtitle = doc.elements.find((el) => el.id === "figma-node-1_31");
  const emailInput = doc.elements.find((el) => el.id === "figma-node-1_40");
  const passwordInput = doc.elements.find((el) => el.id === "figma-node-1_50");
  const loginButton = doc.elements.find((el) => el.id === "figma-node-1_60");
  const forgotPassword = doc.elements.find((el) => el.id === "figma-node-1_70");
  const signUp = doc.elements.find((el) => el.id === "figma-node-1_80");

  assert.equal(card?.type, "container");
  assert.equal(doc.reconstruction?.elementRoles?.["figma-node-1_10"], "card");
  assert.equal(doc.reconstruction?.borderColors?.["figma-node-1_10"], "#e5e7eb");

  assert.equal(logo?.type, "image");
  assert.equal(doc.reconstruction?.elementRoles?.["figma-node-1_20"], "logo");
  assert.equal(logo?.x, 620);
  assert.equal(logo?.y, 176);
  // Logo wordmark text inside Logo group must NOT leak out as a separate text node
  assert.equal(doc.elements.some((el) => el.type === "text" && el.text === "MoneyGo"), false);

  assert.equal(heading?.type, "text");
  assert.equal(heading?.alignment, "center");
  assert.equal(subtitle?.type, "text");

  assert.equal(emailInput?.type, "input");
  assert.equal(doc.reconstruction?.elementRoles?.["figma-node-1_40"], "input");
  assert.equal(emailInput?.alignment, "left");
  assert.equal(emailInput?.backgroundColor, "#f9fafb");
  assert.equal(doc.reconstruction?.borderColors?.["figma-node-1_40"], "#d1d5db");

  assert.equal(passwordInput?.type, "input");
  assert.equal(doc.reconstruction?.elementRoles?.["figma-node-1_50"], "input");
  assert.equal(passwordInput?.alignment, "left");

  assert.equal(loginButton?.type, "button");
  assert.equal(doc.reconstruction?.elementRoles?.["figma-node-1_60"], "cta");
  assert.equal(loginButton?.backgroundColor, "#10b981");
  assert.equal(doc.elements.filter((el) => el.type === "button").length, 1);

  assert.equal(forgotPassword?.type, "text");
  assert.equal(forgotPassword?.text, "Forgot Password?");
  assert.equal(forgotPassword?.alignment, "left");
  assert.equal(doc.reconstruction?.elementParents?.["figma-node-1_70"], "figma-node-1_10");
  assert.equal(signUp?.type, "text");
  assert.equal(signUp?.text, "Sign Up");
  assert.equal(signUp?.alignment, "right");
  assert.equal(doc.reconstruction?.elementParents?.["figma-node-1_80"], "figma-node-1_10");

  assert.equal(doc.reconstruction?.elementParents?.["figma-node-1_20"], "figma-node-1_10");
  assert.equal(doc.reconstruction?.elementParents?.["figma-node-1_30"], "figma-node-1_10");
  assert.equal(doc.reconstruction?.elementParents?.["figma-node-1_40"], "figma-node-1_10");
  assert.equal(doc.reconstruction?.elementParents?.["figma-node-1_50"], "figma-node-1_10");
  assert.equal(doc.reconstruction?.elementParents?.["figma-node-1_60"], "figma-node-1_10");
});

test("convertFigmaExtractedFrameToEditorDocument keeps MoneyGo full hierarchy (you@example.com, Forgot Password?, Sign Up) intact without turning transparent Form into a sub-card or inputs into buttons", () => {
  const fullMoneyGoFrame: FigmaExtractedFrameData = {
    fileKey: "MoneyGoFull1",
    fileName: "MoneyGo",
    rootNodeId: "0:1",
    rootNodeName: "MoneyGo Login",
    width: 1440,
    height: 900,
    backgroundColor: "#f3f4f6",
    nodes: [
      {
        nodeId: "0:1",
        nodeName: "MoneyGo Login",
        nodeType: "FRAME",
        depth: 0,
        x: 0,
        y: 0,
        width: 1440,
        height: 900,
        fills: ["#f3f4f6"],
        strokes: [],
      },
      {
        nodeId: "2:10",
        parentId: "0:1",
        nodeName: "Login Card",
        nodeType: "FRAME",
        depth: 1,
        x: 480,
        y: 80,
        width: 480,
        height: 740,
        fills: ["#ffffff"],
        strokes: ["#e5e7eb"],
        cornerRadius: 20,
      },
      {
        nodeId: "2:20",
        parentId: "2:10",
        nodeName: "MoneyGo",
        type: "GROUP",
        nodeType: "GROUP",
        depth: 2,
        x: 620,
        y: 124,
        width: 200,
        height: 44,
        fills: [],
        strokes: [],
      } as FigmaExtractedFrameData["nodes"][number],
      {
        nodeId: "2:21",
        parentId: "2:20",
        nodeName: "Mark",
        nodeType: "VECTOR",
        depth: 3,
        x: 620,
        y: 126,
        width: 36,
        height: 36,
        fills: ["#10b981"],
        strokes: [],
      },
      {
        nodeId: "2:22",
        parentId: "2:20",
        nodeName: "Wordmark",
        nodeType: "TEXT",
        depth: 3,
        x: 668,
        y: 130,
        width: 140,
        height: 30,
        fills: ["#0f766e"],
        strokes: [],
        characters: "MoneyGo",
        fontSize: 22,
        fontWeight: 700,
      },
      {
        nodeId: "2:30",
        parentId: "2:10",
        nodeName: "Welcome Back",
        nodeType: "TEXT",
        depth: 2,
        x: 528,
        y: 196,
        width: 384,
        height: 36,
        fills: ["#111827"],
        strokes: [],
        characters: "Welcome Back",
        fontSize: 28,
        fontWeight: 700,
        textAlignHorizontal: "CENTER",
      },
      {
        nodeId: "2:31",
        parentId: "2:10",
        nodeName: "Login to continue",
        nodeType: "TEXT",
        depth: 2,
        x: 528,
        y: 238,
        width: 384,
        height: 22,
        fills: ["#6b7280"],
        strokes: [],
        characters: "Login to continue",
        fontSize: 14,
        fontWeight: 400,
        textAlignHorizontal: "CENTER",
      },
      {
        nodeId: "2:35",
        parentId: "2:10",
        nodeName: "Form Container",
        nodeType: "FRAME",
        depth: 2,
        x: 528,
        y: 286,
        width: 384,
        height: 310,
        fills: [],
        strokes: [],
        layoutMode: "VERTICAL",
      },
      {
        nodeId: "2:39",
        parentId: "2:35",
        nodeName: "Email Label",
        nodeType: "TEXT",
        depth: 3,
        x: 528,
        y: 286,
        width: 384,
        height: 20,
        fills: ["#374151"],
        strokes: [],
        characters: "Email",
        fontSize: 14,
        fontWeight: 500,
        textAlignHorizontal: "LEFT",
      },
      {
        nodeId: "2:40",
        parentId: "2:35",
        nodeName: "Rectangle 4",
        nodeType: "FRAME",
        depth: 3,
        x: 528,
        y: 314,
        width: 384,
        height: 46,
        fills: ["#f1f5f9"],
        strokes: ["#d1d5db"],
        cornerRadius: 10,
      },
      {
        nodeId: "2:41",
        parentId: "2:40",
        nodeName: "Email Text",
        nodeType: "TEXT",
        depth: 4,
        x: 544,
        y: 327,
        width: 240,
        height: 20,
        fills: ["#94a3b8"],
        strokes: [],
        characters: "you@example.com",
        fontSize: 14,
        fontWeight: 400,
        textAlignHorizontal: "LEFT",
      },
      {
        nodeId: "2:48",
        parentId: "2:35",
        nodeName: "Password Label",
        nodeType: "TEXT",
        depth: 3,
        x: 528,
        y: 380,
        width: 140,
        height: 20,
        fills: ["#374151"],
        strokes: [],
        characters: "Password",
        fontSize: 14,
        fontWeight: 500,
        textAlignHorizontal: "LEFT",
      },
      {
        nodeId: "2:49",
        parentId: "2:35",
        nodeName: "Forgot Password",
        nodeType: "TEXT",
        depth: 3,
        x: 780,
        y: 380,
        width: 132,
        height: 20,
        fills: ["#0f766e"],
        strokes: [],
        characters: "Forgot Password?",
        fontSize: 13,
        fontWeight: 500,
        textAlignHorizontal: "RIGHT",
      },
      {
        nodeId: "2:50",
        parentId: "2:35",
        nodeName: "Group 5",
        nodeType: "GROUP",
        depth: 3,
        x: 528,
        y: 408,
        width: 384,
        height: 46,
        fills: [],
        strokes: [],
      },
      {
        nodeId: "2:51",
        parentId: "2:50",
        nodeName: "Input Rect",
        nodeType: "RECTANGLE",
        depth: 4,
        x: 528,
        y: 408,
        width: 384,
        height: 46,
        fills: ["#f8fafc"],
        strokes: ["#cbd5e1"],
        cornerRadius: 10,
      },
      {
        nodeId: "2:52",
        parentId: "2:50",
        nodeName: "Password Value",
        nodeType: "TEXT",
        depth: 4,
        x: 544,
        y: 421,
        width: 220,
        height: 20,
        fills: ["#94a3b8"],
        strokes: [],
        characters: "Enter your password",
        fontSize: 14,
        fontWeight: 400,
        textAlignHorizontal: "LEFT",
      },
      {
        nodeId: "2:60",
        parentId: "2:35",
        nodeName: "Frame 19",
        nodeType: "FRAME",
        depth: 3,
        x: 528,
        y: 486,
        width: 384,
        height: 48,
        fills: ["#10b981"],
        strokes: [],
        cornerRadius: 12,
      },
      {
        nodeId: "2:61",
        parentId: "2:60",
        nodeName: "Label",
        nodeType: "TEXT",
        depth: 4,
        x: 690,
        y: 500,
        width: 60,
        height: 20,
        fills: ["#ffffff"],
        strokes: [],
        characters: "Login",
        fontSize: 16,
        fontWeight: 600,
        textAlignHorizontal: "CENTER",
      },
      {
        nodeId: "2:70",
        parentId: "2:10",
        nodeName: "Account Prompt",
        nodeType: "TEXT",
        depth: 2,
        x: 580,
        y: 626,
        width: 190,
        height: 20,
        fills: ["#6b7280"],
        strokes: [],
        characters: "Don't have an account?",
        fontSize: 14,
        fontWeight: 400,
        textAlignHorizontal: "RIGHT",
      },
      {
        nodeId: "2:71",
        parentId: "2:10",
        nodeName: "Sign Up Link",
        nodeType: "TEXT",
        depth: 2,
        x: 778,
        y: 626,
        width: 72,
        height: 20,
        fills: ["#10b981"],
        strokes: [],
        characters: "Sign Up",
        fontSize: 14,
        fontWeight: 600,
        textAlignHorizontal: "LEFT",
      },
    ],
  };

  const doc = convertFigmaExtractedFrameToEditorDocument(fullMoneyGoFrame);
  validateRedesignEditorDocument(doc);

  const logo = doc.elements.find((e) => e.id === "figma-node-2_20");
  const formWrapper = doc.elements.find((e) => e.id === "figma-node-2_35");
  const emailInput = doc.elements.find((e) => e.id === "figma-node-2_40");
  const passwordInput = doc.elements.find((e) => e.id === "figma-node-2_50");
  const loginButton = doc.elements.find((e) => e.id === "figma-node-2_60");
  const forgotLink = doc.elements.find((e) => e.id === "figma-node-2_49");
  const signUpLink = doc.elements.find((e) => e.id === "figma-node-2_71");

  // Logo named "MoneyGo" (without "Logo" in name) still stays image role="logo"
  assert.equal(logo?.type, "image");
  assert.equal(doc.reconstruction?.elementRoles?.["figma-node-2_20"], "logo");

  // Transparent Form wrapper stays role="container" (never promoted to a card)
  assert.equal(formWrapper?.type, "container");
  assert.equal(doc.reconstruction?.elementRoles?.["figma-node-2_35"], "container");

  // Generic Rectangle / Group containing "you@example.com" & "Enter your password" remain inputs
  assert.equal(emailInput?.type, "input");
  assert.equal(emailInput?.text, "you@example.com");
  assert.equal(emailInput?.alignment, "left");
  assert.equal(passwordInput?.type, "input");
  assert.equal(passwordInput?.text, "Enter your password");
  assert.equal(doc.reconstruction?.borderColors?.["figma-node-2_50"], "#cbd5e1");

  // Links stay text, only Login becomes button
  assert.equal(forgotLink?.type, "text");
  assert.equal(signUpLink?.type, "text");
  assert.equal(loginButton?.type, "button");
  assert.equal(loginButton?.text, "Login");
  assert.equal(doc.elements.filter((e) => e.type === "button").length, 1);
});

test("convertFigmaExtractedFrameToEditorDocument preserves payment rows/logos and keeps dark-filled Promo Code / Enter UPI ID / CVV as inputs", () => {
  const checkoutFrame: FigmaExtractedFrameData = {
    fileKey: "MoneyGoPayTest",
    fileName: "MoneyGo Pay",
    rootNodeId: "0:1",
    rootNodeName: "MoneyGo Pay",
    width: 1440,
    height: 1020,
    backgroundColor: "#f3f4f6",
    nodes: [
      { nodeId: "0:1", nodeName: "MoneyGo Pay", nodeType: "FRAME", depth: 0, x: 0, y: 0, width: 1440, height: 1020, fills: ["#f3f4f6"], strokes: [] },
      { nodeId: "3:10", parentId: "0:1", nodeName: "Checkout Card", nodeType: "FRAME", depth: 1, x: 460, y: 60, width: 520, height: 900, fills: ["#ffffff"], strokes: ["#e5e7eb"], cornerRadius: 20 },
      { nodeId: "3:20", parentId: "3:10", nodeName: "Payment methods", nodeType: "TEXT", depth: 2, x: 500, y: 110, width: 240, height: 28, fills: ["#111827"], strokes: [], characters: "Payment methods", fontSize: 20, fontWeight: 700, textAlignHorizontal: "LEFT" },
      { nodeId: "3:30", parentId: "3:10", nodeName: "Saved Card Row", nodeType: "FRAME", depth: 2, x: 500, y: 156, width: 440, height: 64, fills: ["#f8fafc"], strokes: ["#e2e8f0"], cornerRadius: 12 },
      { nodeId: "3:31", parentId: "3:30", nodeName: "Card Logo", nodeType: "VECTOR", depth: 3, x: 516, y: 174, width: 36, height: 28, fills: ["#1d4ed8"], strokes: [], isImageAsset: true },
      { nodeId: "3:32", parentId: "3:30", nodeName: "Card Title", nodeType: "TEXT", depth: 3, x: 564, y: 164, width: 220, height: 20, fills: ["#334155"], strokes: [], characters: "Credit / Debit Card", fontSize: 13, fontWeight: 500, textAlignHorizontal: "LEFT" },
      { nodeId: "3:33", parentId: "3:30", nodeName: "Masked Card Number", nodeType: "TEXT", depth: 3, x: 564, y: 188, width: 240, height: 22, fills: ["#111827"], strokes: [], characters: "HDFC Visa •••• 4821", fontSize: 15, fontWeight: 600, textAlignHorizontal: "LEFT" },
      { nodeId: "3:40", parentId: "3:10", nodeName: "CVV Box", nodeType: "FRAME", depth: 2, x: 500, y: 240, width: 140, height: 44, fills: ["#1e293b"], strokes: [], cornerRadius: 8 },
      { nodeId: "3:41", parentId: "3:40", nodeName: "CVV Text", nodeType: "TEXT", depth: 3, x: 516, y: 252, width: 60, height: 20, fills: ["#94a3b8"], strokes: [], characters: "CVV", fontSize: 14, fontWeight: 400, textAlignHorizontal: "LEFT" },
      { nodeId: "3:50", parentId: "3:10", nodeName: "UPI Box", nodeType: "FRAME", depth: 2, x: 500, y: 310, width: 440, height: 48, fills: ["#1e293b"], strokes: [], cornerRadius: 10 },
      { nodeId: "3:51", parentId: "3:50", nodeName: "UPI Text", nodeType: "TEXT", depth: 3, x: 520, y: 324, width: 200, height: 20, fills: ["#cbd5e1"], strokes: [], characters: "Enter UPI ID", fontSize: 14, fontWeight: 400, textAlignHorizontal: "CENTER" },
      { nodeId: "3:60", parentId: "3:10", nodeName: "Promo Box", nodeType: "FRAME", depth: 2, x: 500, y: 374, width: 440, height: 48, fills: ["#1e293b"], strokes: [], cornerRadius: 10 },
      { nodeId: "3:61", parentId: "3:60", nodeName: "Promo Text", nodeType: "TEXT", depth: 3, x: 520, y: 388, width: 200, height: 20, fills: ["#cbd5e1"], strokes: [], characters: "Promo Code", fontSize: 14, fontWeight: 400, textAlignHorizontal: "CENTER" },
      { nodeId: "3:70", parentId: "3:10", nodeName: "Pay Later", nodeType: "FRAME", depth: 2, x: 500, y: 440, width: 440, height: 44, fills: ["#e2e8f0"], strokes: [], cornerRadius: 10 },
      { nodeId: "3:71", parentId: "3:70", nodeName: "Pay Later Label", nodeType: "TEXT", depth: 3, x: 640, y: 452, width: 160, height: 20, fills: ["#cbd5e1"], strokes: [], characters: "Pay Later", fontSize: 14, fontWeight: 500, textAlignHorizontal: "CENTER" },
      { nodeId: "3:80", parentId: "3:10", nodeName: "Cancel Order", nodeType: "FRAME", depth: 2, x: 500, y: 520, width: 200, height: 48, fills: ["#10b981"], strokes: [], cornerRadius: 12 },
      { nodeId: "3:81", parentId: "3:80", nodeName: "Cancel Text", nodeType: "TEXT", depth: 3, x: 540, y: 534, width: 120, height: 20, fills: ["#ffffff"], strokes: [], characters: "Cancel Order", fontSize: 15, fontWeight: 600, textAlignHorizontal: "CENTER" },
      { nodeId: "3:90", parentId: "3:10", nodeName: "Pay Primary", nodeType: "FRAME", depth: 2, x: 740, y: 520, width: 200, height: 48, fills: ["#10b981"], strokes: [], cornerRadius: 12 },
      { nodeId: "3:91", parentId: "3:90", nodeName: "Pay Text", nodeType: "TEXT", depth: 3, x: 790, y: 534, width: 100, height: 20, fills: ["#ffffff"], strokes: [], characters: "Pay ₹2,499", fontSize: 16, fontWeight: 700, textAlignHorizontal: "CENTER" },
    ],
  };

  const doc = convertFigmaExtractedFrameToEditorDocument(checkoutFrame);
  validateRedesignEditorDocument(doc);

  // Payment card section, logo, labels, and masked card digits are ALL preserved
  assert.ok(doc.elements.some((e) => e.text === "Payment methods"));
  assert.ok(doc.elements.some((e) => e.text === "Credit / Debit Card"));
  assert.ok(doc.elements.some((e) => e.text === "HDFC Visa •••• 4821"));
  assert.equal(doc.elements.find((e) => e.id === "figma-node-3_31")?.type, "image");

  // Dark-filled CVV, Enter UPI ID, Promo Code are ALL classified as inputs without appending "field"
  const cvv = doc.elements.find((e) => e.id === "figma-node-3_40");
  const upi = doc.elements.find((e) => e.id === "figma-node-3_50");
  const promo = doc.elements.find((e) => e.id === "figma-node-3_60");
  assert.equal(cvv?.type, "input");
  assert.equal(cvv?.text, "CVV");
  assert.equal(upi?.type, "input");
  assert.equal(upi?.text, "Enter UPI ID");
  assert.equal(promo?.type, "input");
  assert.equal(promo?.text, "Promo Code");

  // Button action intent roles distinguish primary CTA vs secondary Cancel vs disabled Pay Later
  assert.equal(doc.reconstruction?.elementRoles?.["figma-node-3_90"], "cta");
  assert.equal(doc.reconstruction?.elementRoles?.["figma-node-3_80"], "secondary-button");
  assert.equal(doc.reconstruction?.elementRoles?.["figma-node-3_70"], "disabled-button");
});
