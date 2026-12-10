// ESLint plugin "boundaries": the architecture's dependency rules (ARCH "Workspaces, run modes
// and the dependency rule", ADR-5 layers 2 and 4). Wired up in /eslint.config.js.
import { createRestrictImports } from './restrict-imports.js';
import { requireLocalOnlySentinel } from './require-local-only-sentinel.js';

const AWS = /^(?:@aws-sdk|@smithy|@aws-crypto)\//;
const LOCAL = /(?:^|\/)local(?:\/|$)/;
const TEST_DIR = /(?:^|\/)test(?:\/|$)/;
const MOCK = /(?:^|\/)platform\/mock(?:\/|$)/;

function isolation(self, others, allow = []) {
  const names = others.join('|');
  const message = `${self} must not import ${others.join(' or ')} (only shared is common)`;
  return createRestrictImports({
    description: `${self} imports shared and itself only.`,
    entries: [
      { test: new RegExp(`^@intake/(?:${names})(?:/|$)`), message },
      { kind: 'resolvedOnly', test: new RegExp(`^(?:${names})/`), message },
    ],
    allow,
  });
}

export const rules = {
  // shared imports nothing: no react, no AWS SDK, no other workspace, no npm package at all.
  'shared-imports-nothing': createRestrictImports({
    description: 'shared/src is pure domain code and imports nothing outside shared/src.',
    entries: [
      { kind: 'nonRelative', message: 'shared must import nothing (no react, no AWS SDK, no packages)' },
      { kind: 'resolvedOnly', test: /^(?!shared\/)/, message: 'shared must not import outside shared/' },
    ],
  }),

  // usecases depend only on shared and ports.
  'usecases-pure': createRestrictImports({
    description: 'usecases import shared and ports only.',
    entries: [
      { test: AWS, message: 'usecases must not import the AWS SDK; go through a port' },
      { test: /(?:^|\/)(?:adapters|runtime|local)(?:\/|$)/, message: 'usecases must not import adapters/, runtime/ or local/' },
    ],
  }),

  // Lambda entries and cloud wiring cannot reach local or test code.
  'cloud-isolation': createRestrictImports({
    description: '*.lambda.ts and runtime/cloud may not import local or test code.',
    entries: [
      { test: LOCAL, message: 'cloud entry points must not import local/ code' },
      { test: TEST_DIR, message: 'cloud entry points must not import test/ code' },
    ],
  }),

  // Production source never imports test/.
  'no-test-imports-in-production': createRestrictImports({
    description: 'Production source never imports test/ folders.',
    entries: [{ test: TEST_DIR, message: 'production source must not import test/ code' }],
  }),

  // Mock platform is reachable only through the @platform alias.
  'frontend-mock-isolation': createRestrictImports({
    description: 'Frontend code outside platform/mock may not import platform/mock.',
    entries: [{ test: MOCK, message: 'import the platform through the @platform alias, never platform/mock directly' }],
  }),

  // backend, frontend and infra stay apart; infra may read two backend data files.
  'backend-isolation': isolation('backend', ['frontend', 'infra']),
  'frontend-isolation': isolation('frontend', ['backend', 'infra']),
  'infra-isolation': isolation('infra', ['backend', 'frontend'], [
    /^@intake\/backend\/http\/routes\.manifest$/,
    /^@intake\/backend\/adapters\/table\/schema$/,
    /^backend\/src\/http\/routes\.manifest$/,
    /^backend\/src\/adapters\/table\/schema$/,
  ]),

  'require-local-only-sentinel': requireLocalOnlySentinel,
};

export default { rules };
