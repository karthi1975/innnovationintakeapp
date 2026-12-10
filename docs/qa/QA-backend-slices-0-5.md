# QA-backend-slices-0-5

Scope: `shared/` and `backend/` workspaces, as they stand in the tree (nothing committed, no git diff available). Slices 0 to 5 of `docs/plans/PLAN-innovation-intake-app.md` (ARCH tasks T00 to T21). The `frontend/` workspace was not judged (a builder is editing it), and the root `npm run verify` was not run because it includes frontend.

Reviewed against: `docs/requirements/REQ-innovation-intake-app.md` (D-1 to D-55), `docs/architecture/ARCH-innovation-intake-app.md` (authorization matrix, API surface, optimistic concurrency, AI rules, logging rules, task table), `.claude/skills/stack-conventions/SKILL.md`.

## Verdict

**result: FAIL**

Every command passes and the tests are green. The FAIL comes from code review:

- **H1 (High):** D-28 (an Admin moves one request to another definition version, with a reason) has no route, no function file and no use-case in the backend, although ARCH T15 requires it in slice 3.
- **H2 (High, privacy):** a misroute "remove" can publish unconfirmed, staff-only routing overrides and their reasons to the submitter.
- **M1 (Medium):** the shared `can('readSubmission')` still lets a reviewer whose domain was removed read the request. The HTTP routes are protected (the reported gap is refuted at route level), but no test covers the AI routes for that case.

Must-fix before merge: H1, H2. M1 should be fixed with a test before Gate 2.

Test count: the backend passes 562 of 562 with the DynamoDB Local endpoint. The shared workspace passes 760 of 760.

## Command outputs (real tails)

| Command | Result | Tail |
|---|---|---|
| `npx eslint backend shared --max-warnings=0` | exit 0 | no output (clean) |
| `npm run typecheck -w @intake/shared` | exit 0 | `> tsc -p tsconfig.json` / `EXIT 0` |
| `npm run typecheck -w @intake/backend` | exit 0 | `> tsc -p tsconfig.json` / `EXIT 0` |
| `npm run lint:definitions` | exit 0 | `innovation v1: 0 error(s), 0 warning(s)` / `EXIT 0` |
| `npm run test:run -w @intake/shared` | exit 0 | `Test Files  18 passed (18)` / `Tests  760 passed (760)` |
| `npm run test:run -w @intake/backend`, no endpoint (`env -u DYNAMODB_LOCAL_ENDPOINT`) | exit 0 | `Test Files  49 passed | 9 skipped (58)` / `Tests  446 passed | 116 skipped (562)` |
| `DYNAMODB_LOCAL_ENDPOINT=http://127.0.0.1:8124 npm run test:run -w @intake/backend` | exit 0 | `Test Files  58 passed (58)` / `Tests  562 passed (562)` |
| `npm run check:secrets-encrypted` | exit 0 | `secrets.enc.env is SOPS-encrypted (checked structurally, not decrypted).` |

The DynamoDB Local engine on port 8124 was started for the endpoint run and then stopped (PID 35899, the only process matching `-port 8124`). The live stack on 3001, 5174 and 8000 was not touched. No write request was sent anywhere. `.env` and `secrets.enc.env` were not read.

## Findings, by severity

### H1 (High). D-28 admin move of a request to another version is missing

- Requirement: REQ D-28 ("an Admin can move one request with a reason"); ARCH T15 names "move one request to another definition version with a reason (D-28)".
- Evidence: the admin block of the manifest, `backend/src/http/routes.manifest.ts:70-84`, has no move route. `backend/src/functions/admin/` has no move file (create, edit, explain, getDraft, getVersion, lint, listTypes, listVersions, openDraft, publish, discard, updateType, diff only). `grep -rn "upgrade\|moveDefinition" backend/src` finds nothing outside the policy. The policy exists: `shared/src/policy/matrix.ts:105` (`moveDefinitionVersion`, admin with reason) and `shared/src/policy/policy.ts:162-163`. The ARCH route `POST /api/admin/submissions/{id}/definition-upgrade` is absent.
- Why the tests did not catch it: `backend/test/authz/routeSweep.test.ts:14-16` sweeps manifest routes only. Nothing fails when a matrix row has no route.
- Expected: a manifest route and use-case that calls `can('moveDefinitionVersion')`, rejects a blank reason, checks the version exists, does a conditional write on `expectedVersion`, and writes a history event. Tests for 401, 403 and the blank-reason 400.
- Reproduce: `grep -rn "definition-upgrade\|moveDefinitionVersion" backend/src` (only `policy.ts` and `matrix.ts`).

### H2 (High, privacy). A misroute "remove" publishes unconfirmed BA routing to the submitter

- Requirement: D-24 (the submitter sees routing reasons only as confirmed; "BA overrides stay private to staff until routing is confirmed", `backend/test/workspace/routing.api.test.ts:165`).
- Evidence:
  - `backend/src/usecases/workspace/misroute.ts:81` takes `wasConfirmed` from the engine.
  - `misroute.ts:83` computes `routing = currentRouting(def, next)`. `routingState.ts:44-50` feeds it the `overrides` and `manualDecisions`, including unconfirmed ones.
  - `misroute.ts:86` writes `routing: { results: routing.results, computedAt: now }` on every remove. The confirmation snapshot is refreshed only when `wasConfirmed` (`misroute.ts:90`). So after an unconfirmed override, the stored routing becomes the draft.
  - `shared/src/policy/project.ts:142-144` publishes every `sub.routing.results` entry with `final !== null` and its `finalReason` to the submitter.
- Trigger (narrow, by code reading): the routing is confirmed, then an override is changed while reviews are open. Only an Admin can do that, because `shared/src/policy/policy.ts:110` lets an admin override at any stage. A reviewer then raises a misroute flag, and the BA removes the domain. The submitter's view then shows the admin's draft result and reason.
- Expected: on remove, the stored routing must still be the confirmed snapshot when routing is not confirmed (or the write must refuse until the change is confirmed). The submitter projection must never show a draft decision.
- Reproduce (not run; code-based): in `review.suite` style, confirm routing, change an override as admin in `domainReview`, raise a flag as the reviewer, resolve it with "remove" as the BA, then `GET /api/submissions/{id}` as the submitter and search for the override reason. The existing test at `backend/test/review/review.suite.ts:369` does not cover this, because it confirms routing before removal.

### M1 (Medium). `can('readSubmission')` lets a reviewer of a removed domain read; no AI-route test

This is the gap the Director asked about. Status: **refuted at HTTP level, still present in the policy function, untested for AI routes.**

- HTTP level (refuted): the AI routes call `authorizeRead`, which runs `can('readSubmission')` and then rejects a reviewer whose only review is removed (`backend/src/usecases/submissions/access.ts:69-79`, the removed check on line 75, using `isRemovedReview` in `usecases/review/removed.ts`). The AI routes use it: `usecases/ai/getJob.ts:11,20`, `usecases/ai/decideSuggestion.ts:23`, `usecases/ai/decideSuggestionsBatch.ts:42`. The review gate has its own check (`usecases/review/gate.ts:25-28`).
- Policy level (present): `shared/src/policy/policy.ts:63` defines `anyReviewer` from every entry of `sub.domainReviews`, including closed ones, and `policy.ts:80` returns allowed on it. So `can('readSubmission', removedReviewer, {submission})` returns `allowed: true`. Any future caller that uses `can()` directly gets the leak.
- Tests: the only removed-reviewer 403 is `backend/test/review/review.suite.ts:369-381`, which calls `submissions.get` and `review.get`. No test calls `ai.getJob`, `ai.listSuggestions` or `ai.decideSuggestion` for a removed reviewer.
- Expected: either `can()` excludes closed reviews (`!r.closedAt` or `isRemovedReview`-equivalent, which needs the routing in the context), or every caller is covered by a test. Add the AI-route tests.
- Same pattern (not yet exercised, attachment slice 7): `policy.ts:122` and `policy.ts:134` use `anyReviewer` for attachments.

### M2 (Medium). Count and history reads page whole partitions and filter in memory

- Evidence: `backend/src/adapters/table/repositories/TableSubmissionRepository.ts:106-112` (`countByStage` with an assignee reads the whole stage range and filters in JS); `:120-127` (`countHistory` for a submitter reads the whole event partition and filters on `visibility`). `backend/src/usecases/submissions/response.ts:20-30` (`loadAllHistory`) reads up to 25 × 200 events on every submitter GET, and `backend/src/usecases/submissions/history.ts:18` counts them again.
- The literal rule holds: there is no `ScanCommand` and no `FilterExpression` (`backend/test/noScan.test.ts:20-23`; my own grep is empty). But the ARCH says the counts are `Select=COUNT` key-condition queries, and this code is cost and latency that grows with history length.
- Expected: a `visibility`-keyed or staff-only sort key, or a stored counter, so that the submitter count is a COUNT query.

### M3 (Medium). AI generation is not written to the request history

- Evidence: ARCH "AI job design" says success writes `history event {action:'ai.generated', task, model, promptVersion, tokens, requestedBy}`. `backend/src/usecases/ai/runJob.ts:82-91` writes the job and a metadata log line only. A grep of `backend/src/usecases/ai/` finds only `aiSuggestionsDecided` (`decideSuggestionsBatch.ts:130`). REQ "Full history on every submission ... including AI involvement" is not met for generation, only for decisions.
- Expected: one staff-visible history event per successful or failed AI job, with metadata only.

### M4 (Medium/Low, decide). Concurrency gaps on the AI job store and on a flag write

- AI job state is written unconditionally: `backend/src/adapters/table/repositories/TableAiJobRepository.ts:25-27` (`updateJob`, a plain put); `backend/src/usecases/ai/runJob.ts:54-56` checks `status === 'queued'` and then writes `running` with no condition, so two deliveries of one message can both run.
- The lock is released unconditionally: `TableAiJobRepository.ts:41-43` deletes by key only. `runJob.ts:97` releases the lock in `finally` even if the lock expired (TTL 10 min) and was taken by another job.
- Flag writes are not tied to the request version: `backend/src/usecases/workspace/misroute.ts:33` (raise) and `:73` (keep); `TableSubmissionRepository.ts:189-200` (`putFlag`) conditions only on the flag's own version. The pre-check at `misroute.ts:10` is a read, not a write condition. Low impact for "keep" (no routing change), but it breaks the ARCH rule "every write is conditional on a version".
- Expected: `updateJob` conditional on `status` (for `queued → running`) and on `jobId` for the lock release; `putFlag` conditional on the request version, or the rule written down as an exception.

### L1 (Low). Test helper sentinel: nine test files under `backend/src/local/` lack the sentinel

- The ARCH and the task text say every file under `backend/src/local/` carries the sentinel. Nine `*.test.ts` files do not: `auth.test.ts`, `docker.test.ts`, `networkGuard.test.ts`, `seed/scenarios/{ba,paging,review,submitter}.test.ts`, `seed/seed.test.ts`, `server.test.ts`.
- The lint rule excludes tests on purpose (`eslint.config.js:7` `TESTS`, and `:71-73` `ignores: TESTS`). Tests are not bundled (no `*.lambda.ts` imports them). So this is a spec-wording gap, not a leak. Decide whether the spec means production files only.
- Imports from outside `local/`: only in `backend/test/**` (`helpers/deps.ts:12-13`, `contracts/dynamoEnv.ts:9`, `workspace/world.ts:6`, and others). None in `backend/src` outside `local/`. Mock isolation holds.

### L2 (Low). Tests that do not prove "no real network call"

- `backend/vitest.config.ts` has no setup file, so no global network guard runs in the unit suite. "No test makes a real call" rests on each test injecting `fetch`. The guard exists (`backend/src/local/networkGuard.ts`) but is installed only in the contract and guard tests.
- `backend/test/ai/noRealKey.test.ts:15-25` builds the client with a secrets stub that returns `null`, so the client returns `not_configured` before any `fetch`. The test would still pass if the client sent a real request with a key. Its name claims "does not touch global fetch unless one is injected"; it proves only the no-key path.
- `backend/test/ai/openAiClient.test.ts:65-68`: the first assertion compares the constant to its own literal (tautology). The URL check at `:100-119` is real.

### L3 (Low). Submitter projection shows a removed domain's review and traceability groups

- `shared/src/policy/project.ts:173-181` maps every `sub.domainReviews` entry, including closed ones from a removed domain, so the submitter sees "awaiting" for a domain that was taken off. Expected: drop closed reviews, or show "removed".
- `shared/src/policy/projectDefinition.ts:23-29` removes `source` but keeps `groups` (the traceability source groups, `types.ts:89-90`). The ARCH says "traceability note" is left out. Decide whether `groups` is staff-only.

### L4 (Low). Ownership check in `submissions.seen` is not in `can()`

- `backend/src/usecases/submissions/seen.ts:10` checks `ws.submitter.oid !== actor.oid` by hand, and the manifest says `action: 'listMine'`. The check is correct and tested ("owner only", `submissions.api.test.ts:467`). It is an inconsistency with the rule that every write goes through `can()`.

### L5 (Low). ARCH drift and a process gap

- Quote verification drops unverified suggestions (`backend/src/ai/tasks/prefill.ts:136`; `runJob.ts:77`) where the ARCH says store with `verified:false`. Stricter, but the ARCH should say so.
- `runJob.ts` does not check the request's stage before writing suggestions. A job queued while the request was with the submitter can land after the BA has moved it. Low.
- `routeSweep.test.ts` checks manifest → matrix, not matrix → route (see H1).

## Requirement 1: authorization

- Every manifest route has a matrix row and a route object (`routeSweep.test.ts:18-30`). The sweep iterates all 45 manifest entries as all 7 personas (`routeSweep.test.ts:14-16`), and it passes.
- Every write use-case calls `authorize`, `can` or `requireAdmin` in the use-case, not only in the pipeline: transition (`submissions/transition.ts:22,26`), saveAnswers (`:60,64`), confirmCarried (`workspace/carried.ts:17,21`), assign (`workspace/assign.ts:11`), routing decide/clear/confirm (`workspace/routingChange.ts:50,65,87`), undo (`workspace/undo.ts:21`), resolveFlag (`workspace/misroute.ts:44`), review assign/signOff/withdraw/flag (`review/assign.ts:16`, `review/signOff.ts:28,39`, `review/flag.ts:16`), AI requestJob (`ai/requestJob.ts:18`), decideSuggestion (`ai/decideSuggestion.ts:29`), batch (`ai/decideSuggestionsBatch.ts:54,79`), every request-facing admin use-case (`admin/*.ts` `requireAdmin`: 13 of 13 exported functions in catalog, draft, explain, publish, versions).
- Exceptions by design: `submissions.create` (pipeline `createDraft`, any signed-in person); `submissions.seen` (owner check, see L4); `admin/bootstrap.ts` (the CDK bootstrap trigger, not a route).
- No write route lacks a `can()` check in the use-case.

## Requirement 2: submitter privacy

Holds, with L3 and H2 as exceptions.

- The projection is built field by field (`shared/src/policy/project.ts:101-244`). No oid appears in the output; names only (`:199`, `:217`, `:177`, `:236`).
- Staff answers appear only once committed (`project.ts:114`, `visibleAnswers`; `saveAnswers.ts:104-120`).
- Pending follow-ups are excluded (`project.ts:157-158`, sent or answered only).
- Open misroute flags are excluded (`project.ts:146-148`).
- Unconfirmed committee summary and unconfirmed scores are excluded (`project.ts:185`, `:197`).
- The definition read strips staff-only parts for non-staff (`shared/src/policy/projectDefinition.ts:18-43`, `backend/src/usecases/types.ts:38-43`). The staff/submitter split uses `readsWholeDefinition` (`projectDefinition.ts:9-11`).
- Test that proves the withheld-field list: `backend/test/submissions/submissions.api.test.ts:116-149` (checks for the seeded strings and the absence of internal keys).
- Gap: H2 (routing draft), L3 (removed review, `groups`).

## Requirement 3: concurrency

- The commit path is conditional at the database level: `TableSubmissionRepository.ts:170-185` pre-reads the version and then transacts with `versionEquals` on the root (`:178`); `:209-212` (review write, root `conditionCheck` and review `versionEquals`); `:238-251` (guarded review rewrite). A race that passes the pre-read fails at the transaction, mapped to 409 by `run()` (`:259-267`).
- Every use-case write passes `expectedVersion` through to `commit` or `putDomainReview`: saveAnswers (`:66`, `:162`), transition (`:30`, `:88`), undo (`:22`, `:39`), routing (`routingChange.ts:43,52,67,88`), carried (`carried.ts:22,83`), assign (`assign.ts:12,40`), seen (`seen.ts:17,31`), AI decide (`decideSuggestion.ts:67`, `:84`, `:38`), batch (`decideSuggestionsBatch.ts:58,142`), admin catalog and draft (`TableDefinitionRepository.ts:76`, `:93`, `:119`, `:127`).
- AI suggestion decisions are conditional on `status = pending` (`TableSuggestionRepository.ts:42`, `:55`).
- Exceptions: M4 (AI job state and lock; flag writes).
- Concurrency tests exist on memory and DynamoDB Local: `submissions.api.test.ts:371` (three submits, one success), `workspace/transitions.api.test.ts:80`, `review/review.suite.ts:559`, `admin/admin.dynamo.test.ts:38`, `ai/batchDecisions.suite.ts:220` and `:244`.

## Requirement 4: AI safety

Holds.

- Base URL: `backend/src/adapters/openai/OpenAiHipaaClient.ts:11` (`https://us.api.openai.com/v1`). `assertAllowedBaseUrl` (`:24-26`) is an exact string match and throws `ForbiddenEndpointError`. It is called in the constructor (`:92`) and for the env override (`openAiSettingsFromEnv`, `:39-40`). The local composition root builds the client from it (`backend/src/local/deps.ts:38-61`), so the server refuses to start on a bad override.
- No redirects: `redirect: 'error'` (`:126`). Plain `fetch`, no SDK. ESLint bans other LLM SDKs (ARCH; not re-checked).
- Key: read from the secret provider per call (`:103`), never logged, errors carry codes only (`:6`, `:140`, `:194-195` tests).
- Logging: `MetadataEvent` is a closed union with no text field (`shared/src/ports/logger.ts:22-44`), `safeId` rejects spaces (`:15-20`). `compose.ts:110-121` logs only the error class name and never the message. `runJob.ts:20-43` emits metadata only. The tests `ai/noTextLeaks.test.ts:29` and `:45` capture console, stdout and stderr and assert the markers are absent.
- No disk writes of AI content: grep of `backend/src`, `backend/scripts`, `shared/src` finds only `docker.ts` (mkdir for `.local/dynamodb`) and tests writing temp files.
- No real network call in the tests: all `OpenAiHipaaClient` tests inject `fetch` (`openAiClient.test.ts`). The default test LLM is `notConfigured` (`backend/test/helpers/deps.ts:28,56`). Gap: L2.
- No fake AI reachable outside tests: `FakeLlmClient`, `FailingLlmClient` and `MemoryItemTable` are imported only from `backend/test/` and `ItemTable.ts`'s comment. The local composition root uses the real client (`local/deps.ts:61`), with `not_configured` when there is no key (D-23).
- Not verified: the deployed composition root (T31) does not exist yet, so the cloud path was not reviewed.

## Requirement 5: data access

Holds for the literal rule. No `ScanCommand`, no `FilterExpression`, no `scan` anywhere in `backend/src` or `shared/src` (`backend/test/noScan.test.ts:20-23` plus my grep). All key queries are `KeyConditionExpression` with `begins_with` or `BETWEEN` (`DynamoItemTable.ts:95-131`). The in-memory filters are M2.

## Requirement 6: mock isolation

- Every non-test file under `backend/src/local/` (19 files) carries `export const __LOCAL_ONLY_DO_NOT_DEPLOY__`. The nine test files do not (L1).
- `npm run lint` enforces the sentinel for non-test local files (`eslint.config.js:71-73`) and passed.
- Nothing in `backend/src` outside `local/` imports from `local/`. `backend/src/index.ts` is a placeholder.
- Not run: `npm run scan:sentinel` (not in the requested list; no build output folders checked).

## Requirement 7: tests that cannot fail

Sampled 20 tests from the submissions, workspace, admin, review and AI suites. I read the bodies of those marked "read"; the rest are judged from names and neighbouring code.

| # | Test (file:line) | Read | Would fail if the behaviour broke? |
|---|---|---|---|
| 1 | `submissions/submissions.api.test.ts:116` withheld fields | read | Yes. Seeds withheld strings and internal keys, asserts their absence, and compares to the projection. |
| 2 | `submissions/submissions.api.test.ts:371` concurrent submits | read | Yes. Exactly one 200 and one history event. Would fail without the version condition. |
| 3 | `submissions/submissions.api.test.ts:501` BA autosave hidden | name | Likely (commit and visibility). |
| 4 | `workspace/transitions.api.test.ts:129` undo disqualify | read | Yes. Stage, the disqualification removed from the submitter view, one `undo` event. |
| 5 | `workspace/transitions.api.test.ts:80` concurrent steps | name | Yes (concurrent version). |
| 6 | `workspace/carried.api.test.ts:147` commit false is private | read | Yes. Asserts the submitter does not see the value, `pendingPublish` is listed, and commit publishes it. |
| 7 | `workspace/routing.api.test.ts:165` private override | read | Yes, by string absence of the reason. Does not cover H2. |
| 8 | `workspace/flags.api.test.ts:78` misroute remove | name | Yes, for the remove effects on the submitter view. |
| 9 | `review/review.suite.ts:369` remove closes review | read | Yes for the review and submitter route. Does not cover AI routes (M1). |
| 10 | `review/review.suite.ts:559` two sign-offs same version | name | Yes (exactly one success, one 409). |
| 11 | `admin/draft.api.test.ts:197` publish refused on lint error | read | Yes. Status 422, version unchanged. |
| 12 | `admin/types.api.test.ts:27-30` prefix 2-4 letters | read | Yes (400 for each bad prefix). |
| 13 | `ai/prefill.api.test.ts:236` accept writes via save path | read | Yes. Value, `source: 'ai'`, decision record, one history event. |
| 14 | `ai/prefill.api.test.ts:496` no key → failed not_configured | name | Yes (answers unchanged). |
| 15 | `ai/noTextLeaks.test.ts:29` successful job logs | read | Yes. Markers in logger, stdout and job body. |
| 16 | `ai/openAiClient.test.ts:100` pinned URL, no redirect, header | read | Yes. |
| 17 | `ai/openAiClient.test.ts:65` pinned URL constant | read | No for the constant (tautology). The override test at `:70` is real. |
| 18 | `ai/noRealKey.test.ts:15` no fetch | read | **Weak.** Would pass if the client sent a request with a key (L2). |
| 19 | `authz/routeSweep.test.ts:39` seeded unknown action fails | read | Yes (meta-test of the sweep). |
| 20 | `shared/src/policy/project.test.ts:208` open flags hidden | name | Yes. |

Weak or unproven: 17 (partly), 18 (weak). Missing: a test for a removed reviewer on AI routes (M1), and a test for H2.

## Requirement 8: decision coverage

| D | Decision (short) | Proving test(s) | Status |
|---|---|---|---|
| D-10 | What the submitter sees | `submissions.api.test.ts:116`; `shared/src/policy/project.test.ts:255` (decision appears only once recorded); `review/review.suite.ts:482` (name) | PROVEN |
| D-13 | Round 1 duplicates carry forward; BA confirms | `workspace/carried.api.test.ts:15` (proposed); `:79` (confirmed, submitter sees it) | PROVEN |
| D-23 | AI failure shows; no mock AI outside tests | `ai/prefill.api.test.ts:496`; `ai/openAiClient.test.ts:128` (no key, no network). Retry button is frontend, not judged | PROVEN (backend) |
| D-24 | Submitter sees routing reasons incl. override reasons, confirmed scores, summary | `workspace/routing.api.test.ts:185` (published on confirm), `:165` (draft private); `shared/src/policy/project.test.ts:197-203` | **PARTIAL; contradicted by H2** |
| D-26 | BA undo own disqualify / request-info / start-assessment | `workspace/transitions.api.test.ts:129`, `:146` (once only), `:166`, `:176`, `:208` (admin; 403s), `:219` (two BAs) | PROVEN |
| D-27 | Sign-off withdrawal with reason until governance | `review/review.suite.ts:238` (name; reason, submitter reads it), `:259` (refused after decision) | PROVEN (names read) |
| D-28 | New versions; Admin moves one request with a reason | Stays-on-version: `admin/draft.api.test.ts:209`, `types/getDefinition.api.test.ts:75`. Admin move: none | **UNPROVEN; route missing (H1)** |
| D-29 | One Admin publishes when checks pass | `admin/draft.api.test.ts:197` (refused on lint error), `:242` (revision, warnings), `:261` (concurrent publishes, one wins) | PROVEN |
| D-34 | Governance decision options; conditions for "with conditions" | `review/review.suite.ts:459`, `:474` (four decisions, date), `:502` (declined, deferred) | PROVEN (names read) |
| D-41 | BA draft privacy (commit on leave/answered, not autosave) | `workspace/carried.api.test.ts:147`; `submissions/submissions.api.test.ts:501` | PROVEN |
| D-45 | Assign to me does not lock; reviewers self-assign in own domain | `review/review.suite.ts:287` (take and release, no lock), `:301` (own domain only); `workspace/queue.api.test.ts:147` | PROVEN |
| D-46 | Misroute hidden until resolved; blocks governance | `review/review.suite.ts:316`, `:369`; `shared/src/policy/project.test.ts:208` | PROVEN (but H2 affects the resolved-remove case) |
| D-50 | 2-4 letter codes; fixed after first request | `admin/types.api.test.ts:27-30` (validation); `repositories.contract.ts:80` (prefix fixed; memory and DynamoDB) | PROVEN |
| D-53 | AI intake: accept all, per-suggestion decisions | `ai/batchDecisions.suite.ts:71` (one transaction), `:127` (overwrite skipped), `:282` (only the owner). One-screen UI is frontend, not judged | PROVEN (backend) |
| D-54 | Dynamic UI: AI and PHI follow-ups required when shown, carried forward | `shared/src/definitions/seed/seed.test.ts:109-110` (labels); `submissions/submissions.api.test.ts:318` (follow-up required, sending waits), `:332` (hidden does not block); `workspace/carried.api.test.ts:28`, `:35` | PROVEN (names read) |

## What I could not check

- `frontend/` (excluded by instruction).
- Runtime reproduction of H2 and M1. Both are established by reading the code, not by running a failing test. I did not write test files (the role forbids it).
- `npm run local:smoke`, `npm run scan:sentinel`, `npm run ai:verify` (the last makes network calls; not run). CDK, the deployed composition root and any cloud adapter (T31 to T34) do not exist yet.
- Git history (nothing is committed).
- Full reading of every test body; the "name" rows in requirement 7 and 8 are judged from names and neighbouring code.
- ESLint boundary rules beyond the clean run (`npx eslint` passed; I did not inspect each rule's fixtures).
- The DynamoDB Local run used `-inMemory`, so TTL expiry of AI locks was not exercised.
