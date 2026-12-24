// Answers with what the reader process can see of the server's secrets and the machine, for the isolation test only.
import { readRequest, reply } from './childIo.ts';

await readRequest();
let canWrite = true;
try {
  (await import('node:fs')).writeFileSync(`${process.cwd()}/should-not-exist.tmp`, 'x');
} catch {
  canWrite = false;
}
let canSpawn = true;
try {
  (await import('node:child_process')).execFileSync('true');
} catch {
  canSpawn = false;
}
let canWriteScratch = false;
try {
  (await import("node:fs")).writeFileSync(`${process.env.TMPDIR}/spool.tmp`, "x");
  canWriteScratch = true;
} catch {
  /* denied */
}
reply({ ok: true, text: JSON.stringify({ env: Object.keys(process.env), canWrite, canSpawn, canWriteScratch }), chars: 1, truncated: false, notes: [] });
