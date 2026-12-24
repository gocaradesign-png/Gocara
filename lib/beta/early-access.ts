import type {
  BetaFeedbackType,
  BetaUsageEventName,
} from "../db/schema.ts";

export const GOCARA_APP_VERSION = "0.1.0";
export const EARLY_ACCESS_LABEL = "Gocara Early Access";
export const EARLY_ACCESS_SUBTITLE = "You're using Gocara Early Access.";
export const BETA_DEMO_PROJECT_ID = "northstar";

export const BETA_FEEDBACK_TYPES: ReadonlyArray<{
  value: BetaFeedbackType;
  label: string;
  description: string;
}> = [
  {
    value: "bug",
    label: "Bug Report",
    description: "Something crashed, broke, or behaved unexpectedly.",
  },
  {
    value: "ux-problem",
    label: "UX Problem",
    description: "Confusing layout, unclear wording, or friction in a workflow.",
  },
  {
    value: "feature-request",
    label: "Feature Request",
    description: "Something missing that would make Gocara more useful.",
  },
  {
    value: "general",
    label: "General Feedback",
    description: "Overall thoughts on Gocara Early Access.",
  },
];

export const BETA_BUG_CATEGORIES: ReadonlyArray<string> = [
  "Audit",
  "Website Scan",
  "Before / After",
  "Validate",
  "Figma",
  "Export",
  "Other",
];

export const BETA_ALLOWED_EVENTS: ReadonlySet<BetaUsageEventName> = new Set<BetaUsageEventName>([
  "project_created",
  "screenshot_audit_started",
  "website_audit_started",
  "figma_import_started",
  "audit_completed",
  "ai_fix_applied",
  "validation_completed",
  "export_completed",
  "feedback_submitted",
]);

export interface SafeBetaDiagnosticContext {
  appVersion: string;
  route: string;
  workflowStep?: string;
  projectId?: string;
}

export interface BetaErrorRecoveryState {
  title: string;
  message: string;
  suggestions: string[];
  canRetry: boolean;
  canChangeUrl: boolean;
}

const SECRET_PATTERNS: RegExp[] = [
  /\bfigd_[A-Za-z0-9_-]+\b/gi,
  /\bsk-[A-Za-z0-9_-]{8,}\b/gi,
  /\bAIza[0-9A-Za-z_-]{16,}\b/g,
  /\bBearer\s+[A-Za-z0-9._~+/-]{8,}=*\b/gi,
  /\b(api[_-]?key|token|secret|password|passwd|cookie|session|authorization)\s*[:=]\s*[^\s,;'"`]+/gi,
  /\b([?&](?:token|key|secret|api_key|apikey|code|auth|session)=)[^&\s]+/gi,
];

/**
 * Strips known token/key/cookie patterns and limits length so user feedback or
 * diagnostic text never persists credentials or secrets.
 */
export function sanitizeBetaText(input: unknown, maxLength = 2000): string {
  if (typeof input !== "string") return "";
  let clean = input.replace(/\r\n/g, "\n").trim();
  for (const pattern of SECRET_PATTERNS) {
    clean = clean.replace(pattern, (match, prefix?: string) => {
      if (typeof prefix === "string" && (prefix.startsWith("?") || prefix.startsWith("&"))) {
        return `${prefix}[redacted]`;
      }
      if (typeof prefix === "string" && prefix.length > 0 && !prefix.startsWith("figd_") && !prefix.startsWith("sk-")) {
        return `${prefix}=[redacted]`;
      }
      return "[redacted]";
    });
  }
  if (clean.length > maxLength) {
    return clean.slice(0, maxLength).trimEnd();
  }
  return clean;
}

/**
 * Normalizes a client route to a safe pathname without query strings or fragments.
 */
export function sanitizeBetaRoute(route: unknown): string {
  if (typeof route !== "string" || !route.trim()) {
    return "/";
  }
  let candidate = route.trim();
  if (/^https?:\/\//i.test(candidate)) {
    try {
      candidate = new URL(candidate).pathname;
    } catch {
      return "/";
    }
  }
  const withoutQuery = candidate.split(/[?#]/)[0] || "/";
  const normalized = withoutQuery.startsWith("/") ? withoutQuery : `/${withoutQuery}`;
  const safe = normalized.replace(/[^a-zA-Z0-9/_-]/g, "");
  return safe.slice(0, 160) || "/";
}

export function sanitizeOptionalIdentifier(value: unknown, maxLength = 80): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = sanitizeBetaText(value, maxLength).replace(/[\n\r]/g, " ").trim();
  if (!trimmed || trimmed === "[redacted]") return undefined;
  return trimmed;
}

export function buildSafeDiagnosticContext(input: {
  route?: unknown;
  workflowStep?: unknown;
  projectId?: unknown;
}): SafeBetaDiagnosticContext {
  const ctx: SafeBetaDiagnosticContext = {
    appVersion: GOCARA_APP_VERSION,
    route: sanitizeBetaRoute(input.route),
  };
  const workflowStep = sanitizeOptionalIdentifier(input.workflowStep, 48);
  const projectId = sanitizeOptionalIdentifier(input.projectId, 80);
  if (workflowStep) ctx.workflowStep = workflowStep;
  if (projectId) ctx.projectId = projectId;
  return ctx;
}

function sanitizeRecoveryMessage(raw: string): string {
  const firstLine = raw.split(/\r?\n/, 1)[0]?.trim() ?? "";
  const hasSecretPattern =
    /figd_|bearer\s+|token=|api_key=|password=|postgres(?:ql)?:\/\//i.test(firstLine);
  if (!firstLine || hasSecretPattern) {
    return "";
  }
  return firstLine
    .replace(/^Error:\s*/i, "")
    .replace(/(?:[A-Za-z]:\\[^\s:)]+)/g, "[path]")
    .trim()
    .slice(0, 220);
}

/**
 * Converts low-level capture/audit errors into understandable Early Access recovery
 * messages without stack traces.
 */
export function createBetaErrorRecovery(
  rawMessage: unknown,
  sourceKind: "website" | "screenshot" | "figma" | "audit" = "audit",
): BetaErrorRecoveryState {
  const raw = typeof rawMessage === "string" ? rawMessage : "";
  const lower = raw.toLowerCase();

  if (sourceKind === "website") {
    const safeBackendMessage = sanitizeRecoveryMessage(raw);

    if (
      lower.includes("403") ||
      lower.includes("401") ||
      lower.includes("blocked") ||
      lower.includes("captcha") ||
      lower.includes("cloudflare") ||
      lower.includes("access denied")
    ) {
      return {
        title: "Website blocked automated access",
        message:
          safeBackendMessage ||
          "This website appears to block automated browser access.",
        suggestions: [
          "Try again or test a different public page URL.",
          "If the site protects against bots, upload a screenshot of the page instead.",
        ],
        canRetry: true,
        canChangeUrl: true,
      };
    }

    if (
      lower.includes("timeout") ||
      lower.includes("timed out") ||
      lower.includes("err_name_not_resolved") ||
      lower.includes("enotfound") ||
      lower.includes("econnrefused") ||
      lower.includes("failed to load") ||
      lower.includes("navigation") ||
      lower.includes("unreachable") ||
      lower.includes("ssrf") ||
      lower.includes("private") ||
      lower.includes("invalid url")
    ) {
      return {
        title: "Could not scan this website",
        message:
          safeBackendMessage ||
          "The website could not be reached or timed out during capture.",
        suggestions: [
          "Check that the URL starts with https:// or http:// and is publicly reachable.",
          "Try again, or use another URL or screenshot upload.",
        ],
        canRetry: true,
        canChangeUrl: true,
      };
    }

    return {
      title: "Website scan failed",
      message:
        safeBackendMessage ||
        "The website capture service could not complete this scan.",
      suggestions: [
        "Try running the scan again or test with another public URL.",
        "You can also switch to Screenshot Upload to audit this view immediately.",
      ],
      canRetry: true,
      canChangeUrl: true,
    };
  }

  if (sourceKind === "screenshot") {
    const safeBackendMessage = sanitizeRecoveryMessage(raw);
    return {
      title: "Could not process this screenshot",
      message:
        safeBackendMessage ||
        "Something went wrong while preparing your screenshot for audit.",
      suggestions: [
        "Use a valid PNG, JPG, or WebP image under 8 MB.",
        "Try uploading the image again or choose a clearer screenshot.",
      ],
      canRetry: true,
      canChangeUrl: false,
    };
  }

  if (sourceKind === "figma") {
    const safeBackendMessage =
      sanitizeRecoveryMessage(raw) ||
      "Something went wrong while connecting or reading the Figma selection.";

    return {
      title: "Could not load this Figma frame",
      message: safeBackendMessage,
      suggestions: [
        "Verify the Figma file URL or node link and make sure Figma access is configured.",
        "Try again, or export the frame as an image and use Screenshot Upload.",
      ],
      canRetry: true,
      canChangeUrl: false,
    };
  }

  return {
    title: "Audit could not complete",
    message: "Something went wrong while running this audit.",
    suggestions: [
      "Try running the step again.",
      "If the issue continues, share a quick bug report using Give Feedback.",
    ],
    canRetry: true,
    canChangeUrl: false,
  };
}

export function getOnboardingStorageKey(userId?: string | null): string {
  const safeId = (userId || "anon").replace(/[^a-zA-Z0-9_-]/g, "_");
  return `gocara_early_access_onboarding_v1_${safeId}`;
}

export function isOnboardingDismissed(userId?: string | null): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(getOnboardingStorageKey(userId)) === "dismissed";
  } catch {
    return false;
  }
}

export function markOnboardingDismissed(userId?: string | null): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(getOnboardingStorageKey(userId), "dismissed");
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export const SESSION_FEEDBACK_PROMPT_KEY = "gocara_early_access_prompt_shown_session_v1";

export function hasShownSessionFeedbackPrompt(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.sessionStorage.getItem(SESSION_FEEDBACK_PROMPT_KEY) === "1";
  } catch {
    return false;
  }
}

export function markSessionFeedbackPromptShown(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(SESSION_FEEDBACK_PROMPT_KEY, "1");
  } catch {
    // Ignore storage errors
  }
}

export function isValidBetaEventName(value: unknown): value is BetaUsageEventName {
  return typeof value === "string" && BETA_ALLOWED_EVENTS.has(value as BetaUsageEventName);
}

/**
 * Lightweight client-side local usage metric logger.
 * Never logs from Demo mode and silently ignores network failures.
 */
export function trackBetaEvent(
  event: BetaUsageEventName,
  options?: { projectId?: string; isDemo?: boolean },
): void {
  if (typeof window === "undefined") return;
  if (options?.isDemo) return;
  if (!isValidBetaEventName(event)) return;

  try {
    void fetch("/api/beta/metrics", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        event,
        projectId: options?.projectId,
      }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Non-blocking metrics
  }
}
