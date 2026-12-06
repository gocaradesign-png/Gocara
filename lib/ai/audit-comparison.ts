import type { AuditResponse } from "@/lib/ai/provider";
import type { AuditComparison, AuditIssue } from "@/lib/domain";

type CandidateMatch = {
  before: AuditIssue;
  after: AuditIssue;
  score: number;
  categoryMatches: boolean;
  titleSimilarity: number;
  contentSimilarity: number;
  evidenceSimilarity: number;
  locationSimilarity: number;
};

const genericTokens = new Set([
  "about", "after", "and", "are", "can", "could", "design", "for", "from", "into",
  "may", "more", "not", "should", "that", "the", "their", "there", "this", "through",
  "users", "using", "with", "within",
]);

const severityRank: Record<AuditIssue["severity"], number> = {
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
};

function tokens(value: string | undefined): Set<string> {
  return new Set((value ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(/\s+/)
    .filter((token) => token.length > 2 && !genericTokens.has(token)));
}

function similarity(left: Set<string>, right: Set<string>): number {
  if (!left.size || !right.size) return 0;
  let intersection = 0;
  for (const token of left) if (right.has(token)) intersection += 1;
  return intersection / (left.size + right.size - intersection);
}

function issueMatch(before: AuditIssue, after: AuditIssue): CandidateMatch {
  const categoryMatches = before.category === after.category;
  const titleSimilarity = similarity(tokens(before.title), tokens(after.title));
  const contentSimilarity = similarity(
    tokens(`${before.summary} ${before.problem}`),
    tokens(`${after.summary} ${after.problem}`),
  );
  const beforeEvidence = before.evidence;
  const afterEvidence = after.evidence;
  const evidenceSimilarity = similarity(
    tokens([
      beforeEvidence?.affectedArea,
      beforeEvidence?.observedCondition,
      beforeEvidence?.affectedRegion,
      beforeEvidence?.uiElement,
      beforeEvidence?.description,
    ].join(" ")),
    tokens([
      afterEvidence?.affectedArea,
      afterEvidence?.observedCondition,
      afterEvidence?.affectedRegion,
      afterEvidence?.uiElement,
      afterEvidence?.description,
    ].join(" ")),
  );
  const locationSimilarity = similarity(
    tokens(`${beforeEvidence?.location?.label ?? ""} ${beforeEvidence?.location?.selector ?? ""}`),
    tokens(`${afterEvidence?.location?.label ?? ""} ${afterEvidence?.location?.selector ?? ""}`),
  );
  const severitySimilarity = before.severity === after.severity ? 1 : 0;
  const score = (categoryMatches ? 0.18 : 0) +
    titleSimilarity * 0.3 +
    contentSimilarity * 0.32 +
    evidenceSimilarity * 0.12 +
    locationSimilarity * 0.03 +
    severitySimilarity * 0.05;

  return { before, after, score, categoryMatches, titleSimilarity, contentSimilarity, evidenceSimilarity, locationSimilarity };
}

function matchReason(candidate: CandidateMatch, uncertain = false): string {
  const aligned = [
    candidate.categoryMatches ? "category" : null,
    candidate.titleSimilarity >= 0.35 ? "title" : null,
    candidate.contentSimilarity >= 0.2 ? "problem description" : null,
    candidate.evidenceSimilarity >= 0.2 ? "evidence and affected area" : null,
    candidate.locationSimilarity >= 0.2 ? "location" : null,
  ].filter(Boolean);
  return aligned.length
    ? uncertain
      ? `Possible relationship based on ${aligned.join(", ")}; confidence is too low to confirm resolution.`
      : `Matched by ${aligned.join(", ")}.`
    : "Possible related issue; match confidence is too low to call it resolved.";
}

export function compareAuditResults(before: AuditResponse, after: AuditResponse): AuditComparison {
  const candidates = before.issues
    .flatMap((beforeIssue) => after.issues.map((afterIssue) => issueMatch(beforeIssue, afterIssue)))
    .sort((left, right) => right.score - left.score);
  const usedBefore = new Set<string>();
  const usedAfter = new Set<string>();
  const matches: AuditComparison["issueMatches"] = [];
  const severityChanges: NonNullable<AuditComparison["severityChanges"]> = [];
  const resolvedIssueIds: string[] = [];
  const remainingIssueIds: string[] = [];
  const improvedIssueIds: string[] = [];
  const uncertainIssueIds: string[] = [];
  const newIssueIds: string[] = [];
  const unmatchedAfterIssueIds: string[] = [];

  for (const candidate of candidates) {
    if (candidate.score < 0.56 || usedBefore.has(candidate.before.id) || usedAfter.has(candidate.after.id)) continue;
    const severityImproved = severityRank[candidate.after.severity] < severityRank[candidate.before.severity];
    usedBefore.add(candidate.before.id);
    usedAfter.add(candidate.after.id);
    remainingIssueIds.push(candidate.before.id);
    if (severityImproved) improvedIssueIds.push(candidate.before.id);
    matches.push({
      status: severityImproved ? "improved" : "remaining",
      beforeIssueId: candidate.before.id,
      afterIssueId: candidate.after.id,
      confidence: Math.round(candidate.score * 100),
      reason: matchReason(candidate),
      severityBefore: candidate.before.severity,
      severityAfter: candidate.after.severity,
    });
    if (candidate.before.severity !== candidate.after.severity) {
      severityChanges.push({
        beforeIssueId: candidate.before.id,
        afterIssueId: candidate.after.id,
        severityBefore: candidate.before.severity,
        severityAfter: candidate.after.severity,
      });
    }
  }

  for (const candidate of candidates) {
    const possibleEvidence = candidate.categoryMatches ||
      candidate.titleSimilarity > 0 ||
      candidate.contentSimilarity > 0 ||
      candidate.evidenceSimilarity > 0;
    if (candidate.score < 0.18 || !possibleEvidence ||
      usedBefore.has(candidate.before.id)) continue;
    usedBefore.add(candidate.before.id);
    usedAfter.add(candidate.after.id);
    remainingIssueIds.push(candidate.before.id);
    uncertainIssueIds.push(candidate.before.id);
    matches.push({
      status: "uncertain",
      beforeIssueId: candidate.before.id,
      afterIssueId: candidate.after.id,
      confidence: Math.round(candidate.score * 100),
      reason: matchReason(candidate, true),
      severityBefore: candidate.before.severity,
      severityAfter: candidate.after.severity,
    });
  }

  for (const issue of before.issues) {
    if (usedBefore.has(issue.id)) continue;
    resolvedIssueIds.push(issue.id);
    matches.push({
      status: "resolved",
      beforeIssueId: issue.id,
      confidence: 100,
      reason: "No corresponding issue was detected in the new audit.",
      severityBefore: issue.severity,
    });
  }
  for (const issue of after.issues) {
    if (usedAfter.has(issue.id)) continue;
    newIssueIds.push(issue.id);
    unmatchedAfterIssueIds.push(issue.id);
    matches.push({
      status: "new",
      afterIssueId: issue.id,
      confidence: 100,
      reason: "No corresponding issue was found in the baseline audit.",
      severityAfter: issue.severity,
    });
  }

  const originalScore = before.score.overall ?? 0;
  const improvedScore = after.score.overall ?? 0;
  const scoreDelta = improvedScore - originalScore;
  const categoryDeltas = Object.fromEntries(
    Object.keys(before.score.categories).map((category) => {
      const key = category as keyof typeof before.score.categories;
      return [key, (after.score.categories[key] ?? 0) - (before.score.categories[key] ?? 0)];
    }),
  ) as AuditComparison["categoryDeltas"];
  const hasWorsening = Object.values(categoryDeltas).some((delta) => (delta ?? 0) < 0) || newIssueIds.length > 0;
  const hasImprovement = resolvedIssueIds.length > 0 || improvedIssueIds.length > 0 ||
    Object.values(categoryDeltas).some((delta) => (delta ?? 0) > 0);
  const improvementStatus = scoreDelta > 0
    ? hasWorsening ? "mixed" : "improved"
    : scoreDelta < 0
      ? hasImprovement ? "mixed" : "decreased"
      : hasImprovement || hasWorsening ? "mixed" : "unchanged";

  return {
    originalScore,
    improvedScore,
    scoreDelta,
    originalCategoryScores: before.score.categories,
    improvedCategoryScores: after.score.categories,
    categoryDeltas,
    originalIssueCount: before.issues.length,
    improvedIssueCount: after.issues.length,
    resolvedIssueIds,
    remainingIssueIds,
    newIssueIds,
    improvedIssueIds,
    uncertainIssueIds,
    unmatchedAfterIssueIds,
    originalIssues: before.issues,
    improvedIssues: after.issues,
    issueMatches: matches,
    severityChanges,
    improvementStatus,
  };
}
