import type { AuditIssue, ImprovementPlan } from "./audit";
import type { EditableElement, EditorDocument } from "./editor";
import type { ScreenshotMimeType } from "./design-input";

export type RedesignProposalStatus = "pending_review" | "approved" | "rejected" | "applied";
export type RedesignVariationStyle = "conservative" | "balanced" | "strong";

export interface EditorElementMatch {
  issueId: string;
  elementId: string;
  elementLabel: string;
  elementType: EditableElement["type"];
  text?: string;
  geometry: Pick<EditableElement, "x" | "y" | "width" | "height">;
  relevance: number;
  confidence: "high" | "medium" | "low";
  reason: string;
  evidenceRelationship: string;
  supportedProperties: (keyof EditableElement)[];
}

export interface RedesignRequest {
  projectId: string;
  designInputId: string;
  sourceIssueIds: string[];
  issues: AuditIssue[];
  improvementPlan: ImprovementPlan;
  constraints: string[];
  currentEditorDocument?: EditorDocument;
}

export interface ProposedEditorChange {
  id: string;
  operation: "add" | "update" | "remove";
  elementId: string;
  before?: Partial<EditableElement>;
  after?: Partial<EditableElement>;
  changedProperties: (keyof EditableElement)[];
  reason: string;
}

export interface RedesignProposal {
  id: string;
  variationId?: string;
  variationStyle?: RedesignVariationStyle;
  projectId: string;
  designInputId: string;
  sourceIssueIds: string[];
  title: string;
  summary: string;
  rationale: string;
  expectedBenefit: string;
  affectedRegions: string[];
  affectedElementIds: string[];
  elementMatches?: EditorElementMatch[];
  changes: ProposedEditorChange[];
  confidence?: number;
  status: RedesignProposalStatus;
  limitations: string[];
  createdAt: string;
}

export interface RedesignImage {
  fileName: string;
  mimeType: ScreenshotMimeType;
  sizeBytes: number;
  bytes: Uint8Array;
}
