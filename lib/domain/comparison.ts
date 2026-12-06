import type { AuditCategory, IssueSeverity, UxScore } from "./audit";

export interface ScoreDelta {
  before: number | undefined;
  after: number | undefined;
  delta: number;
}

export interface CategoryComparison {
  category: AuditCategory;
  before: number | undefined;
  after: number | undefined;
  delta: number;
  improved: boolean;
}

export interface IssueComparison {
  issueId: string;
  title: string;
  severity: IssueSeverity;
  resolved: boolean;
}

export interface AuditComparison {
  originalScore: UxScore;
  improvedScore: UxScore;
  overallDelta: ScoreDelta;
  categoryComparisons: CategoryComparison[];
  originalIssueCount: number;
  improvedIssueCount: number;
  resolvedIssues: IssueComparison[];
  remainingIssues: IssueComparison[];
}
