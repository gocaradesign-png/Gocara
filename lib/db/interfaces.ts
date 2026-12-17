import type {
  AuditIssueRecord,
  AuditRecord,
  CertificateRecord,
  DesignInputRecord,
  EditorDocumentRecord,
  ProjectRecord,
  UserRecord,
  VersionRecord,
} from "./schema.ts";

export interface StorageAdapter<T> {
  read(): Promise<T>;
  write(data: T): Promise<void>;
  update(mutator: (data: T) => void | Promise<void>): Promise<T>;
}

export interface UserRepository {
  findById(id: string): Promise<UserRecord | null>;
  findByEmail(email: string): Promise<UserRecord | null>;
  create(user: UserRecord): Promise<UserRecord>;
  update(id: string, updates: Partial<UserRecord>): Promise<UserRecord | null>;
  delete(id: string): Promise<boolean>;
  list(): Promise<UserRecord[]>;
}

export interface ProjectRepository {
  findById(id: string): Promise<ProjectRecord | null>;
  findByOwner(ownerId: string): Promise<ProjectRecord[]>;
  create(project: ProjectRecord): Promise<ProjectRecord>;
  update(id: string, updates: Partial<ProjectRecord>): Promise<ProjectRecord | null>;
  delete(id: string): Promise<boolean>;
  list(): Promise<ProjectRecord[]>;
}

export interface AuditRepository {
  findById(id: string): Promise<AuditRecord | null>;
  findByProjectId(projectId: string): Promise<AuditRecord[]>;
  create(audit: AuditRecord): Promise<AuditRecord>;
  update(id: string, updates: Partial<AuditRecord>): Promise<AuditRecord | null>;
  saveIssues(issues: AuditIssueRecord[]): Promise<void>;
  findIssuesByAuditId(auditId: string): Promise<AuditIssueRecord[]>;
  delete(id: string): Promise<boolean>;
}

export interface VersionRepository {
  findById(id: string): Promise<VersionRecord | null>;
  findByProjectId(projectId: string): Promise<VersionRecord[]>;
  create(version: VersionRecord): Promise<VersionRecord>;
  update(id: string, updates: Partial<VersionRecord>): Promise<VersionRecord | null>;
  saveEditorDocument(document: EditorDocumentRecord): Promise<void>;
  findEditorDocumentByVersionId(versionId: string): Promise<EditorDocumentRecord | null>;
  findEditorDocumentByProjectId(projectId: string): Promise<EditorDocumentRecord | null>;
  delete(id: string): Promise<boolean>;
}

export interface DesignInputRepository {
  findById(id: string): Promise<DesignInputRecord | null>;
  findByProjectId(projectId: string): Promise<DesignInputRecord[]>;
  create(input: DesignInputRecord): Promise<DesignInputRecord>;
  update(id: string, updates: Partial<DesignInputRecord>): Promise<DesignInputRecord | null>;
  delete(id: string): Promise<boolean>;
}

export interface CertificateRepository {
  findById(certificateId: string): Promise<CertificateRecord | null>;
  findByProjectId(projectId: string): Promise<CertificateRecord[]>;
  findBySnapshot(
    projectId: string,
    approvedSnapshotId: string,
    approvedRevision: number,
    originalDesignHash: string,
  ): Promise<CertificateRecord | null>;
  create(certificate: CertificateRecord): Promise<CertificateRecord>;
}
