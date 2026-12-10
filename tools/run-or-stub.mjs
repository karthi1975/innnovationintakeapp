// Forward-compatible npm script launcher.
//
// Later tasks may not edit package.json files, so scripts whose implementation
// belongs to a later task point at the file that task will create.
//   node tools/run-or-stub.mjs <required|optional> <Txx> <file> [args...] [-- command args...]
// - file missing, required: print "not implemented until Txx" and exit 1.
// - file missing, optional: print a visible skip notice and exit 0.
// - file present: run `-- command` if given, else bash for .sh, tsx for .ts, node for .mjs/.js.
// Paths are relative to the current working directory (the workspace npm runs in).
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { extname } from 'node:path';

const [mode, task, file, ...rest] = process.argv.slice(2);
if (!['required', 'optional'].includes(mode) || !task || !file) {
  console.error('usage: run-or-stub.mjs <required|optional> <Txx> <file> [args] [-- command...]');
  process.exit(2);
}

if (!existsSync(file)) {
  if (mode === 'optional') {
    console.log(`[skipped] ${file} does not exist yet; it arrives with ${task}.`);
    process.exit(0);
  }
  console.error(`Not implemented until ${task}: ${file} does not exist yet.`);
  process.exit(1);
}

const sep = rest.indexOf('--');
const args = sep === -1 ? rest : rest.slice(0, sep);
const explicit = sep === -1 ? [] : rest.slice(sep + 1);
const byExt = { '.sh': ['bash'], '.ts': ['tsx'], '.mjs': ['node'], '.js': ['node'] };
const command = explicit.length > 0 ? explicit : [...(byExt[extname(file)] ?? ['node']), file, ...args];
const result = spawnSync(command[0], command.slice(1), { stdio: 'inherit' });
if (result.error) {
  console.error(`Could not run ${command[0]}: ${result.error.message}`);
  process.exit(1);
}
process.exit(result.status ?? 1);
