import type { CertificateRepository, StorageAdapter } from "../interfaces.ts";
import type { CertificateRecord, DatabaseSchema } from "../schema.ts";

export class StorageCertificateRepository implements CertificateRepository {
  private adapter: StorageAdapter<DatabaseSchema>;

  constructor(adapter: StorageAdapter<DatabaseSchema>) {
    this.adapter = adapter;
  }

  async findById(certificateId: string): Promise<CertificateRecord | null> {
    const data = await this.adapter.read();
    const list = data.certificates ?? [];
    return list.find((item) => item.certificateId === certificateId) ?? null;
  }

  async findByProjectId(projectId: string): Promise<CertificateRecord[]> {
    const data = await this.adapter.read();
    const list = data.certificates ?? [];
    return list.filter((item) => item.projectId === projectId);
  }

  async findBySnapshot(
    projectId: string,
    approvedSnapshotId: string,
    approvedRevision: number,
    originalDesignHash: string,
  ): Promise<CertificateRecord | null> {
    const data = await this.adapter.read();
    const list = data.certificates ?? [];
    return (
      list.find(
        (item) =>
          item.projectId === projectId &&
          item.approvedSnapshotId === approvedSnapshotId &&
          item.approvedRevision === approvedRevision &&
          item.originalDesignHash === originalDesignHash &&
          item.isValidated,
      ) ?? null
    );
  }

  async create(certificate: CertificateRecord): Promise<CertificateRecord> {
    await this.adapter.update((data) => {
      if (!Array.isArray(data.certificates)) {
        data.certificates = [];
      }
      const existing = data.certificates.find(
        (item) => item.certificateId === certificate.certificateId,
      );
      if (existing) {
        throw new Error(`Certificate '${certificate.certificateId}' already exists`);
      }
      data.certificates.push(certificate);
    });

    return certificate;
  }
}
