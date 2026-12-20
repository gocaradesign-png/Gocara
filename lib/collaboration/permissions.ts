import { base64UrlEncode } from "../auth/crypto.ts";
import type { GocaraDatabase } from "../db/database.ts";
import type {
  CommentMention,
  ProjectMember,
  ProjectRole,
} from "../domain/collaboration.ts";
import type { Project } from "../domain/project.ts";

export interface RolePermissionMatrix {
  viewProject: boolean;
  editDesign: boolean;
  approveDesign: boolean;
  validateDesign: boolean;
  addComment: boolean;
  resolveComment: boolean;
  requestReview: boolean;
  submitReviewDecision: boolean;
  manageMembers: boolean;
  manageShareLinks: boolean;
  acknowledgeHumanChecks: boolean;
  overrideHumanReviewForLaunch: boolean;
  finalLaunchApproval: boolean;
}

const PERMISSION_MAP: Record<ProjectRole, RolePermissionMatrix> = {
  owner: {
    viewProject: true,
    editDesign: true,
    approveDesign: true,
    validateDesign: true,
    addComment: true,
    resolveComment: true,
    requestReview: true,
    submitReviewDecision: true,
    manageMembers: true,
    manageShareLinks: true,
    acknowledgeHumanChecks: true,
    overrideHumanReviewForLaunch: true,
    finalLaunchApproval: true,
  },
  editor: {
    viewProject: true,
    editDesign: true,
    approveDesign: true,
    validateDesign: true,
    addComment: true,
    resolveComment: true,
    requestReview: true,
    submitReviewDecision: false,
    manageMembers: false,
    manageShareLinks: true,
    acknowledgeHumanChecks: true,
    overrideHumanReviewForLaunch: false,
    finalLaunchApproval: false,
  },
  reviewer: {
    viewProject: true,
    editDesign: false,
    approveDesign: false,
    validateDesign: false,
    addComment: true,
    resolveComment: true,
    requestReview: false,
    submitReviewDecision: true,
    manageMembers: false,
    manageShareLinks: false,
    acknowledgeHumanChecks: true,
    overrideHumanReviewForLaunch: false,
    finalLaunchApproval: false,
  },
  viewer: {
    viewProject: true,
    editDesign: false,
    approveDesign: false,
    validateDesign: false,
    addComment: false,
    resolveComment: false,
    requestReview: false,
    submitReviewDecision: false,
    manageMembers: false,
    manageShareLinks: false,
    acknowledgeHumanChecks: false,
    overrideHumanReviewForLaunch: false,
    finalLaunchApproval: false,
  },
};

export function getRolePermissions(role: ProjectRole): RolePermissionMatrix {
  return PERMISSION_MAP[role];
}

export function canPerformAction(
  role: ProjectRole | null | undefined,
  action: keyof RolePermissionMatrix,
): boolean {
  if (!role) return false;
  return Boolean(PERMISSION_MAP[role]?.[action]);
}

export async function generateOpaqueToken(byteLength = 32): Promise<string> {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(byteLength));
  return base64UrlEncode(bytes);
}

export async function hashOpaqueToken(rawToken: string): Promise<string> {
  const encoded = new TextEncoder().encode(rawToken.trim());
  const digest = await globalThis.crypto.subtle.digest("SHA-256", encoded);
  return base64UrlEncode(new Uint8Array(digest));
}

export function buildMentionHandle(nameOrEmail: string): string {
  const base = nameOrEmail.split("@")[0] ?? nameOrEmail;
  return (
    base
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, "")
      .slice(0, 32) || "member"
  );
}

export function extractMentions(
  body: string,
  members: ReadonlyArray<ProjectMember>,
): CommentMention[] {
  const matches = body.matchAll(/@([a-zA-Z0-9._-]{2,40})/g);
  const found: CommentMention[] = [];
  const seenUserIds = new Set<string>();

  for (const m of matches) {
    const token = m[1]!.toLowerCase();
    const matchedMember = members.find((member) => {
      if (member.status === "removed" || !member.userId) return false;
      const emailPrefix = member.email.split("@")[0]?.toLowerCase();
      const nameSlug = buildMentionHandle(member.name);
      const compactName = member.name.toLowerCase().replace(/\s+/g, "");
      return (
        token === emailPrefix ||
        token === nameSlug ||
        token === compactName ||
        token === member.role.toLowerCase()
      );
    });

    if (matchedMember && matchedMember.userId && !seenUserIds.has(matchedMember.userId)) {
      seenUserIds.add(matchedMember.userId);
      found.push({
        userId: matchedMember.userId,
        handle: m[1]!,
        name: matchedMember.name,
      });
    }
  }

  return found;
}

export interface ProjectAccessContext {
  allowed: boolean;
  project: Project | null;
  role: ProjectRole | null;
  permissions: RolePermissionMatrix | null;
  memberRecord: ProjectMember | null;
}

export async function resolveProjectAccess(
  db: GocaraDatabase,
  projectId: string,
  user?: { id: string; email?: string; isGuest?: boolean } | null,
): Promise<ProjectAccessContext> {
  await db.init();
  const project = await db.projects.findById(projectId);
  if (!project) {
    return {
      allowed: false,
      project: null,
      role: null,
      permissions: null,
      memberRecord: null,
    };
  }

  const isSampleDemoProject =
    !project.ownerId || project.ownerId === "user-demo-northstar";

  if (!user || user.isGuest) {
    return {
      allowed: false,
      project,
      role: null,
      permissions: null,
      memberRecord: null,
    };
  }

  if (project.ownerId && project.ownerId === user.id) {
    return {
      allowed: true,
      project,
      role: "owner",
      permissions: getRolePermissions("owner"),
      memberRecord: null,
    };
  }

  let member = await db.collaboration.findMemberByUser(projectId, user.id);
  if (!member && user.email) {
    member = await db.collaboration.findMemberByEmail(projectId, user.email);
  }

  if (member && member.status === "active") {
    return {
      allowed: true,
      project,
      role: member.role,
      permissions: getRolePermissions(member.role),
      memberRecord: member,
    };
  }

  // Sample/demo workspace ("northstar") remains accessible to authenticated users as owner unless restricted by explicit non-removed role
  if (isSampleDemoProject) {
    return {
      allowed: true,
      project,
      role: "owner",
      permissions: getRolePermissions("owner"),
      memberRecord: null,
    };
  }

  return {
    allowed: false,
    project,
    role: null,
    permissions: null,
    memberRecord: null,
  };
}
