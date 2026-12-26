// The check after `npm run test:contracts`: a test that needs DynamoDB cannot be skipped, or left out, without the run failing.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const CHECK = resolve('tools/check-database-tests.mjs');
const GATED = "describe.skipIf(!DYNAMO_ENDPOINT)('x', () => {});";
let root: string;
beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'db-tests-')));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const file = (path: string, text: string): void => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};
function check(ran: Record<string, string[]>): { status: number | null; text: string } {
  const testResults = Object.entries(ran).map(([path, states]) => ({
    name: join(root, path),
    assertionResults: states.map((status, i) => ({ status, fullName: `test ${i + 1}` })),
  }));
  writeFileSync(join(root, 'report.json'), JSON.stringify({ numTotalTests: 0, numPassedTests: 0, testResults }));
  const r = spawnSync('node', [CHECK, join(root, 'report.json')], { encoding: 'utf8', env: { ...process.env, CHECK_ROOT: root } });
  return { status: r.status, text: r.stdout + r.stderr };
}

describe('check-database-tests', () => {
  beforeEach(() => file('backend/test/admin/a.test.ts', GATED));

  it('passes when every test ran', () => {
    file('backend/test/b.test.ts', 'no database');
    expect(check({ 'backend/test/admin/a.test.ts': ['passed', 'passed'] }).status).toBe(0);
  });

  it('fails when one test was skipped', () => {
    const r = check({ 'backend/test/admin/a.test.ts': ['passed', 'skipped'] });
    expect(r.status).toBe(1);
    expect(r.text).toContain('backend/test/admin/a.test.ts: 1 of 2 tests did not run or did not pass, first "test 2"');
  });

  it('fails when a file that needs the database is not in the run, in any folder or package', () => {
    file('shared/src/new.test.ts', "import { freshDynamoTable } from 'x';");
    file('node_modules/x/a.test.ts', GATED);
    const r = check({ 'backend/test/admin/a.test.ts': ['passed'] });
    expect(r.status).toBe(1);
    expect(r.text).toContain('shared/src/new.test.ts: needs DynamoDB but was not part of this run');
    expect(r.text).not.toContain('node_modules');
  });

  it('fails when it finds no such file at all', () => {
    rmSync(join(root, 'backend'), { recursive: true });
    expect(check({}).status).toBe(1);
  });
});
