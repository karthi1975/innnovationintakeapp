// The real memory of a child process, read from outside (the child cannot lie about it, and V8's heap limit does not count what zlib,
// a Buffer or a PDF library holds outside the heap). On Linux that is VmRSS from /proc/<pid>/status, read every 25 ms. Elsewhere (a
// developer's Mac) the documented fallback is `ps -o rss=` every 100 ms, which is slower and so catches a fast grower later.
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';

export const MEMORY_POLL_MS = process.platform === 'linux' ? 25 : 100;

/** Resident memory of `pid` in megabytes, or null when it cannot be read (the process is gone). */
export function readRssMb(pid: number): Promise<number | null> {
  if (process.platform === 'linux') {
    try {
      const m = /^VmRSS:\s+(\d+) kB/m.exec(readFileSync(`/proc/${pid}/status`, 'utf8'));
      return Promise.resolve(m ? Number(m[1]) / 1024 : null);
    } catch {
      return Promise.resolve(null);
    }
  }
  return new Promise((resolve) => {
    execFile('ps', ['-o', 'rss=', '-p', String(pid)], { env: {} }, (err, out) => {
      const kb = Number(out.trim());
      resolve(err || !Number.isFinite(kb) || out.trim() === '' ? null : kb / 1024);
    });
  });
}

/** Calls `onOver` once when the process passes `limitMb`. Returns a function that stops watching, and the highest value seen so far. */
export function watchMemory(pid: number, limitMb: number, onOver: (mb: number) => void): { stop: () => void; peakMb: () => number } {
  let peak = 0;
  let busy = false;
  let fired = false;
  const timer = setInterval(() => {
    if (busy || fired) return;
    busy = true;
    void readRssMb(pid).then((mb) => {
      busy = false;
      if (mb === null) return;
      peak = Math.max(peak, mb);
      if (mb > limitMb && !fired) {
        fired = true;
        onOver(mb);
      }
    });
  }, MEMORY_POLL_MS);
  return { stop: () => clearInterval(timer), peakMb: () => peak };
}
