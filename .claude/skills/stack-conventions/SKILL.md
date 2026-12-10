---
name: stack-conventions
description: Project-specific build conventions for innovationIntakeApp — the AWS CDK + Lambda + React + Fluent UI v9 stack used across University of Utah Health ITS apps, plus file layout, the DynamoDB/authorization model, the Fluent UI v9 design-system effort, and testing expectations. Load when architecting or implementing any feature so the design and code match how this org actually builds. Edit this file when the stack or conventions change.
---

# Stack conventions

> This is the standard University of Utah Health ITS web-app stack: **AWS CDK**
> for infra, **Lambda** for the backend, **React + Fluent UI v9** for the
> frontend, **DynamoDB** for data, and **Azure AD (Entra ID)** for auth. The
> reference implementation is `aws-ai-monitoring-app` — when a convention is
> unclear, read how that repo does it and match it. Edit this file when the
> stack changes.

## Repo shape — npm workspaces monorepo

Four workspaces under one root `package.json` (`workspaces: [shared, backend, frontend, infra]`):

```
shared/     Pure TypeScript domain: form/workflow/routing definitions, rule evaluator,
            derived validation, ports (interfaces). No React, no AWS SDK, no I/O.
backend/    AWS Lambda functions (TypeScript, bundled by esbuild via CDK)
frontend/   React + Vite SPA (Fluent UI v9)
infra/      AWS CDK app (TypeScript) that provisions everything
scripts/    deploy.sh / deploy-frontend.sh wrappers
docs/        durable project memory (requirements, architecture, plans, qa)
```

Root scripts drive everything: `build:all`, `deploy:dev`, `deploy:prod`,
`cdk:synth`, `cdk:diff`, `dev:frontend`. Each workspace also has its own
`build`/`test` scripts. TypeScript everywhere; no implicit `any` in committed code.

---

## Infrastructure — AWS CDK (`infra/`)

- **CDK v2** (`aws-cdk-lib`, `constructs`), TypeScript, one `cdk.App` in
  `infra/bin/app.ts`. Region is pinned (reference uses `us-west-2`); account
  comes from `CDK_DEFAULT_ACCOUNT`.
- **Stage-based deploys.** Stage (`dev` | `prod`) comes from CDK context
  (`--context stage=dev`). Everything is namespaced `<app>-<stage>-<layer>`
  (e.g. `ai-monitoring-dev-api`). Never hardcode a single environment.
- **Three stacks, split by lifecycle**, wired in `bin/app.ts` with explicit
  `addDependency`:
  1. `DatabaseStack` — DynamoDB tables (longest-lived, most dangerous to replace).
  2. `ApiStack` — Lambda functions + API Gateway REST API. Receives the table
     map from the database stack and grants each function access.
  3. `FrontendStack` — S3 bucket + CloudFront distribution for the built SPA.
     Receives the API URL from the API stack.
- **Per-stage safety:** `removalPolicy` is `RETAIN` + point-in-time recovery
  **on** for `prod`, `DESTROY` for `dev`. A prod table that can be destroyed by
  a stack delete is a bug.
- **Lambdas are defined in CDK, not deployed separately.** Use `NodejsFunction`
  (`aws-cdk-lib/aws-lambda-nodejs`) pointing `entry` at the handler source in
  `backend/src/functions/...`. esbuild bundles it. Standard options: Node 20
  runtime, `minify: true`, `sourceMap: true`, `externalModules: ['@aws-sdk/*']`
  (the SDK is on the Lambda runtime — don't bundle it unless you need a client
  the runtime lacks, e.g. Bedrock). Factor a `createFunction` helper rather than
  repeating the config.
- **Least privilege, but practical:** grant each function only the tables and
  secrets it uses via `table.grantReadWriteData(fn)` and
  `secret.grantRead(fn)`. For anything beyond DynamoDB/Secrets (Bedrock,
  cross-region inference profiles, EventBridge), add an explicit
  `iam.PolicyStatement` scoped to the exact ARN — see `api-stack.ts` for the
  Bedrock pattern.
- **Config lives in `infra/lib/config/environments.ts`** as a typed
  `EnvironmentConfig` read from `process.env` (Azure tenant/client/group IDs,
  secret ARNs, optional domain/cert). Secrets themselves are **never** in CDK —
  only the Secrets Manager ARN is passed, and the function reads the value at
  runtime.
- **Every stack is tested** (see Testing). Run `npm run cdk:diff` before any
  deploy and read it; a diff that deletes or replaces a table is a stop.

---

## Backend — Lambda functions (`backend/`)

- **One handler = one file** under `backend/src/functions/<domain>/<action>.ts`,
  exporting `export const handler: APIGatewayProxyHandler`. Domains group by
  resource (`intake/`, `catalog/`, `usage/`, `admin/`, `user/`...).
- **The handler pipeline is fixed** — follow it in this order:
  1. `authenticateRequest(event)` → returns the user or `null`; `null` →
     `unauthorized()`.
  2. **Authorize**: check the caller's role/group for any privileged action
     (`isAdmin`, `isReviewer`, etc. from `middleware/auth`). Reads may be open to
     any authenticated user; writes and admin actions must be gated.
  3. `parseBody(event.body)` → `badRequest()` if missing.
  4. **Validate with Zod** — define a schema per handler and `safeParse`;
     return `badRequest()` with the joined messages on failure. Never trust
     client input past this line.
  5. Do the work through the **`services/dynamodb`** helpers.
  6. Return via the **`middleware/cors`** response helpers.
  7. Wrap the whole thing in `try/catch` → `console.error(...)` + `serverError()`.
- **`middleware/cors`** is the only place that builds responses: `ok`, `created`,
  `noContent`, `badRequest`, `unauthorized`, `forbidden`, `notFound`,
  `serverError`. CORS headers are attached there. Don't hand-roll a response.
- **`middleware/auth`** validates Azure AD JWTs against the tenant JWKS
  (audience + issuer for both v1/v2 tokens), enforces app-access-group
  membership, and exposes role/group predicates. Authorization is **role/group
  based** — there is no row-level DB security; the Lambda is the gate. (This is
  the equivalent of "RLS" for this stack: if a handler doesn't check the role
  before a privileged write, the data is unprotected even if every test passes.)
- **`services/dynamodb`** wraps a single `DynamoDBDocumentClient`
  (`removeUndefinedValues: true`) and exposes `getItem`, `putItem`, `updateItem`,
  `deleteItem`, `queryItems`, `scanItems`, `countItems`, plus a `TableNames` map
  keyed off `DYNAMODB_TABLE_PREFIX`. Nothing else constructs a client. Prefer
  `queryItems` over `scanItems` — scans are a last resort.
- **Models** (TypeScript interfaces for stored items) live in
  `backend/src/models/`. Reusable logic goes in `services/` (external calls,
  side-effectful) and `utils/` (pure helpers — `generateId`, `now`, scoring,
  workflow rules). Pure helpers get unit tests.
- **Secrets** come from env or Secrets Manager at runtime, never from source and
  never the bundle. Commit `.env.*.example` with names only.

### DynamoDB data modeling

- Tables use a generic **`pk` / `sk`** string key pair (single-table-friendly).
  Items also carry a domain `id`. Choose pk/sk so your primary access pattern is
  a `Query`, not a `Scan`.
- **`PAY_PER_REQUEST`** billing (no capacity planning).
- Add a **GSI** for every secondary access pattern (e.g. `status-index`,
  `reviewer-index`) rather than scanning + filtering. The architect names the
  GSIs in the data model; the CDK creates them; the handler queries them.
- Design the keys **before** writing the handler — access patterns drive the key
  schema, and changing keys later means a data migration.

---

## Frontend — React + Fluent UI v9 (`frontend/`)

- **React 19 + Vite + TypeScript**, SPA. `@` is aliased to `src/`.
- **Routing:** React Router v7 (`createBrowserRouter` + `RouterProvider`), routes
  in `src/router`. Pages in `src/pages`, one per route.
- **Server state: TanStack Query.** Never fetch in a `useEffect`. The layering is
  strict:
  - `src/config/api.ts` — endpoint URL builders + the typed `API_CONFIG`.
  - `src/services/api.ts` — one Axios client with an MSAL token interceptor
    (`acquireToken` → `Authorization: Bearer`) and a 401 handler. Exposes
    generic `get/post/put/patch/del`.
  - `src/services/<domain>Service.ts` — one object per domain mapping methods to
    endpoints; returns typed data.
  - `src/hooks/queries/use<Domain>.ts` — React Query `useQuery`/`useMutation`
    wrapping the service, with an exported `*_QUERY_KEY` and `staleTime`.
    Components consume **only** these hooks, never services or Axios directly.
- **Client state: Zustand** (`src/stores/`), small focused stores (e.g. theme).
  Don't reach for Redux.
- **Auth:** `@azure/msal-browser` + `@azure/msal-react`, config in
  `src/config/auth.ts`, wrapped by `AuthProvider`/`UserProvider` contexts.
- **Provider order (in `App.tsx`):** `QueryClientProvider` → `AuthProvider` →
  `UserProvider` → `FluentProvider theme={...}` → `RouterProvider`. Never put a
  layout `className` on `<FluentProvider>` — Fluent copies it onto every portal
  (Dropdown/Menu/Dialog) and breaks popups; app-shell layout lives in
  Griffel static styles (`makeStaticStyles`), never SCSS.

### Fluent UI v9 design system (the consistency effort)

We are standardizing every app on **Fluent UI v9** themed to the **University of
Utah Health** brand. This is an active migration — match it, don't fork it.

- **Use `@fluentui/react-components` primitives**, not bespoke HTML or other UI
  libs. Icons from `@fluentui/react-icons`; date pickers from
  `@fluentui/react-datepicker-compat`; nav from `@fluentui/react-nav`.
- **No MCP server is used in this repo** (Director decision 2026-12-09). For
  component/API guidance read, in order: `docs/design/DESIGN-SYSTEM.md`, the
  `App*` wrappers and field registry in `frontend/src/components/`, then the
  installed type definitions under `node_modules/@fluentui/react-components`.
  Do not guess props or invent markup.
- **Theme:** `src/theme/utahHealthTheme.ts` builds light/dark themes from the
  Utah-red brand ramp (`createLightTheme(utahRed)`), pins the brand background
  triad (`#BE0000` / `#A00000` / `#890000`), and sets `Sofia Pro` as the base
  font. Read its comments before touching the ramp — Fluent's brand-index mapping
  is opinionated and the high indices must *tint* toward white or subtle hovers
  render near-black.
- **Branded wrappers live in `src/components/common/`** as `App*` components
  (`AppButton`, `AppBadge`, `AppDropdown`, ...). They wrap the Fluent primitive
  and apply the brand look via **`makeStyles` + `tokens` + `mergeClasses`**
  (Griffel). New shared UI follows this pattern. **Prefer the existing `App*`
  wrapper** over the raw Fluent component when one exists; if the brand needs a
  new shared variant, extend the wrapper rather than restyling inline.
- **Styling rule:** use Griffel `makeStyles` and Fluent `tokens` for component
  styles — **not** new SCSS. Griffel forbids shorthand props (`border`,
  `padding`); set longhands (see `AppButton.tsx`'s `border()`/`pad()` helpers).
  This repo has no SCSS or CSS files at all; do not add any. Reference brand colors live in the
  `DESIGN-SYSTEM.md` of the reference repo (Utah Red `#BE0000`, Granite Peak
  `#708E99`, Mountain Green `#6CC24A` success, Wasatch Sunrise `#FFB81D` warning,
  Red Rocks `#890000` danger, etc.).
- **Brand tokens, not magic colors:** prefer `tokens.*` so light/dark both work;
  reach for a literal hex only to pin an exact brand value the token map can't
  express (as the theme and `AppButton` do).

---

## Testing — Vitest across all four workspaces

- **TDD:** acceptance criteria become tests; write the failing test first.
- **Vitest** is the runner everywhere. `npm test` (watch) / `npm run test:run`
  (CI) per workspace.
- **Backend handlers:** import the `handler` and call it directly with a built
  API Gateway event (`test/helpers/apiGatewayEvent.ts` → `makeEvent`). Mock
  collaborators with `vi.mock` (auth, dynamodb, external services); use
  `aws-sdk-client-mock` for direct SDK calls. Assert status codes **and** the
  shape written to DynamoDB (table name + item via the put mock). Cover: 401
  unauthenticated, 403 unauthorized role, 400 invalid body (per Zod rule), the
  success path, and the 500 error path.
- **Frontend:** Vitest + jsdom + `@testing-library/react`. Render through
  `src/test/renderWithProviders.tsx` so FluentProvider/QueryClient/Router are in
  place. Test behavior, not implementation.
- **Infra:** Vitest + CDK assertions (`Template.fromStack`). Assert the
  resources and properties that matter (table exists, removalPolicy per stage,
  the GSI is present, the function has the expected env/role). A stack test that
  only checks resource counts is hollow.
- **Authorization is the security-critical test surface** (this stack's
  equivalent of RLS tests): prove a non-privileged user gets 401/403 on a
  protected write, and that Zod rejects malformed input. "The happy path works"
  is not the same as "the endpoint is safe."

---

## Auth & secrets summary

- **Azure AD / Entra ID** for identity. Frontend: MSAL acquires a token and
  attaches it. Backend: `middleware/auth` verifies the JWT and resolves
  roles/groups. Authorization is checked **in each handler**.
- **All secrets via env vars or AWS Secrets Manager.** `.env.dev` / `.env.prod`
  are gitignored; commit `.env.*.example` listing names with empty values. The
  CDK passes only secret **ARNs**; functions read values at runtime.

---

## This repo's additions (innovationIntakeApp)

These override anything above when they conflict.

### Schema-driven UI: one definition, many consumers

- Forms, views (which role/round sees which question), routing rules, the
  workflow (stages, transitions, allowed roles) and scoring rubrics are
  **JSON-serializable data** in `shared/src/definitions/`. No functions in
  definitions; conditions use the declarative rule language in `shared/`.
- The same definition is consumed by: the frontend renderer, the backend
  validator, the routing engine and its tests, and the LLM output schema.
  **Never hand-copy a field list, option list or stage list** into another
  file. If you need it, import it from `shared/`.
- A definition linter runs in `shared` tests and fails the build on unknown
  field types, dangling rule references, duplicate ids or unreachable stages.
- Each submission stores the definition version it was answered against.
- Frontend: one generic renderer + a **field registry** (`type` -> component,
  built on `App*` wrappers). Adding a field type = one registry entry. No
  per-form JSX and no `switch (field.type)` outside the registry.

### SOLID layering (ports and adapters)

- `shared/` (domain) depends on nothing. `backend/src/usecases/` depends only
  on `shared/` and on **ports** (small interfaces: `SubmissionReader`,
  `SubmissionWriter`, `DefinitionProvider`, `LlmClient`, `Clock`, `IdGenerator`).
  `backend/src/adapters/` implements ports (DynamoDB, OpenAI, Azure AD).
- A handler is a **composition root**: authenticate -> authorize -> parse ->
  build adapters -> call one use-case -> respond. No business rules in handlers.
- Extend by registering (field type, rule operator, AI task, stage), not by
  editing the renderer or engines.
- Every port has a shared **contract test suite** that both the real adapter
  and the in-memory fake must pass.
- **Workflow rules are enforced on the server.** Every transition checks the
  workflow definition (allowed from-stage, role, required data) and writes with
  a DynamoDB `ConditionExpression` on a `version` attribute. UI gating is a
  convenience, never the control.

### AI: University of Utah HIPAA OpenAI only

- Calls go **only from the backend**, through the `LlmClient` port. The key
  never appears in frontend code, CDK code, logs, tests or git.
- Base URL is pinned to `https://us.api.openai.com/v1` (the only endpoint the
  University BAA covers). The adapter must **fail closed** if configured with
  any other host. There is **no fallback provider**.
- Key: `OPEN_AI_API_KEY`. Locally from a gitignored `.env.dev`; deployed from
  AWS Secrets Manager (CDK passes the ARN only).
- Log metadata only (task, model, prompt version, token counts, actor). Never
  log prompt or response text. Record the same metadata on the submission
  history.
- AI output is always a **suggestion**: stored separately from confirmed
  answers, labelled, with its evidence, and it never overwrites user input.
  The app must work fully with AI unavailable.
- Tests use a fake `LlmClient`; test data is synthetic, never real patient data.

### HCI rules builders must honor

See `docs/design/HCI-RULES.md`. Non-negotiables: a field type always renders
the same control; hidden answers are retained and restored; blocked actions
explain why; errors are inline, plain-language and say how to fix; drafts
autosave; WCAG 2.1 AA.
