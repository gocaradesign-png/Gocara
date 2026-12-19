import type { EditorDocumentSource } from "./editor.ts";

export const CODE_TARGETS = [
  "html-css",
  "react-css",
  "react-tailwind",
  "nextjs-ts",
  "flutter-dart",
  "android-xml",
] as const;

export type CodeTarget = (typeof CODE_TARGETS)[number];

export type CodeFramework =
  | "HTML + CSS"
  | "React + CSS"
  | "React + Tailwind"
  | "Next.js + TypeScript"
  | "Flutter + Dart"
  | "Android XML";

export type CodeGenerationStatus =
  | "unavailable"
  | "ready"
  | "generating"
  | "generated"
  | "outdated"
  | "failed";

export interface CodeFile {
  path: string;
  language: "html" | "css" | "tsx" | "ts" | "dart" | "xml" | "json" | "markdown";
  label: string;
  content: string;
}

export interface DesignTokenBundle {
  colors: {
    canvasBackground?: string;
    surface?: string;
    primary?: string;
    secondary?: string;
    accent?: string;
    text?: string;
    mutedText?: string;
    border?: string;
    success?: string;
    warning?: string;
    error?: string;
    interactiveStates: {
      hoverBackground?: string;
      focusOutline?: string;
      disabledBackground?: string;
    };
    palette: Array<{ name: string; hex: string; role: string; usageCount: number }>;
  };
  typography: {
    fontFamily: string;
    scale: Array<{
      role: "headingXL" | "headingL" | "headingM" | "body" | "caption";
      fontSizePx: number;
      fontWeight: number;
      lineHeight: number;
      letterSpacingEm?: string;
    }>;
  };
  spacing: {
    valuesPx: number[];
    named: Partial<Record<"xs" | "sm" | "md" | "lg" | "xl", number>>;
    paddingValuesPx: number[];
    marginValuesPx: number[];
    gapValuesPx: number[];
  };
  radius: {
    valuesPx: number[];
    named: Partial<Record<"sm" | "md" | "lg" | "full", number>>;
  };
  borders: Array<{
    elementId: string;
    widthPx: number;
    color: string;
    style: "solid" | "dashed";
  }>;
  shadows: Array<{
    elementId: string;
    value: string;
  }>;
  dimensions: {
    buttons: Array<{ id: string; label: string; widthPx: number; heightPx: number }>;
    inputs: Array<{ id: string; label: string; widthPx: number; heightPx: number }>;
    cards: Array<{ id: string; widthPx: number; heightPx: number }>;
    images: Array<{ id: string; label: string; widthPx: number; heightPx: number }>;
    sections: Array<{ id: string; widthPx: number; heightPx: number }>;
  };
  layout: {
    containerWidthPx: number;
    containerHeightPx: number;
    alignments: Array<"left" | "center" | "right">;
    paddingsPx: number[];
    marginsPx: number[];
  };
}

export type ComponentHandoffKind =
  | "Page"
  | "Header"
  | "Navigation"
  | "Hero"
  | "Section"
  | "Card"
  | "Button"
  | "Input"
  | "Form"
  | "Badge"
  | "Footer"
  | "Image"
  | "TextBlock"
  | "Container";

export interface ComponentHandoff {
  id: string;
  name: string;
  kind: ComponentHandoffKind;
  elementId: string;
  figmaNodeId?: string;
  dimensions: {
    widthPx: number;
    heightPx: number;
    paddingPx?: number;
    marginPx?: number;
    alignment?: "left" | "center" | "right";
  };
  typography?: {
    fontFamily: string;
    fontSizePx: number;
    fontWeight: number;
    lineHeight: number;
    color?: string;
  };
  colors: {
    color?: string;
    backgroundColor?: string;
    borderColor?: string;
  };
  border?: {
    widthPx: number;
    color: string;
    style: "solid" | "dashed";
  };
  radiusPx?: number;
  shadow?: string;
  states: string[];
  children: ComponentHandoff[];
  responsiveNotes: string[];
  accessibilityNotes: string[];
  assetMetadata?: {
    preserved: true;
    role: string;
    label: string;
    needsManualSupply: boolean;
  };
}

export interface ResponsiveBehavior {
  evidenceStatus: "available" | "partial" | "not-available";
  summary: string;
  desktopBehavior: string;
  tabletBehavior: string;
  mobileBehavior: string;
  behaviors: Array<{
    rule: string;
    source: "evidence-backed" | "platform-adaptation" | "unknown";
  }>;
}

export interface AccessibilityHandoff {
  contrastStatus: "pass" | "warning" | "unknown";
  contrastSummary: string;
  semanticRecommendations: string[];
  keyboardAndFocusNotes: string[];
  targetSizeChecks: Array<{
    elementId: string;
    label: string;
    heightPx: number;
    passesMinimum: boolean;
  }>;
  readableTypographyPass: boolean;
  imageAltRequirements: Array<{
    elementId: string;
    label: string;
    requirement: string;
  }>;
}

export interface DeveloperHandoff {
  projectId: string;
  projectName: string;
  source: EditorDocumentSource;
  approvedSnapshotId: string;
  approvedRevision: number;
  approvedDesignHash: string;
  validationStatus: "passed" | "failed" | "pending";
  auditScore: number;
  validatedAt: string;
  tokens: DesignTokenBundle;
  tokensCss: string;
  tokensJson: string;
  componentTree: ComponentHandoff[];
  components: ComponentHandoff[];
  responsive: ResponsiveBehavior;
  accessibility: AccessibilityHandoff;
  limitations: string[];
}

export interface CodeGenerationRequest {
  projectId: string;
  designVersion: number;
  target: CodeTarget;
}

export interface CodeGenerationResult {
  allowed: boolean;
  status: CodeGenerationStatus;
  reason?: string;
  projectId: string;
  projectName: string;
  target: CodeTarget;
  framework: CodeFramework;
  approvedSnapshotId?: string;
  approvedRevision?: number;
  approvedDesignHash?: string;
  generatedCodeVersion?: string;
  generatedAt: string;
  validatedIndicator?: "Generated from validated approvedDesign";
  files: CodeFile[];
  handoff?: DeveloperHandoff;
  limitations: string[];
}

export interface CodeGenerationRecord {
  id: string;
  projectId: string;
  userId: string;
  target: CodeTarget;
  approvedSnapshotId: string;
  approvedRevision: number;
  approvedDesignHash: string;
  generatedCodeVersion: string;
  fileCount: number;
  status: "generated" | "failed";
  errorMessage?: string;
  generatedAt: string;
}
