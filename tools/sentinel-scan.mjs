// ADR-5 layer 4: fail if the local-only sentinel appears in any deployable output.
// Usage: node tools/sentinel-scan.mjs [dir ...]   (defaults to the known output folders)
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

export const SENTINEL = '__LOCAL_ONLY_DO_NOT_DEPLOY__';
const DEFAULT_DIRS = ['frontend/dist', 'backend/dist', 'backend/.build', 'infra/cdk.out'];

export function findSentinel(dir) {
  const hits = [];
  const walk = (d) => {
    for (const name of readdirSync(d)) {
      const p = join(d, name);
      const s = statSync(p);
      if (s.isDirectory()) walk(p);
      else if (readFileSync(p).includes(SENTINEL)) hits.push(p);
    }
  };
  if (existsSync(dir)) walk(dir);
  return hits;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dirs = process.argv.length > 2 ? process.argv.slice(2) : DEFAULT_DIRS;
  const hits = dirs.flatMap(findSentinel);
  const scanned = dirs.filter(existsSync);
  if (hits.length > 0) {
    console.error(`Sentinel ${SENTINEL} found in deployable output:\n  ${hits.join('\n  ')}`);
    process.exit(1);
  }
  console.log(`sentinel scan clean (${scanned.length} of ${dirs.length} output folders present)`);
}
