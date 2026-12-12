// `BlobStore` in memory (tests only). It records every link it hands out, so a test can read the lifetime it was given,
// and `upload` plays the browser's part: it sends bytes to the target `createUpload` returned, refusing more than `maxBytes`.
import type { BlobStore, UploadTarget } from '@intake/shared/ports/attachments';

interface Stored {
  bytes: Uint8Array;
  contentType: string;
  tags: Record<string, string>;
}

export class MemoryBlobStore implements BlobStore {
  readonly objects = new Map<string, Stored>();
  readonly uploads: { key: string; contentType: string; maxBytes: number; expiresInSeconds: number }[] = [];
  readonly downloads: { key: string; fileName: string; expiresInSeconds: number }[] = [];
  readonly deleted: string[] = [];

  async createUpload(key: string, opts: { contentType: string; maxBytes: number; expiresInSeconds: number }): Promise<UploadTarget> {
    this.uploads.push({ key, ...opts });
    return { url: `memory://upload/${key}`, fields: {} };
  }

  async createDownloadUrl(key: string, fileName: string, expiresInSeconds: number): Promise<string> {
    this.downloads.push({ key, fileName, expiresInSeconds });
    return `memory://download/${key}`;
  }

  async head(key: string): Promise<{ size: number; contentType: string; tags: Record<string, string> } | null> {
    const o = this.objects.get(key);
    return o ? { size: o.bytes.length, contentType: o.contentType, tags: { ...o.tags } } : null;
  }

  /** Every key whose bytes were read, so a test can see what a task touched. */
  readonly reads: string[] = [];

  async read(key: string): Promise<Uint8Array | null> {
    this.reads.push(key);
    return this.objects.get(key)?.bytes ?? null;
  }

  async delete(key: string): Promise<void> {
    this.deleted.push(key);
    this.objects.delete(key);
  }

  async tag(key: string, tags: Record<string, string>): Promise<void> {
    const o = this.objects.get(key);
    if (o) o.tags = { ...tags };
  }

  /** The browser's PUT to the last upload target made for `key`. Returns false when the bytes exceed the target's limit. */
  upload(key: string, bytes: Uint8Array): boolean {
    const target = [...this.uploads].reverse().find((u) => u.key === key);
    if (!target || bytes.length > target.maxBytes) return false;
    this.objects.set(key, { bytes, contentType: target.contentType, tags: {} });
    return true;
  }

  /** Puts an object in place directly (the seed and tests). */
  async writeObject(key: string, bytes: Uint8Array, contentType: string): Promise<void> {
    this.objects.set(key, { bytes, contentType, tags: {} });
  }
}
