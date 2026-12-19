import type { AuditIssue } from "./audit.ts";
import type {
  DesignGoalScore,
  RecommendedVisualSystem,
  VisualStyleArchetype,
} from "./design-recommendation.ts";
import type { EditorDocument } from "./editor.ts";
import type { DualPaneFixItem, StructuredDesignChange } from "../workspace/dual-pane-helpers.ts";

export type AiRedesignChangeCategory =
  | "color"
  | "typography"
  | "spacing"
  | "component"
  | "layout"
  | "hierarchy"
  | "accessibility"
  | "branding";

export type AiRedesignAllowedProperty =
  | "backgroundColor"
  | "color"
  | "borderColor"
  | "fontSize"
  | "fontWeight"
  | "borderRadius"
  | "padding"
  | "height"
  | "alignment";

export interface AiVisualRedesignRequest {
  projectId: string;
  auditId: string;
  inputType: "figma" | "website" | "screenshot";
  document: EditorDocument;
  issues: AuditIssue[];
  selectedVisualSystem: RecommendedVisualSystem;
  selectedDirection: {
    alternativeId?: string;
    label: string;
    archetype: VisualStyleArchetype;
    paletteRolesSummary: string;
    whyThisDirection?: string;
  };
  designGoals: DesignGoalScore[];
  existingFixes: DualPaneFixItem[];
  accessibilityConstraints: {
    minBodyContrastRatio: number;
    minCtaContrastRatio: number;
    minInteractiveHeightPx: number;
    minReadableFontPx: number;
  };
  pageMetadata: {
    projectName: string;
    pageTitle?: string;
    sourceLabel?: string;
    width: number;
    height: number;
  };
}

export interface ProposedAiRedesignChange {
  id: string;
  category: AiRedesignChangeCategory;
  targetElementId: string;
  targetElementLabel?: string;
  property: AiRedesignAllowedProperty | string;
  before?: string | number;
  after: string | number;
  reason: string;
  relatedIssueId?: string;
  confidence: number;
}

export interface PlannedAiRedesignChange extends ProposedAiRedesignChange {
  targetElementLabel: string;
  property: AiRedesignAllowedProperty;
  before: string | number;
  status: "accepted" | "rejected";
  rejectionReason?: string;
  priorityRank: number;
  structuredChange?: StructuredDesignChange;
}

export interface AiVisualRedesignPlanResult {
  redesignId: string;
  selectedDirectionLabel: string;
  selectedVisualSystemId: string;
  provider: {
    id: string;
    mode: "openai-structured" | "deterministic-fallback";
    usedFallback: boolean;
    warningMessage?: string;
  };
  acceptedChanges: PlannedAiRedesignChange[];
  rejectedChanges: PlannedAiRedesignChange[];
  redesignedDocument: EditorDocument;
  summary: string;
  generatedAt: string;
}
