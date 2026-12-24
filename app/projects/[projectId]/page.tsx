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
import { hydrateProjectPersistedAudit } from "@/lib/projects/audit-hydration";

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
    const db = getDatabase();
    const hydration = await hydrateProjectPersistedAudit(db, {
      projectId,
      requestedAuditId: query.auditId,
    });
    if (hydration.status === "error") {
      return (
        <AppShell currentPage="Projects" requireAuth>
          <main className="workspace-content">
            <ApplicationState
              tone="error"
              title="Could not load this audit"
              description={hydration.message}
              action={
                <Link
                  className="button button-primary"
                  href={`/projects/${encodeURIComponent(projectId)}`}
                >
                  Open project workspace
                </Link>
              }
            />
          </main>
        </AppShell>
      );
    }
    if (hydration.status === "hydrated") {
      initialPersistedAudit = hydration.audit;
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
