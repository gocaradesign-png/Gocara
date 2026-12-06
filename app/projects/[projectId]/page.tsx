import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { getProjectService } from "@/lib/projects/service";
import { ProjectWorkspace } from "@/components/project-workspace";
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
  }>;
}) {
  const { projectId } = await params;
  const query = await searchParams;
  const service = getProjectService();
  const projectData = await service.getProject(projectId);
  const project = projectData?.project;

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

  return (
    <ProjectWorkspace
      project={project}
      isDemo={query.demo === "1"}
      initialQuery={{
        source: query.source,
        captureUrl: query.captureUrl,
        viewport: query.viewport,
        figmaUrl: query.figmaUrl,
      }}
    />
  );
}
