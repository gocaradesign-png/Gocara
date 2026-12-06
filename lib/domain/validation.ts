export type ValidationStatus = "not-started" | "running" | "complete" | "failed";

export interface ValidationResult {
  id: string;
  projectId: string;
  baselineAuditId?: string;
  comparisonAuditId?: string;
  status: ValidationStatus;
  scoreDelta?: number;
  summary?: string;
  createdAt: string;
  completedAt?: string;
  errorMessage?: string;
  comparison?: import("./audit").AuditComparison;
}
