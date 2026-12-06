export type ImprovementStatus = "draft" | "generating" | "ready" | "failed";

export interface Improvement {
  id: string;
  projectId: string;
  sourceAuditId?: string;
  sourceIssueIds: string[];
  status: ImprovementStatus;
  title: string;
  summary?: string;
  previewUrl?: string;
  createdAt: string;
  errorMessage?: string;
}

export interface ProjectVersion {
  id: string;
  projectId: string;
  label: string;
  source: "input" | "improvement" | "manual";
  createdAt: string;
  createdBy?: string;
  improvementId?: string;
  designInputId?: string;
  notes?: string;
  score?: number;
  issueCount?: number;
  editorDocument?: import("./editor").EditorDocument;
  auditId?: string;
  validationId?: string;
  changes?: string[];
  isCurrentVersion?: boolean;
  scoreDelta?: number | null;
}

export type ImprovementProgressStatus = "pending" | "validated" | "failed";

export interface ImprovementHistoryEntry {
  id: string;
  projectId: string;
  timestamp: string;
  versionId?: string;
  title: string;
  sourceIssueId?: string;
  issueTitle?: string;
  category?: import("./audit").AuditCategory;
  scoreBefore: number;
  scoreAfter: number;
  scoreDelta: number;
  categoryScoresBefore?: Partial<Record<import("./audit").AuditCategory, number>>;
  categoryScoresAfter?: Partial<Record<import("./audit").AuditCategory, number>>;
  issuesBefore: number;
  issuesAfter: number;
  resolvedIssueCount: number;
  remainingIssueCount: number;
  changes?: string[];
  validationId?: string;
  status: ImprovementProgressStatus;
  problem?: string;
  whyItMatters?: string;
}

export type Version = ProjectVersion;
export type Redesign = Improvement;
