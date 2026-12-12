// The local sample virus check, through the real attachment routes and the real `applyScanResult`.
import { readdir, readFile, stat } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SAMPLE_CHECK_ATTACHMENT_CONFIG } from '@intake/shared/api/attachments';
import { makeAttachmentWorld, type AttachmentWorld } from '../../../test/attachments/world.ts';
import { SampleVirusCheck, buildSampleTestString } from './SampleVirusCheck.ts';

const encoder = new TextEncoder();

async function world(over: ConstructorParameters<typeof SampleVirusCheck>[0] extends infer O ? Partial<O> : never = {}) {
  const w = await makeAttachmentWorld({ config: SAMPLE_CHECK_ATTACHMENT_CONFIG });
  const check = new SampleVirusCheck({ blobs: w.rt.blobs, attachments: w.rt.deps.attachments, delayMs: () => 0, ...over });
  w.rt.deps.scanner = check;
  return { w, check };
}

/** Upload with the given bytes, as the browser does. */
async function upload(w: AttachmentWorld, name: string, content: Uint8Array) {
  const started = await w.call('attachments.start', 'sam', { params: { id: w.draft }, body: { filename: name, contentType: 'text/plain', size: content.length } });
  const aid = started.body.attachment.id as string;
  const rec = (await w.rt.deps.attachments.get(w.draft, aid))!;
  w.rt.blobs.upload(rec.blobKey, content);
  const completed = await w.call('attachments.complete', 'sam', { params: { id: w.draft, aid } });
  return { aid, key: rec.blobKey, completed };
}
const statusOf = async (w: AttachmentWorld, aid: string) => (await w.rt.deps.attachments.get(w.draft, aid))!.status;

describe('SampleVirusCheck', () => {
  it('plain bytes go from checking to clean, and download then works', async () => {
    const { w, check } = await world();
    const { aid, completed } = await upload(w, 'a.txt', encoder.encode('hello'));
    expect(completed.body.attachment.status).toBe('scanning');
    await check.idle();
    expect(await statusOf(w, aid)).toBe('clean');
    expect((await w.call('attachments.download', 'sam', { params: { id: w.draft, aid } })).status).toBe(200);
  });

  it('bytes holding the test string are infected and the stored bytes are deleted', async () => {
    const { w, check } = await world();
    const content = encoder.encode(`before ${buildSampleTestString()} after`);
    const { aid, key } = await upload(w, 'b.txt', content);
    await check.idle();
    expect(await statusOf(w, aid)).toBe('infected');
    expect(await w.rt.blobs.head(key)).toBeNull();
  });

  it('"block next" gives infected once and then turns itself off', async () => {
    const { w, check } = await world();
    check.switches.blockNext = true;
    const first = await upload(w, 'a.txt', encoder.encode('one'));
    const second = await upload(w, 'b.txt', encoder.encode('two'));
    await check.idle();
    expect(await statusOf(w, first.aid)).toBe('infected');
    expect(await statusOf(w, second.aid)).toBe('clean');
    expect(check.switches.blockNext).toBe(false);
  });

  it('"not answering" leaves the file scanning, and never calls back', async () => {
    const { w, check } = await world();
    check.switches.notAnswering = true;
    const { aid } = await upload(w, 'a.txt', encoder.encode('one'));
    await check.idle();
    expect(await statusOf(w, aid)).toBe('scanning');
    expect((await w.call('attachments.download', 'sam', { params: { id: w.draft, aid } })).status).toBe(409);
  });

  it('"not answering" does not use up "block next"', async () => {
    const { w, check } = await world();
    check.switches.notAnswering = true;
    check.switches.blockNext = true;
    await upload(w, 'a.txt', encoder.encode('one'));
    await check.idle();
    expect(check.switches.blockNext).toBe(true);
  });

  it('waits for the delay before it answers', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const waited: number[] = [];
    const { w, check } = await world({ delayMs: () => 3000, wait: async (ms) => { waited.push(ms); await gate; } });
    const { aid } = await upload(w, 'a.txt', encoder.encode('one'));
    await Promise.resolve();
    expect(waited).toEqual([3000]);
    expect(await statusOf(w, aid)).toBe('scanning');
    release();
    await check.idle();
    expect(await statusOf(w, aid)).toBe('clean');
  });

  it('a file removed while it waited is left alone and nothing throws', async () => {
    const { w, check } = await world();
    const { aid, key } = await upload(w, 'a.txt', encoder.encode('one'));
    await w.rt.blobs.delete(key);
    await check.idle();
    expect(await statusOf(w, aid)).toBe('scanning');
  });
});

describe('the antivirus test string', () => {
  it('is never written out as a literal in any file of the repository', async () => {
    const full = buildSampleTestString();
    // A slice that crosses the point where the two halves meet, so the source of the halves cannot hold it either.
    const needles = [full, full.slice(25, 55), full.slice(12, 40)];
    const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
    const skip = new Set(['node_modules', '.git', '.local', 'dist', 'cdk.out', 'coverage', '.vite']);
    const hits: string[] = [];
    async function walk(dir: string): Promise<void> {
      for (const name of await readdir(dir)) {
        if (skip.has(name)) continue;
        const path = join(dir, name);
        const info = await stat(path);
        if (info.isDirectory()) await walk(path);
        else if (info.size < 5_000_000) {
          const text = (await readFile(path)).toString('latin1');
          if (needles.some((n) => text.includes(n))) hits.push(relative(root, path));
        }
      }
    }
    await walk(root);
    expect(hits).toEqual([]);
    expect(full).toHaveLength(68);
  });
});
