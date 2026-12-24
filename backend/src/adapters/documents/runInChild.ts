// Runs one document reader in a child PROCESS, not a thread, and stops it from outside by its real memory and by time (N1, N2).
// A thread shares the server's memory and its heap limit does not count what a zip, a Buffer or a PDF library holds outside the heap, so a
// small file that inflates to gigabytes could take the whole server down. A child is a separate process: the server reads its resident
// memory (`memoryWatch.ts`), kills it when it passes the limit and answers `tooLarge`; the next file is read by a new child.
// The child gets an environment with no key and no secret (only `TMPDIR`, the path of its own fresh scratch folder, which the spreadsheet
// library spools large sheets into), no standard error, and no handles but its three pipes (stdin gets the bytes, stdout carries the
// answer). It also runs under Node's permission model: it may read the app folder, read the system temp folder (its library looks the scratch folder up through it) and
// write only its own scratch folder, nothing else: no other files, no network, no further processes, no worker threads. The scratch folder is removed when the child ends.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DocumentTextResult } from '@intake/shared/ports/documents';
import { OutcomeError } from './OutcomeError.ts';
import { watchMemory } from './memoryWatch.ts';
import type { ReadContext } from './readers.ts';

export const DEFAULT_CHILD_URL = new URL('./readerChild.ts', import.meta.url);
/** Everything the child may read: the repository folder (its code and node_modules). */
const APP_ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const MAX_ANSWER_BYTES = 4 * 1024 * 1024;

/** Readers running now and waiting for their turn, in this process. */
export function readerStats(): { running: number; waiting: number } {
  return { running, waiting: queue.length };
}

/** The highest resident memory (MB) the most recent child was seen at, for measuring. */
export function lastChildPeakMb(): number {
  return lastPeak;
}
let lastPeak = 0;

// One reader at a time per process: a Word or PDF file can take hundreds of megabytes, and two at once can exhaust a small server.
// The others wait in order. Waiting is bounded three ways, so nothing hangs for ever or outlives the job that asked: a caller gives up as
// `busy` after `maxWaitMs` (default four time limits), at most `maxWaiting` callers queue, and one person (`holder`, when the caller is
// known) holds at most `maxPerHolder` places, running and waiting together. Beyond any of them: `busy`, at once or at the end of the wait.
let running = 0;
let runningHolder: string | undefined;
const queue: { holder: string | undefined; grant: () => void; timer: ReturnType<typeof setTimeout> }[] = [];

function acquire(holder: string | undefined, maxWaitMs: number, maxWaiting: number, maxPerHolder: number): Promise<void> {
  if (holder !== undefined) {
    const held = (running === 1 && runningHolder === holder ? 1 : 0) + queue.filter((q) => q.holder === holder).length;
    if (held >= maxPerHolder) return Promise.reject(new OutcomeError('busy'));
  }
  if (running === 0 && queue.length === 0) {
    running = 1;
    runningHolder = holder;
    return Promise.resolve();
  }
  if (queue.length >= maxWaiting) return Promise.reject(new OutcomeError('busy'));
  return new Promise((resolve, reject) => {
    const entry = {
      holder,
      grant: () => {
        clearTimeout(entry.timer);
        running = 1;
        runningHolder = holder;
        resolve();
      },
      timer: setTimeout(() => {
        queue.splice(queue.indexOf(entry), 1);
        reject(new OutcomeError('busy'));
      }, maxWaitMs),
    };
    queue.push(entry);
  });
}

function release(): void {
  running = 0;
  runningHolder = undefined;
  queue.shift()?.grant();
}

export interface ChildRun {
  readonly kind: string;
  readonly bytes: Uint8Array;
  readonly ctx: ReadContext;
  readonly timeoutMs: number;
  /** The most resident memory the child may have, in megabytes. */
  readonly memoryLimitMb: number;
  /** Another child script (tests only). */
  readonly childUrl?: URL;
  /** Longest a caller waits for its turn. Default four time limits. */
  readonly maxWaitMs?: number;
  /** Most callers waiting for their turn. Default 8. */
  readonly maxWaiting?: number;
  /** Who asked (an opaque id), so one person cannot fill the queue. */
  readonly holder?: string;
  /** Most places one holder has at once. Default 2. */
  readonly maxPerHolder?: number;
}

/** Resolves with the reader's result, or rejects with an `OutcomeError` (`timeout`, `tooLarge`, `corrupt`, `busy`). */
export async function runInChild(run: ChildRun): Promise<DocumentTextResult> {
  await acquire(run.holder, run.maxWaitMs ?? run.timeoutMs * 4, run.maxWaiting ?? 8, run.maxPerHolder ?? 2);
  // The time limit below starts now, when the reader starts, not while it waited.
  try {
    return await start(run);
  } finally {
    release();
  }
}

function start(run: ChildRun): Promise<DocumentTextResult> {
  return new Promise((resolve, reject) => {
    const script = fileURLToPath(run.childUrl ?? DEFAULT_CHILD_URL);
    const scratch = mkdtempSync(join(tmpdir(), 'intake-reader-'));
    const child = spawn(
      process.execPath,
      [`--max-old-space-size=${run.memoryLimitMb}`, '--permission', `--allow-fs-read=${APP_ROOT}`, `--allow-fs-read=${dirname(scratch)}`, `--allow-fs-write=${scratch}`, script],
      { env: { TMPDIR: scratch }, stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true },
    );
    let done = false;
    let killedFor: 'memory' | 'time' | undefined;
    const out: Buffer[] = [];
    let outBytes = 0;
    const watch = child.pid === undefined ? undefined : watchMemory(child.pid, run.memoryLimitMb, () => {
      killedFor ??= 'memory';
      child.kill('SIGKILL');
    });
    const timer = setTimeout(() => {
      killedFor ??= 'time';
      child.kill('SIGKILL');
    }, run.timeoutMs);
    const finish = (settle: () => void): void => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      lastPeak = watch?.peakMb() ?? 0;
      watch?.stop();
      child.kill('SIGKILL'); // a no-op when it already ended
      rmSync(scratch, { recursive: true, force: true });
      settle();
    };
    child.stdout.on('data', (chunk: Buffer) => {
      outBytes += chunk.length;
      if (outBytes > MAX_ANSWER_BYTES) {
        killedFor ??= 'memory';
        child.kill('SIGKILL');
        return;
      }
      out.push(chunk);
    });
    child.stdin.on('error', () => undefined); // the child ended before it read everything
    const header = Buffer.from(`${JSON.stringify({ kind: run.kind, profile: run.ctx.profile, limitChars: run.ctx.limitChars, deadlineMs: run.timeoutMs + 2000 })}\n`);
    child.stdin.write(header);
    child.stdin.end(Buffer.from(run.bytes.buffer, run.bytes.byteOffset, run.bytes.byteLength));
    child.once('error', () => finish(() => reject(new OutcomeError('corrupt'))));
    child.once('close', (code, signal) => {
      finish(() => {
        if (killedFor === 'memory') return reject(new OutcomeError('tooLarge'));
        if (killedFor === 'time') return reject(new OutcomeError('timeout'));
        try {
          return resolve(JSON.parse(Buffer.concat(out).toString('utf8')) as DocumentTextResult);
        } catch {
          // No answer. V8 running out of heap aborts the process: that is also "too large"; anything else is a file it could not open.
          return reject(new OutcomeError(signal === 'SIGABRT' || code === 134 ? 'tooLarge' : 'corrupt'));
        }
      });
    });
  });
}
