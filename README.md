# Innovation Intake App

University of Utah Health innovation intake: AWS CDK + Lambda (TypeScript) + React/Fluent UI v9 + DynamoDB + Azure AD,
as an npm-workspaces monorepo. Design lives in `docs/` (requirements, architecture, plan, QA).

| Workspace | Role |
|---|---|
| `shared/` | Pure TypeScript domain: definitions, engines, ports, DTO types. Imports nothing. |
| `backend/` | Use-cases, adapters, Lambda routes, local run server. |
| `frontend/` | React + Vite SPA. |
| `infra/` | AWS CDK app. |

## Prerequisites

- Node 26 (`.nvmrc`; `engines` is `>=26 <27` and `engine-strict=true`, so other majors refuse to install).
- Docker Desktop for the local run and the contract tests.
- `sops` and an age key (`SOPS_AGE_KEY_FILE=$HOME/.config/sops/age/keys.txt`) only if you need the OpenAI key locally.

## Commands

```
npm ci                 install (once)
npm run verify         lint + typecheck + lint:definitions + test:run + build:all (+ sentinel scan); what CI runs
npm run lint           ESLint, including the architecture boundary rules
npm run typecheck      tsc in every workspace
npm run test:run       Vitest in every workspace, plus the lint-rule fixtures in tools/eslint-rules
npm run test           same, watch mode per workspace
npm run lint:definitions   lint the form/workflow/routing definitions (T03)
npm run build:all      build every workspace, then scan outputs for the local-only sentinel
npm run check:secrets-encrypted   confirm secrets.enc.env is SOPS-encrypted (does not decrypt)
```

Local run mode (arrive with T08/T19; until then each prints `Not implemented until T0x` and exits non-zero):
`local`, `local:reset`, `local:down`, `local:smoke`, `test:contracts`, `local:secrets`, `ai:verify`.
Each delegates to a script under `scripts/` through `tools/run-or-stub.mjs`, so the owning task adds the script file and
the npm script starts working without touching `package.json`.

## Architecture rules enforced by lint

Custom rules in `tools/eslint-rules/` (see ARCH "Workspaces, run modes and the dependency rule" and ADR-5):

- `shared` imports nothing (no React, no AWS SDK, no packages, nothing outside `shared/`).
- `backend`, `frontend` and `infra` never import each other; infra may read only `backend/src/http/routes.manifest.ts`
  and `backend/src/adapters/table/schema.ts`.
- `usecases/` does not import `adapters/`, `runtime/`, `local/` or `@aws-sdk/*`.
- `*.lambda.ts` and `runtime/cloud/**` do not import `local/**` or `test/**`.
- Production source never imports `test/**`.
- Frontend code outside `platform/mock` reaches the platform only through the `@platform` alias.
- Every module under `backend/src/local/**` and `frontend/src/platform/mock/**` exports the sentinel
  `export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';` and CI scans every bundle for it.

`tools/eslint-rules/fixtures/` holds seeded violations; `tools/eslint-rules/test/boundaries.test.ts` runs the real ESLint
config over each one and fails if any is not rejected. Fixtures are excluded from `npm run lint`.

## Secrets

`secrets.enc.env` is SOPS-encrypted and kept on the developer's disk; it and `.env` are gitignored and never committed. Never print either. The reference documents in `docs/reference/` are also kept on disk only, except `IRQ-questions.md`.
