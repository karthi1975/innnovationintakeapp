# QA report: door requirements

**Verdict: FAIL** (two major findings, F1 and F2, both in `backend/src/usecases/doors/view.ts`).

Scope: ARCH-door-requirements tasks D01 to D08, D10, D12 to D15 as built. D09, D11, D16, D17, D18 and D19 are not built and are out of scope of this QA. Commit 5cb8512 plus the uncommitted work against 87239d0.

Test environment: DynamoDB Local 3.3.2 started by QA on port 8123 (in-memory, from `.local/ddb-jar`) and stopped afterwards. Ports 8000, 3001 and 5173 were not touched. `.env` and `secrets.enc.env` were not read. No AI endpoint was called. No git write was made.

## 1. Checks

| # | Check | Result | Evidence (command and outcome) |
|---|---|---|---|
| 1 | `npm run verify` | PASS | `npm run verify` exited 0. Lint (`eslint . --max-warnings=0`) clean. Typecheck clean for shared, backend, frontend, infra. `lint:definitions`: "innovation v1: 0 error(s), 0 warning(s)". Tests: tools 2 files / 32 passed; shared 27 files / 1072 passed; backend 71 files: 62 passed + 9 skipped (599 passed, 162 skipped, because the DynamoDB-gated suites need the endpoint); frontend 48 files / 543 passed; infra 1 / 1 passed. Build passed. Sentinel scan clean. Log: `<scratch file>` |
| 2 | Backend against DynamoDB Local on 8123 | PASS | `DYNAMODB_LOCAL_ENDPOINT=http://127.0.0.1:8123 npx vitest run` in `backend/`: 71 files passed, 761 / 761 tests passed, 0 skipped. One earlier run hit a 5 s timeout in `backend/test/submissions/submissions.dynamo.test.ts` ("seed scenarios load ..."), while `npm run verify` was running concurrently. It passed on rerun (4 / 4) and in the full rerun. See F7. |
| 3 | Authorization per door route | PASS with gaps (see F1, F2, F6) | Route sweep covers every manifest route, including `doors.*` and `admin.draft.importLibrary`: `backend/test/authz/routeSweep.test.ts` "every manifest route behaves as the matrix says for every persona" (persona set: unauthenticated 401, submitter own, submitter other 403, BA, reviewer of own domain, reviewer of other domain 403, admin). Admin routes: `backend/test/authz/adminSweep.test.ts` "every admin route: 401 with no person, 403 for every non-admin persona". Per-route contract tests in `backend/test/contracts/doors.suite.ts`: GET doors line 55; saveAnswers 99; externalForm 265; waive 318; recordedElsewhere 377; issue 418; snapshots 485 (401, 403 another submitter, wrong role, reviewer of another door or of a domain not routed). AI: `backend/test/ai/doorDraft.api.test.ts` line 9 (draft and decision routes). Import: `backend/test/admin/importLibrary.api.test.ts` line 91. Policy before write: `usecases/doors/gate.ts` `guardRequirement` (lines 33-38) runs `authorize` before any use-case write, and every door write goes through it. `usecases/admin/importLibrary.ts` line 59 calls `requireAdmin` first. Gap: the sweep compares status codes only and accepts 409 for every conditional matrix cell. |
| 4 | No behaviour change without door requirements | PASS with note (F5) | `backend/test/review/noDoors.snapshot.test.ts` exists and passes; snapshot at `backend/test/review/__snapshots__/noDoors.snapshot.test.ts.snap`. The seed has no `doorRequirements`, `documentKinds` or `doorProfiles` (`shared/src/definitions/seed/**`; the only text match is the word "scope:" in `added.ts` line 290). `lint:definitions` reports 0 errors. |
| 5 | No assumptions in the library | PASS | `shared/src/definitions/library/library.test.ts` line 116: `it.each` "is inactive with every setting and its contact null" (status inactive, all five settings null, contact null, form URLs null). Line 125: door profiles have empty contact lists. Line 162 and 176: the email-shaped scan over seed and library files. Activation with a null setting is refused: `shared/src/lint/doors.test.ts` line 37 and the `door-setting-undecided` cases. Email scan of added diff lines and untracked files: no email-shaped strings except `example.org` / `example.com` / `example.test`. Personal names: only invented test personas (for example "Dana Cho" in `backend/test/contracts/doors.suite.ts`). |
| 6 | AI safety | PASS | Prompt excludes `aiExcluded`, person answers and door answers: `backend/test/ai/doorDraft.task.test.ts` lines 16 and 20; `backend/test/ai/doorDraft.api.test.ts` line 53 (exact source lines compared). Logs contain no prompt or answer text: `backend/test/ai/doorDraft.noTextLeaks.test.ts` lines 30 and 49; `doorDraft.api.test.ts` lines 116-118. OpenAI guard unchanged: no diff to `backend/src/adapters/openai/**`; `OpenAiHipaaClient.ts` line 11 (`https://us.api.openai.com/v1`) and line 25 (refusal). No test calls a real endpoint: `backend/test/setup/noNetwork.ts` installs a network guard. Note: no test feeds an attachment into the prompt; the source builder has no attachment input, so this holds by construction. |
| 7 | Document reader | PASS | `backend/src/adapters/documents/createDocumentTextExtractor.test.ts` covers: containerRefused (lines 120, 126, 132, 138, zip guard), encrypted (144, 150), noText (156, 208), unsupportedType (162), corrupt (167, 194), tooLarge and overBudget (173), timeout after 15 s (180), truncation at 40 000 characters (98). Metadata-only logging, no text and no filename (231). No network (245). `notScanned` is not produced by the extractor (local-only, belongs to D11, not built). The reader is not yet called from any use-case. |
| 8 | Frontend: axe, words, "IT domain" | PARTIAL (F3, F4) | axe test files exist: `frontend/src/components/doors/doors.test.tsx`, `pages/Admin/Doors.test.tsx`, `pages/Admin/DoorsKeyboard.test.tsx`, `pages/Workspace/Doors.test.tsx`, `pages/Submission/NeededFromYou.test.tsx`, `components/fields/tableAndRange.test.tsx`. No direct axe test for `AppDocumentView`, `DoorWork`, `renderer/ContextAnswers.tsx`, or the `components/admin/doors/*` files (covered only through screen tests). Status words: `components/doors/doorWords.ts`. No JSX text or string literal in frontend source shows "door" to users (the workspace tab reads "IT domain needs"). Some backend and lint messages still say "door" (F3). |
| 9 | Secrets | PASS | `npm run check:secrets-encrypted`: "secrets.enc.env is SOPS-encrypted (checked structurally, not decrypted)", exit 0. No `sk-` plus 20 or more characters in added diff lines or untracked files. |
| 10 | Bug review of the diff | FAIL (F1, F2 major; F3 to F7 minor) | See section 2. Checked and cleared: queue read is guarded (`usecases/review/queue.ts` line 56); `loadDoorScopeFor` short-circuits without a read when there are no door requirements (`usecases/submissions/response.ts` line 26); door writes are conditioned on item version (`adapters/table/repositories/TableDoorRepository.ts` lines 13, 47-55); reviewers have no domain review until reviews open (`usecases/submissions/create.ts` line 29 starts `domainReviews` empty); https link check in `functions/doors/schemas.ts`. |

## 2. Findings

1. **MAJOR. Submitter sees staff-only door data regardless of `submitterSees`.** `backend/src/usecases/doors/view.ts` lines 110 and 124 send the owner `mine.map(requirementView)`. `requirementView` (lines 53-89) includes `waiver.reason`, `recordedElsewhere.location` and `reason`, `externalForm.notes`, `link` and `by`, `latestSnapshot.issuedBy`, and the engine `reason`, with no check of `submitterSees`. ARCH section 4 says the waiver reason is shown to the submitter only when `submitterSees !== 'nothing'`, and section 7 makes the overview "per submitterSees". Failing scenario: a requirement with `responsible: ['submitter']` and `submitterSees: 'nothing'`. A BA waives it with reason "Staff decision", or records external-form notes. The submitter calls `GET /api/submissions/{id}/doors` and gets `requirements[0].waiver.reason = "Staff decision"`. The test at `backend/test/contracts/doors.suite.ts` lines 367-375 checks only the history event's visibility, so it does not catch this. Reproduced by code reading only; not executed.

2. **MAJOR. Submitter sees staff's uncommitted answers.** `backend/src/usecases/doors/view.ts` lines 112-118 copy `state.answers.answers[id]` for every question of the owner's requirements. Staff saves without `commit` are private until committed (D-41), and are held as `answerMeta.pendingPublish` (`backend/src/usecases/doors/answers.ts` lines 110-112). ARCH section 7 and D07 require committed values for the owner. Failing scenario: a requirement with `responsible: ['submitter', 'ba']`. A BA calls `PATCH .../doors/answers` with `{answers: {"door.own": "draft text"}}`, no `commit`. The submitter's `GET .../doors` returns `answers["door.own"] = "draft text"`. The contract test (`backend/test/contracts/doors.suite.ts` lines 159-161) checks `visibleAnswers` in the store, not the owner's response.

3. **MINOR. "Door" wording reaches users.** The screens are clean, but these messages reach users: `backend/src/usecases/admin/importLibrary.ts` line 65 ("Import it as a door requirement."); `backend/src/usecases/ai/requestJob.ts` line 16 ("Ask for a draft from the door itself."); `shared/src/lint/doors.ts` lines 175, 195, 197, 206, 234, 243, 268, 322, 324 (admin-facing lint text). ARCH section 10 and D14 say "IT domain".

4. **MINOR. axe coverage is screen-level only for some components.** No direct axe test for `frontend/src/components/doors/AppDocumentView.tsx`, `DoorWork.tsx`, `frontend/src/components/renderer/ContextAnswers.tsx`, or `frontend/src/components/admin/doors/*`.

5. **MINOR. The "no behaviour change" snapshot is a self-made baseline.** `backend/test/review/__snapshots__/noDoors.snapshot.test.ts.snap` was added in commit 5cb8512, the feature's own commit. It proves consistency with the code that generated it, not identity with 87239d0 behaviour. Also no test feeds an attachment into doorDraft (see check 6).

6. **MINOR. Sweep coverage is status-only and misses stage.** `backend/test/authz/routeSweep.ts` (`passes` expression) accepts 409 for any conditional matrix cell and does not check the response body. No HTTP test shows a reviewer being refused before reviews open. The protection is `shared/src/policy/policy.ts` lines 88-90 together with the empty `domainReviews` at creation (`create.ts` line 29), and the lint rule `door-reviewer-before-review`.

7. **MINOR. Flaky 5 s timeout.** `backend/test/submissions/submissions.dynamo.test.ts` line 57 timed out once under concurrent load against DynamoDB Local. It passed on rerun. Consider a longer timeout for that test.

## 3. Not checked, and why

- The walkthrough, manual UI runs and the HCI checks against `docs/design/HCI-RULES.md` were not done (no browser run was in scope).
- Findings 1 and 2 were established by code reading. A reproducing test was not written because QA may not create files outside this report.
- The decisions D-56 to D-59 in `docs/requirements/REQ-innovation-intake-app.md` were not cross-checked in detail.
- Not built, out of scope: D09, D11, D16, D17, D18, D19 (attachments, scoring, export, extensibility proof, walkthrough).
- `.env` and `secrets.enc.env` were not read; the secrets check is structural only, by the script's own design.
- The verify run was not repeated after the fixes; there are no fixes yet.

## Re-run (2026-12-11, after the builder's fixes)

**Verdict: FAIL.** The first run's findings 1 and 2 are closed by the code. The re-run found one new major finding (R1) in the issue response, and one minor regression (R2).

Counts:
- `npm run verify` at the root: exit 0. Lint clean. Typecheck clean. `lint:definitions`: "innovation v1: 0 error(s), 0 warning(s)". Tests: tools 2 files / 32 passed; shared 27 / 1072 passed; backend 65 files passed + 9 skipped (607 passed, 162 skipped, the DynamoDB-gated suites); frontend 50 / 557 passed; infra 1 / 1 passed. Build and sentinel scan passed.
- Backend on DynamoDB Local (port 8123, started and stopped by QA): `DYNAMODB_LOCAL_ENDPOINT=http://127.0.0.1:8123 npx vitest run` in `backend/`: 74 files passed, 769 / 769 tests passed, 0 skipped.

### Re-check of the first run's majors, by reading the code

- **F1 (waiver, notes, links, records, snapshot identity on `GET /doors`): closed.** `backend/src/usecases/doors/view.ts`: `ownerRequirementView` (lines 102-111) strips `waiver`, `recordedElsewhere`, `externalForm` and `latestSnapshot` from the staff view it is built on. The state reason is replaced with "Waived" unless `submitterSees` is `statusAndContent` (`shared/src/policy/project.ts` lines 291-292). The owner's submitter items (`projectDoors`, project.ts lines 307-345) carry the outside-form status, reference and link only under `statusAndContent`, never notes. Refusals on owner writes go through `sayAsOwner` (`backend/src/usecases/doors/gate.ts` lines 36-52), which applies the same wording to the thrown 409, including `blockedBy`.
- **F2 (staff's uncommitted answers): closed.** `view.ts` lines 136-139 give the owner the committed value only when a value is pending (`pendingPublish`). `answers.ts` lines 51-53 do the same for the 409 `currentAnswers`, so the owner sees the committed value, or none.

### Owner paths, by `submitterSees`

Requirements the owner is responsible for, and the owner's response fields:

| Response | nothing | status | statusAndContent | Staff-only content reachable by the owner? |
|---|---|---|---|---|
| `GET /doors` (`requirements`) | state "Waived" or reason, actions, version, `complete`, `satisfied`, `viewId`; no waiver, record, form or snapshot fields | same | same, plus waiver reason in `reason` | No |
| `GET /doors` (`answers`) | owner's own answers and committed staff answers only | same | same | No |
| `GET /doors` (`submitterItems`) | none (`projectDoors` skips `nothing`) | state, reason | state, reason, committed answers, form status, reference, link, document seq, time and model | No |
| Save-answers success | requirement view (owner-safe) and revision numbers | same | same | No |
| 409 `currentAnswers` | committed value or null | same | same | No |
| Outside-form and recorded-elsewhere writes | requirement view (owner-safe) | same | same | No |
| Waive / unwaive | owner refused: 403 (no staff text) | same | same | No |
| Issue, `requirement` | owner-safe | owner-safe | owner-safe | No |
| Issue, `snapshot` | **full `model` and `issuedBy`** | **full `model`** | full `model` | **Yes: R1** |
| Snapshots list / read | 403 | 403 | allowed; summary includes `issuedBy` (staff name when staff issued) | Staff identity under statusAndContent (minor, see R3) |
| AI draft decision | own suggestion and revision numbers | same | same | No |
| Refusal on waived work | "Waived" (`sayAsOwner`) | same | waiver reason (intended) | No |

Not responsible: the owner gets no requirement entries in `GET /doors` (`mine` filter, `view.ts` line 131). The projected definition (`shared/src/policy/projectDefinition.ts` line 22) includes a door requirement only when the owner is responsible or `submitterSees` is `statusAndContent`. Under `nothing` and not responsible, no requirement detail is projected. Under `statusAndContent` and not responsible, the requirement is projected with its contact fields (`forSubmitter` keeps `contact`, `ownerContact`, `helpContact`). That is intended by the design (ARCH section 10), so it is not reported as a leak.

New findings:

- **R1. MAJOR. The issue response gives the owner the document model whatever `submitterSees` says.** `backend/src/usecases/doors/issue.ts` line 40 returns `snapshot: toView(snapshot)` (line 14 adds `model`). The owner may issue when responsible, so an owner under `nothing` or `status` gets the committed document content in the 201 body. ARCH section 7 allows reading or downloading an issued document only when `submitterSees = statusAndContent` (`shared/src/policy/policy.ts` lines 215-216 enforce this for the read routes, but not for the issue response). Failing scenario: a responsible owner, `submitterSees: 'nothing'`, issues `security.doc`; the 201 body contains `snapshot.model` with the committed door answers. The test (`backend/test/contracts/doorsOwnerResponses.test.ts` lines 48-83) checks `issued.body.requirement` only, not `issued.body.snapshot`. Fix: return the summary alone, and the model only under `statusAndContent`.
- **R2. MINOR. Owner's own outside-form status and recorded-elsewhere record vanish from `GET /doors` (regression).** `view.ts` line 103 strips `externalForm` and `recordedElsewhere` from owner requirement views, even for a responsible owner under `status`, where the form status was theirs to set. The status appears in `submitterItems` only under `statusAndContent`. The owner UI loses what it showed before. Staff are unaffected.
- **R3. MINOR. Staff identity in snapshot summaries under `statusAndContent`.** `view.ts` line 18 (`issuedBy: s.issuedBy.name`) reaches the owner through the snapshots list, which is allowed under `statusAndContent`. ARCH does not forbid it explicitly. Confirm the intent.
- **R4. MINOR. Revision counters as a side channel.** `view.ts` lines 140-141 and `answers.ts` line 50 expose `answerRevs` and `version` to the owner, which increase when staff type uncommitted answers. The owner can infer that staff changed something, though not what. Note only.

### Tests

- `backend/test/contracts/doorsSubmitterView.test.ts`: real. Checks, across all three settings and responsible or not, that staff names, `issuedBy`, notes, places and reasons are absent, and that waiver and link appear only under `statusAndContent`. Also checks that staff still get waiver, notes, links, records and typed answers (line 79). It covers `GET /doors` only, not the issue response (R1).
- `backend/test/contracts/doorsOwnerResponses.test.ts`: real for save, conflict, outside form, recorded elsewhere, waived refusal (staff receive the reason, owner does not) and AI decision. Gap: the issue response's `snapshot` is not asserted (R1).
- `backend/test/contracts/doorsBeforeReview.test.ts`: real. Asserts 403 for the Security reviewer on every door write and on `doors.get` and `doors.snapshots` before review opens, and the version stays 0. Then Legal is refused while only Security is open, and both succeed once their reviews open.
- Exact-status route sweep: real. `backend/test/authz/routeSweep.ts` lines 33-86 take an `expected` table of exact statuses for conditional cells, and fail when a conditional cell has no expected status. `backend/test/authz/routeSweep.test.ts` line 16 passes `doorsExpected`.
- Axe: `frontend/src/components/doors/axeComponents.test.tsx` renders `ContextAnswers`, `DoorWork`, `AppDocumentView` and the other door components. `frontend/src/components/admin/doors/doorsAxe.test.tsx` renders `RequirementEditor` for each kind, `DoorsArea`, `LibraryImport`, `TemplateEditor` and `TableColumnsEditor`. Not directly rendered: `ContactFields`, `DocumentKindEditor`, `SettingsEditor`, `DoorOverview`, `EntityChecks` (covered at most through `DoorsArea`).

### Visible strings

- Frontend: no user-visible "door" string. The only matches are identifiers, comments and the internal kind key `'door requirement'` mapped to "IT domain requirement" (`frontend/src/components/admin/editorModel.ts` line 42).
- Backend and shared: the earlier messages (`admin/importLibrary.ts` line 65, `ai/requestJob.ts` line 16, `shared/src/lint/doors.ts` messages) now say "IT domain". Rule ids such as `door-setting-undecided` still contain "door" (internal identifiers).

### Staff regression

Staff views are unchanged in code. `staffRequirementView` (`view.ts` lines 58-95) has the same fields as the first-run `requirementView`. The staff overview returns all answers (`view.ts` line 125). `sayAsOwner` applies only to owners (`gate.ts` line 39). The staff tests (`doorsSubmitterView.test.ts` line 79 and the waived-refusal assertion in `doorsOwnerResponses.test.ts`) pass, and the noDoors snapshot passes.

### Not checked in the re-run

- Not executed: a reproduction of R1 (code reading only).
- Not checked: UI behaviour after R2, and the frontend rendering of owner views.

## Re-run 2 (2026-12-11, after the builder's R1 to R4 fixes)

**Verdict: FAIL.** R1, R2 and R4 are closed for the door responses. Two majors remain: M1, a silent overwrite of an accepted staff save (new, from the builder's behaviour change), and M2, a reference-number defect that predates the door work and makes `submissions.dynamo.test.ts` fail intermittently.

Counts:
- `npm run verify` (first run): exit 1, frontend only. `src/pages/Intake/IntakeForm.test.tsx` > "does not warn when everything is saved" failed once (`expected true to be false`, line 129 of that file). That file is unchanged since 87239d0. It passed 3 of 3 when run alone, and the full rerun passed.
- `npm run verify` (rerun): exit 0. `innovation v1: 0 error(s), 0 warning(s)`. Tests: tools 32; shared 1077; backend 615 passed + 162 skipped (9 DynamoDB-gated files); frontend 565; infra 1.
- Backend on DynamoDB Local (port 8123; started and stopped by QA): run 1 and run 2 each 75 files, 777 / 777 passed, 0 skipped.
- `submissions.dynamo.test.ts` run 10 times in isolation: 6 passed, 4 failed. Each failure is `AssertionError: expected +0 to be 1` at `expect(before).toBe(1)`, in "references are unique and sequential across concurrent submits (and resolve)".

### M2. Reference numbers can be burned by losing submits (pre-existing, major)

- `backend/src/usecases/submissions/transition.ts` line 31 checks the version against the loaded state. Line 56 takes the next number (`nextReferenceSequence`, an atomic ADD in `backend/src/adapters/dynamodb/DynamoItemTable.ts` lines 250-264). Line 90 commits with `ws.version`. Two concurrent submits of one draft both pass line 31 and both take a number. The loser fails at the commit (line 90) with CONFLICT, and its number is gone.
- The comment at line 49 promises "refused steps burn none". That is false for a commit that loses a race.
- Failing scenario, which matches the test: in "concurrent submits of one draft" (three submits), a loser takes number 0001 before the winner commits. The winner gets 0002, so `INN-2026-0001` is never stored. The later test's `before` check then reads 0 and fails. Consecutive numbering across the file is also not guaranteed.
- Verdict on the test: the timing is not the cause. The defect is in the allocation order. The test's assumption that the first number is always stored is wrong under this race.
- Same allocation order at 87239d0 (`git show 87239d0:backend/src/usecases/submissions/transition.ts` lines 30 and 55). Not introduced by the door work.
- Fix: check the version again inside the commit, and take the number only after a successful commit (or make the counter and the commit one transaction).

### M1. An owner's save overwrites a staff draft that is still uncommitted, without a conflict (new, major)

- `backend/src/usecases/doors/answers.ts` lines 62-63: the owner's revision is `ownerRevOf`, which does not move on uncommitted staff typing. Line 131 keeps `visibleRev` at the owner's revision when staff save without commit. So an owner whose baseRev is the visible revision passes `behind`.
- Lines 61-70 and 120-127 then set `answers[q]` to the owner's value and clear `pendingPublish` (`withoutPending`).
- Failing scenario: a value V is committed (visible revision 1). A BA saves S without commit (stored revision 2, `visibleRev` 1, `answers` S, `pendingPublish`). The owner saves O with baseRev 1 and gets 200. S is gone from the store, and the BA was not told; the BA learns only on their next save, which then shows O.
- What is not lost: the owner's O is kept and shown to the owner. Committed V stays in `visibleAnswers`. No owner answer is lost to a later staff save, because a staff save conflicts on the stored revision (`answers.ts` lines 62-66 for staff).
- Not covered by a test: `backend/test/contracts/doorsOwnerScope.test.ts` line 118 tests conflicts for owner saves and committed staff changes only.
- Fix: treat a pending staff draft as a conflict for the owner, the same as a committed staff change.

### R1 to R4 (closed, with one residual on R4)

- R1 closed. `backend/src/usecases/doors/issue.ts` line 43: the issue response carries `snapshot: toView(snapshot)` (model and summary) only when the caller is staff or `submitterSees` is `statusAndContent`. Otherwise it is `{seq, issuedAt}`. The snapshot list and read go through `readDoorSnapshots`, which refuses the owner below `statusAndContent` (`shared/src/policy/policy.ts` lines 215-216; `issue.ts` lines 58 and 65). Lint rule `door-produced-document-submitter` exists at `shared/src/lint/doors.ts` line 156, with fixtures at `shared/src/lint/doorFixtures.ts` lines 99-100 and tests at `shared/src/lint/doors.test.ts` lines 65-76.
- R2 closed. `backend/src/usecases/doors/view.ts` lines 112-126: the owner's own outside-form and kept-elsewhere entries are returned with the owner's name (own). Staff-written ones are returned only under `statusAndContent`, without the name. The outside form's notes never reach anyone but the writer. Non-responsible owners get none.
- R3: `issuedBy` is kept deliberately under `statusAndContent` (`view.ts` line 18; `issue.ts` line 15; `doorsOwnerScope.test.ts` lines 42-47 assert it). It is absent under `nothing` and `status`. Accepted as a design choice, not a defect.
- R4 closed for the owner view and the save responses: `backend/src/usecases/doors/ownerRevs.ts` lines 9-32; `view.ts` line 158; `answers.ts` lines 35, 62 and 68. Residual (minor): `backend/src/usecases/ai/decideDoorSuggestion.ts` line 49 (reject path) returns the stored `answerRevs` and `version` to the owner, and `backend/src/usecases/doors/gate.ts` line 22 returns the stored door `currentVersion` after the retry limit. Both move on staff typing.

### Field trace for the owner (responsible unless stated)

| Response | nothing | status | statusAndContent |
|---|---|---|---|
| `GET /doors` requirements | state (waived shows "Waived"), actions, own form and record entries | same | waiver reason in `reason`; staff form and record entries without name or notes |
| `GET /doors` answers | own answers and committed staff answers (pending hidden) | same | same |
| `submitterItems` | nothing | state, reason | adds committed answers, form status, reference, link, document seq, time, model |
| Save success, 409 `currentAnswers`, outside form, record, waive/unwaive refusals | owner-safe (`ownerRevs`, `sayAsOwner`) | same | same |
| Issue `requirement` | owner-safe | same | same |
| Issue `snapshot` | `{seq, issuedAt}` | same | full summary with model and `issuedBy` (R3) |
| Snapshots list and read | 403 | 403 | allowed, with `issuedBy` (R3) |
| AI decision, accept | owner-safe via `saveDoorAnswers` | same | same |
| AI decision, reject | stored revisions and version (R4 residual) | same | same |

Non-responsible owner: no requirement entries in `GET /doors`. `shared/src/policy/projectDefinition.ts` line 22 projects no requirement under `nothing`. Under `statusAndContent` the requirement is projected with its contact fields, as designed.

Remaining paths that give the owner more than the setting allows: none for waiver reason, staff notes, or uncommitted staff values. The one exception is the R3 identity under `statusAndContent`, which is by design. Residual side channels are R4 (above).

### Staff responses

Unchanged in code: `staffRequirementView` (`view.ts` lines 58-95); the staff overview (`view.ts` lines 121-128); the staff conflict on stored values (`answers.ts` line 62); `sayAsOwner` applies only to owners (`gate.ts` line 39). `doorsSubmitterView.test.ts` line 79 and the staff assertions in `doorsOwnerResponses.test.ts` pass.

## Re-run 3 (2026-12-11, after the builder's Re-run 2 fixes)

**Verdict: FAIL.** M2 (reference numbers) is closed. R1, R2 and R4 are closed. M1 is only partly closed: the owner's save no longer overwrites a staff draft silently, but a staff draft can still be discarded without a conflict (N3). Two new owner-visibility majors were found by tracing the owner's reads (N1, N2).

### 1. Checks

| # | Check | Result | Evidence (command and outcome) |
|---|---|---|---|
| 1 | `npm run verify` at the root | PASS, exit 0, no rerun needed | Lint clean (`--max-warnings=0`). Typecheck clean. `lint:definitions`: "innovation v1: 0 error(s), 0 warning(s)". Tests: tools 2 files / 32 passed; shared 27 / 1077 passed; backend 68 files passed + 9 skipped (625 passed, 165 skipped: the DynamoDB-gated files, as no endpoint was set); frontend 50 / 565 passed; infra 1 / 1 passed. Build and sentinel scan passed. Log: `<scratch file>` |
| 2a | Full backend suite on DynamoDB Local, run 1 | PASS | `DYNAMODB_LOCAL_ENDPOINT=http://127.0.0.1:8123 npx vitest run` in `backend/`: 77 files passed, 790 / 790 tests passed, 0 skipped. Log: `<scratch file>` |
| 2b | Full backend suite, run 2 | PASS | Same command: 77 files, 790 / 790, 0 skipped. Log: `.../scratchpad/be2.log` |
| 2c | `test/submissions/submissions.dynamo.test.ts` in isolation, 10 runs | PASS 10 / 10 | Each run: 6 / 6 passed (the file has 6 tests, including both `referenceRace` suites). Logs: `.../scratchpad/sub1.log` to `sub10.log`. The Re-run 2 failure (4 of 10) did not recur. |
| 3 | M1 (owner save over a staff draft) | See section 2, N1 to N3 | Owner save over a draft: 200, draft kept, owner responses identical (save path). Still open: N2 (owner read-back after a clear) and N3 (draft discarded on a fresh-revision save). |
| 4 | M2 (reference numbers) | PASS by code reading and by 2a to 2c | See section 2. |
| 5 | Owner field trace for every door route and `submitterSees` value | FAIL (N1, N2) | See section 3. |
| 6 | Staff responses; no-door definition | PASS | `backend/test/review/noDoors.snapshot.test.ts` "answer exactly as before and read no door state": passed (run alone and in both full runs). Staff `GET /doors` (`view.ts` lines 136-145) and staff save path (`answers.ts` line 62 uses stored revisions) unchanged in behaviour. |
| 7 | Regression in the fixed files, `git diff 5cb8512` | No regression found | Read the diffs of `answers.ts`, `gate.ts`, `view.ts`, `issue.ts`, `progress.ts` (unchanged since 5cb8512), `decideDoorSuggestion.ts`, `requestJob.ts`, `runJob.ts`, `TableSuggestionRepository.ts`, `TableSubmissionRepository.ts`, `transition.ts`. The `supersedePending` change (`requirementId` filter) is limited to door drafts. Staff-only text changes in `requestJob.ts` line 16 are wording only. |

Scratch reproduction: `<scratch file>` (run with `npx tsx` from `backend/`, outside the repo, using the test world in memory). Output is quoted in N1 to N3. No file in the repo was written.

### 2. M2 and M1 by reading

**M2, closed.** `backend/src/usecases/submissions/transition.ts` lines 53-107: the number is only proposed (`last + 1`), and the commit (`TableSubmissionRepository.ts` lines 172-196) puts the counter increment in the same `transact` as the root `versionEquals` put, with `counterEquals(seq, sequence - 1)`. So allocation and commit are one atomic write: a losing submit burns nothing (no counter move without a root move). A lost counter race returns `numberTaken` (`transition.ts` line 98) and the step is re-applied with the next number; a stale root still fails with `currentVersion` (`run`, `TableSubmissionRepository.ts` lines 284-293) and is not retried. Uniqueness and consecutiveness hold because the counter is a compare-and-set per (typeId, year) key. The loop is bounded: `MAX_NUMBER_ATTEMPTS = 25` (line 17, 103-104), then 409. Minor: `nextReferenceSequence` (`TableSubmissionRepository.ts` line 244, an ADD that burns a number on each call) is still on the port. No runtime caller remains; only `repositories.contract.ts` lines 482-485 use it.

Tests: `backend/test/submissions/referenceRace.suite.ts`, two tests, run on the in-memory table (`referenceRace.memory.test.ts`) and on DynamoDB Local (`submissions.dynamo.test.ts` line 59, under `describe.skipIf(!DYNAMO_ENDPOINT)`). Both pass on both. They do assert the claim: 6 parallel submits give exactly one 200 and five 409s, and the next request gets the number after the winner. The earlier "references are unique and sequential" test (`submissions.dynamo.test.ts` lines 45-56) now passes 10 of 10; its `before` check is deterministic because a losing submit no longer takes a number.

**M1, partly open.** Read path:
- `answers.ts` lines 61-66: the owner's conflict check uses `ownerRevOf` (visible revision) and `currentFor` (visible value while a staff draft is pending). A staff draft therefore does not block the owner's save, which is correct.
- `answers.ts` lines 156-160: the owner's save clears `pendingPublish` and keeps the staff value as `staffDraft` (`meta.staffDraft ?? {value: cur.answers[q]}`). Kept, not lost, while staff do not save again.
- `answers.ts` lines 67-76: a staff conflict returns `currentAnswers` (the owner's value) and `draftAnswers` (their draft). Verified by `doorsOwnerDraft.test.ts` lines 21-43.
- `answers.ts` lines 111-112 and 128-132: any later staff save of that question clears `staffDraft`. Only the fresh-revision case is the problem (N3).
- Owner responses: `answers.ts` `revisionsFor` (lines 33-37) and the owner save/409/AI paths use `ownerRevs`, `ownerVersionOf`, no draft fields. `draftAnswers` appears only in the staff branch (line 70). Revisions do not move on a staff draft (`visibleRev` is not bumped for staff drafts, line 151). Verified by repro: owner save over a draft returns 200 with the same body as without a draft (`doorsOwnerDraft.test.ts` line 58 and repro C1).

**Newest change (owner reads back own value when staff start a draft after an owner save), closed for that case.** `answers.ts` line 150 copies the owner's value into `visible` before the staff draft (`held = cur.answers[q]`). Test: `doorsOwnerDraft.test.ts` lines 118-129, real. Repro A4 is not the owner-saved case; it is the cleared case (N2).

### 3. Owner field trace (responsible unless stated)

| Owner response | nothing | status | statusAndContent |
|---|---|---|---|
| `GET /doors` requirements | state (waived shows "Waived"), actions, own form and record entries (`view.ts` 103-127) | same | waiver reason in `reason`; staff form and record without name or notes |
| `GET /doors` answers | own answers AND committed staff answers, pending hidden (`view.ts` 149-158). **N1 for co-responsible requirements** | same as nothing (N1) | own and committed staff answers (correct) |
| `GET /doors` submitterItems | none | state, reason | adds committed answers, form status, reference, link, document seq, time and model (`shared/src/policy/project.ts` 301-345) |
| Save success, 409 (`currentAnswers`, `currentVersion`), outside form, recorded elsewhere, AI accept and reject | owner revisions only (`ownerRevs`), `sayAsOwner` wording; **N2 can show a stale committed value** | same | same |
| Waive / unwaive | 403, generic (`policy.ts` `waiveRequirement`: `if (!staff) return []`) | 403 | 403 |
| Refusals on responsible work | "Waived" (`gate.ts` 47-54) | "Waived" | waiver reason (intended) |
| Issue `requirement` | owner-safe | owner-safe | owner-safe |
| Issue `snapshot` (`issue.ts` 43) | `{seq, issuedAt}` | `{seq, issuedAt}` | full summary with model and `issuedBy` |
| Snapshots list and read (`issue.ts` 47-66) | 403 | 403 | allowed, with `issuedBy` (see N4) |
| AI draft request (`requestDoorDraft.ts`) | guard refusals (403 or 409) in words; no content | same | same |
| AI job and suggestions read (`getJob.ts` 14, 27-31) | own doorDraft jobs only; no `inputText` | same | same |

Not responsible: writes are 403 generic (`policy.ts` `doorWork`, line 92: a wrong role is undefined, so the refusal has no reason text). `GET /doors` has no requirement entries (`view.ts` line 147). Under statusAndContent the projection still gives contact fields and content, as ARCH section 10 intends.

BA and admin owners get the staff view (`access.ts` lines 62-65). That is the base design, not a finding.

Remaining paths that give the owner more than the setting allows:
- N1 (MAJOR), `backend/src/usecases/doors/view.ts` lines 149-156 and 158.
- N2 (MAJOR), `backend/src/usecases/doors/answers.ts` lines 146-152 and 156-160 together with `view.ts` lines 152-155.

### 4. New findings

- **N1. MAJOR. The owner reads committed staff answers under `nothing` and `status`, on a requirement they share with staff.** `view.ts` line 153 to 156 takes `state.answers.answers[id]` (a committed staff value once it is not pending) for every question of the owner's requirements, whatever `submitterSees` is. The shared projection says the opposite: `shared/src/policy/project.ts` line 298 ("a value in `answers` is shown only when the owner is the sole person who answers the requirement") and the rule that `statusAndContent` adds committed values. ARCH section 7, row "Read doors overview": "per submitterSees (nothing / status / status and content of committed values)". Scenario: requirement with `responsible: ['submitter','ba']`, `submitterSees: 'nothing'`. A BA commits `door.<q>` = "Staff committed V". Owner `GET /doors` returns `requirements[0]` with `answers["door.<q>"] = "Staff committed V"`. Repro B1 printed `{"door.q.nothing.mine":"Staff committed V"}`, and the requirement is listed. The test `doorsSubmitterView.test.ts` checks staff names and notes but not `answers`. The Re-run 2 trace accepted committed staff answers under all settings; that acceptance is withdrawn. Fix: for non-sole responsible requirements, read `visibleAnswers` only under `statusAndContent`.

- **N2. MAJOR. The owner's view changes depending on whether a staff draft exists.** Scenario: staff commit V; the owner clears the answer (`answers: {q: null}`); with no staff draft the owner GET shows `{}`; once staff save a draft S without commit, the owner GET shows `{"door.q": "Staff V"}` again (repro A3 vs A4). Cause: the owner's clear (`answers.ts` lines 156-160) does not update `visibleAnswers`, so it keeps V. A staff draft then sets `pendingPublish`, and `view.ts` lines 152-155 read `visibleAnswers`. The copy at `answers.ts` line 150 is skipped because `held` is `undefined` (`cur.answers[q]` was cleared). The same stale value is what `currentFor` (`answers.ts` line 64) and `WOULD_OVERWRITE` (`decideDoorSuggestion.ts` line 72) use. Effect: the owner's cleared answer comes back, and the value is a committed staff value (N1 applies too). It breaks "nothing in any owner response differs depending on whether a draft exists". Not covered: `doorsOwnerDraft.test.ts` line 58 tests only the save-over case, not a clear. Fix: on an owner clear, also clear or update `visibleAnswers` for that question (or record `visibleRev` and value), and in the staff branch set `visible` to `held` or remove it when `held` is `undefined`.

- **N3. MAJOR. An accepted staff draft is silently discarded when the staff member saves with current revisions.** Scenario: owner saves V (rev 1); staff save S with no commit (rev 2); owner saves O (accepted, `staffDraft = S`); staff reload the page, so GET shows `answers = O` and `answerRevs = 3` (`view.ts` line 141 shows no draft); staff save T with base 3. Result: 200, no conflict, no `draftAnswers`, and S is deleted by `answers.ts` lines 128-132 (`settledDrafts`). Repro C2 (staff GET shows no draft) and C3 (200, no `draftAnswers`). The UI cannot show the draft either: `frontend/src/components/doors/AppDoorQuestions.tsx` lines 80-83 reset revisions from the GET, and nothing in the frontend reads `draftAnswers` (no match in `frontend/src`). So the 409 with the draft is shown only to a staff member who keeps the page open with stale revisions. The M1 requirement "the staff member's next save gets 409 with the owner's value and their own draft" is met only on that path. Test gap: `doorsOwnerDraft.test.ts` lines 21-43 use the stale revision (`staffRev + 1`, which is not what the staff member last saw) and never a fresh GET. Fix: keep the draft in the staff overview (`view.ts` line 141) or treat `staffDraft` as a conflict for any save whose base is not the owner's latest value, and do not clear it on a save that did not see it.

- **N4. MINOR. Staff identity under `statusAndContent`.** `view.ts` line 19 and `issue.ts` line 15 put `issuedBy` (staff name) into snapshot summaries, which the owner reads under `statusAndContent` (`view.ts` line 18 via `snapshotSummary`). Re-run 2 accepted this (R3). The rule "never a waiver reason or staff identity beyond that" does not say that `statusAndContent` allows identity. Confirm intent.

- **N5. MINOR. Owner `answersVersion` has two scopes.** The save response (`answers.ts` line 35 with `allowed`, one requirement) and the 409 `currentVersion` (`answers.ts` line 72) sum over that requirement's questions. `GET /doors` (`view.ts` line 166) sums over all of the owner's requirement questions. Not a leak, but one field means two things. Also the issue 409 (`issue.ts` line 23) returns the snapshot `seq` as `currentVersion` to any issuing owner (the owner already receives `seq` on success).

- **N6. MINOR. Test gaps.** `doorsOwnerDraft.test.ts` line 31 uses `staffRev + 1` as the stale base, which is not the revision the staff member last saw; the claim "the staff member's next save carries the revision they last saw" in the comment is not what the test does. No test covers a clear followed by a draft (N2) or a fresh-revision staff save (N3). `doorsOwnerDraft.test.ts` line 58 is real for save-over only.

- **N7. MINOR, not verified by run. Decision-view answers in the AI draft source.** `usecases/doors/committed.ts` line 38 takes `ws.visibleAnswers` for non-submitter questions, and `ai/tasks/doorDraft.ts` lines 44-50 send every non-door question that is not `aiExcluded`. Committed governance answers, which the owner cannot see until the decision is recorded (`shared/src/policy/project.ts` lines 144-158), could reach the owner's draft quotes if a door draft is asked after a governance commit and before `recordDecision`. Code reading only. Check and close.

### 5. Tests, by claim

- Owner save over a draft is kept and the staff next save is 409 with both values: `doorsOwnerDraft.test.ts` lines 21-43. Real for the stale-revision case. Does not cover N3.
- Owner responses identical with or without a draft: `doorsOwnerDraft.test.ts` lines 58-71. Real for save-over. Does not cover N2 (clear).
- AI reject and accept revisions unaffected by a draft: `doorsOwnerDraft.test.ts` lines 75-102. Real.
- Staff conflict vs owner conflict (currentVersion hidden from owner): `doorsOwnerDraft.test.ts` lines 104-115. Real.
- Owner reads back own value with a staff draft on top: `doorsOwnerDraft.test.ts` lines 118-129. Real for the owner-saved case.
- Owner `answers` only own under nothing and status: no test (N1).
- `doorsSubmitterView.test.ts`: checks names, notes and waiver reason, not `answers` (N1).
- `referenceRace.suite.ts` (two tests) on memory and DynamoDB Local: real, see section 2.

### 6. Not checked in this run

- No browser run. The frontend was not exercised beyond `npm run verify`.
- N7 was not reproduced.
- Not built, out of scope: D09, D11, D16, D17, D18, D19.
- `.env` and `secrets.enc.env` were not read. No AI endpoint was called. No git write was made. DynamoDB Local was started by QA on port 8123 (in memory) and stopped afterwards. Ports 8000, 3001 and 5173 were not touched.

## Re-run 4 (2026-12-11, after decision D-60 and the builder's shared-question change)

**Verdict: PASS.** No blocker and no major finding. N1, N2 and N3 are closed by the structure of the code (a shared question is never layered, so no owner-visible draft exists). The machinery named in the Director's decision is gone. Four minor findings and two notes are recorded below.

Scope of the rule as built, checked by reading: a question is shared when the union of `settings.responsible` over the active requirements that list it contains `submitter` and `ba` or `reviewer` (`shared/src/definitions/doors.ts` lines 20-35). Shared questions are published on every save (`backend/src/usecases/doors/answers.ts` lines 132-134). Layering remains for staff-only questions (lines 135-139). An owner never reaches a staff-only question, because any question an owner-responsible requirement lists is shared or owner-only (proof: a question with any staff responsibility is shared by the union rule).

### 1. Checks

| # | Check | Result | Evidence |
|---|---|---|---|
| 1 | `npm run verify` at the root | PASS, exit 0, no rerun needed | Log: `<scratch file>`. Lint `eslint . --max-warnings=0` clean. Typecheck clean. `lint:definitions`: "innovation v1: 0 error(s), 0 warning(s)". Tests: tools 2 files / 32 passed; shared 27 files / 1083 passed; backend 78 files: 69 passed + 9 skipped (647 passed, 165 skipped, DynamoDB-gated files without endpoint); frontend 50 files / 571 passed; infra 1 / 1 passed. Build and sentinel scan passed. |
| 2a | Backend on DynamoDB Local, run 1 | PASS | `DYNAMODB_LOCAL_ENDPOINT=http://127.0.0.1:8123 npx vitest run` in `backend/`: 78 files passed, 812 / 812 tests, 0 skipped. Log: `<scratch file>` |
| 2b | Backend on DynamoDB Local, run 2 | PASS | Same command: 78 files, 812 / 812, 0 skipped. Log: `.../qa4/be2.log`. DynamoDB Local was started by QA (in memory, PID 47562) and stopped afterwards; port 8123 is released. |
| 3 | Code reading: the three cases and N1 to N3 | PASS by reading | See section 2 below. |
| 4 | Owner field trace, by `submitterSees`, for a requirement that is shared, staff-only and submitter-only | PASS, no leak of a staff uncommitted value, staff content, waiver reason, notes or staff identity beyond the setting. Two minor paths (M-c, M-f in section 3). | See section 4. |
| 5 | Data loss | No sequence found on shared or owner-only questions. One minor edge (M-d). Staff-only layering: see section 5. | |
| 6 | Lint | Both rules exist with failing and passing fixtures (`shared/src/lint/doorFixtures.ts` lines 99-102, 105-106; `doors.test.ts` passes). Early return finding: M-b. | |
| 7 | Staff responses; no-door definition | PASS | `backend/test/review/noDoors.snapshot.test.ts` "answer exactly as before and read no door state": passed (verbose run, and in both full runs). `lint:definitions` 0 errors. |
| 8 | `git diff 5cb8512` of the files in check 3 | No regression found | Read the diffs of `answers.ts`, `gate.ts`, `view.ts`, `issue.ts`, `decideDoorSuggestion.ts`, `requestDoorDraft.ts`, `requestJob.ts`, `runJob.ts`, `shared/src/policy/project.ts`, `projectDefinition.ts`, `shared/src/definitions/doors.ts`, `shared/src/lint/doors.ts`. Staff paths keep their behaviour. The lint rules that moved (`door-contact-missing`, `door-question-scope`, `door-question-order`, `door-duplicate-label`, `ai-door-draft-domain`) are still reported in `shared/src/lint/doors.ts` lines 201, 221-223, 260, 269, 348-350. Only wording changed. `doorDraftScope.ts` is unchanged. |

### 2. Check 3 by reading, the three cases and N1 to N3

- **Shared** (`answers.ts` lines 132-134, `shared.ts` lines 20-31): committed at once, per-question revisions (`answers.ts` lines 65-75), no `staffDraft`, no owner-specific revisions. Test: `backend/test/contracts/doorsSharedRule.test.ts` lines 20-62 (real: asserts `answerMeta` is `{}` after staff and owner saves, asserts the same `answerRevs` for both, and the 409 has no `draftAnswers`).
- **Staff-only** (layering, `answers.ts` lines 135-139): the owner cannot write (`gate.ts` lines 36-49, policy 403) and reads nothing of it (`view.ts` lines 151-157 and `project.ts` lines 336-342). Test: `doorsSharedRule.test.ts` lines 110-131 (real, all three settings).
- **Submitter-only** (`answers.ts` lines 137, `ownerValueOf` in `shared.ts` line 36): plain owner save and read-back, real: `doorsSharedRule.test.ts` lines 133-143.
- **N1** (owner reads committed staff answers under `nothing` or `status`): closed. `ownerAnswerView` drops such requirements' questions (`shared.ts` lines 46-47); `ownerCannotRead` (`shared.ts` lines 27-31) also blocks the owner's write and AI draft (`gate.ts` lines 44-47). Test: `doorsSharedRule.test.ts` lines 146-166 (real: `JSON.stringify(mine)` must not contain the value; save is 409 with the "not allowed to see" words and no `currentAnswers`), plus the AI draft 409 at line 165.
- **N2** (clear, then read back): closed. An owner clear on a shared question deletes `visibleAnswers` (`answers.ts` line 126 through `publish`). Test: `doorsSharedRule.test.ts` lines 176-188 (real: owner and staff read `{}` after the clear, and the next staff save shows the new value only).
- **N3** (staff save with a fresh revision silently deletes a draft): no draft exists on a shared question, so nothing can be deleted silently. Test: `doorsSharedRule.test.ts` lines 200-217 (real: stale staff base gets 409 with the owner's value, and a fresh base replaces it knowingly; `answerMeta` is `{}`). Lines 219-228 cover staff-only writes.
- **Removed machinery**: `grep` over `backend shared frontend/src docs` for `staffDraft`, `visibleRev`, `draftAnswers`, `ownerRevs`, `settledDrafts`, `ownerRevOf` finds no source use. Only negative assertions remain (`backend/test/contracts/doorsSharedRule.test.ts` lines 42 and 45 assert `draftAnswers` is absent). `pendingPublish` is still used, but only for staff-only layering (`answers.ts` lines 108, 116, 138; `shared.ts` line 37).

### 3. Findings

- **M-a. MINOR. Committed values for an owner-only question can be dropped when an inactive staff requirement lists it.** `backend/src/usecases/doors/committed.ts` line 34 counts inactive requirements in `asking`, and line 35 then decides "owner only" from them. `sharedDoorQuestions` (`shared/src/definitions/doors.ts` line 24) ignores inactive requirements. So a question asked by an active owner requirement X and by an inactive staff requirement Y is not shared, the owner's save goes to `answers` only (`answers.ts` line 137), and `committedAnswers` reads `visibleAnswers`, which is empty. Scenario: Admin switches Y off while its view still lists the question; the owner answers it; an issued document (or the AI source) omits the owner's answer and nothing says so. No leak; data-integrity. By reading, not run.
- **M-b. MINOR. The shared-visibility check is skipped for `openIn: []`.** `shared/src/lint/doors.ts` line 136: `if (first === Infinity) return;` also fires for an empty `openIn` (`Math.min()` of nothing is `Infinity`), not only for unknown stages. Probe (scratch script, `shared/src/lint/index.ts`): a requirement with `responsible: ['submitter','ba']`, `submitterSees: 'nothing'`, `openIn: []` lints with no errors and no warnings. So it can be published. Runtime blocks the harm: `ownerCannotRead` (`shared.ts` lines 27-31) makes the owner's reads and writes refused (`gate.ts` lines 45-47; `view.ts` line 109). Unknown-stage-only requirements are blocked by `door-unknown-reference` (`doors.ts` line 105, severity error), so the builder's note is only about this empty case. Fix: move the check above the early return.
- **M-c. MINOR. The owner's document content ignores the shared-question fail-safe.** `shared/src/policy/project.ts` line 327 applies `hidden` to `answers` only, while `content.document` (line 340) carries the committed model. An owner responsible for X (`statusAndContent`) can read a shared question's committed value in X's document when another asking requirement Y is `nothing`. Lint blocks Y (`door-shared-visibility`, `doors.ts` line 176), so this needs a definition that cannot be published.
- **M-d. MINOR. A pending staff draft can be overwritten without a 409 after a definition version move.** Sequence: staff-only question Q has a staff draft S not committed (`answerRevs` = 1). The request is moved to a version in which a requirement listing Q also lists `submitter` (`backend/src/usecases/admin/upgrade.ts`). The owner's GET shows the committed V and `answerRevs` 1 (`shared.ts` lines 52-55 count the draft's bump). The owner saves O with `baseRev` 1: not `behind` (`answers.ts` line 65), so 200. `publish` (`answers.ts` lines 124-134) replaces S, and the staff member gets no 409 until their next save. Only a version move with a live draft reaches this path.
- **M-e. MINOR. Doc and code differ on the waiver reason.** ARCH section 4 (`docs/architecture/ARCH-door-requirements.md` line 378) shows a waiver reason to the submitter when `submitterSees !== 'nothing'`. The code shows it only under `statusAndContent` (`project.ts` lines 291-293; `view.ts` line 111). The code is stricter and safe. Either the ARCH text or the code should change; the Director decides.
- **M-f. MINOR. Side channel on issue refusal.** `backend/src/usecases/doors/issue.ts` line 23 returns the stored `seq` as `currentVersion` to an owner who issues. It reveals how many documents staff issued, not their content. Same class as R4 in Re-run 2.

Notes (not findings): `staffRequirementView` puts `sharedQuestionIds` (question ids only) and `version` into the owner's `GET /doors` (`view.ts` lines 77-78 and 105-130). These reveal the structure of shared questions, not values.

### 4. Owner field trace (shared, staff-only and submitter-only requirements; `submitterSees` = nothing / status / statusAndContent)

| Owner response | Shared requirement | Staff-only requirement | Submitter-only requirement |
|---|---|---|---|
| `GET /doors` `requirements` | nothing, status: state, reason ("Waived" only if waived), actions with "not allowed to see" reasons; statusAndContent: waiver reason in `reason`. No waiver, record, form or snapshot fields (`view.ts` lines 105-130) | Not listed unless the owner is responsible (`view.ts` line 157); `projectDefinition` does not show it under nothing | Listed, same as shared without the fail-safe |
| `GET /doors` `answers` | nothing, status: no question (`shared.ts` lines 46-47). statusAndContent: committed values only | nothing: never (`view.ts` line 152 takes owner-responsible questions only) | own values |
| `GET /doors` `answerRevs`, `answersVersion` | Same as `answers`: nothing under nothing and status | Never | own revisions only |
| `GET /doors` `submitterItems` | nothing: no item (`project.ts` line 305). status: state, reason. statusAndContent: committed answers (not for `hidden` questions), form status, reference, link, document seq, time and model | nothing: no item. status: state. statusAndContent: committed values only (`project.ts` line 330) | as shared, with own values |
| Save success | Refused under nothing and status (409, owner words) | 403 (`doorsSharedRule.test.ts` line 125) | owner revisions (`answers.ts` line 110/193 `revisionsFor`) |
| 409 `currentAnswers` and `currentVersion` | Unreachable under nothing and status (fail-safe first). statusAndContent: committed value, owner revision sum | Unreachable | own value |
| Outside form, recorded elsewhere | Not applicable to `questions` kind | Not applicable | Owner's own entry with name and notes; staff entries under statusAndContent without name or notes (`view.ts` lines 118-130) |
| Waive, unwaive | 403 (`policy.ts` line 210 returns nothing for non-staff) | 403 | 403 |
| Issue (`producedDocument` only) | Not applicable | Not applicable | `snapshot` is `{seq, issuedAt}` under nothing and status; full summary with model and `issuedBy` under statusAndContent (`issue.ts` line 43). `issuedBy` is a staff name under statusAndContent (accepted, see Re-run 2 R3) |
| Snapshots list and read | 403 under nothing and status | 403 | allowed under statusAndContent with `issuedBy` (`policy.ts` lines 215-216) |
| AI draft request | Refused under nothing and status with the same OWNER_CANNOT_READ words (`gate.ts` lines 44-47) | Refused as not responsible (403) | own draft; source is the owner projection, no staff text (`requestDoorDraft.ts` lines 41-43) |
| AI decision (accept, edit, reject) | Refused as above | Refused as above | `ownerAnswerView` revisions; `WOULD_OVERWRITE` uses `ownerValueOf` (`decideDoorSuggestion.ts` lines 49-54, 74) |
| Refusal reasons | Staff reason text replaced by "Waived" for owners (`gate.ts` lines 52-59) | 403 | Same as shared |

Result: no path gives the owner a staff member's uncommitted value, staff content, a waiver reason (under nothing or status), staff notes, or a staff identity beyond the setting. Minor exceptions are M-a to M-f above.

### 5. Data loss (check 5)

- Shared questions: every save is committed and every change bumps the question's revision. A stale write gets a 409 with the stored value (`answers.ts` lines 61-75). I found no sequence where a committed value is replaced by a save that did not see it, except the normal last-writer case, where the replaced person sees a 409 on their next save.
- Staff-only layered questions: the only writers are staff. A pending draft is replaced only by a save whose base revision is current, i.e. a save made after the writer loaded the draft (GET shows `answers`, the draft, with its revision). Owner writes cannot reach these questions.
- Edge: M-d (definition version move with a live draft).

### 6. Not checked in this run

- No browser run. No AI endpoint was called. `.env` and `secrets.enc.env` were not read. No git write was made.
- M-a and M-c were established by reading, not run.
- Not built, out of scope: D09, D11, D16, D17, D18, D19.
- Ports 8000, 3001 and 5173 were not touched. DynamoDB Local was started by QA on port 8123 and stopped.
