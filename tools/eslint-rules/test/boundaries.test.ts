// Proves, by running the project's real ESLint config programmatically, that every seeded
// boundary violation is rejected and every sanctioned import is accepted.
import { ESLint } from 'eslint';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('../../..', import.meta.url));
const fixtureDir = fileURLToPath(new URL('../fixtures/', import.meta.url));

interface Case {
  name: string;
  fixture: string; // under tools/eslint-rules/fixtures/
  asPath: string; // the repo path the fixture pretends to live at
  rule: string; // expected ruleId (bad) or null (good)
  count?: number;
}

const bad: Case[] = [
  { name: 'shared imports react', fixture: 'bad/shared-imports-react.ts', asPath: 'shared/src/engine/x.ts', rule: 'boundaries/shared-imports-nothing' },
  { name: 'shared imports backend', fixture: 'bad/shared-imports-backend.ts', asPath: 'shared/src/engine/x.ts', rule: 'boundaries/shared-imports-nothing' },
  { name: 'usecase imports @aws-sdk', fixture: 'bad/usecase-imports-aws-sdk.ts', asPath: 'backend/src/usecases/me.ts', rule: 'boundaries/usecases-pure' },
  { name: 'usecase imports adapters/', fixture: 'bad/usecase-imports-adapter.ts', asPath: 'backend/src/usecases/me.ts', rule: 'boundaries/usecases-pure' },
  { name: '*.lambda.ts imports local/', fixture: 'bad/lambda-imports-local.ts', asPath: 'backend/src/functions/me/get.lambda.ts', rule: 'boundaries/cloud-isolation' },
  { name: '*.lambda.ts imports test/', fixture: 'bad/lambda-imports-test.ts', asPath: 'backend/src/functions/me/get.lambda.ts', rule: 'boundaries/cloud-isolation' },
  { name: 'runtime/cloud imports local/', fixture: 'bad/lambda-imports-local.ts', asPath: 'backend/src/runtime/cloud/deps.ts', rule: 'boundaries/cloud-isolation' },
  { name: 'production source imports test/', fixture: 'bad/production-imports-test.ts', asPath: 'backend/src/http/compose.ts', rule: 'boundaries/no-test-imports-in-production' },
  { name: 'frontend imports platform/mock directly', fixture: 'bad/frontend-imports-platform-mock.tsx', asPath: 'frontend/src/pages/Home/index.tsx', rule: 'boundaries/frontend-mock-isolation' },
  { name: 'frontend imports backend', fixture: 'bad/frontend-imports-backend.ts', asPath: 'frontend/src/services/x.ts', rule: 'boundaries/frontend-isolation' },
  { name: 'infra imports a backend use-case', fixture: 'bad/infra-imports-backend-usecase.ts', asPath: 'infra/lib/api-stack.ts', rule: 'boundaries/infra-isolation' },
  { name: 'local-only file without sentinel (backend/local)', fixture: 'bad/local-only-without-sentinel.ts', asPath: 'backend/src/local/personas.ts', rule: 'boundaries/require-local-only-sentinel' },
  { name: 'local-only file without sentinel (platform/mock)', fixture: 'bad/local-only-without-sentinel.ts', asPath: 'frontend/src/platform/mock/personas.ts', rule: 'boundaries/require-local-only-sentinel' },
  { name: 'sentinel exported with the wrong value', fixture: 'bad/local-only-wrong-sentinel-value.ts', asPath: 'backend/src/local/seed/index.ts', rule: 'boundaries/require-local-only-sentinel' },
];

const good: Case[] = [
  { name: 'shared with relative imports only', fixture: 'good/shared-relative-only.ts', asPath: 'shared/src/engine/x.ts', rule: '' },
  { name: 'usecase imports shared and ports', fixture: 'good/usecase-imports-shared-and-ports.ts', asPath: 'backend/src/usecases/me.ts', rule: '' },
  { name: '*.lambda.ts imports cloud wiring', fixture: 'good/lambda-imports-cloud.ts', asPath: 'backend/src/functions/me/get.lambda.ts', rule: '' },
  { name: 'frontend imports through @platform', fixture: 'good/frontend-imports-platform-alias.tsx', asPath: 'frontend/src/pages/Home/index.tsx', rule: '' },
  { name: 'local-only file with sentinel', fixture: 'good/local-only-with-sentinel.ts', asPath: 'backend/src/local/personas.ts', rule: '' },
  { name: 'platform/mock may import its own files', fixture: 'good/mock-imports-own-files.tsx', asPath: 'frontend/src/platform/mock/directory.tsx', rule: '' },
  { name: 'infra imports shared and the two allowed backend data files', fixture: 'good/infra-imports-allowed-backend-data.ts', asPath: 'infra/lib/api-stack.ts', rule: '' },
  { name: 'tests may import test/ code', fixture: 'bad/production-imports-test.ts', asPath: 'backend/src/http/compose.test.ts', rule: '' },
  { name: 'tests under test/ may import test fakes', fixture: 'bad/lambda-imports-test.ts', asPath: 'backend/test/contracts/x.test.ts', rule: '' },
  { name: 'non-local files need no sentinel', fixture: 'bad/local-only-without-sentinel.ts', asPath: 'backend/src/usecases/me.ts', rule: '' },
];

let eslint: ESLint;
beforeAll(() => {
  eslint = new ESLint({ cwd: root });
});

async function run(c: Case) {
  const code = readFileSync(fixtureDir + c.fixture, 'utf8');
  const [result] = await eslint.lintText(code, { filePath: root + c.asPath });
  return result!.messages;
}

describe('seeded boundary violations fail lint', () => {
  it.each(bad)('$name', async (c) => {
    const messages = await run(c);
    const ruleIds = messages.map((m) => m.ruleId);
    expect(ruleIds, JSON.stringify(messages.map((m) => m.message))).toContain(c.rule);
    expect(messages.filter((m) => m.ruleId === c.rule).every((m) => m.severity === 2)).toBe(true);
  });
});

describe('sanctioned imports pass lint', () => {
  it.each(good)('$name', async (c) => {
    const boundaryMessages = (await run(c)).filter((m) => m.ruleId?.startsWith('boundaries/'));
    expect(boundaryMessages.map((m) => `${m.ruleId}: ${m.message}`)).toEqual([]);
  });
});

describe('the fixtures themselves', () => {
  it('are excluded from the repo-wide lint so `npm run lint` stays green', async () => {
    expect(await eslint.isPathIgnored(fixtureDir + 'bad/shared-imports-react.ts')).toBe(true);
  });
});
