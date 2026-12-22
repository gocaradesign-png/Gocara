import type {
  ActivityEvent,
  AuditCategory,
  AuditEvidence,
  AuditStatus,
  CodeGenerationRecord,
  CommentThread,
  DesignSystemRecord,
  DualAxisScoreSummary,
  EditableElement,
  FigmaSyncRecord,
  FinalLaunchApproval,
  IssueSeverity,
  LaunchReadinessReport,
  ProjectComment,
  ProjectInvitation,
  ProjectMember,
  ProjectType,
  ProjectStatus,
  ProjectTone,
  ReviewDecision,
  ReviewRequest,
  ShareLink,
  UxScore,
} from "../domain/index.ts";

export interface UserRecord {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  avatarUrl?: string;
  createdAt: string;
  isGuest?: boolean;
}

export interface ProjectRecord {
  id: string;
  name: string;
  initial: string;
  type: ProjectType;
  status: ProjectStatus;
  updated: string;
  tone: ProjectTone;
  description?: string;
  ownerId?: string;
  createdAt: string;
  updatedAt: string;
  tags?: string[];
}

export interface DesignInputRecord {
  id: string;
  projectId: string;
  kind: "screenshot" | "website" | "figma";
  status: "empty" | "ready" | "processing" | "unavailable" | "error";
  createdAt: string;
  updatedAt?: string;
  source?: "uploaded-screenshot" | "website-capture" | "figma-capture";
  file?: {
    name: string;
    mimeType: string;
    sizeBytes?: number;
  };
  website?: { url: string };
  figma?: {
    fileKey?: string;
    nodeId?: string;
    connectionState: "not-connected" | "connected";
    source?: "figma-oauth" | "figma-plugin";
    fileName?: string;
    pageName?: string;
    rootNodeName?: string;
    width?: number;
    height?: number;
    backgroundColor?: string;
    figmaFrame?: import("../domain/figma.ts").FigmaExtractedFrameData;
    imageDataUrl?: string;
  };
  errorMessage?: string;
}

export type AuditInputSource = "uploaded-screenshot" | "website-capture" | "figma-capture";

export interface AuditRecord {
  id: string;
  projectId: string;
  inputIds: string[];
  inputSource?: AuditInputSource;
  userId?: string;
  status: AuditStatus;
  score?: UxScore;
  issueIds: string[];
  recommendationIds: string[];
  provider?: string;
  createdAt: string;
  completedAt?: string;
  errorMessage?: string;
}

export interface AuditIssueRecord {
  id: string;
  auditId: string;
  category: AuditCategory;
  severity: IssueSeverity;
  title: string;
  summary: string;
  problem: string;
  whyItMatters: string;
  evidence?: AuditEvidence;
  createdAt: string;
}

export interface VersionRecord {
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
  auditId?: string;
  validationId?: string;
  changes?: string[];
  isCurrentVersion?: boolean;
  scoreDelta?: number | null;
}

export interface EditorDocumentRecord {
  id: string;
  projectId: string;
  versionId?: string;
  width: number;
  height: number;
  backgroundColor: string;
  elements: EditableElement[];
  sourceDesignInputId?: string;
  updatedAt: string;
}

export type BetaFeedbackType = "bug" | "ux-problem" | "feature-request" | "general";

export type BetaFeedbackStatus = "recorded-locally";

export interface BetaFeedbackRecord {
  id: string;
  type: BetaFeedbackType;
  message: string;
  tryingToDo?: string;
  category?: string;
  rating?: number;
  projectId?: string;
  userId?: string;
  userEmail?: string;
  userName?: string;
  route: string;
  workflowStep?: string;
  appVersion: string;
  createdAt: string;
  status: BetaFeedbackStatus;
}

export type BetaUsageEventName =
  | "project_created"
  | "screenshot_audit_started"
  | "website_audit_started"
  | "figma_import_started"
  | "audit_completed"
  | "ai_fix_applied"
  | "validation_completed"
  | "export_completed"
  | "feedback_submitted";

export interface BetaUsageEventRecord {
  id: string;
  event: BetaUsageEventName;
  projectId?: string;
  createdAt: string;
}

export interface CertificateResolvedIssueRecord {
  id: string;
  title: string;
  category?: string;
}

export interface CertificateRecord {
  certificateId: string;
  projectId: string;
  projectName: string;
  auditedUrl: string;
  issuedAt: string;
  validatedAt: string;
  isValidated: boolean;
  baselineScore: number;
  currentScore: number;
  uiScore?: number;
  uxScore?: number;
  baselineDualAxis?: DualAxisScoreSummary;
  currentDualAxis?: DualAxisScoreSummary;
  resolvedCount: number;
  totalIssuesCount: number;
  resolvedIssues: CertificateResolvedIssueRecord[];
  originalDesignHash: string;
  approvedSnapshotId: string;
  approvedRevision: number;
  signature: string;
  version: number;
  issuerUserId?: string;
  isDemo?: boolean;
}

export interface UserSessionActivityRecord {
  sessionId: string;
  userId: string;
  userEmail?: string;
  userName?: string;
  loginAt: string;
  lastActiveAt: string;
  logoutAt?: string;
}

export interface AppVisitRecord {
  id: string;
  visitorKey: string;
  path: string;
  userId?: string;
  startedAt: string;
  lastSeenAt: string;
  bucketKey: string;
}

export interface PluginHandoffRecord {
  handoffId: string;
  userId: string;
  projectId: string;
  auditId: string;
  expiresAt: string;
  used: boolean;
  consumedAt?: string;
  createdAt: string;
}

export interface DatabaseSchema {
  schemaVersion: number;
  users: UserRecord[];
  projects: ProjectRecord[];
  designInputs: DesignInputRecord[];
  audits: AuditRecord[];
  issues: AuditIssueRecord[];
  versions: VersionRecord[];
  editorDocuments: EditorDocumentRecord[];
  certificates?: CertificateRecord[];
  betaFeedbacks?: BetaFeedbackRecord[];
  betaEvents?: BetaUsageEventRecord[];
  userSessions?: UserSessionActivityRecord[];
  appVisits?: AppVisitRecord[];
  figmaSyncs?: FigmaSyncRecord[];
  codeGenerations?: CodeGenerationRecord[];
  designSystems?: DesignSystemRecord[];
  projectMembers?: ProjectMember[];
  projectInvitations?: ProjectInvitation[];
  commentThreads?: CommentThread[];
  comments?: ProjectComment[];
  reviewRequests?: ReviewRequest[];
  reviewDecisions?: ReviewDecision[];
  activityEvents?: ActivityEvent[];
  shareLinks?: ShareLink[];
  launchReadinessReports?: LaunchReadinessReport[];
  finalLaunchApprovals?: FinalLaunchApproval[];
  pluginHandoffs?: PluginHandoffRecord[];
}

export const INITIAL_DATABASE_SCHEMA: DatabaseSchema = {
  schemaVersion: 1,
  users: [],
  projects: [],
  designInputs: [],
  audits: [],
  issues: [],
  versions: [],
  editorDocuments: [],
  certificates: [],
  betaFeedbacks: [],
  betaEvents: [],
  userSessions: [],
  appVisits: [],
  figmaSyncs: [],
  codeGenerations: [],
  designSystems: [],
  projectMembers: [],
  projectInvitations: [],
  commentThreads: [],
  comments: [],
  reviewRequests: [],
  reviewDecisions: [],
  activityEvents: [],
  shareLinks: [],
  launchReadinessReports: [],
  finalLaunchApprovals: [],
};
