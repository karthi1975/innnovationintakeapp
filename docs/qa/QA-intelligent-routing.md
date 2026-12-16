FAIL: slice 1 (IT request, AI off) routes correctly and passes all static checks, but the submitter's definition endpoint leaks staff-only questions (blocker B-1).

# QA: intelligent routing, slice 1 (IT request, AI off)

Scope: ARCH-intelligent-routing §2, §3.1–§3.6, §3.9, §3.10, §5.2, §6.1, §6.4, §7.5, IR-8 row of §9. Source of truth for routing: `docs/reference/Intake Tool Routing Requirements.docx` (read via unzip; saved text at `<scratch file>`).

Run on 2026-12-15 against the running local app (web 127.0.0.1:5173, API 127.0.0.1:3001). No `local:reset`, no start/stop, no AI calls, no network beyond 127.0.0.1. Sample data was changed by walking the steps (see "Test data left behind").

## Findings

| id | severity | what | exact evidence | where |
|---|---|---|---|---|
| B-1 | blocker | The submitter's definition (the endpoint the intake form uses) contains all 76 questions, including staff-only domain questions (`sec.*`, `tech.*`, `ops.*`, `fin.*`, `clin.*`, `ux.*`, `risk.*`, `strat.category`), 13 sections (`sec`, `tech`, `ops`, `fin`, `clin`, `risk`, `doorMore` …), 11 views including `door.security` … `door.projectManagement`, and 9 `doorRequirements` with internal role settings (`"responsible": ["reviewer"]`). Spec D7 says: no staff-only questions. No rubrics and no AI settings are present (rubrics 0, aiTasks none), and no other people's data was found. No record data leaks. Rated blocker because D7 is an explicit acceptance item and the brief treats authorization holes as blockers. The Director may downgrade to major if staff questions are not confidential. | `GET /api/types/itRequest/definitions/1` with `X-Local-Persona: sam-ortiz` returns 200, `audience: "submitter"`, 76 questions, 11 views, 9 doorRequirements, 36 `routing.examples`. Saved as `<scratch file>`. | Definition serving for `itRequest` (`backend/src/usecases/admin/bootstrap.ts` FRONT_DOOR_SEED and the types/getDefinition handler, `backend/src/functions/types/getDefinition.ts`); the seed `shared/src/definitions/seed/itRequest.ts` puts door questions in the same definition. A submitter-scoped projection is needed. |
| C-1 | major | The coordinator is told routing is unconfirmed, although the IT request sets `workflow.routingConfirmation: 'none'`. The text is wrong on the workspace of E2, E6 and in the API, and it reads "Routing can only be changed while the request is in triage" on a request in domain review. Sending still works, so this is a misleading instruction, not a block. | `GET /api/submissions/{E6}/workspace` as bea-lin: `routing.confirmation = {state:"notConfirmed", reasons:["Routing has not been confirmed yet. Confirm routing before sending the request to domain review."]}`. On screen E6 shows "Routing is not confirmed yet." | `backend/src/usecases/workspace/` (view) and the routing confirmation state in `shared/src/engine/routing`; screen `frontend` workspace routing panel. |
| C-2 | minor | Routing reasons show internal wording to people: "(rule: one of Yes, Unsure)", and for Project Management the fact id "routing.otherDomainsRouted is 7 (rule: at least 2)". Seen on the requester's check and the coordinator workspace. The brief's plain-words standard is not met. | E6 workspace PM reason text; C10 PM reason in API. | `shared/src/engine/routing/reasons.ts` (`formatValue`, fact labels). |
| C-3 | minor | Plain-word copy uses old role terms: the domain page says "tell the business analyst"; the picker heading reads "BA" above the people; coordinator is elsewhere "Intake coordinator". | Legal page text: "If Legal should not review this request, tell the business analyst." Picker heading "BA". | domain review page copy; persona picker heading. |
| C-4 | minor | Legal page after sign-off shows "Not ready yet" and "Nobody has taken this review yet. Assign to me" while the review is signed off. | Legal page for E2 as reviewer-legal, text after sign-off. | `frontend/src/pages/DomainReview/DomainReview.tsx`. |
| C-5 | minor | Stage strip shows "With the intake coordinator: Done" on a request that went straight to IT domains; the requester view also lists "Scores (0)" and "Summary for the committee", which do not apply to an IT request. | Requester page of E1 and E5 (text read on screen). | stage strip and section list (`frontend` request page, IT request view config). |
| C-6 | minor | Hidden follow-up answers are saved. `route.applicationKinds` returns 200 when `route.application` is unanswered (the question is hidden). Routing is unaffected because the rule also needs the parent Yes/Unsure, but stale hidden answers can be stored. | Fresh draft, PATCH `{"route.applicationKinds":{"selected":["changeOrFeature"]}}` returned 200 with application unanswered. | answer save validation (`backend/src/usecases/submissions/saveAnswers`). |
| C-7 | minor | Two different denial messages for the same rule: "You don't have access to do this." vs "This request is not routed to your domain." Both are 403. Not wrong, but inconsistent. | D1a vs D1d below. | `backend/src/usecases/review/` guards. |
| C-8 | minor | Review scope: four untracked `docs/reference/*.docx` files, and modified `docs/demo/TEST-GUIDE-use-cases.{html,pdf}`, `docs/plans/PLAN-innovation-intake-app.md`, `docs/requirements/REQ-innovation-intake-app.md` are in the working tree. No secret or personal data was found by grep in the diff or untracked text files. Check that the reference docx files belong in the repo. | `git status --short`, `git diff --stat` (51 files, 731 insertions, 105 deletions). | repo root. |

No wrong domain was routed (see B). No routing-engine bug found. Authorization held on every check except the definition leak in B-1.

## A. Static checks

| check | command | result |
|---|---|---|
| verify | `npm run verify` at repo root | exit 0. lint, typecheck (shared, backend, frontend, infra), `lint:definitions` (security v1: 0 errors, 3 warnings, plus "short-label-missing" and "no contact" warnings), `test:tools` ok, build (frontend vite build ok), `scan:sentinel` clean. Log: `<scratch file>` |
| tests shared | (inside verify) | 34 files, 1374 passed |
| tests backend | (inside verify) | 110 files passed, 9 skipped; 1147 passed, 237 skipped. Skipped reason not checked. |
| tests frontend | (inside verify) | 105 files, 1091 passed |
| tests infra | (inside verify) | 1 file, 1 passed |
| truth table | `cd shared && npx vitest run src/engine/routing/itRequest.truthTable.test.ts` | 1 file, **78 passed**, exit 0 |
| git | `git status --short`, `git diff --stat` | see C-8. No `.env` read. `.env` is ignored by git. |

## B. Right domain triggered (through the real API)

12 new requests as sam-ortiz. Expected sets were written to `expectations.json` before the first send. Answers are in `runcases.py` in the scratchpad. Routed set comes from the stored `routing` rows after Send. Full evidence: `cases-all.json` in the scratchpad.

| case | answers (non-routing answers all No unless shown) | expected | actual | match |
|---|---|---|---|---|
| C01 | existing service Yes; everything else No; effort ≤80 | none (triage) | none, stage triage | yes |
| C02 | only AI Yes | AI | AI | yes |
| C03 | only nonpublic data Unsure (PHI No) | Data | Data | yes |
| C04 | agreement Yes, outside scope No | none | none, triage | yes |
| C05 | agreement Yes, outside scope Yes | Legal | Legal | yes |
| C06 | application Yes, kind changeOrFeature | Applications | Applications | yes |
| C07 | new product Yes, value Yes, market Unsure | Innovation | Innovation | yes |
| C08 | effort >80 h alone | Project Management | Project Management | yes |
| C09 | everything Unsure | all nine | all nine | yes |
| C10 | existing service No, University-hosted Yes | Security, Compliance, PM (count 2) | Security, Compliance, PM | yes |
| C11 | design Yes, data Yes, application Yes (integration), AI Yes | Architecture, Data, Applications, AI, PM (count 4) | same | yes |
| C12 | data Yes, AI Yes (exactly two domains) | Data, AI, PM (count 2) | same | yes |

Stored reasons: each routed domain's reason names the triggering question label and the answer label (for example C05 legal: "Will this request require a new or changed agreement?" is Yes; "Is the request outside the scope…?" is Yes). PM by count names the count (`routing.otherDomainsRouted`). Reason wording is the C-2 issue, not a missing trigger.

Also checked on the 12 cases: a not-routed domain shows its reason (for example C10 Legal "is No"). No case routed a domain it should not.

Extra API checks on routing: the send refused on E6 with nothing routed: 409 `REQUIREMENT_UNMET`, "Route at least 1 domain before sending the request for review (now 0)." Good plain words.

## C. Walk F01–F10 over the API

| step | persona | action and result |
|---|---|---|
| F01 | sam-ortiz | `POST /api/submissions` typeId itRequest: 201. Startable: yes. |
| F02 (E1) | sam-ortiz | Patched Part B (design Yes, data No, application Yes newApp, product No, AI No, effort ≤80), then `transitions submit`: 200. Stage domainReview, reference ITR-2026-0019. Reviews: **security, compliance, architecture, applications, projectManagement** (expected 5, match). |
| F03 (E2) | sam-ortiz | Read on screen: "Which IT domains are involved (5)" on E1; API shows routing on E2. |
| F04 (E2) | reviewer-data | Sign-off before answer: 409 `REQUIREMENT_UNMET`, "Data sign-off needs: Data questions answered". Answered `tech.dataRequirements`: 200. Sign-off: 200, status signedOff, routedKind `needed`. |
| F05 (E2) | reviewer-legal | Same pattern: sign-off before answer 409; answered `sec.legalComplexity`: 200; sign-off 200, routedKind `toCheck`. Screen shows "Why Legal was asked: To check" with reason text (see below). |
| F06 (E3) | reviewer-architecture | 3 of 6 required answered already. Filled the 3 remaining required: 200. Sign-off 200. |
| F07 (E4) | bea-lin | `toGovernance` on E2 (routed domains unsigned) by bea-lin: 409 `REQUIREMENT_UNMET`: "Security has not signed off yet." and five more. On E4 (all signed): 200, stage governance, reference ITR-2026-0003. |
| F08 (E4) | ada-park | Saved governance view (body dec, decision approvedWithConditions, conditions, date): 200. `recordDecision`: 200, stage decided. |
| F09 (E5) | sam-ortiz | E5 is decided. Requester sees `decision` with body, decision, conditions, date. Three domain comments visible (security, applications, PM). |
| F10 (E6) | bea-lin | `sendToDomains` with nothing routed: 409 (plain words above). Added Security with reason `PUT …/routing/security` (kind override): 200. `sendToDomains`: 200, stage domainReview. Security review opened (reviewer-security GET 200, awaiting). |

Block reasons seen (plain or not):
- Send with unanswered Part B: "Answer "…" to continue." (plain).
- Sign-off: "Data sign-off needs: Data questions answered" (plain).
- Governance: "Security has not signed off yet." (plain).
- Send with nothing routed: "Route at least 1 domain before sending the request for review (now 0)." (plain).
- Coordinator change in domain review: "Routing can only be changed while the request is in "triage"." (plain, but the page shows it next to "Routing is not confirmed yet", see C-1).
- Governance step on a requester: 403.

## D. Authorization

| check | persona, request | result |
|---|---|---|
| D1a | reviewer-data, GET E1 data page (data not routed on E1) | 403 "You don't have access to do this." |
| D1b | reviewer-data, PATCH data answer on E1 | 403 |
| D1e | reviewer-data, GET E1 doors | 403 |
| D1c | reviewer-innovation, GET E2 innovation page (not routed on E2) | 403 |
| D1d | reviewer-innovation, sign-off E2 innovation | 403 "This request is not routed to your domain." |
| D2a | reviewer-data, sign-off legal on E2 | 403 |
| D2b | reviewer-data, GET legal page on E2 | 403 |
| D3a | sam-ortiz, sign-off security on E2 | 403 |
| D3b | sam-ortiz, GET coordinator workspace E2 | 403 |
| D3c | sam-ortiz, toGovernance E2 | 403 |
| D4a | jamie-doe, GET E1 (owned by sam-ortiz) | 403 |
| D4b | jamie-doe, GET E1 by reference | 403 |
| D4c | sam-ortiz, GET E4 (owned by jamie-doe) | 403 |
| D4d | reviewer-security, GET E1 security page (routed) | 200 |
| D5 | sign-off while a required question is unanswered: data, legal, architecture | 409 each |
| D6 | governance while routed domains unsigned: E2 | 409, lists the unsigned domains |
| D7 | submitter definition as sam-ortiz | **fails**: see B-1. Routing rules (9) and domain labels present (correct). Routing examples (36) present (not required by spec, minor). No rubrics, no AI settings, no other people's data. |

Not tested: a reviewer of a routed domain who is not assigned can read (`assignedToMe: false` still gave 200 and sign-off allowed). Consistent with "one group per domain", ARCH §5.1 (d). Not a defect.

Note on D1a vs D1d: both are 403, but messages differ (C-7).

## E. On screen (127.0.0.1:5173 only)

| item | result |
|---|---|
| Sign-in picker: 13 people, bea-lin "Intake coordinator: exceptions only" | Checked. 13 people counted (sam-ortiz, jamie-doe, bea-lin, 9 reviewers, ada-park). Section heading "BA" (C-3). |
| Home start card "Start an IT request" | Checked (button visible on Home). |
| Requester page of E1 (F02 link) | Checked, read only. Stage strip labels: Draft, With the intake coordinator, Waiting for you, With IT domains, With governance (stage strip OK, "Done" on triage per C-5). "Which IT domains are involved, and why (5)". |
| Legal reviewer on E2: "Why Legal was asked" = To check | Checked. Label "To check" with reason text and "Unsure" answers. Also C-4 (Not ready yet after sign-off). |
| Coordinator workspace of E6 | Checked, opens. Routing shows Security routed "Changed by hand by the intake coordinator (route to Security): …" and "Overridden by Bea Lin." Text "Routing is not confirmed yet" (C-1). |
| Coordinator workspace of E4 | Opened. No console errors (`read_console_messages`, onlyErrors, pattern "."). |
| Sent page (after Send) | Not checked on screen. |
| Requester check page routing summary groups, Change link, Send button label | **Not checked on screen.** Step F02 was not walked in the UI on a fresh draft (E1 was sent through the API). |
| Reviewer "Why Data was asked" = Needed | Not checked on screen; API says `routedKind: "needed"`. |
| Stage strip on coordinator | Seen (C-5). |
| Cognitive walkthrough F01–F10 | Partial. Read the path list and the screens above. Not walked in the UI end to end. |

## F. AI off

- The IT request type reports `aiDraft: false` (`GET /api/types`).
- Domain requirement AI draft action: "AI drafting is not set up for this IT domain requirement." (data, legal, architecture).
- Requester page of E1 and the coordinator pages: no AI link or draft control seen in the text read.
- Every step in B, C and D ran with AI unused. No AI endpoint called.

## Test data left behind (changed by QA; reseeded after QA)

- E1 sent (ITR-2026-0019, 5 reviews).
- E2: data and legal signed off.
- E3: architecture signed off.
- E4: sent to governance and decided (approvedWithConditions).
- E6: Security added by hand, sent to domain review.
- E5 untouched.
- Extra drafts and requests from the walk: 12 "QA routing case NN" requests and about 6 stray "Untitled request" drafts (including failed first attempts and one probe). They show in sam-ortiz's home list.

## Not checked

- Browser checks beyond those in E (no full UI walk of F02 on a new draft, no Sent page, no Change link, no Send-button label, no reviewer "Needed" label).
- The 237 skipped backend tests (reason not investigated).
- AI-on paths (out of slice 1).
- Real Azure AD sign-in (mock only).
- Accessibility and visual design (HCI, Fluent wrapper use).
- `local:reset` output (PM's step after QA).
- Scratch-file evidence is kept only under `<scratch file>`.
- Browser tab left open (created by QA, not closed).
