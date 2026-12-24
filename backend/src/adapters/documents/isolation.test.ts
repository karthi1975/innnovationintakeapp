// S4 and S5: reading a document never blocks or crashes the server, and the zip guard counts the entries that are really there.
import { describe, expect, it } from 'vitest';
import { createDocumentTextExtractor } from './createDocumentTextExtractor.ts';
import { bigDocx } from './testZips.ts';
import { guardZipContainer, rebuildZip } from './zipGuard.ts';
import { OutcomeError } from './OutcomeError.ts';
import { lastChildPeakMb, readerStats } from './runInChild.ts';
import { NOT_READ_REASON } from '../../ai/documents.ts';

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const input = (bytes: Uint8Array, contentType: string) => ({ bytes, contentType, profile: 'generic' as const });
const outcomeOf = (fn: () => unknown): string | undefined => {
  try {
    fn();
  } catch (e) {
    return e instanceof OutcomeError ? e.outcome : 'other';
  }
  return undefined;
};

describe('the zip guard counts real entries (S5)', () => {
  const parts = Array.from({ length: 2500 }, (_, i) => ({ name: `f${i}.txt`, data: Buffer.from('x') }));

  it('refuses a central directory that holds more entries than the end record says', () => {
    // The end record says 1 entry; the directory really holds 2500, which a zip reader walks all the same.
    const lying = rebuildZip(parts);
    const eocd = lying.length - 22;
    lying.writeUInt16LE(1, eocd + 8);
    lying.writeUInt16LE(1, eocd + 10);
    expect(outcomeOf(() => guardZipContainer(lying))).toBe('containerRefused');
  });

  it('still reads an honest zip and refuses an honest one with too many entries', () => {
    expect(guardZipContainer(rebuildZip(parts.slice(0, 3)))).toHaveLength(3);
    expect(outcomeOf(() => guardZipContainer(rebuildZip(parts)))).toBe('containerRefused');
  });

  it('refuses a directory that is shorter or longer than its recorded size', () => {
    const z = rebuildZip(parts.slice(0, 3));
    const eocd = z.length - 22;
    z.writeUInt32LE(z.readUInt32LE(eocd + 12) + 5, eocd + 12);
    expect(['corrupt', 'containerRefused']).toContain(outcomeOf(() => guardZipContainer(z)));
  });
});

describe('a heavy or stuck document cannot take the server down (S4)', () => {
  it('a Word file that needs more memory than a reader may use ends as tooLarge, and the next file is still read', async () => {
    const extractor = createDocumentTextExtractor({ memoryLimitMb: 48, timeoutMs: 60_000 });
    const result = await extractor.extract(input(bigDocx(30 * 1024 * 1024), DOCX));
    expect(result).toEqual({ ok: false, outcome: 'tooLarge' });
    const next = await extractor.extract(input(Buffer.from('hello there'), 'text/plain'));
    expect(next).toMatchObject({ ok: true, text: 'hello there' });
  }, 120_000);

  it('a reader stuck in synchronous work is stopped at the time limit, and the server keeps answering meanwhile', async () => {
    const extractor = createDocumentTextExtractor({ timeoutMs: 400, childUrl: new URL('./spinChild.ts', import.meta.url) });
    let ticks = 0;
    const timer = setInterval(() => (ticks += 1), 20);
    const started = Date.now();
    const result = await extractor.extract(input(Buffer.from('x'), 'text/plain'));
    clearInterval(timer);
    expect(result).toEqual({ ok: false, outcome: 'timeout' });
    expect(Date.now() - started).toBeLessThan(3000);
    expect(ticks).toBeGreaterThan(5);
  });

  it('a normal Word file still reads through the worker', async () => {
    const extractor = createDocumentTextExtractor();
    const result = await extractor.extract(input(bigDocx(20_000), DOCX));
    expect(result).toMatchObject({ ok: true });
  });
});

// F2: one reader at a time per process; the rest wait in order. The time limit starts when a reader starts, and waiting is bounded.
describe('readers run one at a time (F2)', () => {
  const sleeper = (ms: number, extra: object = {}) => ({
    extractor: createDocumentTextExtractor({ timeoutMs: 800, childUrl: new URL('./sleepChild.ts', import.meta.url), ...extra }),
    bytes: Buffer.alloc(ms, 1),
  });

  it('three at once never run together, all finish, and the wait does not use up their own time limit', async () => {
    const { extractor, bytes } = sleeper(300, { timeoutMs: 500 });
    let peakRunning = 0;
    let peakWaiting = 0;
    const timer = setInterval(() => {
      const { running, waiting } = readerStats();
      peakRunning = Math.max(peakRunning, running);
      peakWaiting = Math.max(peakWaiting, waiting);
    }, 5);
    const started = Date.now();
    const results = await Promise.all([1, 2, 3].map(() => extractor.extract(input(bytes, 'text/plain'))));
    clearInterval(timer);
    // The third waited about 600 ms, longer than its own 500 ms limit, and still read.
    expect(results.map((r) => r.ok)).toEqual([true, true, true]);
    expect(peakRunning).toBe(1);
    expect(peakWaiting).toBe(2);
    expect(Date.now() - started).toBeGreaterThanOrEqual(850);
  });

  it('a reader that waits longer than the wait limit gives up as busy, and the one running is not touched', async () => {
    const { extractor, bytes } = sleeper(700, { maxWaitMs: 120, timeoutMs: 2000 });
    const first = extractor.extract(input(bytes, 'text/plain'));
    await new Promise((r) => setTimeout(r, 30));
    const started = Date.now();
    expect(await extractor.extract(input(Buffer.alloc(10), 'text/plain'))).toEqual({ ok: false, outcome: 'busy' });
    expect(Date.now() - started).toBeLessThan(400);
    expect((await first).ok).toBe(true);
    expect(readerStats()).toEqual({ running: 0, waiting: 0 });
  });

  it('too many waiting at once are refused at once instead of piling up', async () => {
    const { extractor, bytes } = sleeper(300, { maxWaitMs: 5000, maxWaiting: 2, timeoutMs: 2000 });
    const all = await Promise.all(Array.from({ length: 5 }, () => extractor.extract(input(bytes, 'text/plain'))));
    expect(all.filter((r) => r.ok)).toHaveLength(3);
    expect(all.filter((r) => !r.ok)).toEqual([{ ok: false, outcome: 'busy' }, { ok: false, outcome: 'busy' }]);
  });
});

// N2 and the class behind N1: a reader is a child PROCESS the server ends by its real memory; the child gets nothing from the server.
describe('a reader that takes any amount of memory is ended from outside (N1, N2)', () => {
  const child = (name: string) => new URL(`./${name}.ts`, import.meta.url);

  it('memory taken outside the heap ends the child as tooLarge, quickly, and the next file is read', async () => {
    const extractor = createDocumentTextExtractor({ childUrl: child('memChild'), memoryLimitMb: 150, timeoutMs: 20_000 });
    const started = Date.now();
    expect(await extractor.extract(input(Buffer.from('x'), 'text/plain'))).toEqual({ ok: false, outcome: 'tooLarge' });
    expect(Date.now() - started).toBeLessThan(10_000);
    // It was seen over the limit and stopped soon after (a 25 ms look on Linux; a coarser one elsewhere).
    expect(lastChildPeakMb()).toBeGreaterThan(150);
    expect(lastChildPeakMb()).toBeLessThan(150 + 400);
    expect(readerStats()).toEqual({ running: 0, waiting: 0 });
    expect(await createDocumentTextExtractor().extract(input(Buffer.from('still here'), 'text/plain'))).toMatchObject({ ok: true, text: 'still here' });
  }, 60_000);

  it('the child sees no secret of the server, may write only in its own scratch folder, and may not start programs', async () => {
    process.env['INTAKE_TEST_SECRET'] = 'fake-secret-value';
    const extractor = createDocumentTextExtractor({ childUrl: child('envChild') });
    const r = await extractor.extract(input(Buffer.from('x'), 'text/plain'));
    delete process.env['INTAKE_TEST_SECRET'];
    expect(r.ok).toBe(true);
    if (r.ok) {
      const seen = JSON.parse(r.text) as { env: string[]; canWrite: boolean; canSpawn: boolean };
      // Only the path of its scratch folder (macOS adds one locale variable of its own to every process); nothing of ours is there.
      expect(seen.env.filter((k) => k !== '__CF_USER_TEXT_ENCODING')).toEqual(['TMPDIR']);
      expect(seen).toMatchObject({ canWrite: false, canSpawn: false, canWriteScratch: true });
    }
  });
});

describe('a full queue is said plainly, and one person holds at most two places (N5)', () => {
  const sleeper = (extra: object = {}) =>
    createDocumentTextExtractor({ timeoutMs: 3000, childUrl: new URL('./sleepChild.ts', import.meta.url), ...extra });

  it('a file turned away because other files were being read says so, not that reading took too long', () => {
    expect(NOT_READ_REASON.busy).toMatch(/other files were being read/);
    expect(NOT_READ_REASON.busy).not.toMatch(/too long/);
  });

  it('a third file from the same person is turned away at once as busy, while another person still gets a place', async () => {
    const extractor = sleeper();
    const mine = (n: number) => extractor.extract({ ...input(Buffer.alloc(n, 1), 'text/plain'), requestedBy: 'person-a' });
    const results = await Promise.all([
      mine(300),
      mine(300),
      mine(300),
      extractor.extract({ ...input(Buffer.alloc(300, 1), 'text/plain'), requestedBy: 'person-b' }),
    ]);
    expect(results.map((r) => (r.ok ? 'ok' : r.outcome))).toEqual(['ok', 'ok', 'busy', 'ok']);
  });

  it('without a known person there is no per-person limit (the queue limit alone applies)', async () => {
    const extractor = sleeper();
    const results = await Promise.all([1, 2, 3].map(() => extractor.extract(input(Buffer.alloc(100, 1), 'text/plain'))));
    expect(results.every((r) => r.ok)).toBe(true);
  });
});
