import type {
  CodeFile,
  CodeFramework,
  CodeGenerationResult,
  CodeGenerationStatus,
  CodeTarget,
  ComponentHandoff,
  DeveloperHandoff,
} from "../domain/code-generation.ts";
import { computeFigmaDocumentHash } from "../figma/sync-status.ts";
import type { DesignArtifactSnapshot, DesignValidationReport } from "../workspace/dual-pane-helpers.ts";
import { generateUxAuditExportBundle } from "../workspace/ux-audit-export.ts";
import { buildDeveloperHandoff } from "./developer-handoff.ts";

export const CODE_TARGET_FRAMEWORK: Record<CodeTarget, CodeFramework> = {
  "html-css": "HTML + CSS",
  "react-css": "React + CSS",
  "react-tailwind": "React + Tailwind",
  "nextjs-ts": "Next.js + TypeScript",
  "flutter-dart": "Flutter + Dart",
  "android-xml": "Android XML",
};

const TARGET_RUN_INSTRUCTIONS: Record<CodeTarget, string> = {
  "html-css": "Open `index.html` directly in any browser or serve the directory with `npx serve .`.",
  "react-css": "Copy `src/` into a Vite or React 18/19 TypeScript app and render `<App />`.",
  "react-tailwind": "Copy `src/` into a React + Tailwind CSS project and import `./styles/tokens.css` in your entry file.",
  "nextjs-ts": "Drop `app/`, `components/`, and `lib/` into a Next.js App Router + Tailwind project and run `npm run dev`.",
  "flutter-dart": "Copy `lib/` into a Flutter project (`flutter create .`) and run `flutter run`.",
  "android-xml": "Copy `res/` files into `app/src/main/res/` in your Android Studio project.",
};

function renderComponentTreeAscii(nodes: ReadonlyArray<ComponentHandoff>, prefix = ""): string[] {
  const lines: string[] = [];
  nodes.forEach((node, index) => {
    const isLast = index === nodes.length - 1;
    const branch = prefix === "" ? "" : isLast ? "└── " : "├── ";
    lines.push(`${prefix}${branch}${node.name}`);
    if (node.children.length > 0) {
      const nextPrefix = prefix === "" ? " " : `${prefix}${isLast ? "    " : "│   "}`;
      lines.push(...renderComponentTreeAscii(node.children, nextPrefix));
    }
  });
  return lines;
}

function buildReadmeFile(params: {
  projectName: string;
  target: CodeTarget;
  framework: CodeFramework;
  handoff: DeveloperHandoff;
  generatedCodeVersion: string;
  generatedAt: string;
  limitations: string[];
}): CodeFile {
  const { projectName, target, framework, handoff, generatedCodeVersion, generatedAt, limitations } = params;
  const treeLines = renderComponentTreeAscii(handoff.componentTree);
  const spacingLine =
    handoff.tokens.spacing.valuesPx.length > 0
      ? handoff.tokens.spacing.valuesPx.map((v) => `${v}px`).join(", ")
      : "Derived cleanly per element";
  const radiusLine =
    handoff.tokens.radius.valuesPx.length > 0
      ? handoff.tokens.radius.valuesPx.map((v) => `${v}px`).join(", ")
      : "None extracted";

  const content = [
    `# ${projectName} — Gocara Developer Handoff`,
    ``,
    `Generated from Gocara Approved Design`,
    `- **Design Version:** Revision ${handoff.approvedRevision} (\`${handoff.approvedSnapshotId}\`)`,
    `- **Design Hash:** \`${handoff.approvedDesignHash}\``,
    `- **Code Version:** \`${generatedCodeVersion}\``,
    `- **Validation Status:** ${handoff.validationStatus === "passed" ? "Passed" : "Pending"} (Score: ${handoff.auditScore}/100)`,
    `- **Target:** ${framework} (\`${target}\`)`,
    `- **Generated At:** ${generatedAt}`,
    ``,
    `## How to Run`,
    TARGET_RUN_INSTRUCTIONS[target],
    ``,
    `## Design Tokens`,
    `- **Canvas Background:** \`${handoff.tokens.colors.canvasBackground ?? "none"}\``,
    `- **Surface:** \`${handoff.tokens.colors.surface ?? "none"}\``,
    `- **Primary:** \`${handoff.tokens.colors.primary ?? "none"}\``,
    `- **Text:** \`${handoff.tokens.colors.text ?? "none"}\``,
    `- **Spacing Values (Exact):** ${spacingLine}`,
    `- **Border Radii:** ${radiusLine}`,
    ``,
    `See \`design-tokens/tokens.json\` and \`design-tokens/tokens.css\` for complete machine-readable tokens.`,
    ``,
    `## Component Structure`,
    "```text",
    ...treeLines,
    "```",
    ``,
    `## Accessibility Notes`,
    `- **Contrast:** ${handoff.accessibility.contrastSummary}`,
    ...handoff.accessibility.targetSizeChecks.map(
      (t) => `- **Target Size (${t.label}):** ${t.heightPx}px (${t.passesMinimum ? "Passes >= 44px" : "Needs >= 44px review"})`,
    ),
    ...handoff.accessibility.semanticRecommendations.map((note) => `- ${note}`),
    ``,
    `## Responsive Behavior`,
    `- ${handoff.responsive.summary}`,
    `- **Desktop:** ${handoff.responsive.desktopBehavior}`,
    `- **Tablet:** ${handoff.responsive.tabletBehavior}`,
    `- **Mobile:** ${handoff.responsive.mobileBehavior}`,
    ``,
    `## Known Limitations`,
    ...(limitations.length > 0
      ? limitations.map((l) => `- ${l}`)
      : ["- All approved elements and tokens were represented deterministically for this target."]),
    ``,
  ].join("\n");

  return {
    path: "README.md",
    language: "markdown",
    label: "Project README",
    content,
  };
}

function buildAssetsManifestFile(handoff: DeveloperHandoff): CodeFile | null {
  const imageComponents = handoff.components.filter((c) => c.kind === "Image" && c.assetMetadata);
  if (imageComponents.length === 0) return null;

  const lines = [
    `# Preserved Image & Brand Assets`,
    ``,
    `Gocara preserves real brand/logo and image references without substituting synthetic placeholders.`,
    `Supply the verified production asset binaries listed below in your project assets directory:`,
    ``,
    ...imageComponents.map(
      (c) =>
        `- **${c.assetMetadata!.label}** (Role: \`${c.assetMetadata!.role}\`, Element: \`${c.elementId}\`, Size: ${c.dimensions.widthPx}×${c.dimensions.heightPx}px) — ${c.accessibilityNotes[0] ?? "Provide asset and alt text manually."}`,
    ),
    ``,
  ];

  return {
    path: "assets/ASSETS.md",
    language: "markdown",
    label: "Asset Handoff Manifest",
    content: lines.join("\n"),
  };
}

function toSafeXmlText(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "\\'");
}

function buildAndroidStringsXml(handoff: DeveloperHandoff): CodeFile {
  const items: string[] = [
    `<string name="app_name">${toSafeXmlText(handoff.projectName)}</string>`,
  ];
  let idx = 1;
  for (const comp of handoff.components) {
    if (comp.kind === "Button" || comp.kind === "Hero" || comp.kind === "TextBlock") {
      const label = comp.name.includes(":") ? comp.name.split(":").slice(1).join(":").trim() : comp.name;
      if (label) {
        items.push(`<string name="label_item_${idx}">${toSafeXmlText(label)}</string>`);
        idx += 1;
      }
    }
  }
  return {
    path: "res/values/strings.xml",
    language: "xml",
    label: "Android Strings",
    content: [
      `<?xml version="1.0" encoding="utf-8"?>`,
      `<resources>`,
      ...items.map((line) => `    ${line}`),
      `</resources>`,
      ``,
    ].join("\n"),
  };
}

function buildTargetFiles(params: {
  target: CodeTarget;
  baseFiles: ReadonlyArray<{ path: string; language: string; label: string; content: string }>;
  handoff: DeveloperHandoff;
}): CodeFile[] {
  const { target, baseFiles, handoff } = params;
  const files: CodeFile[] = [];

  if (target === "html-css") {
    for (const f of baseFiles) {
      files.push({
        path: f.path,
        language: f.language as CodeFile["language"],
        label: f.label,
        content: f.content,
      });
    }
  } else if (target === "react-css") {
    const tsxBase = baseFiles.find((f) => f.language === "tsx");
    const cssBase = baseFiles.find((f) => f.language === "css");
    files.push({
      path: "src/App.tsx",
      language: "tsx",
      label: "React App Entry",
      content: (tsxBase?.content ?? "").replace("./Screen.css", "./styles/Screen.css"),
    });
    files.push({
      path: "src/styles/Screen.css",
      language: "css",
      label: "Component Stylesheet",
      content: cssBase?.content ?? "",
    });
    files.push({
      path: "src/components/DesignSection.tsx",
      language: "tsx",
      label: "Reusable Section Primitive",
      content: [
        `import React from "react";`,
        ``,
        `export interface DesignSectionProps {`,
        `  title?: string;`,
        `  children: React.ReactNode;`,
        `}`,
        ``,
        `export function DesignSection({ title, children }: DesignSectionProps) {`,
        `  return (`,
        `    <section className="gc-card" aria-label={title}>`,
        `      {title ? <h2 style={{ marginTop: 0 }}>{title}</h2> : null}`,
        `      {children}`,
        `    </section>`,
        `  );`,
        `}`,
        ``,
      ].join("\n"),
    });
    files.push({
      path: "src/styles/tokens.css",
      language: "css",
      label: "Design Tokens CSS",
      content: handoff.tokensCss,
    });
  } else if (target === "react-tailwind") {
    const twBase = baseFiles[0];
    files.push({
      path: "src/App.tsx",
      language: "tsx",
      label: "React + Tailwind Entry",
      content: twBase?.content ?? "",
    });
    const primaryBtn = handoff.components.find((c) => c.kind === "Button");
    const btnBg = primaryBtn?.colors.backgroundColor ?? handoff.tokens.colors.primary ?? "#111622";
    const btnInk = primaryBtn?.colors.color ?? "#FFFFFF";
    const btnHeight = primaryBtn?.dimensions.heightPx ?? 44;
    const btnRadius = primaryBtn?.radiusPx ?? 8;
    files.push({
      path: "src/components/ActionButton.tsx",
      language: "tsx",
      label: "Accessible Button Component",
      content: [
        `import React from "react";`,
        ``,
        `export interface ActionButtonProps {`,
        `  label: string;`,
        `  onClick?: () => void;`,
        `}`,
        ``,
        `export function ActionButton({ label, onClick }: ActionButtonProps) {`,
        `  return (`,
        `    <button`,
        `      type="button"`,
        `      onClick={onClick}`,
        `      className="inline-flex items-center justify-center font-semibold bg-[${btnBg}] text-[${btnInk}] min-h-[${btnHeight}px] rounded-[${btnRadius}px] px-4 focus-visible:outline-2 focus-visible:outline-offset-2"`,
        `    >`,
        `      {label}`,
        `    </button>`,
        `  );`,
        `}`,
        ``,
      ].join("\n"),
    });
    files.push({
      path: "src/styles/tokens.css",
      language: "css",
      label: "CSS Variables",
      content: handoff.tokensCss,
    });
  } else if (target === "nextjs-ts") {
    const pageBase = baseFiles.find((f) => f.path === "app/page.tsx");
    const globalsBase = baseFiles.find((f) => f.path === "app/globals.css");
    files.push({
      path: "app/page.tsx",
      language: "tsx",
      label: "Next.js App Page",
      content: pageBase?.content ?? "",
    });
    files.push({
      path: "app/globals.css",
      language: "css",
      label: "Global CSS Tokens",
      content: `${globalsBase?.content ?? ""}\n\n${handoff.tokensCss}\n`,
    });
    files.push({
      path: "components/ApprovedDesignView.tsx",
      language: "tsx",
      label: "Reusable Approved View",
      content: [
        `import React from "react";`,
        `import { DESIGN_TOKENS } from "../lib/design-tokens";`,
        ``,
        `export function ApprovedDesignView({ children }: { children: React.ReactNode }) {`,
        `  return (`,
        `    <main`,
        `      style={{`,
        `        maxWidth: DESIGN_TOKENS.layout.containerWidthPx,`,
        `        margin: "0 auto",`,
        `        backgroundColor: DESIGN_TOKENS.colors.canvasBackground ?? "#FFFFFF",`,
        `      }}`,
        `    >`,
        `      {children}`,
        `    </main>`,
        `  );`,
        `}`,
        ``,
      ].join("\n"),
    });
    files.push({
      path: "lib/design-tokens.ts",
      language: "ts",
      label: "Typed Design Tokens",
      content: `export const DESIGN_TOKENS = ${handoff.tokensJson} as const;\n`,
    });
  } else if (target === "flutter-dart") {
    const mainDart = baseFiles[0];
    const primaryHex = (handoff.tokens.colors.primary ?? "#111622").replace("#", "").toUpperCase();
    const bgHex = (handoff.tokens.colors.canvasBackground ?? "#FFFFFF").replace("#", "").toUpperCase();
    const textHex = (handoff.tokens.colors.text ?? "#111622").replace("#", "").toUpperCase();
    files.push({
      path: "lib/main.dart",
      language: "dart",
      label: "Flutter Entry",
      content: mainDart?.content ?? "",
    });
    files.push({
      path: "lib/theme/design_tokens.dart",
      language: "dart",
      label: "Flutter Theme Tokens",
      content: [
        `import 'package:flutter/material.dart';`,
        ``,
        `class GocaraDesignTokens {`,
        `  static const Color canvasBackground = Color(0xFF${bgHex});`,
        `  static const Color primaryColor = Color(0xFF${primaryHex});`,
        `  static const Color primaryText = Color(0xFF${textHex});`,
        ...handoff.tokens.spacing.valuesPx.map(
          (val, idx) => `  static const double space${idx + 1} = ${val.toFixed(1)};`,
        ),
        ``,
        `  static ThemeData buildTheme() {`,
        `    return ThemeData(`,
        `      useMaterial3: true,`,
        `      scaffoldBackgroundColor: canvasBackground,`,
        `      colorScheme: ColorScheme.fromSeed(seedColor: primaryColor),`,
        `    );`,
        `  }`,
        `}`,
        ``,
      ].join("\n"),
    });
    files.push({
      path: "lib/screens/approved_screen.dart",
      language: "dart",
      label: "Approved Screen Wrapper",
      content: [
        `import 'package:flutter/material.dart';`,
        `import '../theme/design_tokens.dart';`,
        ``,
        `class ApprovedScreenScaffold extends StatelessWidget {`,
        `  final Widget body;`,
        `  const ApprovedScreenScaffold({super.key, required this.body});`,
        ``,
        `  @override`,
        `  Widget build(BuildContext context) {`,
        `    return Scaffold(`,
        `      backgroundColor: GocaraDesignTokens.canvasBackground,`,
        `      body: SafeArea(child: body),`,
        `    );`,
        `  }`,
        `}`,
        ``,
      ].join("\n"),
    });
    files.push({
      path: "lib/widgets/design_components.dart",
      language: "dart",
      label: "Reusable Flutter Widgets",
      content: [
        `import 'package:flutter/material.dart';`,
        `import '../theme/design_tokens.dart';`,
        ``,
        `class ApprovedActionButton extends StatelessWidget {`,
        `  final String label;`,
        `  final VoidCallback? onPressed;`,
        `  final double minHeight;`,
        `  const ApprovedActionButton({`,
        `    super.key,`,
        `    required this.label,`,
        `    this.onPressed,`,
        `    this.minHeight = ${(handoff.tokens.dimensions.buttons[0]?.heightPx ?? 44).toFixed(1)},`,
        `  });`,
        ``,
        `  @override`,
        `  Widget build(BuildContext context) {`,
        `    return SizedBox(`,
        `      height: minHeight,`,
        `      child: ElevatedButton(`,
        `        style: ElevatedButton.styleFrom(backgroundColor: GocaraDesignTokens.primaryColor),`,
        `        onPressed: onPressed ?? () {},`,
        `        child: Text(label),`,
        `      ),`,
        `    );`,
        `  }`,
        `}`,
        ``,
      ].join("\n"),
    });
  } else if (target === "android-xml") {
    const layoutXml = baseFiles.find((f) => f.path.endsWith("activity_main.xml"));
    const colorsXml = baseFiles.find((f) => f.path.endsWith("colors.xml"));
    const dimensXml = baseFiles.find((f) => f.path.endsWith("dimens.xml"));
    files.push({
      path: "res/layout/activity_main.xml",
      language: "xml",
      label: "Android Main Layout",
      content: layoutXml?.content ?? "",
    });
    files.push({
      path: "res/values/colors.xml",
      language: "xml",
      label: "Android Color Tokens",
      content: colorsXml?.content ?? "",
    });
    files.push({
      path: "res/values/dimens.xml",
      language: "xml",
      label: "Android Dimension Tokens",
      content: dimensXml?.content ?? "",
    });
    files.push(buildAndroidStringsXml(handoff));
  }

  return files;
}

export interface CanonicalCodegenGateResult {
  allowed: boolean;
  status: CodeGenerationStatus;
  reason?: string;
}

export function validateCanonicalApprovalForCodegen(params: {
  approvedDesign: DesignArtifactSnapshot | null;
  validationReport: DesignValidationReport | null;
  updatedDesign?: DesignArtifactSnapshot | null;
}): CanonicalCodegenGateResult {
  const { approvedDesign, validationReport, updatedDesign } = params;
  if (!approvedDesign || !validationReport || validationReport.validationFailed || !validationReport.summary.passed) {
    return {
      allowed: false,
      status: "unavailable",
      reason: "Approve and validate your design before generating production code.",
    };
  }

  if (
    validationReport.approvedSnapshotId !== approvedDesign.id ||
    validationReport.approvedRevision !== approvedDesign.revision
  ) {
    return {
      allowed: false,
      status: "outdated",
      reason: "Approve and validate your latest design before generating production code.",
    };
  }

  if (updatedDesign) {
    const approvedHash = computeFigmaDocumentHash(approvedDesign.document);
    const updatedHash = computeFigmaDocumentHash(updatedDesign.document);
    if (updatedDesign.revision !== approvedDesign.revision || approvedHash !== updatedHash) {
      return {
        allowed: false,
        status: "outdated",
        reason: "Unapproved edits exist in Updated Design. Approve and validate before generating code.",
      };
    }
  }

  return {
    allowed: true,
    status: "ready",
  };
}

export function resolveCodeGenerationStatus(params: {
  approvedDesign: DesignArtifactSnapshot | null;
  validationReport: DesignValidationReport | null;
  updatedDesign?: DesignArtifactSnapshot | null;
  isGenerating?: boolean;
  generationError?: string | null;
  lastGenerated?: {
    target: CodeTarget;
    approvedSnapshotId?: string;
    approvedRevision?: number;
    approvedDesignHash?: string;
  } | null;
  selectedTarget: CodeTarget;
}): CodeGenerationStatus {
  if (params.isGenerating) return "generating";
  if (params.generationError) return "failed";

  const gate = validateCanonicalApprovalForCodegen({
    approvedDesign: params.approvedDesign,
    validationReport: params.validationReport,
    updatedDesign: params.updatedDesign,
  });
  if (!gate.allowed || !params.approvedDesign) {
    return params.lastGenerated ? "outdated" : gate.status;
  }

  if (params.lastGenerated && params.lastGenerated.target === params.selectedTarget) {
    const currentHash = computeFigmaDocumentHash(params.approvedDesign.document);
    if (
      params.lastGenerated.approvedSnapshotId !== params.approvedDesign.id ||
      params.lastGenerated.approvedRevision !== params.approvedDesign.revision ||
      params.lastGenerated.approvedDesignHash !== currentHash
    ) {
      return "outdated";
    }
    return "generated";
  }

  return "ready";
}

/**
 * Generates deterministic multi-file production code + complete Developer Handoff strictly from
 * canonical validated approvedDesign. Never modifies score or design state.
 */
export function generateProductionCodePackage(params: {
  projectId: string;
  projectName: string;
  target: CodeTarget;
  approvedDesign: DesignArtifactSnapshot | null;
  validationReport: DesignValidationReport | null;
  updatedDesign?: DesignArtifactSnapshot | null;
  generatedAt?: string;
}): CodeGenerationResult {
  const {
    projectId,
    projectName,
    target,
    approvedDesign,
    validationReport,
    updatedDesign,
  } = params;
  const generatedAt = params.generatedAt ?? new Date().toISOString();
  const framework = CODE_TARGET_FRAMEWORK[target];

  const gate = validateCanonicalApprovalForCodegen({
    approvedDesign,
    validationReport,
    updatedDesign,
  });

  if (!gate.allowed || !approvedDesign || !validationReport) {
    return {
      allowed: false,
      status: gate.status,
      reason: gate.reason,
      projectId,
      projectName,
      target,
      framework,
      generatedAt,
      files: [],
      limitations: [],
    };
  }

  const baseExport = generateUxAuditExportBundle({
    approvedDesign,
    validationReport,
    format: target,
    componentTitle: projectName,
  });

  if (!baseExport.allowed) {
    return {
      allowed: false,
      status: "unavailable",
      reason: baseExport.reason ?? "Approve and validate your design before generating production code.",
      projectId,
      projectName,
      target,
      framework,
      generatedAt,
      files: [],
      limitations: baseExport.limitations,
    };
  }

  const handoff = buildDeveloperHandoff({
    projectId,
    projectName,
    approvedDesign,
    validationReport,
  });

  const combinedLimitations = [...new Set([...baseExport.limitations, ...handoff.limitations])];
  const generatedCodeVersion = `v${approvedDesign.revision}-${handoff.approvedDesignHash.slice(0, 8)}`;

  const projectFiles = buildTargetFiles({
    target,
    baseFiles: baseExport.files,
    handoff,
  });

  // Always include design-tokens + README.md (+ assets manifest if image/logo assets present)
  projectFiles.push(
    {
      path: "design-tokens/tokens.json",
      language: "json",
      label: "Design Tokens JSON",
      content: handoff.tokensJson,
    },
    {
      path: "design-tokens/tokens.css",
      language: "css",
      label: "Design Tokens CSS",
      content: handoff.tokensCss,
    },
  );

  const assetManifest = buildAssetsManifestFile(handoff);
  if (assetManifest) {
    projectFiles.push(assetManifest);
  }

  projectFiles.push(
    buildReadmeFile({
      projectName,
      target,
      framework,
      handoff,
      generatedCodeVersion,
      generatedAt,
      limitations: combinedLimitations,
    }),
  );

  return {
    allowed: true,
    status: "generated",
    projectId,
    projectName,
    target,
    framework,
    approvedSnapshotId: approvedDesign.id,
    approvedRevision: approvedDesign.revision,
    approvedDesignHash: handoff.approvedDesignHash,
    generatedCodeVersion,
    generatedAt,
    validatedIndicator: "Generated from validated approvedDesign",
    files: projectFiles,
    handoff,
    limitations: combinedLimitations,
  };
}
