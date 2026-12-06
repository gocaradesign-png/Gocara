import type { Audit, AuditIssue, DesignInput, Improvement, Project, ProjectVersion, Recommendation, ValidationResult } from "@/lib/domain";
import { sampleProjects } from "@/lib/projects";
import { getDatabase } from "../db/index.ts";

export interface ProjectWorkspaceRecord {
  project: Project;
  designInputs: DesignInput[];
  audits: Audit[];
  issues: AuditIssue[];
  recommendations: Recommendation[];
  improvements: Improvement[];
  versions: ProjectVersion[];
  validations: ValidationResult[];
}

export const localProjectWorkspaces: ProjectWorkspaceRecord[] = sampleProjects.map((project) => ({
  project,
  designInputs: [],
  audits: [],
  issues: [],
  recommendations: [],
  improvements: [],
  versions: [],
  validations: [],
}));

export function getLocalProjectWorkspace(projectId: string): ProjectWorkspaceRecord | undefined {
  return localProjectWorkspaces.find((workspace) => workspace.project.id === projectId);
}

export async function getPersistentProjectWorkspace(projectId: string): Promise<ProjectWorkspaceRecord | undefined> {
  const db = getDatabase();
  const project = await db.projects.findById(projectId);
  if (!project) return getLocalProjectWorkspace(projectId);

  const designInputs = await db.designInputs.findByProjectId(projectId);
  const audits = await db.audits.findByProjectId(projectId);
  const versions = await db.versions.findByProjectId(projectId);

  return {
    project,
    designInputs: designInputs as DesignInput[],
    audits: audits as Audit[],
    issues: [],
    recommendations: [],
    improvements: [],
    versions: versions as ProjectVersion[],
    validations: [],
  };
}
