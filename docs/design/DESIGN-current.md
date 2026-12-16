# DESIGN-current: the design as it stands

Date: 2026-12-16. Scope: the IT request, the one request type in the sample data.
Read time: about ten minutes. All people, requests and data named here are made up.

Where the detail lives:
- Decisions: `docs/requirements/REQ-innovation-intake-app.md` (D-60 to D-77).
- Step counts: `docs/design/UX-STEP-AUDIT.md`.
- AI design: `docs/architecture/ARCH-ai-assistance.md`.
- QA: `docs/qa/QA-ux-and-ai-slices.md`.
- Real AI runs: `docs/qa/EVAL-ai-real-runs.md`.

## 1. What the app does

- A requester describes an IT idea and answers a short set of questions.
- Fixed rules turn the answers into a list of IT domains that must look at it.
- Every chosen IT domain reviews the request at the same time and signs off.
- The intake coordinator sends it to governance. Governance records the decision.
- AI helps staff read and compare. A person confirms every AI result.

## 2. The roles and what each sees first

| Role | Sample person | Sees first | Can reach |
|---|---|---|---|
| Requester | Sam Ortiz, Jamie Doe | Home | Own requests only |
| Intake coordinator | Bea Lin | Work queue | Every request, routing, governance |
| Domain reviewer | Dana Cho (Security), Dev Patel (Data), Rae Kim (AI), and one per domain | Domain queue | Requests routed to their domain |
| Admin | Ada Park | Work queue | Everything the coordinator can, plus Request types and Sponsors |

- A domain reviewer who is not intake staff lands on "Domain queue". Home is still in the menu.
- Staff also have "My requests" for requests they started themselves.

## 3. The path of a request, stage by stage

| Stage | Label on screen | Who holds it |
|---|---|---|
| Draft | Draft | The requester |
| Triage | With the intake coordinator | The coordinator. Used only when no domain is routed. |
| Domain review | With IT domains | The routed IT domains, all at once |
| Governance | With governance | The coordinator sends it. The body decides. |
| Decided | Decided | Nobody. The requester reads the decision. |

- At Send, the rules route the request. One or more domains: it goes straight to domain review.
- No domain routed: it goes to the coordinator.
- While in domain review the coordinator may add a domain (add only).
- A domain reviewer who thinks a request is in the wrong domain flags it as misrouted.
- Sample requests, one per place: ITR-2026-0001 domain review, ITR-2026-0002 domain review (Security signed), ITR-2026-0003 all signed, ITR-2026-0004 decided, ITR-2026-0005 coordinator, ITR-2026-0006 governance. A draft has no reference yet.

## 4. Each role's screen, top to bottom

### Requester

Home:
- "Start an IT request".
- "Waiting for you", then the list of the requester's requests.

The form (step bar): "Your request", "Outcome", "IT services", "Design and data", "New work, AI and effort", "Check".
- Page 1 asks name, "Business owner" and "What business problem are you trying to solve?".
- Page 2 ends with the optional "Anything else the reviewers should know?".
- The three routing pages show one line at the top: "Choose Unsure if you do not know. A specialist will check."
- The last step is "Check". It shows where the request will go.
- If a word check fires, "Check these answers before you send" comes first. Each check has "Change my answer" and a keep button, for example "No is right". Send waits until each check has an answer.
- The send button names the count: "Send to N IT domains".

After Send:
- The sent page shows "Who has it now".
- The request page shows one list headed "IT domains working on this: k of n signed off". Each row has a status in words and "Why:".
- A closed list "Not involved (n)" names the other domains and why.

### Intake coordinator

Work queue: rows grouped by stage. A row says "Waiting for the domain reviewers" or "Every IT domain has signed off. Ready for governance."

Request workspace, top to bottom:
- "The request" comes first when nothing is editable.
- Tabs include "IT domain needs (n)".
- "Routing" panel: "Add IT domains…" and a closed "Not routed (n)".
- "Similar requests" panel under it. Each item has "Not similar" with an undo and "Show hidden".
- "Answers the requester kept": one button per domain such as "Add AI…", and "Dismiss".
- "Next steps": "Send to domain review", "Send to governance…" and "Record the decision…" show when allowed.

Governance page:
- "Where each IT domain stands".
- "Send to governance" (pick the body).
- The committee summary with "Draft insights with AI". Once drafted: "Where the domains differ", then "Points by domain", then "Confirm".
- "Record the decision": "Which governance body decided?", "What was the decision?", "When was the decision made?" (starts as today), then "Record decision for <request>".
- "The decision" shows after it is recorded.

### Domain reviewer

- Domain queue. Home says "N requests are waiting for <Domain> review" with "Open the <Domain> queue".
- Domain page, in order: "Why <Domain> was asked" (with "Not for <Domain>? Flag as misrouted…"), "The request", "Past requests <Domain> reviewed (n)", "What <Domain> needs", "Your sign-off", "Other IT domains" (read only).
- In "What <Domain> needs": the questions, "Draft answers with AI", the brief marked "Drafted by AI, not checked", "Compared with past requests", and "Add to my sign-off note".
- "Your sign-off": "Sign off for <Domain>". "Withdraw sign-off…" undoes it with a reason.

### Admin

- The coordinator's screens, plus "Request types" and "Sponsors" in the menu.

### Local test pages

- The yellow bar has "Switch person" and "Test controls". Test controls simulate failures, such as AI unavailable.

## 5. The check before Send

- Word layer: ON. No AI call. It uses multi-word phrases only (D-75). It fires when the answer is No and the text holds a phrase.
- It covers three questions: agreement, nonpublic data, AI. It shows at most three checks.
- The wording is fixed. The AI never writes it.
- A kept answer goes to staff only. The coordinator sees it under "Answers the requester kept".
- The server refuses Send while a check has no answer.
- AI layer: built but OFF (D-77). See section 6.

## 6. AI help

| Feature | What it does | Who sees it | Local switch | Now | Why |
|---|---|---|---|---|---|
| Similar past requests | Finds past requests by words and meaning. Shows reference, title, stage, outcome. | Coordinator and admin: all matches. Domain reviewer: only past requests their domain reviewed. Requester: never. | `LOCAL_ITR_EMBED` | ON | Real run passed: 10 of 10 same-need pairs, 0 unrelated shown. |
| Domain brief | Brief, drafted answers and comparisons with past requests, each with a quote. | Domain reviewer of that domain, staff | `LOCAL_ITR_BRIEF` | ON | Passed every rule in three runs after the two-call redesign. |
| Combined insights | Points by domain and where the domains differ, for governance. | Coordinator and admin only. The requester never receives it, in any form. | `LOCAL_ITR_INSIGHTS` | ON, staff only | Passed. The text quotes private domain answers, so the owner gets none of it. |
| AI checks before Send | Finds answers that contradict the description. | Requester | `LOCAL_ITR_CHECKS_AI` | OFF (D-77) | Costly-miss rule failed: 21 of 25 (84%) against 87.5% required. |
| Suggested routing answers | Suggests answers to the routing questions. | Requester | `LOCAL_ITR_AI` | OFF (D-74) | Left 69% of answers to the requester and added 5.87 extra domains per request. |

- `LOCAL_ITR_AI` and `LOCAL_ITR_CHECKS_AI` cannot both be on.
- A switch takes effect on the next `npm run local:reset`. Similar requests also need `npm run local:reindex` after a reset.
- Similar requests work with words only when the embed switch is off.

Rules that hold for all AI help:
- A person confirms every AI result. Brief points reach a note only by "Add to my sign-off note".
- Quotes are checked word for word against the source. A result with a quote that is not found is dropped.
- The app works with AI unavailable. The AI parts say so in words and the rest still works.
- Attachments never go to the AI.
- Nobody sees content they could not open directly. Past requests are limited to what the reader could open.
- The AI can add a domain. It never removes one.

## 7. Who may do what

Authorization is enforced in the server handler, not in the browser or the database. Every row below is checked there.

| Action | Who may do it | Notes |
|---|---|---|
| Sign off or withdraw | The reviewer of that domain, while sign-off is open | The coordinator and admin cannot sign off. No tick box: one button. Withdraw needs a reason. |
| Automatic assignee | The domain reviewer, on first save or sign-off, when nobody is assigned | Nothing locks. "Assign to me" is optional. |
| Save a domain's own answers | The reviewer of that domain | The coordinator and admin get a refusal. |
| Add a domain in domain review | Coordinator, admin | Add only. A reason is required. One dialog can add several domains with one reason. |
| Add or remove a domain at the routing stage | Coordinator, admin | A reason is required. Removal is refused once the request is with the IT domains. |
| Domain reviewer adds a domain | Nobody | Not allowed for now (D-77). They flag as misrouted instead. |
| Confirm the committee summary | Coordinator, admin | The requester cannot read it. |
| Send to governance, record decision | Coordinator, admin | Nothing is sent or signed automatically. |
| Use an AI draft or a similar-request list | Staff by role. Reviewers only for their own domain. | A requester gets a refusal. |

## 8. Step counts, before and after

A step is one click or one required field or choice. The audit counted the minimum path.

| Task | Before | After the audit (planned) | Measured by QA |
|---|---|---|---|
| Requester, Home to sent | 21 | 21 | 27 |
| Requester, where is my request | 3 | 1 | one list, open by default |
| Coordinator, add 2 domains | 8 | 7 | 5 |
| Coordinator, kept answer, triage | 4 | 3 | 3 |
| Coordinator, kept answer, domain review | 8 | 3 | not measured |
| Reviewer, one question domain, queue to signed off | 8 | 4 | 3 |
| Reviewer, answer already saved | 8 | 4 | 2 |
| Governance, record the decision | 5 | 4 | 4 |

- The 27 includes four follow-up answers and one check release that the audit did not count.
- Reviewers' total for a request with eight domains: 64 steps before, 32 planned.
- These are action counts. No person was timed.

## 9. Decisions D-74 to D-77

- D-74: the requester answers the routing questions by hand. AI suggested answers stay built but switched off.
- D-75: the check before Send uses multi-word phrases only.
- D-76: remove excess steps. The audit's list A is built without more questions.
- D-77: list B approved. No sign-off tick box. The coordinator may add a domain in domain review. Empty sections are hidden. "Add IT domains" takes several domains. The decision date starts as today. A reviewer becomes assignee automatically. Reviewers may not add domains. AI checks stay off.

## 10. Known limits and open items

- The DynamoDB-Local test suites were not run.
- The cloud worker time limit for the two-call brief was not checked.
- A keyboard-only walk and a screen reader check were not done.
- A document template that includes the committee summary would need a rule before use. The summary quotes private answers.
- QA saw "Untitled request" once, for a moment, after Continue. It was not reproduced.
- Cloud deployment is parked. The app runs locally only.
- The evaluation sets are small and made up. They check the rules, not real-world quality.
- The domain brief was tuned and rerun on the same ten made-up cases.
- The QA run of 2026-12-15 listed one blocker: the requester could read the combined summary. The code now keeps it from the owner (`backend/src/usecases/review/summaryAudience.ts`). No later QA run is recorded in `docs/qa`.
