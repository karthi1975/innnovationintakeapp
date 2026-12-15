# QA walkthrough: eight domain request types (T6)

Scope: ARCH-domain-request-types §4 and §6 T6, against the local mock app (web 127.0.0.1:5173, API 127.0.0.1:3001). Made-up people and values only. No AI endpoints were called and no AI control was pressed. Nothing was started, stopped or reset on any port.

**Verdict: PASS** on the stated criteria. All eight types reach `decided`, the wrong-domain reviewer gets 403 on sign-off, and the requester is blocked from the analyst page. Findings below are UI and consistency issues, including one major ARCH deviation (AI entry shown on domain types).

## 1. API walk (every type, same sequence)

Persona ids: requester `noor-haddad`, other requester `jamie-doe`, analyst `bea-lin`, admin `ada-park`. Reviewer ids differ from the brief for two types: `reviewer-applications-portfolio` (not `reviewer-applications`) and `reviewer-project-management`.

| Type | start (201) | send (200) | analyst page round2 (200) | routing: unmet send 409 / met confirm 200 + send 200 | sign-off right 200 / wrong 403 | governance 200 | decided 200 | requester blocked (owner 409, other 403) | Status |
|---|---|---|---|---|---|---|---|---|---|
| Security | PASS | PASS | PASS | PASS | PASS / PASS | PASS | PASS | PASS | PASS (first run failed on a harness 50-answer limit; rerun passed, see section 1) |
| Compliance | PASS | PASS | PASS | PASS | PASS / PASS | PASS | PASS | PASS | PASS |
| Legal | PASS | PASS | PASS | PASS | PASS / PASS | PASS | PASS | PASS | PASS |
| Architecture | PASS | PASS | PASS | PASS | PASS / PASS | PASS | PASS | PASS | PASS |
| EDW (domain `data`) | PASS | PASS | PASS | PASS | PASS / PASS | PASS | PASS | PASS | PASS |
| Applications Portfolio | PASS | PASS | PASS | PASS | PASS / PASS | PASS | PASS | PASS | PASS |
| AI | PASS | PASS | PASS | PASS | PASS / PASS | PASS | PASS | PASS | PASS |
| Project Management | PASS | PASS | PASS | PASS | PASS / PASS | PASS | PASS | PASS | PASS |

Evidence (representative):
- Unmet routing: `POST /transitions sendToDomains` returns 409 `REQUIREMENT_UNMET`, "Route at least 1 domain before sending the request for review (now 0)." Same for all eight.
- Met routing: `GET /routing` shows the type's domain `routed: true` with the rule's reason; `POST /routing/confirm` 200; `sendToDomains` 200 moves stage to `domainReview`.
- Requester on round2 in triage: 409 `WRONG_STAGE`, "Answers can't be changed while the request is in ..."; other requester `jamie-doe`: 403 `FORBIDDEN`.
- Wrong reviewer (e.g. `reviewer-security` on Legal): 403 `FORBIDDEN`, "You don't have access to do this."
- Decided: `GET /api/submissions/{id}` as requester shows `view.stage.id = decided` and `view.decision.answers` (gov.body, gov.decision, gov.date).
- Security, first run: step "round1 save" returned 400 VALIDATION "Send between 1 and 50 answers at a time." The walk sent 54 answers in one PATCH. That is my harness, not the product (the test helper chunks by 50). Rerun with chunking: all steps pass. The first attempt's 10 failing steps are in `run-all.log` and are superseded by `run-security.log`.
- Security submit refusal for a missing required IRQ question was NOT exercised (see Not checked).

Routing facts used to meet each rule: Security `existingServiceScope=false`; Compliance `existingServiceScope=false, selfHosted=true`; Legal `existingServiceScope=false, hasAgreement=true`; Architecture `existingSolution=false, requiresDesign=true`; EDW `newNonPublicDataAccess=true`; Applications `isApplication=true`; AI `usesAI=true`; Project Management `estimatedHours=120`.

Test data left in the local store (expected): decided requests SEC-2026-0001, CMP-2026-0001, LGL-2026-0001/0002, ARC-2026-0001, EDW-2026-0001, APP-2026-0001, AI-2026-0001, PM-2026-0001, all titled "QA <type> walkthrough"; one more Legal and one EDW request in triage ("triage check"); one Security draft from the browser run (title "QA Security walkthrough (browser)") and one Security draft from the failed first run ("Untitled request"). Raw logs: `<scratch file>`, `run-security.log`, `walk.mjs`.

## 2. Browser check (Chrome, own tab, closed at end)

| Check | Security | EDW | Legal | Result |
|---|---|---|---|---|
| Start screen: only "answer myself" option | PASS (no AI option on `/new/security`) | not checked on screen | PASS in API terms only | PASS (Security) |
| Questions page by page with labels and help | PASS (step labels, "Why we ask" help) | not checked | not checked | PASS (Security) |
| Required marks | PASS "(required)" shown | not checked | PASS on analyst page | PASS |
| Sponsor picker | PASS (6 approved sponsors listed; selection shown on Check page) | not checked | not checked | PASS |
| Check-your-answers lists answers and blocks send | PASS (51 "Answer ... to continue" lines; Send disabled with reason) | not checked | not checked | PASS, see F6 |
| Bea: routing panel works in triage | n/a | n/a | PASS: routing panel visible in `triage`, routing facts answered, Legal shows "Routed" with reason and "Remove Legal..." control | PASS (no assessment-stage hiding) |
| Reviewer queue and sign-off screen | not checked on screen | not checked | PASS: Legal queue (type filter) shows "Signed off 2" and the empty-state text | partial |
| Governance screen | not checked on screen for a live request | not checked | FAIL: shows "No IT domain is reviewing this request" after decision (F2) | FAIL (see F2) |

Routing is not hidden by a hard-coded `assessment` check in the frontend: `grep assessment frontend/src` only finds a Queue label map and an export field. The server's `policy.ts` falls back to `triage` for types without an assessment stage. The routing panel renders in triage.

## 3. Findings

### Major

**F1. The "Describe it and let AI draft the answers instead" link appears on the question pages of all eight domain types.** (ARCH §4.5, T2: the screen offers the AI way in only when the type has a `prefill` task.)
- Steps: as `noor-haddad`, `/new/security`, "Start the questions", then the edit page (`/submissions/{id}/edit?step=1`).
- Happened: the link is shown above the questions. The published Security, Legal and EDW definitions have `aiTasks: []`, but each `round1` view has `layout.aiEntry: "freeText"` (copied from Innovation). `IntakeForm.tsx` line 89 reads only the layout.
- Expected: no AI link. Only the start screen's `aiDraft` flag (correct) should gate it.
- Rule: error prevention, consistency.
- Not clicked.

**F2. Governance screen says no domain reviewed a decided request.**
- Steps: as `bea-lin`, `/submissions/01M9VKHZ9JV2T98GB1CRDNK976/governance` (LGL-2026-0002, decided). Also visible for the other decided types.
- Happened: "Where each IT domain stands: No IT domain is reviewing this request." The API `view.domainReviews` still holds `legal`, `status: signedOff`, reviewer Lena Fox, with the comment.
- Expected: the signed-off domain stays visible after decision.
- Rule: visibility of system status.

### Minor

**F3. Legal review queue heading does not match its contents by default.** Opening `/domains` as Lena Fox shows the heading "Legal review queue" with the Innovation type filter selected and INN-... rows. Selecting "Legal" (`?type=legal`) shows the correct empty queue. Expected: heading and filter agree. Rule: consistency.

**F4. Analyst answers do not feed routing until "Mark answered".** In LGL-2026-0003 the two routing questions were answered ("2 of 2 answered"), but the routing still read "Cannot decide yet for Legal: waiting on ..." until "Mark all answered" was pressed. Expected: the routing state agrees with the answers the screen shows, or the screen says that marking is needed for routing. Rule: visibility of status.

**F5. Decided requests show "With the intake team" on the requester's Home and the BA queue.** For example "QA Security walkthrough ... With the intake team · Changed ... Decided". Expected: no holder once decided. Rule: visibility of status.

**F6. Check-your-answers wording.** The Send button hint reads "unavailable until 51 questions are answered correctly", which suggests the answers are wrong when they are only missing. Expected: "until 51 questions are answered". Rule: recognition over recall (plain wording).

**F7. Start-screen grammar.** "Start an Security request" (and the same pattern elsewhere). Expected "Start a Security request", which the Home page already uses. Rule: consistency.

**F8. "Being assessed" filter on the BA queue.** The stage filter offers "Being assessed" and the queue maps `assessment` to "Assessment in progress" (`Queue.tsx`). Domain types have no assessment stage (ARCH §4.4). Expected: the filter or label is type-aware. Rule: consistency.

**F9. The API accepts a governance "conditions" answer when the decision is Approved.** My walk saved `gov.conditions` with `gov.decision = approved` (200), and the governance screen shows "What are the conditions?" with the value. This may come from my generator, but the conditional requirement in the definition (`required` only when approvedWithConditions) is not enforced on save. Rule: error prevention.

## 4. Wording: Innovation-specific text on the eight types

Shown to the requester (round1 and home):
- Question labels: "What is a short title for your idea?", "Describe your idea in a few sentences.", "Who is the executive sponsor ... for this initiative?" (help text: "responsible for the idea and can speak for it").
- Question help: "staff find your idea by its title", "this is the first thing a business analyst reads", "Each IT domain ... reviews your idea" and the AI questions: "Do you expect this idea to use artificial intelligence?" (help: "ideas that use AI are reviewed by the AI domain"), "What would the AI do in this idea?". EDW also has "What problem or unmet need does this idea address?" and Applications has "Who would benefit from this idea?".
- Round1 view title "Your idea"; section title "About your idea".
- Stage text: "A business analyst reviews your idea and may ask you for more information."; "Each IT domain that applies reviews your idea and signs off."; stage "Not taken forward" with "This idea was not taken forward."
- Start screen: "Start an Security request" (article), and the "Describe it and let AI draft..." link (F1).

Shown to the analyst or reviewer:
- Analyst view title "Round 2: qualify" (wording is fine but not the domain type's own name).
- Governance page lists "DEC/EAC/TISG/AAC/DG" bodies (not Innovation-specific).
- Innovation-only items that surface for domain types: the BA department "Innovation Office" (personas), the BA queue filter "Being assessed" (F8), and `Queue.tsx` "Assessment in progress".

## 5. Not checked

- Browser: domain review sign-off screen (`/submissions/{id}/domains/{domain}`) for a live request; the reviewer's "Sign off" click; the governance "Send to governance" and "Record decision" controls; Architecture, Compliance, Applications, AI, Project Management, Data and EDW on screen beyond the Security/Legal checks above; the EDW triage request (created, left in triage, not opened in the browser).
- Browser: clicking the AI link (deliberately not pressed; F1 is from the page markup and definition only).
- Security: the submit refusal while a required IRQ question is missing, and the send refusal with IRQ incomplete, over the API (the unit test covers it; not re-run here).
- Two-domain reviewer (`reviewer-two-domains`), `reviewer-*` for other domains beyond the wrong-reviewer check, admin (`ada-park`) and second analyst (`ana-shah`).
- Transitions not in the walk: requestInfo/respondInfo, withdraw, disqualify, backToTriage, reopen, undo, routing clear, misroute flags, assignment.
- Attachments, export to PDF, accessibility (keyboard only, screen reader, contrast), narrow widths, dark mode.
- Automated test suites were not re-run; this walk used the local API and the browser only.
- Browser checks used Chrome in my own tab, which I closed. No dialogs were triggered.
