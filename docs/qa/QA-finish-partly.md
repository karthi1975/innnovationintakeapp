# QA report: finish-partly (uncommitted work since 49002c9)

Scope: reviewer queue, review and sign-off, governance; attachments (server, screens, document slot); AI tasks domainScore, committeeSummary and followUps with screens; PDF export with audit route. Design: `docs/architecture/ARCH-innovation-intake-app.md` (T22 to T27, T29, Attachments, AI, authorization matrix) and `docs/architecture/ARCH-door-requirements.md` §4.3, §6, §7, §8.

## First run (recorded afterwards)

Verdict: FAIL (1 major, 9 minor). Findings as recorded before the builder's fix:

1. MAJOR: the submitter's exported PDF always said "No files." (`backend/src/usecases/submissions/response.ts` passed `attachments: []`).
2. Confirmed score or summary not flagged when answers change afterwards.
3. Approved, unsent follow-ups could not be withdrawn (new action `withdrawFollowUp`).
4. Submitter was shown earlier answered follow-ups again.
5. Submitter's score was hard-coded "of 5" and had no confirmer.
6. Submitter received the uploader's directory id with each file.
7. Removed files left no row.
8. Reviewer-page Lean Business Case PDF never said "Sample".
9. Staff PDF omitted confirmed scores and the summary.
10. Raw `@fluentui` imports in four new files.

Builder's fix report, and notes: a cancelled upload leaves an "uploading" record until it expires; the committee-summary confirmer is not converted to a role for the submitter; confirmations made before this change have no hash and are never flagged; the "answers changed" check covers non-door answers only. Cancel during upload and a control to change a file's document kind were also added.

## Re-run

Date: 2026-12-11. Reviewer: QA agent (read-only on source; no git writes; no AI endpoint called; `.env` and `secrets.enc.env` not read; ports 8000, 3001, 5173 not touched).

Verdict: **FAIL**. Blockers: 0. Majors: 2. Minors: 6.

### a. `npm run verify` (root)

Command: `npm run verify`. Exit 0, first run, no rerun needed. Wall time about 33 s.

| Step | Result |
|---|---|
| `eslint . --max-warnings=0` | exit 0, 0 warnings |
| `typecheck` (shared, backend, frontend, infra) | exit 0 |
| `lint:definitions` (shared) | `innovation v1: 0 error(s), 0 warning(s)` |
| `test:tools` | 2 files, 32 tests passed |
| shared | 27 files, 1091 tests passed |
| backend (no DynamoDB endpoint) | 83 files passed, 9 skipped; 813 tests passed, 215 skipped |
| frontend | 77 files, 772 tests passed |
| infra | 1 file, 1 test passed |
| `build:all` (frontend `vite build`, then `scan:sentinel`) | build ok; sentinel scan clean (1 of 4 output folders present) |

### b. Backend on DynamoDB Local

I started DynamoDB Local myself (`java -jar .local/ddb-jar/DynamoDBLocal.jar -inMemory -sharedDb -port 8123`, from the scratchpad directory). Command: `cd backend && DYNAMODB_LOCAL_ENDPOINT=http://127.0.0.1:8123 npx vitest run`. Result: 92 files passed, 1028 tests passed, 0 skipped. I stopped my process afterwards (port 8123 free).

Note: `docker-compose.local.yml` maps DynamoDB Local to port 8000, which the running demo uses. I did not use it.

### c. First-run findings, one by one

| # | Status | Evidence and whether the test really asserts it |
|---|---|---|
| 1 | Closed | `response.ts:113` builds the owner view with `filesForOwner` (`response.ts:86-102`), which reads the same list as the Files screen; `project.ts:328-346` renders it. `backend/test/attachments/submitterFiles.suite.ts:27-38` asserts the owner's `view.attachments` names and status labels equal the Files list and that a kind label appears. Real assertion. Frontend `requestExport.test.ts:114-129` checks the PDF text, not "No files." when files exist. |
| 2 | Partly closed (see M2) | Score: `project.ts:262,272`; summary: `project.ts:316`; hash at `engine/workflow/state.ts:36-43`. `backend/test/ai/confirmedStale.api.test.ts:32-75` asserts `outdated` for owner and staff, for score and summary, after a non-door answer change. Real assertion for non-door answers only. |
| 3 | Closed | `backend/src/usecases/followUps/withdraw.ts`, route in `routes.manifest.ts:119`. `backend/test/ai/followUps.api.test.ts:215-240` asserts 401 (anonymous), 403 for sam, jamie, dana, lena, 200 for bea, the list is emptied, the stored status is `withdrawn`, history has `followUp.withdrawn`, a sent one gives 400 or 409. Real assertion. |
| 4 | Closed | `project.ts:243-244` splits `followUps` (this request) from `answeredEarlier` (read-only). `shared/src/policy/project.test.ts:228-232` asserts the earlier answer is present and hidden text is absent. |
| 5 | Closed | `project.ts:268-269`: `scaleMax` from the rubric and `confirmedBy: reviewerLabel(...)` ("Security reviewer"). `confirmedStale.api.test.ts:83` asserts `scaleMax: 5, confirmedBy: 'Security reviewer'`. Real assertion. |
| 6 | Closed | `usecases/attachments/dto.ts:23-25` (owner sees "You" or role); `project.ts` uses `uploadedBy.name` only. `submitterFiles.suite.ts:40-54, 69-74` asserts the owner's JSON never contains the uploader's oid and the labels are "You", "Business analyst", "Administrator", "Security reviewer". Real assertion. |
| 7 | Closed | `dto.ts:30-49` (staff: role, date, reason; owner: date only); `project.ts:331-344`. `submitterFiles.suite.ts:77-101` asserts the owner row has no reason, no name, no "Business analyst", and the download is 404. Real assertion. |
| 8 | Closed | `frontend/src/pages/DomainReview/DomainReview.tsx:166` passes `sample` from the rubric status to `DoorWork`, which feeds `AppIssuedDocumentExport` → `documentPdf.ts:11` (`SAMPLE_NOTICE`). `frontend/src/pages/DomainReview/ExportPdf.test.tsx` asserts "Sample" on the reviewer page. Real assertion. |
| 9 | Closed | `frontend/src/components/export/requestExport.ts:174-189` adds confirmed scores (with "Confirmed by") and the confirmed summary. `requestExport.test.ts:60-66` and `:192-194` assert them. Real assertion, PDF text only. |
| 10 | Partly closed (see m4) | See m4. The builder's reason holds for the components used. |

Also verified: `backend/test/review/__snapshots__` passes (see g).

### d. Withdraw route

- Use case: `backend/src/usecases/followUps/withdraw.ts:14` calls `authorize('withdrawFollowUp', ...)`. Matrix row `shared/src/policy/matrix.ts:118`: 401, 403, 403, Y, 403, 403, Y. Policy: `shared/src/policy/policy.ts:119` (staff only).
- Route: `POST /api/submissions/{id}/follow-ups/{fid}/withdraw`, `auth: ['ba','admin']`, `authorize: 'usecase'` (`routes.manifest.ts:119`).
- Sweep: `backend/test/ai/staffSweepFixtures.ts:85` supplies the fixture; `backend/test/authz/submissionFixtures.ts` merges the AI fixtures; `routeSweep.test.ts` iterates every manifest entry. `npx vitest run test/authz` passed (3 files, 10 tests).
- 401 and 403 tests: `followUps.api.test.ts:221-225`.
- Note (minor, not a finding): withdraw is not checked against the stage (`decide.ts:21` is). Policy allows it at any stage. Harmless for unsent follow-ups.

### e. Submitter exposure, field by field

Method: read `shared/src/policy/project.ts` (submitter projection, the only source of the submitter's `GET /api/submissions/{id}` view and of the submitter's PDF), `backend/src/usecases/doors/view.ts` (owner door view), `doors/issue.ts` (snapshots), `attachments/dto.ts` and `list.ts`, `ai/shared.ts` (AI reads), and `ai/staffDecision.ts` (decision history).

**Committee-summary confirmer (builder note): nothing is sent.** `backend/src/usecases/review/summary.ts:93` stores `confirmedBy` and `confirmedByOid` on the aggregate. The submitter view takes only the text: `project.ts:315` (`committeeSummary: sub.committeeSummary.text`) and the outdated flags at `project.ts:316`. The decision history line is `visibility: 'staff'` (`ai/staffDecision.ts:56`), so it is not in the submitter's history. The PDF uses only the text (`requestExport.ts:118`). The design (ARCH: "committee summary once a BA confirms it") is satisfied; the confirmer is not shown at all, which is allowed.

**Fields a submitter can read that carry a staff person's name or id:**

| Field | Where | What is sent | Rating |
|---|---|---|---|
| `owner.name` | `project.ts:306` | the submitter's own name | ok |
| `assignee.name` | `project.ts:307`; PDF "Who has it now" `requestExport.ts:78` | the assigned staff member's full name | minor (ARCH lists "assignee labels"; name not stated) |
| `infoRequest.askedBy` | `project.ts:241` | the analyst's full name | minor, pre-existing; not in the ARCH list; inconsistent with the role rule used for scores and files |
| `domainReviews[].reviewer` | `project.ts:252`; PDF `requestExport.ts:104` | the reviewer's full name (`signoff.ts:103` `signedOffBy: actor.name`) | minor, pre-existing; ARCH says "reviewer" only |
| `history[].actor` | `project.ts:286`; PDF `requestExport.ts:127` | staff full names on `visibility: 'all'` events | ok per ARCH ("with actor names") |
| `attachments[].uploadedBy` | `project.ts:340`, `dto.ts:25` | "You" or a role; never a name or id | ok (closed, finding 6) |
| `scores[].confirmedBy` | `project.ts:269` | role label | ok (closed, finding 5) |
| `GET …/doors/requirements/{rid}/snapshots` (owner under `statusAndContent`) | `doors/view.ts:18` via `doors/issue.ts:58`; policy `policy.ts:216-217` | `issuedBy`: the issuing staff member's full name | minor, pre-existing; a name, not a role |

**Fields that carry staff free text to the submitter:**

- **M1** (major): a waiver reason is shown at `status`. See M1 below. The reason also appears in the submitter PDF history (`requestExport.ts:127`).
- Recorded-elsewhere reason and location: `doors/view.ts:128-130` returns `location` and `reason` (staff's words) to the owner under `statusAndContent`, without the name. The comment above `ownerRequirementView` says the owner never sees "a record kept elsewhere". Code and comment disagree. Minor.
- External form `notes`: withheld from the owner except their own (`view.ts` `formView`). ok.
- Disqualification reason, transition reasons with `reasonVisibleToSubmitter`, and sign-off comments: design-listed, ok.
- Withdrawal reason of a sign-off (`withdrawalReason`): design-listed, ok.

**Drafts:** no draft reaches the submitter. `ai/shared.ts:15` and `usecases/ai/getJob.ts:19-36` show a submitter only `prefill` suggestions and their own `doorDraft`; `ai/listSuggestions` returns no score, summary or follow-up drafts. Follow-up proposals reach the submitter only once sent (`project.ts:243`). Unconfirmed scores and summaries are never in the projection (`project.ts:258-261`, `315`).

**Removal reasons and staff notes:** removal reasons are staff-only (`dto.ts:48`, `project.ts:331-344`). Attachment history is `visibility: 'staff'` (`attachments/history.ts:21`). Staff notes (external-form notes, staff-only history) are excluded.

**Audit route:** `POST /api/audit/exports` writes a `visibility: 'staff'` event (`usecases/audit/recordExport.ts:18`); the submitter's export is not recorded in their own history.

### f. Builder's other notes

1. **Cancelled upload leaves an "uploading" record until it expires: minor.** The record counts toward `maxFiles` and the total size for `ATTACHMENT_UPLOAD_SECONDS` (900 s), per `backend/src/usecases/attachments/start.ts:32` and `shared/src/api/attachments.ts:41`. The uploader sees it in their own list (`list.ts:15`); staff and the submitter do not (the projection filters `uploading`, `project.ts:329`). Ten or more cancels inside 15 minutes can block uploads on a request. No test. Accept as a documented limit, or remove the record on cancel.
2. **Committee-summary confirmer not converted to a role for the submitter: accepted.** The submitter gets nothing (see e). No exposure.
3. **Confirmations before this change have no hash and are never flagged: minor.** `shared/src/engine/workflow/state.ts:41-43` returns false when `hash` is undefined. Real only for dev data written before this change; no migration. Accept with a note in the runbook.
4. **"Answers changed" covers non-door answers only: major (see M2).**

### Major findings

**M1. Waiver reason reaches the submitter at `status` (not only `statusAndContent`).**
- `backend/src/usecases/doors/progress.ts:81-86` writes the `door.waived` / `door.unwaived` event with `visibility: shown ? 'all' : 'staff'`, where `shown` is true for `status` as well as `statusAndContent` (line 83), and `reason` is set on the event.
- `shared/src/policy/project.ts:281-292` copies `e.reason` into the submitter's history whenever `reasonVisibleToSubmitter` is true. The PDF history line also prints it (`frontend/src/components/export/requestExport.ts:127`).
- The same module says the opposite: `project.ts:365-370` ("A waiver's reason ... is shown only with `statusAndContent`; below that the owner reads that the requirement is waived and nothing more"), and `project.ts:369-370` enforces it for the requirement state.
- The contract test locks in the leak: `backend/test/contracts/doors.suite.ts:363-364` expects `visibility: 'all'` and the reason for `security.q` (`submitterSees: 'status'`).
- Reproduce: a requirement with `submitterSees: 'status'`; a BA waives it with reason "Staff decision"; the submitter calls `GET /api/submissions/{id}`; `history[]` contains `reason: "Staff decision"`.
- Severity: major, because it is staff free text the design says the owner must not see at `status`.

**M2. Confirmed score or summary is not flagged when door answers or attached documents change.**
- The hash that drives `outdated` is `currentAnswersHash` = `answersHash(effectiveOf(...), signOffQuestionIds(def))` (`shared/src/engine/workflow/state.ts:24-28, 36-38`). `signOffQuestionIds` drops every `scope === 'door'` question (`state.ts:28`), and attachments are not in the hash at all.
- The score and summary are written with that hash: `backend/src/usecases/review/score.ts:170`, `backend/src/usecases/review/summary.ts:93`.
- The score draft also reads attached documents (`backend/src/usecases/ai/staffTask.ts:117`, `ai/tasks/domainScore.ts:34-35`, D-59), so a confirmed score can rest on a file that was later removed or re-tagged.
- Reproduce: confirm a score; then change a door-scope answer (`PATCH …/doors/answers`) or remove the file the score drew on; the submitter's `scores[].outdated` stays absent (`project.ts:262, 272`).
- The builder disclosed this gap. Finding 2 asked that a changed answer flag the score or summary; door answers are answers, and the door ARCH (§4.3, ADR-D12) already treats door answers as part of staleness. Severity: major. If the Director reads the original finding as limited to non-door answers, this drops to minor.

### Minor findings

- **m1.** Staff names to the submitter where the ARCH says labels or nothing: `project.ts:241` (`askedBy`), `project.ts:252` (`reviewer`), `project.ts:307` (`assignee`). Pre-existing. Inconsistent with the role rule applied to scores and files in this same change set.
- **m2.** Owner's snapshot list returns the issuing staff member's name: `backend/src/usecases/doors/view.ts:18`, `doors/issue.ts:58`, `shared/src/policy/policy.ts:216-217`. Pre-existing.
- **m3.** Recorded-elsewhere reason and location shown to the owner under `statusAndContent`, against the comment at `backend/src/usecases/doors/view.ts` (above `ownerRequirementView`, around lines 96-101). Code and comment disagree.
- **m4.** Raw `@fluentui` imports: 24 new files, not four. Component imports with no App wrapper in `frontend/src/components/common/index.ts`: Dialog family, Spinner, Text, Field, Textarea, Input, Checkbox, ProgressBar. No new file imports a component that has a wrapper (Button, Badge, Card, MessageBar, Tabs, RadioGroup, Disclosure, Link, Pagination). `makeStyles` and `tokens` are the sanctioned Griffel route. No lint rule enforces this. Builder's claim holds for the components used.
- **m5.** Uploading records (builder note 1, see f).
- **m6.** Pre-change confirmations unhashed (builder note 3, see f).

### g. Regression

- `backend/test/review/noDoors.snapshot.test.ts`: passes (1 file, 1 test).
- `npm run lint:definitions`: 0 errors, 0 warnings.
- `npm run build`: the root has no `build` script (`npm error Missing script: "build"`). The equivalent `npm run build:all` passed inside verify (frontend `vite build` ok; sentinel scan clean). Minor, process only.
- Screen text containing "door": none found in visible text. Hits are identifiers (`door.*` ids, `scope: 'door'`, component names), internal values (`'door' | 'view'`), and the history label fallback (`frontend/src/components/doors/doorWords.ts:40`). Server error text that contains "door" (`usecases/submissions/response.ts:30`, `usecases/review/queue.ts:79`, `usecases/ai/runJob.ts:90`) is a plain `Error`, which the HTTP layer turns into the generic "Something went wrong" (`backend/src/http/compose.ts:119`, `responses.ts:32`), so it never reaches a screen.

## Summary

- Blockers: 0. Majors: 2 (M1 waiver reason at `status`; M2 stale score/summary not flagged for door answers and documents). Minors: 6.
- Verdict: FAIL (because of the two majors). Findings 1, 3, 4, 5, 6, 7, 8, 9 are closed with real assertions. Findings 2 and 10 are partly closed.
- Not in scope and not checked: attention list, dashboard, command palette, Excel export, cloud code.

## Re-run 2

Date: 2026-12-11. Scope: builder's fixes for M1 and M2, and the staff-name question. Same rules as before: read-only on source, no git writes, no AI endpoint, ports 8000, 3001, 5173 untouched. My DynamoDB Local on port 8123 was started and stopped by me.

Verdict: **PASS** (no blockers; no majors). New minor findings: 1 (see N1). Earlier minors m1 to m6 stand unless stated.

### a. `npm run verify`

Command: `npm run verify`. Exit 0, first run.

| Step | Result |
|---|---|
| eslint `--max-warnings=0` | exit 0, 0 warnings |
| typecheck (4 workspaces) | exit 0 |
| `lint:definitions` | `innovation v1: 0 error(s), 0 warning(s)` |
| tools | 2 files, 32 passed |
| shared | 27 files, 1091 passed |
| backend without DynamoDB endpoint | 84 files passed, 9 skipped; 820 passed, 219 skipped |
| frontend | 77 files, 773 passed |
| infra | 1 file, 1 passed |
| build:all (vite build, sentinel) | ok; sentinel clean |

### b. Backend on DynamoDB Local

Started `DynamoDBLocal.jar -inMemory -sharedDb -port 8123`; ran `cd backend && DYNAMODB_LOCAL_ENDPOINT=http://127.0.0.1:8123 npx vitest run`. Result: 93 files passed, 1039 tests passed, 0 skipped (the new `confirmedInputs.api.test.ts` is included). Stopped my process; port 8123 free.

### c. noDoors snapshot against 49002c9

`git diff 49002c9 -- backend/test/review/__snapshots__/noDoors.snapshot.test.ts.snap` has one hunk: a single added line `"version": 0,` at about line 1511 (inside the `answer exactly as before` snapshot). Nothing else changed. `noDoors.snapshot.test.ts` passes.

### M1 (waiver reason at `status`): closed

- `backend/src/usecases/doors/progress.ts:79-87`: at `status`, the event is `visibility: 'all'`, `reasonVisibleToSubmitter: false`, `identityVisibleToSubmitter: false`; at `statusAndContent` the reason is visible too; at `nothing` it is `visibility: 'staff'`.
- `shared/src/policy/project.ts:283-301`: `actor` becomes "Staff" when `identityVisibleToSubmitter === false`; `reason` is added only when `visible` (the reasonVisibleToSubmitter flag). Verified by reading: the waiver reason is not in the owner's history at `status`.
- Other door events, all `visibility: 'staff'` by default (`doors/gate.ts:76`): `door.formUpdated` (progress.ts:59), `door.recordedElsewhere` (progress.ts:114), `door.documentIssued` (issue.ts:38), `door.answersSaved` and `door.carriedConfirmed` (answers.ts:181). None reaches the owner's history.
- The owner's requirement view at `status` shows "Waived" in place of the reason (`project.ts` `submitterStateReason`, and `doors/view.ts` `ownerRequirementView`).
- Tests: `backend/test/contracts/doors.suite.ts:352-406` now asserts `reasonVisibleToSubmitter: false`, `identityVisibleToSubmitter: false` (line 365), and four HTTP-level checks through `submissions.get` and `submissions.history`: `nothing` (no event, no secret), `status` (no reason, actor "Staff", no "Bea Lin"), plus a waive-and-restore check (line 388-403). These really scan the owner's JSON.
- Still open, minor (m3): `doors/view.ts:128-129` returns the recorded-elsewhere `location` and `reason` (staff words) to the owner at `statusAndContent`. The code and the comment above `ownerRequirementView` still disagree.

### M2 (confirmed score or summary flagged when inputs change): closed

- `shared/src/engine/workflow/state.ts:55-66`: `confirmationHash` = the existing answers hash, widened only when there are committed IT-domain answers or files. `confirmedBeforeChange` takes the inputs.
- Inputs: `backend/src/usecases/review/confirmInputs.ts:19-41`. A score reads its domain's committed door answers and the files of its task's document kinds (kind, id, status; removed and uploading excluded). A summary reads every domain's committed answers.
- Stored at confirm time: `review/score.ts:172` and `review/summary.ts:95` use `confirmationHash` with the same inputs. Judged on read: `score.ts:78`, `summary.ts:43`, `confirmInputs.ts:44-54`, and for the owner through `submissions/response.ts:115` into `project.ts:267` and `:323`.
- Sign-off hash unchanged: `signOffHash` still calls `currentAnswersHash` (`signoff.ts:22-23`); `state.ts` `currentAnswersHash` body unchanged.
- Staff PDF: `frontend/src/components/export/requestExport.ts:180-189` uses the server's `confirmedOutdated` (passed from `AppRequestExport.tsx:68`), not a local recomputation, so no false flag.
- Test: `backend/test/ai/confirmedInputs.api.test.ts`: score flagged for staff and owner on its own domain's committed answer change, not on another domain's (lines 66-86); flagged for a document of a kind it reads being added, replaced or losing its status, not for another kind, a file name, or a removed file (87-112); summary flagged on any domain's committed answer, not by documents (114-131). Real assertions.

### N1 (new, minor): a file that finishes scanning flags a score

`review/confirmInputs.ts:34` counts a file's `status` in the hash, so a file going `scanning` → `clean` changes the hash and flags a score confirmed while the scan was running. This is a false positive, not a leak. Fix if wanted: hash only the kind and id, or a readable/unreadable flag.

### Staff names reaching the submitter

ARCH (`docs/architecture/ARCH-innovation-intake-app.md` submitter projection table, around lines 960-984):
- "History events with `visibility = all`, with actor names": allows `history[].actor` (project.ts:286, now "Staff" where hidden). The builder's reading holds for history.
- "Routed domains: sign-off status, reviewer, date, comment, withdrawal reason": allows `reviewer`, and the builder's reading holds. Note the code sends the reviewer's full name (`signoff.ts:103` `signedOffBy: actor.name`, projected at `project.ts:257`), while confirmations use a role label. Reviewer name left as is; I accept it as ARCH-allowed, but it is inconsistent with the role rule.
- "owner and assignee labels": `assignee.name` (project.ts:307) is allowed as a label.
- `askedBy` (project.ts:246): not in the ARCH table. Disagree with the builder's reading. Minor, pre-existing.
- Snapshot `issuedBy` (doors/view.ts:18, via doors/issue.ts:58; read under `statusAndContent` per policy.ts:216-217): the ARCH allows the owner to read snapshots but does not name a person. Disagree. Minor, pre-existing.

### Not affected by these fixes

Earlier minors m1 (names), m2 (issuedBy), m3 (recorded-elsewhere reason at `statusAndContent`), m4 (raw Fluent imports, unchanged), m5 (uploading record), m6 (pre-change unhashed confirmations) stand as recorded above. Root `npm run build` still does not exist; `build:all` passes.

### Summary

Blockers 0. Majors 0. Minors: m1 to m6 and N1. Verdict: PASS.
