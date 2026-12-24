export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// `BlobStore` on the local disk (ARCH ADR-13, "Local run"). Bytes go under `<root>/attachments/<submissionId>/<attachmentId>`
// (the root is the gitignored `.local/blobs`), beside a small `<attachmentId>.meta.json` holding the content type, size and
// tags, and an empty `<attachmentId>.used` marker made when the bytes are accepted and never removed with the file. The key never holds a file name, and a key that is not exactly that shape is refused, so no path can escape the root.
//
// Upload and download go through HMAC-signed, short-lived URLs served by the local server (`blobRoutes.ts`), the way a
// presigned S3 URL works: the signature covers the key, the expiry and the size or file name, so none can be changed.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { link, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import type { Readable } from 'node:stream';
import type { BlobStore, UploadTarget } from '@intake/shared/ports/attachments';

/** `attachments/<submissionId>/<attachmentId>`: ids are letters and digits only. */
const KEY = /^attachments\/([A-Za-z0-9]{1,64})\/([A-Za-z0-9]{1,64})$/;

export const BLOB_URL_PREFIX = '/api/local-blobs';

interface Meta {
  size: number;
  contentType: string;
  tags: Record<string, string>;
}

export interface DiskBlobStoreOptions {
  /** Folder that holds the bytes. Must be outside the source tree (the local run uses `.local/blobs`). */
  root: string;
  /** Signing secret. Default: random for this process, so links stop working when the server restarts. */
  secret?: Buffer;
  /** Epoch milliseconds; tests pass a fake. */
  now?: () => number;
}

export type BlobCheck = { ok: true } | { ok: false; status: 400 | 403 | 404 | 409 | 413; message: string };

export class DiskBlobStore implements BlobStore {
  private readonly root: string;
  private readonly secret: Buffer;
  private readonly now: () => number;

  constructor(options: DiskBlobStoreOptions) {
    this.root = resolve(options.root);
    this.secret = options.secret ?? randomBytes(32);
    this.now = options.now ?? Date.now;
  }

  private paths(key: string): { file: string; meta: string } {
    const m = KEY.exec(key);
    if (!m) throw new Error('not a valid blob key');
    const file = join(this.root, 'attachments', m[1]!, m[2]!);
    return { file, meta: `${file}.meta.json` };
  }

  private sign(parts: readonly string[]): string {
    return createHmac('sha256', this.secret).update(parts.join('\n')).digest('hex');
  }

  private verify(parts: readonly string[], sig: string | null): boolean {
    if (!sig) return false;
    const a = Buffer.from(this.sign(parts), 'hex');
    const b = Buffer.from(sig, 'hex');
    return a.length === b.length && timingSafeEqual(a, b);
  }

  async createUpload(key: string, opts: { contentType: string; maxBytes: number; expiresInSeconds: number }): Promise<UploadTarget> {
    this.paths(key);
    const exp = String(Math.floor(this.now() / 1000) + opts.expiresInSeconds);
    const max = String(opts.maxBytes);
    const sig = this.sign(['PUT', key, exp, max, opts.contentType]);
    const q = new URLSearchParams({ exp, max, type: opts.contentType, sig });
    return { url: `${BLOB_URL_PREFIX}/${key}?${q.toString()}`, fields: {} };
  }

  async createDownloadUrl(key: string, fileName: string, expiresInSeconds: number): Promise<string> {
    this.paths(key);
    const exp = String(Math.floor(this.now() / 1000) + expiresInSeconds);
    const sig = this.sign(['GET', key, exp, fileName]);
    const q = new URLSearchParams({ exp, name: fileName, sig });
    return `${BLOB_URL_PREFIX}/${key}?${q.toString()}`;
  }

  private async readMeta(key: string): Promise<Meta | null> {
    const { meta, file } = this.paths(key);
    try {
      const stored = JSON.parse(await readFile(meta, 'utf8')) as Meta;
      const size = (await stat(file)).size;
      return { ...stored, size };
    } catch {
      return null;
    }
  }

  async head(key: string): Promise<{ size: number; contentType: string; tags: Record<string, string> } | null> {
    return this.readMeta(key);
  }

  async read(key: string): Promise<Uint8Array | null> {
    try {
      return new Uint8Array(await readFile(this.paths(key).file));
    } catch {
      return null;
    }
  }

  async delete(key: string): Promise<void> {
    const { file, meta } = this.paths(key);
    await rm(file, { force: true });
    await rm(meta, { force: true });
  }

  async tag(key: string, tags: Record<string, string>): Promise<void> {
    const current = await this.readMeta(key);
    if (!current) return;
    await writeFile(this.paths(key).meta, JSON.stringify({ ...current, tags }), 'utf8');
  }

  /** Writes an object directly (the seed uses it to put small synthetic files in place of a browser upload). */
  async writeObject(key: string, bytes: Uint8Array, contentType: string): Promise<void> {
    const { file, meta } = this.paths(key);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, bytes);
    await writeFile(meta, JSON.stringify({ size: bytes.length, contentType, tags: {} } satisfies Meta), 'utf8');
  }

  // ---- the local server's side of a signed URL ----

  /** Checks an upload URL: the key shape, the expiry and the signature. Returns the signed size limit and content type. */
  checkUpload(key: string, q: URLSearchParams): (BlobCheck & { ok: false }) | { ok: true; maxBytes: number; contentType: string } {
    if (!KEY.test(key)) return { ok: false, status: 404, message: 'That was not found.' };
    const exp = q.get('exp') ?? '';
    const max = q.get('max') ?? '';
    const type = q.get('type') ?? '';
    if (!this.verify(['PUT', key, exp, max, type], q.get('sig'))) return { ok: false, status: 403, message: 'This upload link is not valid.' };
    if (Number(exp) * 1000 <= this.now()) return { ok: false, status: 403, message: 'This upload link has expired. Start the upload again.' };
    return { ok: true, maxBytes: Number(max), contentType: type };
  }

  /**
   * Streams an upload to disk, refusing more than `maxBytes` (the declared size, signed into the URL). Nothing is kept for a
   * refused or broken upload.
   */
  async acceptUpload(key: string, body: Readable, contentLength: number | null, limit: { maxBytes: number; contentType: string }): Promise<BlobCheck> {
    if (contentLength !== null && contentLength > limit.maxBytes) {
      body.resume();
      return { ok: false, status: 413, message: 'This file is larger than the size you said it was.' };
    }
    const { file, meta } = this.paths(key);
    const used = `${file}.used`;
    await mkdir(dirname(file), { recursive: true });
    // A link works once: while the object is there, and also after it was removed (the marker stays), the key takes no more bytes.
    if ((await stat(file).then(() => true, () => false)) || (await stat(used).then(() => true, () => false))) {
      body.resume();
      return { ok: false, status: 409, message: 'This file was already uploaded. Start a new upload to replace it.' };
    }
    const tmp = `${file}.part-${randomBytes(6).toString('hex')}`;
    const out = createWriteStream(tmp);
    let size = 0;
    let tooBig = false;
    let claimed = false;
    let linked = false;
    try {
      await new Promise<void>((done, fail) => {
        body.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size > limit.maxBytes) {
            tooBig = true;
            body.unpipe(out);
            out.destroy();
            body.resume();
            done();
          }
        });
        body.on('error', fail);
        out.on('error', fail);
        out.on('finish', () => done());
        body.pipe(out);
      });
      if (tooBig) {
        await rm(tmp, { force: true });
        return { ok: false, status: 413, message: 'This file is larger than the size you said it was.' };
      }
      // Write once: the key is claimed with an exclusive create of the marker, and the object only if the key is still empty (a hard
      // link fails when the file exists), so the bytes a finished upload left there are never replaced by a second use of the same
      // signed link, not even after the file was removed. This is what the scan is made against.
      try {
        await writeFile(used, '', { flag: 'wx' });
      } catch (error) {
        await rm(tmp, { force: true });
        if ((error as NodeJS.ErrnoException).code === 'EEXIST') return { ok: false, status: 409, message: 'This file was already uploaded. Start a new upload to replace it.' };
        throw error;
      }
      claimed = true;
      try {
        await link(tmp, file);
      } catch (error) {
        await rm(tmp, { force: true });
        if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
          await rm(used, { force: true });
          return { ok: false, status: 409, message: 'This file was already uploaded. Start a new upload to replace it.' };
        }
        throw error;
      }
      linked = true;
      await rm(tmp, { force: true });
      await writeFile(meta, JSON.stringify({ size, contentType: limit.contentType, tags: {} } satisfies Meta), 'utf8');
      return { ok: true };
    } catch {
      // Nothing half-made is kept: an object whose details could not be written is removed, and the link is free to be used again.
      await rm(tmp, { force: true });
      if (linked) await rm(file, { force: true });
      if (claimed) await rm(used, { force: true });
      return { ok: false, status: 400, message: 'The upload did not finish. Try again.' };
    }
  }

  /** Checks a download URL and opens the bytes. */
  async openDownload(key: string, q: URLSearchParams): Promise<{ ok: true; stream: Readable; size: number; contentType: string; fileName: string } | (BlobCheck & { ok: false })> {
    if (!KEY.test(key)) return { ok: false, status: 404, message: 'That was not found.' };
    const exp = q.get('exp') ?? '';
    const name = q.get('name') ?? '';
    if (!this.verify(['GET', key, exp, name], q.get('sig'))) return { ok: false, status: 403, message: 'This download link is not valid.' };
    if (Number(exp) * 1000 <= this.now()) return { ok: false, status: 403, message: 'This download link has expired. Ask for a new one.' };
    const meta = await this.readMeta(key);
    if (!meta) return { ok: false, status: 404, message: 'That file is no longer there.' };
    return { ok: true, stream: createReadStream(this.paths(key).file), size: meta.size, contentType: meta.contentType, fileName: name };
  }
}
