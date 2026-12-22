import Link from "next/link";
import { cookies } from "next/headers";
import { AppShell } from "@/components/app-shell";
import { getProjectService } from "@/lib/projects/service";
import {
  WORKSPACE_PROJECTS_COOKIE,
  findAccessibleCookieProject,
  isProjectAccessibleToUser,
  readWorkspaceProjectsFromCookieValue,
} from "@/lib/projects/workspace-cookie";
import { getSession } from "@/lib/auth/server";
import { getDatabase } from "@/lib/db";
import { resolveProjectAccess } from "@/lib/collaboration/permissions";
import { ProjectWorkspace, type PersistedFigmaPluginAudit } from "@/components/project-workspace";
import { ApplicationState } from "@/components/application-state";

export const instant = false;

export default async function ProjectPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{
    demo?: string;
    source?: string;
    captureUrl?: string;
    viewport?: string;
    figmaUrl?: string;
    auditId?: string;
  }>;
}) {
  const { projectId } = await params;
  const query = await searchParams;
  const session = await getSession();
  const service = getProjectService();

  let projectData = await service.getProject(projectId);
  if (!projectData) {
    const cookieStore = await cookies();
    const cookieValue = cookieStore.get(WORKSPACE_PROJECTS_COOKIE)?.value;
    const cookieProjects = await readWorkspaceProjectsFromCookieValue(cookieValue);
    const cookieProject = findAccessibleCookieProject(cookieProjects, projectId, session?.user.id);
    if (cookieProject) {
      await service.ensureProjectExists(cookieProject);
      projectData = await service.getProject(projectId);
    }
  }

  const candidateProject = projectData?.project;
  let project =
    candidateProject && isProjectAccessibleToUser(candidateProject, session?.user.id)
      ? candidateProject
      : undefined;
  let initialRole: "owner" | "editor" | "reviewer" | "viewer" = "owner";

  if (candidateProject && session?.user && !session.user.isGuest) {
    const db = getDatabase();
    const access = await resolveProjectAccess(db, projectId, session.user);
    if (access.allowed && access.role) {
      project = candidateProject;
      initialRole = access.role;
    }
  }

  if (!project) {
    return (
      <AppShell currentPage="Projects" requireAuth>
        <main className="workspace-content">
          <ApplicationState
            tone="unavailable"
            title="Project unavailable"
            description="This project could not be found in your workspace database."
            action={
              <Link className="button button-primary" href="/projects">
                Back to projects
              </Link>
            }
          />
        </main>
      </AppShell>
    );
  }

  let initialPersistedAudit: PersistedFigmaPluginAudit | undefined;
  if (query.demo !== "1" && !query.source && session?.user && !session.user.isGuest) {
    try {
      const db = getDatabase();
      await db.init();
      const [audits, designInputs] = await Promise.all([
        db.audits.findByProjectId(projectId),
        db.designInputs.findByProjectId(projectId),
      ]);
      const requestedAudit = query.auditId
        ? audits.find((entry) => entry.id === query.auditId)
        : undefined;
      const latestAudit =
        requestedAudit ??
        (audits.length > 0 ? audits[audits.length - 1] : undefined);

      if (latestAudit) {
        const matchedInput =
          designInputs.find((inp) => latestAudit.inputIds.includes(inp.id)) ??
          designInputs[designInputs.length - 1];
        if (
          matchedInput?.figma?.source === "figma-plugin" &&
          matchedInput.figma.figmaFrame
        ) {
          const persistedIssues = await db.audits.findIssuesByAuditId(latestAudit.id);
          initialPersistedAudit = {
            auditId: latestAudit.id,
            inputId: matchedInput.id,
            sourceLabel: matchedInput.figma.rootNodeName
              ? `Figma · ${matchedInput.figma.rootNodeName}`
              : "Figma Plugin Frame",
            figmaFrame: matchedInput.figma.figmaFrame,
            ...(matchedInput.figma.imageDataUrl
              ? { imageDataUrl: matchedInput.figma.imageDataUrl }
              : {}),
            issues: persistedIssues,
            score: latestAudit.score,
          };
        }
      }
    } catch {
      // Non-fatal hydration fallback: allow normal project workspace input view
    }
  }

  return (
    <ProjectWorkspace
      project={project}
      isDemo={query.demo === "1"}
      initialRole={initialRole}
      initialQuery={{
        source: query.source,
        captureUrl: query.captureUrl,
        viewport: query.viewport,
        figmaUrl: query.figmaUrl,
      }}
      initialPersistedAudit={initialPersistedAudit}
    />
  );
}
