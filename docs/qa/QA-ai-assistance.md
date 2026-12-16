# QA: ai-assistance slices A (similar requests) and B (check before Send)

Date: 2026-12-16 (local mock). Tester: QA agent. Code: `innovationIntakeApp` (uncommitted working tree). Running app: web 127.0.0.1:5173, API 127.0.0.1:3001 (not started or stopped by QA).

## Verdict: FAIL

No blocker found. Access control, the check gate, kept-check dismissal and the no-hidden-count rule all behaved as specified. The FAIL rests on should-fix defects: the `routing.checkKept` history event that ARCH §2.2 and §4.5 require is never written; a "meaning" label is shown on matches that also share words, against ADR-A6; and two wording or markup defects on the check page.

## Test requests created (PM: reset these)

| Title | Reference | State at end | Note |
|---|---|---|---|
| QA check A machine learning | ITR-2026-0006 | domainReview | kept check, sent with keptChecks, dismissed by admin |
| QA check B2 sorting | ITR-2026-0007 | domainReview | kept check, OPEN (for screen check) |
| QA check C yes | ITR-2026-0010 | domainReview | usesAI = yes, sent with no keep |
| QA check D unsure | ITR-2026-0008 | domainReview | usesAI = unsure, sent |
| QA check E plain | ITR-2026-0009 | domainReview | no cue phrase, sent |
| QA check A2 sorting | draft 01M9YA285KWBDF3WDB47TCYZRN | draft | refused at Send (CHECKS_UNANSWERED); left as draft for screen check |
| Untitled request | draft 01M9YA0HYNPCE4061957F54Z6K | draft | stray from a QA script run |
| Untitled request | draft 01M9YA0FKDS8DDQYAHDTVNNZ2X | draft | stray from a QA script run |

Also changed: not-similar marks were set and undone (P2 dispensing cabinets on ITR-2026-0001 for bea-lin, security and the undo for each; ITR-2026-0005 otherId for bea-lin; a sam draft id for bea-lin). All left un-hidden. Dismissed kept check on ITR-2026-0006 by ada-park.

## 1. Unit and build: `npm run verify`

Exit code 0. Log: `<scratch file>`.
- lint (max-warnings 0): pass. typecheck: pass. lint:definitions: pass.
- tools tests: 2 files, 32 tests pass.
- shared: 40 files, 1507 tests pass.
- backend: 135 files passed, 9 skipped; 1468 tests passed, 247 skipped. The skipped count is high and was not investigated (likely the DynamoDB-dependent API tests). Not checked.
- frontend: 112 files, 1184 tests pass.
- infra: 1 file, 1 test pass.
- build:all ran as part of verify and passed.
- The flaky IntakeForm test did not fail, so no re-run was needed.

## 2. Similar, API as bea-lin (examples ITR-2026-0001 to 0005)

Expectation: each sent example returns only readable past requests, with a decision outcome, a reason, and no score or hidden count; the parking-garage request never appears.

| Example | Result (reference, stage, outcome, matchedBy, explanation) |
|---|---|
| 0001 Medication robot | ITR-2025-0002 Dispensing cabinets; Decided; "Approved with conditions"; matchedBy `meaning`; explanation phrases "scheduled medications", "Inpatient nurses" |
| 0002 Lab results | ITR-2025-0003 Lab orders interface; Decided; "Approved"; matchedBy `meaning`; phrases "clinicians who read", "Lab results", "Lab staff" |
| 0003 Staffing dashboard | ITR-2025-0004 Shift coverage report; Decided; "Approved"; matchedBy `meaning`; kind `meaning`, "Similar in meaning; no shared words", two excerpts |
| 0004 Student portal | ITR-2025-0005 Scheduling add-on; Decided; "Approved"; matchedBy `wordsAndMeaning`; phrases |
| 0005 Survey licences | no reference (empty string) "Extra licences for the survey tool"; Withdrawn; matchedBy `meaning`; phrase "licences for the survey tool" |

- Parking garage (P7): absent from all five responses (grep for "parking" and "garage": 0 hits).
- No `score`, `count`, `hidden`, `total` or committee field in any response. Outcomes are decisions ("Approved", "Approved with conditions"), not committee names.
- Every response has `state: "ok"` and `reason: null`. See defect D5 on the `reason` field.
- Defect D3 (matchedBy/explanation mismatch) applies to 0001, 0002 and 0005.

## 3. Similar, access

Expectation (ARCH §5): requesters and unauthenticated callers refused; coordinator and admin allowed on `/similar`; domain list only for that domain's reviewer on a routed request; Legal never sees the dispensing-cabinets request; Security does, with its sign-off comment; no header gives 401.

Results on ITR-2026-0001 (routed to security, compliance, legal, architecture, data, applications, ai, projectManagement):

| Persona | `/similar` | `/similar/domains/security` |
|---|---|---|
| none (no header) | 401 UNAUTHENTICATED | 401 |
| sam-ortiz (requester, own request) | 403 | 403 |
| jamie-doe (requester) | 403 | 403 |
| bea-lin (coordinator) | 200, ITR-2025-0002 | 200, ITR-2025-0002 with security sign-off "signedOff", comment present |
| ada-park (admin) | 200, ITR-2025-0002 | 200, same as above |
| reviewer-security | 403 | 200, ITR-2025-0002 with sign-off |
| reviewer-compliance, -architecture, -data, -applications-portfolio, -innovation, -ai, -project-management, -legal | 403 | 403 |

- reviewer-legal `/similar/domains/legal` on 0001 (routed to legal): 200, empty items. The dispensing request is absent. PASS.
- reviewer-security `/similar/domains/legal`: 403. PASS.
- Domain list on 0002, 0003, 0005 (not routed to legal) as reviewer-legal: 403.
- Not-similar with an unreadable otherId: reviewer-security with domain security on ITR-2026-0005 (not routed to security) returned 403 FORBIDDEN, identical to a missing id (01M9Y9ZZZZZZZZZZZZZZZZZZZZ, also 403). PASS.
- sam-ortiz and jamie-doe on not-similar: 403 for ITR-2026-0005 and sam's draft. PASS.
- Missing id as bea-lin: 404 NOT_FOUND on both not-similar and undo. Observed: the staff-visible draft (sam's E1 draft) returned 200 `hidden: true` for bea-lin, because staff can open drafts (GET returns 200). Not a leak on this route, but see D7.
- No header on not-similar: 401.

## 4. Not similar

Expectation: hiding moves an item to `dismissed`; undo restores it; a coordinator mark does not hide the item on the domain list.

- bea-lin POST not-similar on P2 (ITR-2025-0002), body `{}`: 200, `hidden: true`. `/similar` then shows `items: []` and `dismissed` lists ITR-2025-0002 with title and stage. PASS.
- Same request as reviewer-security, domain list: still shows P2 in items. PASS (coordinator mark does not hide domain list).
- bea-lin undo: 200 `hidden: false`; list shows P2 again. PASS.
- reviewer-security with `{domain:"security"}`: 200 hidden; security list moves it to `dismissed`; coordinator list still shows P2. Undo restores it on the security list. PASS.
- The "dismissed" entries carry no score.

## 5. Check before Send (API as sam-ortiz)

Draft ids and results:

| Case | Draft (title) | Request | Result |
|---|---|---|---|
| a | QA check A2 sorting (draft 01M9YA285K...) | ML text, usesAI=no, submit with no keptChecks | 409 CHECKS_UNANSWERED, `fieldErrors` on `route.usesAI`. PASS |
| b | QA check A machine learning (ITR-2026-0006, draft 01M9YA0XRM...) | ML text, usesAI=no | Wrong phrase "chatbots" listed: 409 CHECKS_UNANSWERED. Wrong question (`route.nonPublicData`, phrase "machine learning"): 409. Correct `keptChecks: [{route.usesAI, "machine learning"}]`: 200, toStage domainReview, reference ITR-2026-0006. PASS |
| b cont. | same | Workspace as bea-lin: `keptChecks` present with `questionLabel`, `answerLabel: "No"`, `phrase`, `quote` and `domains: [{id:"ai"}]`. | PASS |
| b cont. | same | Requester's own view (`GET /submissions/{id}`): no `keptChecks` key. Requester `GET /workspace`: 403. | PASS |
| b cont. | same | Dismiss: sam-ortiz 403, jamie-doe 403, reviewer-ai 403, reviewer-security 403, ada-park 200, bea-lin 200 (second call also 200, same `dismissedAt`). Workspace afterwards: `keptChecks` null. | PASS (second dismiss harmless) |
| b cont. | same | History as bea-lin and sam-ortiz: no `routing.checkKept` event. Only `created`, `answersSaved`, `submit`. | FAIL, see D1 |
| c | QA check C yes (ITR-2026-0010) | ML text, usesAI=yes, no keep, aiPurpose saved | 200, accepted. PASS |
| c | QA check D unsure (ITR-2026-0008) | ML text, usesAI=unsure, no keep | 200, accepted. PASS |
| d | (case b, wrong phrase) | | 409 as above. PASS |
| e | QA check E plain (ITR-2026-0009) | no cue phrase, usesAI=no | 200, accepted. PASS |
| routing | 0006 and 0007 (kept, usesAI=no) | routing read as bea-lin | routedDomains `[security]` both; 0009 (plain) `[security]`; 0010 (AI yes) `[security, ai, projectManagement]`. Kept check did not change routing. PASS |

- Dismiss permissions and repeat: as above.
- Send action on the server: `GET /submissions/{id}` for draft A2 returns `actions[submit]` with `allowed: true` and `reasons: []` while the check is unanswered. The same transition then answers 409. See D2.
- Queue attention: the coordinator's domainReview queue shows `attentionReason: "Waiting for the domain reviewers"` for ITR-2026-0007 (open kept check). No "Waiting for you" or kept-check reason is shown in the queue row. See D4.

## 6. On screen (Chrome, own tab, now closed)

Personas switched through `sessionStorage['intake.mock.personaId']`.

- Requester check page for draft A2 (step 6): heading "Check these answers before you send" present. Quoted sentence present. Buttons "Change my answer" and "No is right" present. Send held as "Answer 1 check to send", disabled, with the reason "1 check above still needs your answer. Send waits…". After "No is right", the button reads "Send to 1 IT domain" (enabled). The check panel says "Found by: words". PASS.
- "Change my answer": goes to step 5 (the AI question), with "Back to check your answers". Back returns to the check page with the check still present (kept state is not saved until Send, as designed). PASS.
- Wording: the quote is followed by ".”. You answered No" (defect D6).
- Coordinator workspace for ITR-2026-0007 (open kept check): panel "Answers the requester kept", "1 to look at", the quoted sentence, and "Dismiss". PASS. There is no "Add AI…" button. The stage is "With IT domains", and the page says routing can change only in triage, so the absence may be intended. The API still returns `domains: [{id:"ai"}]`. Not confirmed in triage (see section 7).
- "Similar requests" panel: sits after "Routing" in the coordinator workspace of ITR-2026-0007 and ITR-2026-0005. Items show "Matched by words and meaning (AI)" and "Matched by meaning (AI)". The "Shared:" line shows phrases. Open opens in a new tab; "Not similar" is a button. PASS for structure, with D3.
- ITR-2026-0005 (withdrawn P6 with no reference): the accessibility tree shows "Extra licences for the survey tool", "Withdrawn", no stray separator. PASS.
- Security domain page for ITR-2026-0001 (as reviewer-security): "Past requests Security reviewed (1)" is a native `<details>`/`<summary>` (keyboard reachable, tabindex 0). Opened it shows ITR-2025-0002, "Decided: Approved with conditions", "Matched by meaning (AI)", "Shared: 'scheduled medications', 'inpatient nurses'", "Security: signed off, comment…", "Open", "Not similar", and "Show hidden (0)". PASS, with D3 on the label.
- Colour only: none checked in detail. Not checked.
- Clipping and overlap: none seen in the screenshots taken (check page at 1455 px width, coordinator workspace at 1501 px, domain page at 1051 px).

## 7. Other observations

- Requester's draft text is visible to staff (GET as bea-lin and ada-park returns the draft). Likely existing behaviour; not in scope of this change. Worth a PM decision.
- The API `submit` action remains `allowed: true` while check gating is in force (D2).
- Not-similar on a draft id (never indexed) is accepted (200) for staff (D7, minor).

## Defects

1. **Should fix: missing history event.** ARCH-ai-assistance §2.2 ("After Send") and §4.5 require each kept check to be written to history as `routing.checkKept`, visible to staff only. After a kept send (ITR-2026-0006), history has only `created`, `answersSaved`, `submit`. The kept check is stored on `routing.checkKept` (`backend/src/usecases/submissions/transition.ts`), not in history. Repro: sam-ortiz creates a draft with "machine learning" in `strat.problem`, sets `route.usesAI` = No, submits with `keptChecks` for `route.usesAI`, then reads `/history` as bea-lin.
2. **Should fix: Send action says allowed while it is refused.** `GET /api/submissions/{id}` for a draft with an unanswered check returns `actions[submit]` with `allowed: true, reasons: []`. Submitting then returns 409 CHECKS_UNANSWERED. The web page holds Send correctly, so the defect is the API contract (the GET steps list should carry the check reason). Repro: draft 01M9YA285KWBDF3WDB47TCYZRN.
3. **Should fix: match label contradicts ADR-A6.** Items with shared phrases are labelled `matchedBy: "meaning"` ("Matched by meaning (AI)") for ITR-2026-0001, 0002 and 0005 (`explanation.kind: "phrases"`). ADR-A6 says a meaning-only match shows two excerpts with "Similar in meaning; no shared words". Either the label or `matchedBy` is wrong. Repro: `GET /api/submissions/01M9Y9SWFX863FBV5KE91V63S1/similar` as bea-lin.
4. **Should fix (to confirm): kept-check attention not in queue.** For an open kept check on a request in domainReview, the queue row reads "Waiting for the domain reviewers" (ITR-2026-0007). The GSI5 attention item (`attention kind checkKept`) may still exist for the root; the queue reason does not show it. Not verified end to end. Repro: `GET /api/queues/itRequest/stages/domainReview` as bea-lin while ITR-2026-0007 is open.
5. **Minor: `reason` is null in OK responses.** `/similar` returns `"reason": null` with `state: "ok"`. The shared type says `reason` is absent when state is ok. Harmless to the page; API nit.
6. **Minor: punctuation in the check quote.** The check sentence renders as `tickets.”. You answered No to…`: a full stop inside the quote followed by a full stop from the template. Repro: draft 01M9YA285KWBDF3WDB47TCYZRN, check page step 6. Wording "Is No right?" follows correctly.
7. **Minor: not-similar accepts a draft id.** Staff can mark a draft (never indexed) as "Not similar" and get 200. Harmless, but the draft should be refused or treated like a missing item. Repro: `POST /api/submissions/01M9Y9SWFX863FBV5KE91V63S1/similar/01M9Y9SWEYR5GPWFQPCH8JCYRF/not-similar` as bea-lin (sam's draft). The undo was run.
8. **Minor: `/similar` rankedBy varies.** `rankedBy` is `wordsAndMeaning` for the full list and `words` for an empty filtered list (domain list for legal on 0001). Not wrong per se; the page says "Matched by words only" in that case. Noted for the PM.

## Not checked

- `npm run verify` backend skipped tests (247 skipped): not investigated.
- Coordinator triage path: the IT definition sends a draft straight to domainReview on Send, so no request reached triage. "Add <Domain>…" in the kept-check panel and the routing change from a kept check were not tested. The API returns domains for the kept check; the page hides the button outside triage.
- Waiting-for-you (GSI5) feed for the kept-check attention: not checked (no endpoint in the route manifest).
- Keyboard walk of the check page, Change/No is right buttons, and the similar panel's Open and Not similar controls: only confirmed that controls are buttons or links with names. A full tab order walk was not done.
- Colour-only signals and contrast: not checked.
- Responsive or narrow layouts: not checked.
- Persona "Switch person" control: not used; sessionStorage was set directly.
- Examples E1 (visitor badge printers) and the other drafts were not sent, so P1 matches for E1 were not checked.
- E-SIM, embeddings on/off, thresholds: not checked. The app seemed to run with embeddings on (`rankedBy: wordsAndMeaning`), which QA did not confirm from config (`.env` not read).
- Cognitive walkthrough of the new screens: not done.
- Domain-page "Not similar" from the browser: API only.
- Export, attachments and governance steps were not touched.
