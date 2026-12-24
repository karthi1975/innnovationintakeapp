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
const text = JSON.stringify({ env: Object.keys(process.env), canWrite, canSpawn });
reply({ ok: true, text, chars: text.length, truncated: false, notes: [] });
