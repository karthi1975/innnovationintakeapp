// After a whole run of `npm run test:contracts`: fails when a test was skipped, so a test that needs DynamoDB cannot stop running unnoticed.
//   node tools/check-database-tests.mjs <vitest json report>
// - Every test must have passed (with the database there, none has a reason to skip).
// - Every test file that asks for the database must be in the report, wherever in the repository it is: a file in a folder or package
//   that this run does not read would otherwise only ever be skipped by the ordinary run.
import { readdirSync, readFileSync, realpathSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = realpathSync(process.env.CHECK_ROOT ?? join(import.meta.dirname, '..'));
// `tools` holds the test of this check, which only names the variable.
const SKIP_DIRS = new Set(['tools', 'node_modules', 'dist', 'cdk.out', 'coverage']);
const NEEDS_DATABASE = /DYNAMO_ENDPOINT|DYNAMODB_LOCAL_ENDPOINT|freshDynamoTable/;

function* testFiles(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) yield* testFiles(path);
    } else if (/\.(test|spec)\.[cm]?[jt]sx?$/.test(entry.name)) yield path;
  }
}

const report = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const problems = [];
const ran = new Set();
for (const file of report.testResults) {
  const name = relative(ROOT, file.name);
  const notRun = file.assertionResults.filter((t) => t.status !== 'passed');
  if (notRun.length > 0) problems.push(`${name}: ${notRun.length} of ${file.assertionResults.length} tests did not run or did not pass, first "${notRun[0].fullName}"`);
  if (file.assertionResults.length > 0) ran.add(name);
}
const gated = [...testFiles(ROOT)].filter((path) => NEEDS_DATABASE.test(readFileSync(path, 'utf8'))).map((path) => relative(ROOT, path));
for (const name of gated) if (!ran.has(name)) problems.push(`${name}: needs DynamoDB but was not part of this run`);
if (gated.length === 0) problems.push('no test file that needs DynamoDB was found');

console.log(`Database tests: ${report.numTotalTests} tests, ${report.numPassedTests} passed; ${gated.length} files need DynamoDB.`);
if (problems.length > 0) {
  console.error(`A test that needs DynamoDB must run here:\n${problems.map((p) => `- ${p}`).join('\n')}`);
  process.exit(1);
}
