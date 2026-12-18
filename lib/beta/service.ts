import {
  getDatabase,
  type BetaFeedbackRecord,
  type BetaFeedbackType,
  type BetaUsageEventName,
  type BetaUsageEventRecord,
  type GocaraDatabase,
} from "../db/index.ts";
import {
  BETA_DEMO_PROJECT_ID,
  buildSafeDiagnosticContext,
  isValidBetaEventName,
  sanitizeBetaText,
  sanitizeOptionalIdentifier,
} from "./early-access.ts";

export interface SubmitBetaFeedbackInput {
  type: BetaFeedbackType;
  message: string;
  tryingToDo?: string;
  category?: string;
  rating?: number;
  projectId?: string;
  userId?: string;
  userEmail?: string;
  userName?: string;
  route?: string;
  workflowStep?: string;
}

const VALID_FEEDBACK_TYPES: ReadonlySet<BetaFeedbackType> = new Set<BetaFeedbackType>([
  "bug",
  "ux-problem",
  "feature-request",
  "general",
]);

function makeRecordId(prefix: string): string {
  const rand =
    typeof globalThis.crypto?.randomUUID === "function"
      ? globalThis.crypto.randomUUID().slice(0, 12)
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}-${rand}`;
}

export class BetaService {
  private db: GocaraDatabase;

  constructor(db?: GocaraDatabase) {
    this.db = db ?? getDatabase();
  }

  async submitFeedback(input: SubmitBetaFeedbackInput): Promise<BetaFeedbackRecord> {
    await this.db.init();

    const type: BetaFeedbackType = VALID_FEEDBACK_TYPES.has(input.type) ? input.type : "general";
    const message = sanitizeBetaText(input.message, 2000);
    if (!message || message.length < 3) {
      throw new Error("Please enter a brief description (at least 3 characters).");
    }

    const tryingToDo = input.tryingToDo ? sanitizeBetaText(input.tryingToDo, 800) : undefined;
    const category = sanitizeOptionalIdentifier(input.category, 48);
    const context = buildSafeDiagnosticContext({
      route: input.route,
      workflowStep: input.workflowStep,
      projectId: input.projectId,
    });

    // Strictly isolate Demo sample project ID so feedback records do not bind to fake projects
    const normalizedProjectId =
      context.projectId && context.projectId !== BETA_DEMO_PROJECT_ID ? context.projectId : undefined;

    let normalizedRating: number | undefined;
    if (typeof input.rating === "number" && Number.isFinite(input.rating)) {
      const rounded = Math.round(input.rating);
      if (rounded >= 1 && rounded <= 5) {
        normalizedRating = rounded;
      }
    }

    const normalizedUserEmail =
      typeof input.userEmail === "string" && input.userEmail.trim()
        ? sanitizeBetaText(input.userEmail.trim().toLowerCase(), 200)
        : undefined;
    const normalizedUserName =
      typeof input.userName === "string" && input.userName.trim()
        ? sanitizeBetaText(input.userName.trim(), 160)
        : undefined;

    const record: BetaFeedbackRecord = {
      id: makeRecordId("fb"),
      type,
      message,
      ...(tryingToDo ? { tryingToDo } : {}),
      ...(category ? { category } : {}),
      ...(normalizedRating ? { rating: normalizedRating } : {}),
      ...(normalizedProjectId ? { projectId: normalizedProjectId } : {}),
      ...(input.userId ? { userId: sanitizeOptionalIdentifier(input.userId, 64) } : {}),
      ...(normalizedUserEmail ? { userEmail: normalizedUserEmail } : {}),
      ...(normalizedUserName ? { userName: normalizedUserName } : {}),
      route: context.route,
      ...(context.workflowStep ? { workflowStep: context.workflowStep } : {}),
      appVersion: context.appVersion,
      createdAt: new Date().toISOString(),
      status: "recorded-locally",
    };

    const eventRecord: BetaUsageEventRecord = {
      id: makeRecordId("evt"),
      event: "feedback_submitted",
      ...(normalizedProjectId ? { projectId: normalizedProjectId } : {}),
      createdAt: record.createdAt,
    };

    await this.db.adapter.update((data) => {
      if (!Array.isArray(data.betaFeedbacks)) {
        data.betaFeedbacks = [];
      }
      if (!Array.isArray(data.betaEvents)) {
        data.betaEvents = [];
      }
      data.betaFeedbacks.unshift(record);
      if (data.betaFeedbacks.length > 500) {
        data.betaFeedbacks = data.betaFeedbacks.slice(0, 500);
      }
      data.betaEvents.unshift(eventRecord);
      if (data.betaEvents.length > 1000) {
        data.betaEvents = data.betaEvents.slice(0, 1000);
      }
    });

    return record;
  }

  async listFeedback(userId?: string): Promise<BetaFeedbackRecord[]> {
    await this.db.init();
    const data = await this.db.adapter.read();
    const all = Array.isArray(data.betaFeedbacks) ? data.betaFeedbacks : [];
    if (!userId) return all;
    return all.filter((item) => !item.userId || item.userId === userId);
  }

  async recordUsageEvent(event: BetaUsageEventName, projectId?: string): Promise<BetaUsageEventRecord> {
    if (!isValidBetaEventName(event)) {
      throw new Error("Unsupported beta metric event");
    }

    await this.db.init();
    const safeProjectId = sanitizeOptionalIdentifier(projectId, 80);
    const normalizedProjectId =
      safeProjectId && safeProjectId !== BETA_DEMO_PROJECT_ID ? safeProjectId : undefined;

    const record: BetaUsageEventRecord = {
      id: makeRecordId("evt"),
      event,
      ...(normalizedProjectId ? { projectId: normalizedProjectId } : {}),
      createdAt: new Date().toISOString(),
    };

    await this.db.adapter.update((data) => {
      if (!Array.isArray(data.betaEvents)) {
        data.betaEvents = [];
      }
      data.betaEvents.unshift(record);
      if (data.betaEvents.length > 1000) {
        data.betaEvents = data.betaEvents.slice(0, 1000);
      }
    });

    return record;
  }

  async listUsageEvents(): Promise<BetaUsageEventRecord[]> {
    await this.db.init();
    const data = await this.db.adapter.read();
    return Array.isArray(data.betaEvents) ? data.betaEvents : [];
  }
}

let defaultBetaService: BetaService | null = null;

export function getBetaService(): BetaService {
  if (!defaultBetaService) {
    defaultBetaService = new BetaService();
  }
  return defaultBetaService;
}
