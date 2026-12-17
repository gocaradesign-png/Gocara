import os from "node:os";
import path from "node:path";
import { JsonFileStorageAdapter } from "./adapters/json-file-adapter.ts";
import { MemoryStorageAdapter } from "./adapters/memory-adapter.ts";
import type {
  AuditRepository,
  CertificateRepository,
  DesignInputRepository,
  ProjectRepository,
  StorageAdapter,
  UserRepository,
  VersionRepository,
} from "./interfaces.ts";
import { StorageAuditRepository } from "./repositories/audit-repository.ts";
import { StorageCertificateRepository } from "./repositories/certificate-repository.ts";
import { StorageDesignInputRepository } from "./repositories/design-input-repository.ts";
import { StorageProjectRepository } from "./repositories/project-repository.ts";
import { StorageUserRepository } from "./repositories/user-repository.ts";
import { StorageVersionRepository } from "./repositories/version-repository.ts";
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

  private isInitialized = false;

  constructor(adapter: StorageAdapter<DatabaseSchema>) {
    this.adapter = adapter;
    this.users = new StorageUserRepository(adapter);
    this.projects = new StorageProjectRepository(adapter);
    this.audits = new StorageAuditRepository(adapter);
    this.versions = new StorageVersionRepository(adapter);
    this.designInputs = new StorageDesignInputRepository(adapter);
    this.certificates = new StorageCertificateRepository(adapter);
  }

  async init(): Promise<void> {
    if (this.isInitialized) return;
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
}

function resolveDefaultDataDir(): string {
  const configured = process.env.GOCARA_DATA_DIR?.trim();
  if (configured) return configured;
  if (process.env.VERCEL === "1") {
    return path.join(os.tmpdir(), ".gocara-data");
  }
  return ".gocara-data";
}

export function getDatabase(options?: GetDatabaseOptions): GocaraDatabase {
  if (options?.forceNew) {
    const adapter = options.memory
      ? new MemoryStorageAdapter(seedDemoData(INITIAL_DATABASE_SCHEMA))
      : new JsonFileStorageAdapter(
        options.filePath || path.join(resolveDefaultDataDir(), "gocara.json"),
        seedDemoData(INITIAL_DATABASE_SCHEMA),
      );
    return new GocaraDatabase(adapter);
  }

  if (!globalThis.__gocaraDatabase) {
    const useMemory = options?.memory || process.env.GOCARA_DB_MEMORY === "true";
    const dataDir = resolveDefaultDataDir();
    const filePath = options?.filePath || path.join(dataDir, "gocara.json");

    const adapter = useMemory
      ? new MemoryStorageAdapter(seedDemoData(INITIAL_DATABASE_SCHEMA))
      : new JsonFileStorageAdapter(filePath, seedDemoData(INITIAL_DATABASE_SCHEMA));

    globalThis.__gocaraDatabase = new GocaraDatabase(adapter);
  }

  return globalThis.__gocaraDatabase;
}
