# ARCH-local-mock: every feature on a local run, with mock data

> Amendment to `ARCH-innovation-intake-app.md` (the "base ARCH") and `ARCH-door-requirements.md` (the "door ARCH"). Nothing here replaces them except where an ADR below says so.
> Trigger: Director decision D-62. Also D-5, D-18, D-23, D-42, D-43, D-58 to D-61; open question O-33.
> Status: DRAFT for the Director. Author: architect. Date: 2026-12-11.
> Code read: `package.json`, `scripts/local*.sh`, `backend/src/local/**`, `shared/src/ports/**`, `backend/src/adapters/**`, `backend/src/usecases/attachments/**`, `backend/src/ai/**`, `frontend/src/platform/**`, `frontend/src/router/routes.tsx`, `shared/src/definitions/{doors.ts,library/**,seed/**}`, `tools/sentinel-scan.mjs`.

## 0. Goal and rules

- The product today is a mock application with mock data, used for feedback (D-62). Every feature works on `npm run local`. From `npm run local:reset`, a tester reaches any workflow path in a few minutes.
- No AWS code is added. Every stand-in sits behind an existing or a new port, so both answers to O-33 (one server, or the serverless design) stay possible.
- Sample values are labelled SAMPLE on screen. They are not decisions. O-19 to O-32 stay open. The shipped seed and library stay "not decided" and contain no contacts (D-58).
- AI stays the real University endpoint (D-18, D-23). Local switches can make AI fail or wait. They never produce AI content.

## 1. Inventory of outside dependencies and long-running capabilities

| Capability | Cloud design | Local run today (verified in code) | Gap for a tester | Proposed local stand-in | Port | Porting later needs |
|---|---|---|---|---|---|---|
| Sign-in and roles | Azure AD token, group ids (base ADR-7, O-2) | `MockAuthenticator` maps the `X-Local-Persona` header to 15 personas: `backend/src/local/auth.ts`, `backend/src/local/personas.ts`; the picker list is static in `frontend/src/platform/mock/personas.ts` | No persona without requests, so first-use empty states cannot be seen | Keep; add one persona with no requests (L07) | `Authenticator`; `PlatformContract` (`frontend/src/platform/types.ts`) | T32 (parked). Personas never ship (sentinel) |
| People directory | Browser calls Microsoft Graph (base ADR-9) | `MockDirectoryClient`, 11 made-up people, a "down" switch: `frontend/src/platform/mock/directory.ts`; the switch is only on `frontend/src/pages/Gallery/Gallery.tsx` | The "directory down" path is hidden on the design gallery | Same client; switch also on the Local test controls page (L04) | `DirectoryClient` | T32 (parked) |
| Database | DynamoDB single table (base ADR-3) | Production driver against DynamoDB Local in Docker: `backend/src/local/deps.ts`, `docker-compose.local.yml`; `reset` drops and recreates: `backend/src/local/cli.ts` | None | Keep | `ItemTable` and repositories | Table from `schema.ts` in CDK (T33), or the same driver against any DynamoDB endpoint on one server |
| File storage | S3 presigned upload and download (base ADR-13) | `DiskBlobStore` in `.local/blobs` with signed 5-minute URLs on `/local-blobs/*`: `backend/src/local/blob/DiskBlobStore.ts`, `backend/src/local/blob/blobRoutes.ts` (T25, in progress) | None once T25 and T26 land | Keep | `BlobStore` | `S3BlobStore` (T31), or a production disk store on one server |
| Virus scanning | GuardDuty for S3, EventBridge, `scanResult` Lambda | None. `LOCAL_ATTACHMENT_CONFIG.scanning = 'none'` (`shared/src/api/attachments.ts`) makes `completeAttachment` set `notScanned` (`backend/src/usecases/attachments/complete.ts`). `applyScanResult` exists and nothing calls it (`backend/src/usecases/attachments/scanResult.ts`) | "Checking", "clean" and "blocked" are never seen; downloads use a local-only exception | Local sample virus check (§2.2, L02) | New `MalwareScanner` port; result through the existing `applyScanResult` | A GuardDuty adapter whose `requestScan` does nothing, plus `scanResult.lambda.ts` (T31); or ClamAV on one server (ADR-13 option C) |
| AI calls | `OpenAiHipaaClient`, key in Secrets Manager (O-4) | Same client, real endpoint, key from `.env`; no key ⇒ job fails `not_configured`: `backend/src/local/deps.ts`, `backend/src/adapters/openai/OpenAiHipaaClient.ts`, `backend/src/adapters/secrets/envFile.ts` | Only "no key" can be caused (rename `.env`, restart). Timeout, unavailable, rate limit and unusable output cannot | AI failure switch around the real client (§2.1, L03) | `LlmClient` | Nothing: the switch is never wired in the cloud |
| Background jobs | SQS, worker, dead-letter queue (base ADR-6) | `InlineJobQueue`, in-process, delivered once: `backend/src/local/inlineJobQueue.ts` | None beyond the AI failures above | Keep | `JobQueue` | `SqsJobQueue` (T31), or an in-process queue on one server |
| Export files and the LBC PDF | Rendered in the browser with `pdfmake`/`exceljs` after an audit call (base ADR-14, door ADR-D6) | Same design. Libraries are in `frontend/package.json`; no export code and no `backend/src/functions/audit` yet (T27, T29 not built). Snapshot view: `frontend/src/components/doors/AppProducedDocument.tsx` | Not reachable until T27/T29 and the LBC PDF are built | None needed: identical locally | none (browser) | Nothing |
| Outside systems (ServiceNow IRQ) | Tracked only: status, reference, https link, copy panel (door ADR-D8) | Same. Library item `security.irq` is inactive with `formUrl` and contacts `null`: `shared/src/definitions/library/irq.ts`; tracker: `frontend/src/components/doors/AppExternalFormTracker.tsx` | The tracker never appears without admin set-up | Sample set-up turns it on with a sample link and made-up contacts (§2.3, L05) | Definition data | Nothing: an Admin sets the real link |
| Time-based behaviour (ageing, expiry, retention) | Dashboard ageing; AI lock 10 min; upload expiry 15 min (TTL, S3 lifecycle); no retention rule designed | Expiry is decided from stored times, not by TTL deletion: `backend/src/usecases/attachments/files.ts`, `backend/src/adapters/table/repositories/TableAiJobRepository.ts`. The seed clock steps 1 s from 21 days ago: `backend/src/local/seed/steppedClock.ts` | All sample data has the same age, so ageing is flat. Expiry is reachable only by waiting | Forward clock jumps in the sample data (L07). No clock-shift switch | `Clock` | TTL attribute in CDK (T33). Retention is undecided in both modes |
| Configuration and secrets | `environments.ts`, Secrets Manager, capabilities from stage config | `capabilities` fixed to `true` in `backend/src/local/deps.ts`; key decrypted to `.env` by `scripts/local-secrets.sh` | A tester cannot see the deployed behaviours "scoring off" (D-5) and "uploads off" (D-43) | Capability switches (L03); key presence shown as yes or no | `Capabilities` in `deps`; `SecretProvider` | Values from stage config (T33) |
| Logging and audit | JSON metadata logs; history events in the table | `ConsoleJsonLogger` to the terminal (`backend/src/http/system.ts`, wired in `backend/src/local/deps.ts`); history through the same repositories | Export audit not built (T27) | Keep | `MetadataLogger` | Log shipping only |
| Local-only entry points | none | `GET /api/local/personas` outside the manifest: `backend/src/local/server.ts`. The smoke check calls only `/api/me`, `/api/types` and personas: `backend/src/local/cli.ts` | No HTTP walk of the main path | Controls and paths routes (L01, L07); full smoke (L08) | outside `routes.manifest.ts` | Never ported |

## 2. Design of the new stand-ins and the sample data

### 2.1 Local test controls (one place)

- **Server.** `backend/src/local/controls/` holds one in-memory `LocalControls` object. Every switch is off when the server starts. `GET` and `PUT /api/local/controls` are served by `backend/src/local/server.ts` beside `/api/local/personas`. They are not in `routes.manifest.ts`. A persona header is required (401 otherwise).
- **Screen.** `/local/controls`, a page in `frontend/src/platform/mock/controls/`. The MOCK MODE banner gets a "Test controls" link that reads "Test controls (2 on)" when switches are on. The page also lists the sample paths (§2.4).
- **Switches.**

| Switch | Values | Effect | Path it opens |
|---|---|---|---|
| AI | Normal · Slow (waits 20 s, then the real call) · Times out (waits 95 s, then `timeout`) · Unavailable · Rate limited · Unusable output · Not configured | Applies to jobs started after the change. Failure values throw `LlmError` with that code before any network call | D-23 failure and Retry on every AI feature; the 90 s polling stop |
| Virus check | Normal (3 s) · Slow (60 s) · Not answering · Block the next upload | §2.2 | Checking, clean, blocked; download refused while checking |
| Uploads | Available · Off, as in a deployed stage without scanning | `capabilities.attachmentsAvailable = false` | D-43 messages; D16 "Record where it is kept" and "Ask the analyst to waive" |
| Scoring | Allowed (sample rubric) · Off, as in a deployed stage | `capabilities.scoringAvailable = false` ⇒ 409 `RUBRIC_NOT_APPROVED` | D-5 deployed behaviour |
| Directory | Up · Down | Browser only; the existing `useDirectorySimulation` | D-33 typed sponsor |

- **Read-only status lines:** "AI key found in `.env`: yes / no" (never the value); the sample set-up version; the number of sample paths. A "Turn all off" button. A server restart also turns all off.
- **How use-cases see a switch.** In the local wiring only, `deps.capabilities` becomes an object whose fields read the switches at call time, and `deps.llm` is the failure switch wrapped around the real client. Use-cases do not change.
- **Save conflicts get no switch.** A real one is easy: the persona is kept in `sessionStorage` (`frontend/src/platform/mock/personaStore.ts`), so two tabs can act as two people on the same question. The test guide says how.
- **Why it cannot reach a deployed stage.**
  1. All new files are under `backend/src/local/**` or `frontend/src/platform/mock/**` and export the sentinel (lint rule `tools/eslint-rules/require-local-only-sentinel.js`).
  2. Existing lint forbids importing them from `*.lambda.ts`, `runtime/cloud/**` and non-mock frontend code.
  3. The page reaches the router only through a new `@platform` export, `PlatformTestControls`. `platform/azure` exports `null`, and `routes.tsx` adds the route only when it is not null. `vite build` refuses every mode except production (`frontend/vite.config.ts`).
  4. New tests: no manifest path starts with `/api/local/`; `platform/azure` exports `PlatformTestControls === null`; `/local/controls` is Not found with the azure platform.
  5. `npm run build:all` ends with `scan:sentinel` over `frontend/dist` and the backend bundles (`tools/sentinel-scan.mjs`).
  6. Later, with T33: CDK synth refuses `LOCAL_*` settings (base ADR-5 layer 5, not built yet).

### 2.2 Local sample virus check

- **Port.** Add `MalwareScanner { requestScan(ref: {submissionId, attachmentId, blobKey}): Promise<void> }` to `shared/src/ports/attachments.ts`. Contract: later, exactly one `applyScanResult` call with `clean` or `infected`; or none while the scanner is down, and the file stays "Checking".
- **Use-case.** With `attachmentConfig.scanning === 'external'`, `completeAttachment` sets `scanning` and calls `deps.scanner.requestScan`. The local run moves to `'external'`. `'none'` stays only for unit tests.
- **Stand-in.** `SampleVirusCheck` in `backend/src/local/scan/`. After the delay it reads the bytes from `DiskBlobStore`. It reports `infected` when the bytes contain the standard antivirus test string (EICAR), or when "Block the next upload" is on (the switch then turns itself off). Otherwise `clean`. It calls `applyScanResult`, the same function the cloud Lambda will call, which deletes infected bytes.
- **Labels** (server `statusLabel`, shown as text by T26): scanning "Checking for viruses (sample check, local only)"; clean "No virus found by the sample check (local only, not a real scanner)"; infected "Blocked by the sample virus check. The file was deleted."
- **Downloads** need `clean`, as in the cloud. The local `notScanned` exception stays in code for tests and is no longer produced locally.
- **The test string never exists as a file in the repo.** Tests build it in memory from two halves. Security software on a University Mac may quarantine or report such a file, so the test guide uses "Block the next upload".
- **T26 amendment.** While any file is `scanning`, the list refetches every 2 s and stops after 2 minutes with "Still checking. Refresh later."
- **D-43.** The sample check never counts as malware scanning: it lives in `local/**` and cannot be wired into a deployed stage.

### 2.3 Sample set-up of IT-domain requirements

- **Where.** `backend/src/local/seed/sampleDoors.ts`. Not in `shared/src/definitions/{seed,library}`, which stay undecided and contact-free; the email-shape test over those folders still passes.
- **How.** As Ada, through the real admin use-cases: open the Innovation draft; import `door-shared`, `edw-intake`, `lbc-fields`, `lbc-document`, `required-documents`, `security.irq` and `door-profiles`; set the sample settings below; add made-up contacts (`…@example.org`); activate; publish with the note "LOCAL SAMPLE SET-UP — not a decision. O-19 to O-32 are still open."
- **Order in the seed.** Bootstrap version 1; today's scenarios (their requests stay on version 1 and show behaviour with no door requirements); the sample set-up (version 2); the new path scenarios (on version 2); the sample admin draft (`backend/src/local/seed/sampleDraft.ts`, now opened from version 2). `runSeed` runs the last three only with a new option `sampleSetup: true`, which the CLI passes. Existing seed tests and the door snapshot test (D08) are unchanged.
- **Marker.** Optional `sampleSetup?: true` on door requirements and door profiles (`shared/src/definitions/doors.ts`), carried by the doors overview DTO. Every screen that shows a marked item shows "SAMPLE SET-UP — not a decision" with its O-numbers. Lint warning `door-sample-setup` on each marked item. Porting turns it into an error in deployed stages, so a carried-over sample can never be published.
- **Sample settings.** Chosen so that each behaviour appears once. They are not proposals.

| Requirement | responsible | openIn | blocks | appliesWhen | submitterSees | Other sample values |
|---|---|---|---|---|---|---|
| `data.edwIntake` (questions) | reviewer | domainReview | own sign-off | always | status | — |
| `security.irq` (outside form) | reviewer | domainReview, governance, decided | own sign-off | always | nothing | link `https://example.org/sample-irq-form`; made-up owner and help contacts |
| `security.hecvat`, `compliance.hecvat`, `applications.hecvat` | ba, reviewer | domainReview, governance | transition `toGovernance` | `fact.hasAgreement` is Yes (a sample reading of "vendor", O-23) | status | `allowRecordedElsewhere: true`; result view kept; `domainScore.documentKindIds: ['hecvat']` |
| `applications.lbcFields` (questions) | submitter, ba | assessment, domainReview | nothing | always | statusAndContent (D-60 lint) | — |
| `applications.lbcDocument` (produced) | ba | domainReview, governance | transition `recordDecision` | always | statusAndContent | — |
| `legal.contract`, `architecture.quote` | imported, left inactive, every setting `null` | | | | | kept for the Admin path |

- **The Admin path stays testable.** (1) "Not decided" badges and a disabled Activate on `legal.contract`; choose settings, activate, publish; move one request to the new version with a reason (D-28, `backend/src/usecases/admin/upgrade.ts`). (2) Library import: import `edw-intake` as the EDW request type's questions (door task D13 shows this), in local data only. (3) The sample draft's help text and show/hide rule, as today.
- **"May be needed"** appears only when a condition reads an unanswered question. The sample uses a routing fact, so testers see "applies" and "not needed"; "may be needed" stays covered by the door engine tests (D05).

### 2.4 Sample requests for every path, and "jump to a path"

- **Scenarios.** A new file, `backend/src/local/seed/scenarios/paths.ts`, adds the requests marked "new" in §3. Same rules as today: real use-cases driven as personas, made-up content, safe to run twice (title check).
- **Dates.** `SteppedClock.jump(days)` moves forward only. Sample requests spread over the 60 days before now, oldest first, so ageing views show a spread.
- **Files.** Sample attachments go through the real `completeAttachment` and the sample check with no delay, so they end `clean`. One file ends `infected` (bytes deleted). A HECVAT-shaped workbook with made-up vendor answers is generated at seed time with `exceljs` and tagged `hecvat`, so scoring (D11) has a document to read. No file is committed.
- **Path catalog.** `backend/src/local/seed/paths/catalog.ts` lists each path: id (P01…), plain name, persona, sample request title, screen. `GET /api/local/paths` resolves titles to ids. The controls page lists them with "Open as <person>", which switches person and opens the screen. The PM's use-case test guide uses the same ids.
- **No AI output is seeded** (D-23; see Q2). Paths that need an AI result say "run AI first".

### 2.5 What `npm run local:reset` restores

It drops the table and `.local/blobs`, bootstraps version 1, runs today's scenarios, publishes the sample set-up, runs the path scenarios and opens the sample admin draft. It does not touch `.env`. Switches live in the running server's memory: the command prints "If the app is running, press Turn all off or restart it."

## 3. Coverage matrix

Seed files are under `backend/src/local/seed/scenarios/`. "New" rows are added by L07; titles are proposals.

| Stage or branch | Sample request (file) | Persona |
|---|---|---|
| Start blank in Form mode; start in AI mode | none | Sam Ortiz; Noor Haddad (new, no requests) |
| Empty "My requests" and empty attention list | none | Noor Haddad (new) |
| Resume a draft stopped at question 4 | Sam's draft "Voice notes for nursing shift handoff" (`submitter.ts`) | Sam |
| Draft with the D-54 follow-up still empty | Jamie's draft with "uses AI" Yes (`submitter.ts`) | Jamie Doe |
| Type not available (NPP) | none | anyone |
| Waiting for the submitter: answer the request | Sam's request waiting on his answer (`submitter.ts`) | Sam |
| Request with AI follow-up questions | none seeded (needs T23 and live AI; Q2) | Bea Lin, then Sam |
| Another person's request is refused | any of Jamie's | Sam |
| Triage unassigned; assign; second analyst | "Wayfinding kiosk for the east tower" (`ba.ts`) | Bea, Ana Shah |
| Triage assigned, round 2 in progress | "Prior-authorization status board" (`ba.ts`) | Bea |
| Assessment: Innovation decision pending, carried value to confirm, routing override | "Sepsis alert tuning assistant" (`ba.ts`) | Bea |
| Disqualified; undo with a reason; undo by another analyst refused | Sam's disqualified request (`paging.ts`) | Bea; Ana |
| Withdrawn | Sam's withdrawn request (`paging.ts`) | Sam |
| Awaiting sign-off; assign to me; signing for another domain refused | "Visitor badge printing for the east lobby" (`review.ts`) | Dana Cho (Security), Cal Reyes, Rae Kim |
| Reviewer with two domains | same | Mo Tanaka |
| Non-routed reviewer refused (read, upload, download) | same | Lena Fox (Legal) |
| Misroute flag open, hidden from the submitter; resolve by remove or keep | "Shift swap request board" (`review.ts`) | Cal raised it; Bea; Sam |
| Governance blocked by an outstanding sign-off | "Visitor badge printing for the east lobby" | Bea |
| All signed; withdraw a sign-off with a reason; send to governance | "Equipment loan tracking tool" (`review.ts`) | any signer; Bea |
| Stale sign-off (answer changed after Security signed, via `backToAssessment`) | new "Lost-and-found log" | Dana, Bea |
| Record a decision (any of the four) | "Parking permit renewal form" (`review.ts`) | Bea |
| Decided: approved; declined (the first was "approved with conditions" before D-90, 2026-12-22) | "Staff recognition nomination page"; "Overnight printing service for forms" (`review.ts`) | Sam; Jamie |
| Decided: approved; deferred | new "Badge reader for the supply room"; new "Meeting room booking screens" | Sam; Jamie |
| Reopen a decided request | any decided | Ada Park |
| Door: Data sign-off blocked until EDW is answered; HECVAT "not needed" | new "Supply reorder dashboard" (no agreement) | Dev Patel; Dana |
| Door: Security sign-off blocked until the IRQ is completed; copy panel; status changes | same | Dana |
| Door: governance blocked by the HECVAT; upload, clean, record result | new "Vendor scheduling app" | Bea; Dana; Pia Olsen |
| Door: HECVAT waived with a reason | new "Vendor survey tool" | Bea |
| Door: "kept outside the app" (seeded with uploads off; Uploads switch to try it) | new "Courier tracking service" | Bea |
| Door: needed from the submitter; shared answers save at once (D-60) | new "Gift shop online orders" (assessment) | Sam and Bea, two tabs |
| Door: LBC issued, then out of date; issue again; PDF once built | new "Volunteer roster app" | Bea |
| Door: IRQ tracked after the decision | new "Badge reader for the supply room" | Dana |
| Admin: Not decided badges, activate, publish, move a request | sample draft | Ada |
| Admin: library import into the EDW type | EDW type | Ada |
| Upload, checking, clean, download | Sam's draft "Voice notes for nursing shift handoff" (`attachments.ts`) | Sam |
| Blocked file | new infected file on "Visitor badge printing…"; "Block the next upload" | anyone |
| Limits refused (30 MB, `.exe`); analyst removes a file with a reason | any draft; "Visitor badge printing…" | Sam; Bea |
| AI prefill, routing facts, door draft, score reading the sample HECVAT, summary, follow-ups | "Sepsis alert tuning assistant"; "Vendor scheduling app"; "Parking permit renewal form" | Sam, Bea, Dana (key needed) |
| Every AI failure; scoring off as deployed; directory down | any of the above with a switch | anyone |
| Attention list, palette, export, dashboard (when T27 to T29 land) | all of the above; spread dates for ageing | each persona |

## 4. Key decisions (ADRs)

**ADR-L1: Local sample virus check behind a `MalwareScanner` port.** Amends base ADR-13 ("Locally… files are labelled unscanned"), the base "Attachments" flow step 2 and scanning stance, T25's "or `notScanned` locally" and Checkpoint 7 step 1, for the local run only.
- Why: D-62 needs the checking, clean and blocked paths visible. The result goes through the same `applyScanResult` as the cloud, so the download gate is real.
- Rejected: keep `notScanned` (fails D-62); ClamAV in Docker (downloads signatures over the network at first start, which breaks the local network boundary, and is large; reconsider for a one-server target, O-33); a browser-only fake status (skips the server gate).

**ADR-L2: Local test controls as in-memory switches behind local-only routes and one mock-platform page.** New.
- Why: one visible place; nothing in deployed code (base ADR-5).
- Rejected: environment variables at start (needs a restart, invisible, easy to leave on); URL flags (leak into shared links); a runtime flag in deployed code (the predecessor's fault).
- Reverse if: switches must survive restarts. Then keep them in `.local/controls.json`, cleared by reset.

**ADR-L3: The AI failure switch only fails or waits.** Clarifies base ADR-5 and D-23: there is still no mock AI.
- Rejected: `FakeLlmClient` on the local run (D-23); renaming `.env` (only `not_configured`, needs a restart); a network proxy (complex and hidden).

**ADR-L4: The sample door set-up is local seed data, published through the admin use-cases and marked `sampleSetup`.** Amends door ARCH §6 and R-D8 ("nothing visible changes until the Director answers") for the local run only. Door ADR-D2 and ADR-D11 stand for the shipped definition.
- Rejected: sample values in the library or seed (a sample would look like the product's answer, and it breaks the contact-free rule); automatic activation by a flag (code defaults, rejected in ADR-D2); each tester sets it up by hand (fails D-62).

**ADR-L5: No AI output in sample data.** Keeps the base rule "the seed contains no AI suggestions", pending Q2.

## 5. Task breakdown

Every task: `npm run verify` passes; existing tests unchanged and green; new local-only files export the sentinel; no real names, emails or patient data.

| id | goal | owns files | depends on | acceptance criterion |
|---|---|---|---|---|
| L01 | Controls state and routes | `shared/src/api/localControls.ts` (types only), `backend/src/local/controls/**`, `backend/src/local/server.ts`, `backend/src/local/server.test.ts` | T25 + D09 finished (they edit `server.ts` now) | After start, GET shows every switch off; PUT changes one and GET shows it; unknown switch or value ⇒ 400; no persona ⇒ 401; a test proves no `ROUTE_MANIFEST` path starts with `/api/local/` |
| L02 | Sample virus check and the `MalwareScanner` port | `shared/src/ports/attachments.ts`, `shared/src/api/attachments.ts`, `backend/src/usecases/attachments/{complete,deps,dto}.ts`, `backend/src/http/types.ts` (one optional field), `backend/src/local/scan/**`, `backend/src/local/blob/DiskBlobStore.ts` (a read method), `backend/test/fakes/recordingScanner.ts`, `backend/test/helpers/deps.ts` | T25 + D09 finished | `'external'`: complete sets `scanning` and calls `requestScan` once. Sample check: plain bytes ⇒ `clean`; bytes with the test string (built in memory) ⇒ `infected` and bytes gone; "block next" ⇒ `infected` once, then off; "not answering" ⇒ stays `scanning`; download while `scanning` ⇒ 409 with a plain reason; labels as §2.2; `'none'` unchanged; a repo search finds no test-string literal |
| L03 | Local wiring: AI failure switch, capability switches, scanner on | `backend/src/local/faults/**`, `backend/src/local/deps.ts`, `backend/src/local/deps.test.ts` (new) | L01, L02; T23 and D11 landed (they may wire into `deps.ts`) | Each AI value ends the job with its `errorCode` and makes no network call (guard spy); "Slow" calls the inner client after the delay; "Times out" ⇒ `timeout` at 95 s (fake timers); Uploads off ⇒ `/api/me` capability false and upload start refused with the D-43 message; Scoring off ⇒ 409 `RUBRIC_NOT_APPROVED`; local `scanning` is `'external'`; key presence is a boolean only (log spy) |
| L04 | Controls page and banner link | `frontend/src/platform/mock/controls/**`, `frontend/src/platform/mock/{index.ts,MockBanner.tsx}`, `frontend/src/platform/types.ts`, `frontend/src/platform/azure/index.ts`, `frontend/src/router/routes.tsx` (one route) | L01 DTO | **Perceptibility**: each switch shows its value in words; the banner reads "Test controls (n on)" [test]. **Feedback**: one action changes a switch and confirms it [test]. "Turn all off" [test]. The directory switch drives `useDirectorySimulation` [test]. Azure exports `PlatformTestControls = null` and `/local/controls` is Not found there [test]. **Equity**: axe clean [axe]. No CSS files |
| L05 | Sample door set-up and the `sampleSetup` marker | `shared/src/definitions/doors.ts` (optional field), `shared/src/lint/{doors,rules}.ts` (warning), `shared/src/api/doors.ts` and `backend/src/usecases/doors/overview.ts` (carry the marker), `backend/src/local/seed/sampleDoors.ts` (+ test), `backend/src/local/seed/index.ts`, `backend/src/local/cli.ts` (pass the option) | none | With `sampleSetup: true`: Innovation has a version with the publish note and the §2.3 settings; `legal.contract` and `architecture.quote` inactive with `null` settings; lint 0 errors; every sample item marked. `shared/src/definitions/{seed,library}` unchanged and the email-shape test passes. Without the option, `runSeed` behaves exactly as before. Running twice adds nothing |
| L06 | SAMPLE badges on door screens | `frontend/src/components/doors/{AppDoorChecklist,DoorWork,AppExternalFormTracker,AppContacts,doorWords}.*`, `frontend/src/components/admin/doors/**` | L05 DTO; after D16 (it may edit `DoorWork`) | **Perceptibility**: every marked item shows "SAMPLE SET-UP — not a decision" and its O-numbers in words [test]; unmarked items show nothing new [test]; made-up contacts carry the badge [test]; axe clean [axe] |
| L07 | Sample requests for every path; new persona; date spread; path catalog | `backend/src/local/seed/scenarios/{paths,paths.test,attachments}.ts`, `backend/src/local/seed/paths/**`, `backend/src/local/seed/steppedClock.ts`, `backend/src/local/personas.ts`, `frontend/src/platform/mock/personas.ts`, `backend/src/local/controls/routes.ts` (adds `/api/local/paths`) | L01, L02, L03, L05; T25 + D09 | After `local:reset`, every "new" row of §3 exists in its state (seed test). `GET /api/local/paths` resolves every entry, and its persona opens it with 200. Sample files are `clean` except one `infected`; the sample HECVAT is tagged and the D10 extractor reads it. Dates span at least 45 days, none in the future. Backend and frontend persona lists match. No AI suggestion exists. Reset takes under 90 s on the development Mac |
| L08 | End-to-end smoke over HTTP | `backend/src/local/smoke/**` (new), `backend/src/local/cli.ts` (`smoke-check` calls it), `scripts/local-smoke.sh` | L01 to L07; T23 | On a fresh reset, `npm run local:smoke`: no persona ⇒ 401; Sam creates, answers round 1, submits (gets `INN-…`); Jamie ⇒ 403; Bea assigns, confirms carried values, answers rounds 2 and 3 with facts that make a blocking door requirement apply, decides Innovation, confirms routing, sends to domains; reviewers answer EDW, set the IRQ to Completed, upload a HECVAT through the signed URL, wait for `clean`, record the result, sign off; `toGovernance` is first refused naming the requirement, then succeeds; Bea records "Approved with conditions"; Sam reads it. AI switch Unavailable ⇒ a job ends `unavailable` and a manual save works, with no outside network. "Block the next upload" ⇒ `infected`. It restores every switch, stops at the first failure naming the step, and adds one request "Smoke test <time>" without resetting |

**Order and parallel work.** Wave 1 after T25 + D09: L01 ∥ L02 ∥ L05. Wave 2: L03 (after T23 and D11) ∥ L04. Wave 3: L06 (after D16) ∥ L07. Wave 4: L08. Plus the T26 amendment in §2.2. L07 edits L01's `routes.ts` only after L01 is done.

## 6. Questions for the Director

- **Q1. Who will run the local build for feedback?** AI works only on a machine that holds the University key (decrypted with the age key). Elsewhere every AI feature says "AI is not set up". Recommendation: AI paths are tested on your machine, or on a shared screen; others test everything else. No mock AI (D-23 stands).
- **Q2. May the sample data include ready-made AI results, labelled SAMPLE?** For example a draft score, a confirmed summary and sent follow-up questions, so the screens that show AI results can be checked without calling AI. D-23 says no mock AI outside automated tests. Recommendation: no. The tester runs the real AI, which takes seconds.
- **Q3. The sample set-up shows each behaviour once, so doors behave differently from each other.** For example Security's sign-off waits for the IRQ, while the HECVAT holds back governance. The other choice is one uniform set-up, which looks more like a real proposal and shows fewer behaviours. Recommendation: one behaviour per door, labelled SAMPLE, because the purpose is to see every behaviour.

O-33 (one server or serverless) is not asked again: nothing here depends on it.

## 7. Contradictions found

1. Base ADR-13, the base "Attachments" section, the secrets table row "Attachments: disk store, not scanned, labelled", T25's acceptance criterion and Checkpoint 7 step 1 say a local run has no scanner. D-62 wants the scanning paths visible. ADR-L1 changes this for the local run. T25 is being built to the old text (`scanning: 'none'`). L02 changes it after T25 lands, so T25 need not stop.
2. Door ARCH §6, ADR-D2 and R-D8 say nothing visible changes until O-19 to O-32 are answered. D-62 (the PM's reading 2) switches requirements on locally. They agree only for the shipped definition. Locally, testers will see gating that nobody decided, and may read it as the proposal (Q3; labels).
3. D-62 says "everything … mock". D-18 and D-23 keep AI real and forbid mock AI. So "every path reachable" holds only where the key is present (Q1). The AI switch simulates failures only.
4. The base "Local run mode" promises seed content the code lacks: a waiting request with a sent follow-up question (needs T23 and AI output; Q2), a stale sign-off, a rejected NPP start, a PNG attachment, and about 40 directory people (the code has 11). L07 adds the stale sign-off.
5. The base ARCH says `npm run local:smoke` drives every role's main path. The code checks three endpoints (`smokeCheck` in `backend/src/local/cli.ts`). L08 closes this.
6. The base ARCH starts Vite with `--mode local`. Vite 8 refuses that mode, so the code uses another non-production mode (`frontend/vite.config.ts`). Isolation still holds, because `vite build` refuses every mode except production. The base text should be corrected.
7. Base ADR-5 layer 5 (CDK refuses local settings) does not exist yet: `infra/` holds only a toolchain test. Acceptable while T31 to T34 are parked; until then layers 1 to 4 and 6 are the guards.
