import os from "node:os";
import path from "node:path";
import { JsonFileStorageAdapter } from "./adapters/json-file-adapter.ts";
import { MemoryStorageAdapter } from "./adapters/memory-adapter.ts";
import {
  PostgresStorageAdapter,
  resolvePostgresConnectionString,
  type PostgresQueryExecutor,
} from "./postgres-storage.ts";
import type {
  AuditRepository,
  BetaRepository,
  CertificateRepository,
  CodeGenerationRepository,
  CollaborationRepository,
  DesignInputRepository,
  DesignSystemRepository,
  FigmaSyncRepository,
  ProjectRepository,
  SessionActivityRepository,
  StorageAdapter,
  UserRepository,
  VersionRepository,
  VisitRepository,
} from "./interfaces.ts";
import { StorageAuditRepository } from "./repositories/audit-repository.ts";
import { StorageBetaRepository } from "./repositories/beta-repository.ts";
import { StorageCertificateRepository } from "./repositories/certificate-repository.ts";
import { StorageCodeGenerationRepository } from "./repositories/code-generation-repository.ts";
import { StorageCollaborationRepository } from "./repositories/collaboration-repository.ts";
import { StorageDesignInputRepository } from "./repositories/design-input-repository.ts";
import { StorageDesignSystemRepository } from "./repositories/design-system-repository.ts";
import { StorageFigmaSyncRepository } from "./repositories/figma-sync-repository.ts";
import { createPostgresRepositories } from "./repositories/postgres-repositories.ts";
import { StorageProjectRepository } from "./repositories/project-repository.ts";
import { StorageSessionActivityRepository } from "./repositories/session-activity-repository.ts";
import { StorageUserRepository } from "./repositories/user-repository.ts";
import { StorageVersionRepository } from "./repositories/version-repository.ts";
import { StorageVisitRepository } from "./repositories/visit-repository.ts";
import type { DatabaseSchema } from "./schema.ts";
import { INITIAL_DATABASE_SCHEMA } from "./schema.ts";
import { seedDemoData } from "./seed.ts";

export class GocaraDatabase {
  readonly adapter: StorageAdapter<DatabaseSchema>;
  readonly users: UserRepository;
  readonly projects: ProjectRepository;
  readonly audits: AuditRepository;
  readonly versions: VersionRepository;
  readonly designInputs: DesignInputRepository;
  readonly certificates: CertificateRepository;
  readonly userSessions: SessionActivityRepository;
  readonly appVisits: VisitRepository;
  readonly beta: BetaRepository;
  readonly figmaSyncs: FigmaSyncRepository;
  readonly codeGenerations: CodeGenerationRepository;
  readonly designSystems: DesignSystemRepository;
  readonly collaboration: CollaborationRepository;

  private readonly postgresAdapter: PostgresStorageAdapter | null;
  private isInitialized = false;

  constructor(adapter: StorageAdapter<DatabaseSchema>) {
    this.adapter = adapter;
    if (adapter instanceof PostgresStorageAdapter) {
      this.postgresAdapter = adapter;
      const pgRepos = createPostgresRepositories(adapter);
      this.users = pgRepos.users;
      this.projects = pgRepos.projects;
      this.audits = pgRepos.audits;
      this.versions = pgRepos.versions;
      this.designInputs = pgRepos.designInputs;
      this.certificates = pgRepos.certificates;
      this.userSessions = pgRepos.userSessions;
      this.appVisits = pgRepos.appVisits;
      this.beta = pgRepos.beta;
      this.figmaSyncs = pgRepos.figmaSyncs;
      this.codeGenerations = pgRepos.codeGenerations;
      this.designSystems = pgRepos.designSystems;
      this.collaboration = pgRepos.collaboration;
    } else {
      this.postgresAdapter = null;
      this.users = new StorageUserRepository(adapter);
      this.projects = new StorageProjectRepository(adapter);
      this.audits = new StorageAuditRepository(adapter);
      this.versions = new StorageVersionRepository(adapter);
      this.designInputs = new StorageDesignInputRepository(adapter);
      this.certificates = new StorageCertificateRepository(adapter);
      this.userSessions = new StorageSessionActivityRepository(adapter);
      this.appVisits = new StorageVisitRepository(adapter);
      this.beta = new StorageBetaRepository(adapter);
      this.figmaSyncs = new StorageFigmaSyncRepository(adapter);
      this.codeGenerations = new StorageCodeGenerationRepository(adapter);
      this.designSystems = new StorageDesignSystemRepository(adapter);
      this.collaboration = new StorageCollaborationRepository(adapter);
    }
  }

  async init(): Promise<void> {
    if (this.isInitialized) return;
    if (this.postgresAdapter) {
      await this.postgresAdapter.ensureInitialized();
      this.isInitialized = true;
      return;
    }
    const current = await this.adapter.read();
    const seeded = seedDemoData(current);
    if (
      seeded.users.length !== current.users.length ||
      seeded.projects.length !== current.projects.length ||
      seeded.audits.length !== current.audits.length
    ) {
      await this.adapter.write(seeded);
    }
    this.isInitialized = true;
  }

  async reset(): Promise<void> {
    if (
      this.postgresAdapter &&
      process.env.NODE_ENV === "production" &&
      process.env.GOCARA_ALLOW_POSTGRES_RESET !== "true"
    ) {
      throw new Error("Database reset is disabled on PostgreSQL in production.");
    }
    const seeded = seedDemoData(INITIAL_DATABASE_SCHEMA);
    await this.adapter.write(seeded);
    this.isInitialized = true;
  }
}

declare global {
  var __gocaraDatabase: GocaraDatabase | undefined;
}

export interface GetDatabaseOptions {
  memory?: boolean;
  filePath?: string;
  forceNew?: boolean;
  postgresExecutor?: PostgresQueryExecutor;
}

function resolveDefaultDataDir(): string {
  const configured = process.env.GOCARA_DATA_DIR?.trim();
  if (configured) return configured;
  if (process.env.VERCEL === "1") {
    return path.join(os.tmpdir(), ".gocara-data");
  }
  return ".gocara-data";
}

function createStorageAdapter(options?: GetDatabaseOptions): StorageAdapter<DatabaseSchema> {
  const useMemory = Boolean(options?.memory || process.env.GOCARA_DB_MEMORY === "true");
  if (useMemory) {
    return new MemoryStorageAdapter(seedDemoData(INITIAL_DATABASE_SCHEMA));
  }

  if (options?.filePath) {
    return new JsonFileStorageAdapter(
      options.filePath,
      seedDemoData(INITIAL_DATABASE_SCHEMA),
    );
  }

  if (options?.postgresExecutor) {
    return new PostgresStorageAdapter(options.postgresExecutor);
  }

  const connectionString = resolvePostgresConnectionString();
  if (connectionString) {
    return new PostgresStorageAdapter(connectionString);
  }

  const filePath = path.join(resolveDefaultDataDir(), "gocara.json");
  return new JsonFileStorageAdapter(filePath, seedDemoData(INITIAL_DATABASE_SCHEMA));
}

export function getDatabase(options?: GetDatabaseOptions): GocaraDatabase {
  if (options?.forceNew) {
    return new GocaraDatabase(createStorageAdapter(options));
  }

  if (!globalThis.__gocaraDatabase) {
    globalThis.__gocaraDatabase = new GocaraDatabase(createStorageAdapter(options));
  }

  return globalThis.__gocaraDatabase;
}
