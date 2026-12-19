import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';
import boundaries from './tools/eslint-rules/index.js';

const TESTS = ['**/*.test.{ts,tsx}', '**/test/**', 'frontend/src/test/**'];
const err = 'error';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/dist-hosted/**',
      '**/cdk.out/**',
      '**/coverage/**',
      '.local/**',
      // Seeded boundary violations: linted only by tools/eslint-rules/test, never by `npm run lint`.
      'tools/eslint-rules/fixtures/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node } },
    linterOptions: { reportUnusedDisableDirectives: err },
  },
  {
    files: ['frontend/**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser } },
    plugins: { 'react-hooks': reactHooks },
    rules: { ...reactHooks.configs.recommended.rules },
  },

  // ---- Architecture boundaries (ARCH: dependency rules, ADR-5) ----
  { plugins: { boundaries } },
  {
    files: ['shared/src/**/*.{ts,tsx}'],
    ignores: TESTS,
    rules: { 'boundaries/shared-imports-nothing': err },
  },
  {
    files: ['backend/src/usecases/**/*.ts'],
    ignores: TESTS,
    rules: { 'boundaries/usecases-pure': err },
  },
  {
    files: ['backend/src/**/*.lambda.ts', 'backend/src/runtime/cloud/**/*.ts'],
    ignores: TESTS,
    rules: { 'boundaries/cloud-isolation': err },
  },
  {
    files: [
      'shared/src/**/*.{ts,tsx}',
      'backend/src/**/*.{ts,tsx}',
      'frontend/src/**/*.{ts,tsx}',
      'infra/{bin,lib}/**/*.ts',
    ],
    ignores: TESTS,
    rules: { 'boundaries/no-test-imports-in-production': err },
  },
  {
    files: ['frontend/src/**/*.{ts,tsx}'],
    ignores: [...TESTS, 'frontend/src/platform/mock/**'],
    rules: { 'boundaries/frontend-mock-isolation': err },
  },
  { files: ['backend/**/*.ts'], rules: { 'boundaries/backend-isolation': err } },
  { files: ['frontend/**/*.{ts,tsx}'], rules: { 'boundaries/frontend-isolation': err } },
  { files: ['infra/**/*.ts'], rules: { 'boundaries/infra-isolation': err } },
  {
    files: ['backend/src/local/**/*.ts', 'frontend/src/platform/mock/**/*.{ts,tsx}'],
    ignores: TESTS,
    rules: { 'boundaries/require-local-only-sentinel': err },
  },
);
