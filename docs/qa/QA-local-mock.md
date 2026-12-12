# QA report: local mock (tasks L01 to L08, ARCH-local-mock)

Date: 2026-12-11. Reviewer: QA agent. Scope: `docs/architecture/ARCH-local-mock.md` sections 0 to 5 and the areas the Director listed. Read-only on source; no git writes; no AI endpoint called; `.env` and `secrets.enc.env` not read; no file changed except this report.

Ports: 8000, 3001 and 5173 (the running demo) were not started, stopped, reset, seeded or written to. Their listening PIDs were the same before and after the run. The only servers started by QA were DynamoDB Local on 8123 and the local API on 3111 (LOCAL_BLOB_ROOT in a temporary folder); both were stopped afterwards.

## Verdict

**FAIL.** Blockers: 0. Majors: 2. Minors: 9.

- MAJOR 1: the attachment refresh amendment (ARCH §2.2 "T26 amendment") is not implemented. The list polls forever and never shows "Still checking. Refresh later.".
- MAJOR 2: `npm run local:smoke` with no argument writes to the running demo's API on 3001 and its data, with no confirmation.

Everything else in the listed areas passes its tests and reads correctly against the design, with the minors and the known open question below.

## 1. `npm run verify` (root), three runs

Command: `npm run verify` three times in sequence (logs kept outside the repo). Every run exit 0.

| Step | Run 1 | Run 2 | Run 3 |
|---|---|---|---|
| eslint `--max-warnings=0` | exit 0 | exit 0 | exit 0 |
| typecheck (shared, backend, frontend, infra) | exit 0 | exit 0 | exit 0 |
| lint:definitions | 0 errors, 0 warnings | same | same |
| test:tools | 2 files, 32 tests | same | same |
| shared | 27 files, 1094 tests | same | same |
| backend (no DynamoDB endpoint) | 95 files passed, 9 skipped (104); 907 tests passed, 219 skipped | same | same |
| frontend | 82 files, 815 tests | same | same |
| infra | 1 file, 1 test | same | same |
| build:all | vite build --mode production ok; sentinel scan clean (1 of 4 folders present) | same | same |

No test failed in any run. No intermittent failure was seen in DomainReview, Governance or Workspace (run without extra load).

## 2. Backend on DynamoDB Local (port 8123)

I started DynamoDB Local on 8123 myself (in memory, from `.local/ddb-jar`). Command: `cd backend && DYNAMODB_LOCAL_ENDPOINT=http://127.0.0.1:8123 npx vitest run`. Result: 104 files passed, 1126 tests passed, 0 skipped. I stopped DynamoDB Local afterwards.

## 3. Cannot reach a deployed build

- Route manifest: `backend/src/local/status.test.ts`-area test `backend/src/local/server.test.ts:109` asserts `ROUTE_MANIFEST.filter((e) => e.path.startsWith('/api/local/'))` is empty. Real assertion. `backend/src/local/controls/status.test.ts` repeats the check for `/api/local/`.
- Lambda, handler and infra imports of local code: `grep -rnE "from ['\"][^'\"]*local/" backend/src frontend/src shared/src infra scripts | grep -v "^backend/src/local/"` returns nothing. `grep -rnE "src/local|/local/" backend/src/functions backend/src/runtime` returns nothing. `grep -rn "backend/src\|/local" infra` returns nothing.
- Frontend mock code in non-mock code: `grep -rnE "platform/mock|/mock/" frontend/src | grep -v "^frontend/src/platform/mock/"` returns nothing.
- Azure platform: `frontend/src/platform/azure/index.ts` exports `PlatformTestControls = null`. `frontend/src/router/routes.tsx` adds `local/controls` only when it is non-null. `frontend/src/platform/azure/controlsAbsent.test.tsx` covers the Not found check.
- Production frontend build: `grep -rl` for "local/controls", "Turn all off", "Test controls", "api/local", "Open as " in `frontend/dist` returns nothing.
- Sentinel: every `.ts`/`.tsx` file under `backend/src/local` and `frontend/src/platform/mock/controls` contains `__LOCAL_ONLY_DO_NOT_DEPLOY__`.
- Local stand-ins are wired only in `backend/src/local/deps.ts` (and `server.ts`, `cli.ts`, seed code). Shared constant `SAMPLE_CHECK_ATTACHMENT_CONFIG` is defined in `shared/src/api/attachments.ts:65` but not wired there (minor, see M-8).

## 4. Sample data is not a decision

- `git diff 49002c9 --stat -- shared/src/definitions/seed shared/src/definitions/library` is empty. No setting changed; no contact added.
- Sample set-up exists only in `backend/src/local/seed/` (`sampleDoors.ts`, `sampleDraft.ts`, `scenarios/paths.ts`). Its settings go through the real admin use-cases (`importLibraryItem`, `applyDraftEdit`, `publishDraft` in `sampleDoors.ts`).
- Marking: `sampleSetup: true` on requirements and profiles; the badge text "SAMPLE SET-UP — not a decision" is `frontend/src/components/doors/doorWords.ts:52`. It is rendered by `AppSampleSetup` in `AppDoorChecklist.tsx:136`, `AppExternalFormTracker.tsx:149`, `AppContacts.tsx:70`, `admin/doors/DoorOverview.tsx:59,96` and `admin/doors/RequirementEditor.tsx:63`. Lint warning `door-sample-setup` in `shared/src/lint/doors.ts`. Test `sampleDoors.test.ts` covers marking.
- Reserved domains: the only domains in the changed or new files are `example.test` (sample contacts, personas), `example.org` (sample IRQ form link, and `frontend/src/platform/mock/directory.ts`, which predates 49002c9). Hits: `backend/src/local/personas.ts:19`, `seed/sampleDoors.ts:32,51,52`, `seed/scenarios/paths.test.ts:59`, `frontend/src/platform/mock/directory.ts:13-23,59`. No real domain appears.
- Names: persona names (Sam Ortiz, Jamie Doe, Bea Lin and others) are generic and not tied to a real person in the repo. I found no patient-like identifiers (MRN, DOB, SSN, member id) in `backend/src/local`, `frontend/src/platform/mock` or the seed definitions.

## 5. Secrets and privacy

- `git diff 49002c9 | grep -nE "sk-[A-Za-z0-9_-]{20,}"` prints nothing. The same pattern over every changed and untracked file (313 files) prints nothing.
- `/api/local/status` (`backend/src/local/controls/routes.ts`, `handleStatusRequest`) returns `aiKeyFound` as a boolean from `secrets.names().includes(KEY_SECRET_NAME)` (`deps.ts`). `EnvFileProvider.names()` returns names only. Tests: `controls/status.test.ts` asserts the body equals `{aiKeyFound, sampleSetup, ...}`; `deps.test.ts` "is known as a yes or no only and is never logged or serialised" uses a console spy and a JSON check of `deps`.
- The OpenAI client logs nothing and throws codes only (`backend/src/adapters/openai/OpenAiHipaaClient.ts` header and catch blocks).
- The antivirus test string: no file contains the full string or any 25-character slice of it. The two halves are adjacent constants in one file, `backend/src/local/scan/SampleVirusCheck.ts:10-11`. `SampleVirusCheck.test.ts` "is never written out as a literal in any file of the repository" walks the repo for the full string and two slices. Result: passes.
- Sample requests contain no patient-like data (see §4).
- Note: the local server reads the repo's `.env` at start (existing behaviour, `buildLocalRuntime`). I did not read it. The AI key is present on my 3111 run (`aiKeyFound: true`).

## 6. Switch behaviour (by reading code and tests)

- AI (`backend/src/local/faults/AiFailureSwitch.ts`): Unavailable, Rate limited, Unusable output and Not configured throw `LlmError` with `unavailable`, `rate_limited`, `invalid_output`, `not_configured` before the inner call. Times out waits 95 s and throws `timeout`. Slow waits 20 s, then calls the real client. Never produces content. Tests: `faults/faults.test.ts`; `deps.test.ts` checks the job's `errorCode` and that the inner client is not reached (guard spy).
- Virus check (`virusCheckSwitches.ts`, `SampleVirusCheck.ts`): Normal 3 s, Slow 60 s, Not answering keeps the file `scanning`, Block next makes the next upload `infected` once and then switches itself to Normal. Plain bytes give `clean`; bytes with the test string give `infected` and the bytes are deleted via `applyScanResult`. Tests: `SampleVirusCheck.test.ts`.
- Download while `scanning`: `backend/src/usecases/attachments/download.ts` throws `REQUIREMENT_UNMET`, which maps to 409 (`shared/src/api/common.ts:83`), with "This file is still being checked for viruses. Try again in a moment.". Test: `backend/test/attachments/scanSeam.test.ts:46-55`.
- Uploads off: `/api/me` `attachmentsAvailable` false (`switchedCapabilities`); upload start refused with 503 and the D-43 text (`start.ts:20`, `OFF_MESSAGE`). Test: `deps.test.ts`. The D16 wording on screen was not verified beyond these tests.
- Scoring off: `assertRubricMayScore` (`usecases/ai/staffTask.ts:38-45`) throws 409 `RUBRIC_NOT_APPROVED` for a sample rubric before any AI call (called at `staffTask.ts:83,115` and `review/score.ts:131`). Test: `deps.test.ts`.
- Reset: switches are in memory, all off at start; DELETE and `reset()` turn all off; restart clears them. Test: `controls/state.test.ts`, `server.test.ts`.
- Missing: the refresh amendment (MAJOR 1).

## 7. Seed, paths and coverage matrix

- `paths.test.ts` covers each "new" row of §3 that has a seeded request: stale sign-off, approved with IRQ tracked, deferred, no agreement (Data blocked, Security blocked), HECVAT blocked, HECVAT waived, kept outside, shared answers, LBC out of date, plus the file and date checks. Every catalog entry is resolved and opened by its persona (`GET /api/local/paths` test). I confirmed `resolvePaths` drops a path whose request is missing (`paths/catalog.ts`, last function); that is silent.
- Matrix rows with no catalog path (minor, M-3): "Type not available (NPP)"; "Non-routed reviewer refused" (Lena Fox); "Another person's request is refused" (covered only in the smoke test); "Admin: library import into the EDW type"; "Limits refused (30 MB, .exe), analyst removes a file"; "Admin: move one request to the new version"; the Attention list, palette, export and dashboard (T27 to T29 not built).
- Row "Request with AI follow-up questions: none seeded" is contradicted by `scored.ts` (see KNOWN OPEN QUESTION).
- Seeding and use-cases: all seed scenarios use use-cases, except `backend/src/local/seed/scenarios/scored.ts` lines 67, 69 and 121, which call `deps.aiJobs.createJob`, `deps.aiSuggestions.putMany` and `deps.submissionWriter.commit` directly. Grep: `grep -rn "\.put(\|\.update(\|\.commit(\|createJob\|putMany" backend/src/local/seed` finds these only in `scored.ts`.

### KNOWN OPEN QUESTION (not rated a failure): `backend/src/local/seed/scenarios/scored.ts`

It is in the default `SCENARIOS` list (`scenarios/index.ts`), so every fresh seed run writes it, with or without the sample set-up. It seeds:
- Domain score drafts (`verified: true`, job status `succeeded`, model `sample-model`) on the request behind `REVIEW_AWAITING`: Security, AI and Compliance drafts. The AI one is accepted and the Compliance one edited, through `decideDomainScore`.
- A committee summary draft on the request behind `REVIEW_GOVERNANCE`.
- A confirmed committee summary on the request behind `REVIEW_DECIDED_CONDITIONS`, committed directly through `submissionWriter.commit`, with an `ai.decided` event.
- Three follow-up proposals on the request behind `BA_TRIAGE_UNASSIGNED`, and two on `BA_TRIAGE_ASSIGNED`, one of which is approved through `decideFollowUp`.

This contradicts ADR-L5 and Q2 (recommendation: no AI output in sample data). It also means `paths.test.ts` "no AI suggestion exists" covers only the path requests, not these. Decision needed from the project owner.

## 8. Smoke test

- Reading: `backend/src/local/smoke/run.ts` and `http.ts`. The only AI call is `POST .../ai-jobs` (prefill) at `run.ts:206`, after `setSwitch('ai','unavailable')`, which fails the run if the switch did not change first (`run.ts:91-95`). The smoke never sets another AI value, so it cannot make a real AI call under any starting state. `cli.ts` `smoke-check` installs the network guard with only the target host.
- Restore: the switches touched are put back after success or failure (`run.ts:366-377`). Failure stops at the first failing step and names it in words (`SmokeFailure`). Test: `smoke/smoke.test.ts:76`.
- Run: `bash scripts/local-smoke.sh http://127.0.0.1:3111` against my own server (API 3111, DynamoDB 8123, blob root in a temporary folder). Result: 19 steps passed in 7.0 s, request "Smoke test 04:33:03" (INN-2026-0057). Switches after the run: all off. Log: `scratchpad/qa-smoke-3111.log` (outside repo). I did not run it with no argument (it would target 3001).
- No argument (`scripts/local-smoke.sh`, read only): it runs `local_cli up` and `local_cli prepare` against DynamoDB on 8000 first, then, if 3001 is busy, runs the smoke against the demo API on 3001. It adds a request and toggles the AI and virus-check switches on the demo. The only notice is one line, "Using the API that is already running on 127.0.0.1:3001.", printed just before the writes, with no prompt. See M-2.

## Majors

**M-1. The attachment refresh amendment is not implemented (ARCH §2.2, "T26 amendment").**
- Required: while any file is `scanning`, refetch every 2 s, stop after 2 minutes, show "Still checking. Refresh later.".
- Found: `frontend/src/hooks/queries/useAttachments.ts:25` polls every 2 s while any file is `scanning` or `uploading`, with no time limit. The text "Still checking" does not appear in `frontend/src` or `backend/src`.
- Scenario: start the local run, set Virus check to "Not answering", upload any file. The list keeps polling every 2 s and never says "Still checking. Refresh later.".

**M-2. `npm run local:smoke` with no argument writes to the running demo without asking.**
- Scenario: demo API on 3001 and DynamoDB on 8000 running; run `npm run local:smoke`. `scripts/local-smoke.sh:29-30` runs `local_cli up` and `local_cli prepare` against 8000 before the port check at line 32. Then, at line 37, it prints "Using the API that is already running on 127.0.0.1:3001." and `smoke-check` (line 40) adds "Smoke test <time>" and sets the AI switch to Unavailable and the virus-check switch on the demo server, then restores them. No prompt. The header comment documents it, but a demo audience can see AI fail mid-demo.
- Fix options: refuse the no-argument run when 3001 is busy, or ask first.

## Minors

- M-3. Matrix rows with no catalog path (listed in §7). The catalog omits six rows and the T27 to T29 items are not built.
- M-4. `scored.ts` direct repository writes (see the open question).
- M-5. Sentinel scan covers 1 of 4 output folders (`frontend/dist`). The ARCH asks for backend bundles too; no backend build script exists yet.
- M-6. `paths.test.ts:238-241` "the seed took less than 90 seconds" asserts a value the test sets itself and a trivially true clock check (`Date.now() - startedAt > 0`). It does not prove the reset time.
- M-7. `scripts/local-smoke.sh` runs `prepare` and `up` before the port check, and `wait_for_api` hard-codes 3001, ignoring `LOCAL_API_PORT`.
- M-8. Sample set-up deviations from ARCH §2.3, both visible in code comments: `data.edwIntake` uses `submitterSees: statusAndContent` (ARCH says `status`), and `sampleDoors.ts` marks four library questions required in the local draft (`SAMPLE_REQUIRED_QUESTIONS`), which the ARCH does not mention. Both are sample-only, but the required questions are not labelled per question.
- M-9. Extra local route `DELETE /api/local/controls` (Turn all off) beyond the ARCH §2.1 list. Local-only, harmless; the ARCH should be amended.

## Checks that passed

- Admin import of `door-profiles` through the route: `backend/test/admin/importLibrary.api.test.ts:100-112` asserts 200, `importedItemIds`, each profile added with no contacts, and a later edit. `collectionOf` now uses `ID_FIELD` (`backend/src/usecases/admin/draft.ts:82`, `shared/src/definitions/edits.ts:46`), so `doorProfile` resolves to `domain`.
- `backend/src/usecases/review/confirmInputs.ts`: a file still `scanning` is not an input (`backend/test/ai/confirmedInputs.scanning.test.ts`). Callers pass the door store. No defect found.
- Personas: backend and frontend lists are the same 16 ids (checked by grep and by `paths.test.ts`).
- Test controls page: text, "Turn all off", "Test controls (n on)", directory switch via `useDirectorySimulation`, and the AI key yes/no line are in `frontend/src/platform/mock/controls/`.

## Re-run (2026-12-11, after the builder's fixes)

Verdict: **PASS.** Blockers: 0. Majors: 0 (M-1 and M-2 closed). Minors: M-6 closed; M-7 partly closed; the others unchanged.

### Checks in this re-run

- `npm run verify` (root), once: exit 0. shared 27 files, 1094 tests; backend (no DB) 96 passed + 9 skipped of 105 files, 917 passed / 219 skipped; frontend 82 files, 818 tests; infra 1/1; tools 2/32; lint, typecheck, lint:definitions and build:all clean; sentinel scan clean (1 of 4 folders present, as before).
- Backend on my own DynamoDB Local at 8123 (started by QA, in memory, stopped afterwards): 105 files passed, 1136 tests passed, 0 skipped.
- Demo ports 8000, 3001 and 5173: same listening PIDs before and after. Not started, stopped or written to.

### M-1 (attachment refresh): closed

- `frontend/src/hooks/queries/useAttachments.ts:12-28` polls every 2 s only while `stalled` is false. `CHECK_REFRESH_LIMIT_MS = 120_000`. A timer set in an effect (`:37-44`) sets `stalled` after 2 minutes while a file is `scanning` or `uploading`. Its cleanup resets `stalled` when the state changes. `refresh()` (`:46-49`) bumps `round` and calls `refetch()`, so the timer restarts.
- `frontend/src/components/attachments/AppFilesGate.tsx:37-46`: a `role="status" aria-live="polite"` region shows "Still checking. Refresh later." with a Refresh button when `stalled`.
- Tests (`frontend/src/components/attachments/attachmentsScan.test.tsx:113-159`, fake timers): stops refreshing and shows the message at 2 minutes, with no reads for the next 20 s; Refresh reads once and restarts the two minutes; axe clean with the message shown. The text does not appear before 2 minutes.
- Minor (new): `checking` also counts `uploading`, so a stuck upload stalls after 2 minutes too. The ARCH asks only for `scanning`. The message text is also a little off for uploads.

### M-2 (smoke with no address): closed

Read `scripts/local-smoke.sh`, `backend/src/local/smoke/consent.ts`, `backend/src/local/cli.ts:55-76`, `backend/src/local/smoke/consent.test.ts`, and `tools/run-or-stub.mjs`:

- Order on the no-address path: argument parsing (`:14-24`), then `local_cli smoke-plan` (`:30-31`), and only then `docker-check` (`:33`), `container-running`, `up` (`:43`), `prepare` (`:44`), `port-free 3001` and the smoke. `set -e` makes a refusal (exit 1) stop the script before any of those. The cleanup trap is set only after the consent line, so nothing is stopped either.
- `cli.ts` `smoke-plan` prints the plan, then decides. `--yes` goes ahead. Otherwise, without a TTY on both stdin and stdout, it exits 1 with "Nothing was changed". With a TTY it asks, and only "yes", "y" (any case, trimmed) go ahead. Everything else exits 1.
- `cli.ts` `main` runs `loadLocalConfig()` and then switches on the command. No write happens before the `smoke-plan` case. Writes happen only in the `up`, `ensure-table`, `prepare` and `reset` cases (`buildLocalRuntime`), and in `smoke-check`.
- Argument forwarding: `npm run local:smoke -- --yes` reaches the script, because `run-or-stub.mjs` passes remaining arguments through. Checked by reading the launcher.
- Paths that reach a write before consent: none on the no-address path. The address path (`npm run local:smoke -- <url>`) runs `smoke-check` directly with no consent prompt. That is by design: the address is explicit, and the script's own comment says so. An unknown flag such as `--yalready` is treated as an address and fails in `endpointOf`, with no write.
- Unit test `consent.test.ts` covers: the plan text, `--yes` without asking, no TTY without `--yes` (no question asked, message names `--yes`), typed yes/y in any case, and other answers refused. All pass.
- Not run: the no-address script, as instructed.

### M-6 and M-7

- M-6 closed: `backend/src/local/seed/scenarios/paths.test.ts:238-240` now asserts only the seed time (the trivially true clock check is gone).
- M-7 partly closed: the consent step now comes before `up`/`prepare`, so the ordering point is fixed. Still open: `scripts/local-smoke.sh:46,51,54` and `scripts/local-common.sh:27` still hard-code port 3001. `smokePlan` uses `config.port` (`cli.ts:57`), so with `LOCAL_API_PORT` set the plan can name a different address from the one the script tests.

### Minors, unchanged

M-3 (matrix rows with no catalog path), M-4 (`scored.ts` direct writes, part of the open question), M-5 (sentinel scan covers only `frontend/dist`), M-8 (sample set-up deviations), M-9 (extra `DELETE /api/local/controls`). Known open question on `scored.ts` unchanged.
