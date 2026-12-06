import type { StorageAdapter } from "../interfaces.ts";

export class MemoryStorageAdapter<T> implements StorageAdapter<T> {
  private data: T;

  constructor(initialData: T) {
    this.data = structuredClone(initialData);
  }

  async read(): Promise<T> {
    return structuredClone(this.data);
  }

  async write(data: T): Promise<void> {
    this.data = structuredClone(data);
  }

  async update(mutator: (data: T) => void | Promise<void>): Promise<T> {
    const clone = structuredClone(this.data);
    await mutator(clone);
    this.data = clone;
    return structuredClone(this.data);
  }
}
