import { promises as fs } from "node:fs";
import path from "node:path";
import type { StorageAdapter } from "../interfaces.ts";

export class JsonFileStorageAdapter<T> implements StorageAdapter<T> {
  private filePath: string;
  private defaultData: T;
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(filePath: string, defaultData: T) {
    this.filePath = path.resolve(filePath);
    this.defaultData = structuredClone(defaultData);
  }

  getResolvedPath(): string {
    return this.filePath;
  }

  async read(): Promise<T> {
    try {
      const dir = path.dirname(this.filePath);
      await fs.mkdir(dir, { recursive: true });

      const content = await fs.readFile(this.filePath, "utf-8");
      if (!content || !content.trim()) {
        await this.write(this.defaultData);
        return structuredClone(this.defaultData);
      }
      return JSON.parse(content) as T;
    } catch (error: unknown) {
      const err = error as NodeJS.ErrnoException;
      if (err.code === "ENOENT") {
        await this.write(this.defaultData);
        return structuredClone(this.defaultData);
      }
      throw error;
    }
  }

  private async writeAtomic(data: T): Promise<void> {
    const dir = path.dirname(this.filePath);
    await fs.mkdir(dir, { recursive: true });

    const serialized = JSON.stringify(data, null, 2);
    const randomSuffix = Math.random().toString(36).slice(2, 8);
    const tempPath = `${this.filePath}.tmp.${Date.now()}.${randomSuffix}`;

    await fs.writeFile(tempPath, serialized, "utf-8");

    let retries = 5;
    while (retries > 0) {
      try {
        await fs.rename(tempPath, this.filePath);
        break;
      } catch (renameErr: unknown) {
        retries -= 1;
        if (retries === 0) {
          await fs.unlink(tempPath).catch(() => {});
          throw renameErr;
        }
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
    }
  }

  async write(data: T): Promise<void> {
    this.writeQueue = this.writeQueue.then(() => this.writeAtomic(data));
    return this.writeQueue;
  }

  async update(mutator: (data: T) => void | Promise<void>): Promise<T> {
    let result: T;
    this.writeQueue = this.writeQueue.then(async () => {
      const current = await this.read();
      await mutator(current);
      await this.writeAtomic(current);
      result = structuredClone(current);
    });

    await this.writeQueue;
    return result!;
  }
}
