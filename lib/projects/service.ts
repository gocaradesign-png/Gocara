import { getDatabase, type GocaraDatabase, type ProjectRecord } from "../db/index.ts";
import type { Project, ProjectStatus, ProjectTone, ProjectType } from "../domain/index.ts";
import { sampleProjects } from "../projects.ts";

export interface ListProjectsOptions {
  ownerId?: string;
  search?: string;
  status?: string;
  type?: string;
  sortBy?: "updated" | "created" | "name";
}

export interface CreateProjectInput {
  name: string;
  type: ProjectType;
  description?: string;
  tone?: ProjectTone;
  ownerId?: string;
  status?: ProjectStatus;
  tags?: string[];
}

export class ProjectService {
  private db: GocaraDatabase;

  constructor(db?: GocaraDatabase) {
    this.db = db ?? getDatabase();
  }

  usesDatabase(db: GocaraDatabase): boolean {
    return this.db === db;
  }

  async listProjects(options?: ListProjectsOptions): Promise<Project[]> {
    await this.db.init();
    let projects = await this.db.projects.list();

    // If database has no projects yet, fallback to sample projects
    if (projects.length === 0) {
      projects = sampleProjects.map((p) => ({
        ...p,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }));
    }

    // Filter by owner or active collaboration membership if specified
    if (options?.ownerId && options.ownerId !== "guest" && options.ownerId !== "user-demo-northstar") {
      const memberships = await this.db.collaboration.listProjectsForMemberUser(options.ownerId);
      const memberProjectIds = new Set(memberships.map((m) => m.projectId));
      projects = projects.filter(
        (p) => p.ownerId === options.ownerId || memberProjectIds.has(p.id) || !p.ownerId,
      );
    }

    // Filter by type
    if (options?.type) {
      projects = projects.filter((p) => p.type === options.type);
    }

    // Filter by status
    if (options?.status) {
      if (options.status.toLowerCase() === "active") {
        projects = projects.filter((p) => p.status !== "Archived");
      } else {
        projects = projects.filter((p) => p.status.toLowerCase() === options.status!.toLowerCase());
      }
    }

    // Filter by search query (name or description)
    if (options?.search && options.search.trim()) {
      const q = options.search.trim().toLowerCase();
      projects = projects.filter(
        (p) => p.name.toLowerCase().includes(q) || (p.description && p.description.toLowerCase().includes(q)),
      );
    }

    // Sort
    const sortBy = options?.sortBy || "updated";
    if (sortBy === "name") {
      projects.sort((a, b) => a.name.localeCompare(b.name));
    } else if (sortBy === "created") {
      projects.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
    } else {
      // "updated" default
      projects.sort((a, b) => (b.updatedAt || b.updated || "").localeCompare(a.updatedAt || a.updated || ""));
    }

    return projects;
  }

  async getProject(projectId: string): Promise<{ project: Project; document?: import("../domain/index.ts").EditorDocument } | null> {
    await this.db.init();
    let project = await this.db.projects.findById(projectId);

    if (!project) {
      const sample = sampleProjects.find((p) => p.id === projectId);
      if (sample) {
        project = {
          ...sample,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
      }
    }

    if (!project) return null;

    const editorDoc = await this.db.versions.findEditorDocumentByProjectId(projectId);

    return {
      project,
      document: editorDoc
        ? {
          id: editorDoc.id,
          elements: editorDoc.elements,
          width: editorDoc.width,
          height: editorDoc.height,
          backgroundColor: editorDoc.backgroundColor,
          sourceDesignInputId: editorDoc.sourceDesignInputId,
        }
        : undefined,
    };
  }

  async createProject(input: CreateProjectInput): Promise<Project> {
    await this.db.init();

    const trimmedName = input.name.trim();
    if (!trimmedName) {
      throw new Error("Project name is required");
    }

    const slug = trimmedName
      .toLowerCase()
      .replaceAll(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "project";
    const randomSuffix = typeof globalThis.crypto?.randomUUID === "function"
      ? globalThis.crypto.randomUUID().slice(0, 6)
      : Math.random().toString(36).slice(2, 8);
    const id = `${slug}-${randomSuffix}`;

    const tones: ProjectTone[] = ["lilac", "peach", "mint"];
    const tone = input.tone || tones[Math.floor(Math.random() * tones.length)] || "mint";
    const now = new Date().toISOString();

    const record: ProjectRecord = {
      id,
      name: trimmedName,
      initial: trimmedName[0]?.toUpperCase() || "P",
      type: input.type,
      status: input.status || "Draft",
      updated: "Created just now",
      tone,
      description: input.description || "A dedicated Gocara workspace for this experience.",
      ownerId: input.ownerId,
      createdAt: now,
      updatedAt: now,
      tags: input.tags || [],
    };

    const created = await this.db.projects.create(record);

    if (input.ownerId) {
      await this.db.collaboration.appendActivity({
        id: `act-proj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        projectId: created.id,
        actorUserId: input.ownerId,
        actorName: "Project Owner",
        actorRole: "owner",
        eventType: "project_created",
        summary: `Created project "${created.name}".`,
        createdAt: now,
      });
    }

    // Initialize baseline editor document for this project
    await this.db.versions.saveEditorDocument({
      id: `doc-${id}`,
      projectId: id,
      width: 800,
      height: 600,
      backgroundColor: "#ffffff",
      elements: [
        {
          id: `heading-${id}`,
          type: "text",
          text: trimmedName,
          x: 40,
          y: 40,
          width: 320,
          height: 48,
          fontSize: 32,
          fontWeight: 700,
          color: "#1f2d28",
        },
      ],
      updatedAt: now,
    });

    return created;
  }

  /**
   * Ensure a verified project record (for example rehydrated across serverless workers)
   * exists in this instance's database along with a baseline editor document.
   */
  async ensureProjectExists(project: Project): Promise<ProjectRecord> {
    await this.db.init();
    const existing = await this.db.projects.findById(project.id);
    if (existing) {
      return existing;
    }

    const now = new Date().toISOString();
    const record: ProjectRecord = {
      id: project.id,
      name: project.name.trim() || "Untitled project",
      initial: project.initial || project.name.trim()[0]?.toUpperCase() || "P",
      type: project.type,
      status: project.status || "Draft",
      updated: project.updated || "Created just now",
      tone: project.tone || "mint",
      description: project.description || "A dedicated Gocara workspace for this experience.",
      ownerId: project.ownerId,
      createdAt: project.createdAt || now,
      updatedAt: project.updatedAt || now,
      tags: project.tags || [],
    };

    let created: ProjectRecord;
    try {
      created = await this.db.projects.create(record);
    } catch {
      const raced = await this.db.projects.findById(project.id);
      if (raced) return raced;
      throw new Error(`Failed to persist project '${project.id}'`);
    }
    const existingDoc = await this.db.versions.findEditorDocumentByProjectId(project.id);
    if (!existingDoc) {
      await this.db.versions.saveEditorDocument({
        id: `doc-${project.id}`,
        projectId: project.id,
        width: 800,
        height: 600,
        backgroundColor: "#ffffff",
        elements: [
          {
            id: `heading-${project.id}`,
            type: "text",
            text: record.name,
            x: 40,
            y: 40,
            width: 320,
            height: 48,
            fontSize: 32,
            fontWeight: 700,
            color: "#1f2d28",
          },
        ],
        updatedAt: record.updatedAt,
      });
    }

    return created;
  }

  async updateProject(projectId: string, updates: Partial<ProjectRecord>): Promise<Project | null> {
    await this.db.init();
    return await this.db.projects.update(projectId, updates);
  }

  async deleteProject(projectId: string, archiveOnly: boolean = false): Promise<boolean> {
    await this.db.init();
    if (archiveOnly) {
      const updated = await this.db.projects.update(projectId, { status: "Archived" });
      return updated !== null;
    }
    return await this.db.projects.delete(projectId);
  }

  async duplicateProject(projectId: string, ownerId?: string): Promise<Project> {
    await this.db.init();
    const source = await this.getProject(projectId);
    if (!source) {
      throw new Error(`Project '${projectId}' not found`);
    }

    const cloneName = `${source.project.name} (Copy)`;
    const newProject = await this.createProject({
      name: cloneName,
      type: source.project.type,
      description: source.project.description,
      tone: source.project.tone,
      ownerId: ownerId || source.project.ownerId,
      status: "Draft",
      tags: source.project.tags,
    });

    // Copy editor document if exists
    if (source.document) {
      await this.db.versions.saveEditorDocument({
        id: `doc-${newProject.id}`,
        projectId: newProject.id,
        width: source.document.width,
        height: source.document.height,
        backgroundColor: source.document.backgroundColor,
        elements: structuredClone(source.document.elements),
        sourceDesignInputId: source.document.sourceDesignInputId,
        updatedAt: new Date().toISOString(),
      });
    }

    return newProject;
  }
}

// Global default service
let defaultProjectService: ProjectService | null = null;

export function getProjectService(): ProjectService {
  const db = getDatabase();
  if (!defaultProjectService || !defaultProjectService.usesDatabase(db)) {
    defaultProjectService = new ProjectService(db);
  }
  return defaultProjectService;
}
