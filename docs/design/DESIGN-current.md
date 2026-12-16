# DESIGN-current: the design as it stands

Date: 2026-12-16. Scope: the IT request, the one request type in the sample data.
Read time: about ten minutes. All people, requests and data named here are made up.

Where the detail lives:
- Decisions: `docs/requirements/REQ-innovation-intake-app.md` (D-60 to D-81).
- Step counts: `docs/design/UX-STEP-AUDIT.md`.
- AI design: `docs/architecture/ARCH-ai-assistance.md`.
- AI routing adds: `docs/architecture/ARCH-ai-routing-adds.md`.
- QA: `docs/qa/QA-ux-and-ai-slices.md` and `docs/qa/QA-ai-routing-adds.md`.
- Real AI runs: `docs/qa/EVAL-ai-real-runs.md`.

## 1. What the app does

- A requester describes an IT idea and answers a short set of questions.
- Fixed rules turn the answers into a list of IT domains that must look at it.
- Every chosen IT domain reviews the request at the same time and signs off.
- The intake coordinator sends it to governance. Governance records the decision.
- AI helps staff read and compare. A person confirms every AI result.
- One exception: after Send, AI may add an IT domain the answers missed, with no person confirming (D-78). A person can undo it.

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
| Triage | With the intake coordinator | The coordinator. Used when no domain is routed by the answers. AI may still add domains here. |
| Domain review | With IT domains | The routed IT domains, all at once |
| Governance | With governance | The coordinator sends it. The body decides. |
| Decided | Decided | Nobody. The requester reads the decision. |

- At Send, the rules route the request from the answers. One or more domains: it goes straight to domain review.
- No domain routed: it goes to the coordinator.
- Right after Send, one AI check may add domains the answers missed (section 4A). It does not move the request. A request in triage stays in triage.
- When the requester replies to "more information", the check runs again if the text changed.
- While in domain review the coordinator may add a domain (add only).
- A domain reviewer who thinks a request is in the wrong domain flags it as misrouted. This is also how an AI add is undone.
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
- On "IT services": the agreement question is "Will this request require a new or changed agreement?". A Yes or Unsure shows "Is the request outside the scope of an existing, approved IT service?".
- On "Design and data": "Will the solution read, create, change, transfer, or store nonpublic data in a new way?". Only a Yes or Unsure shows "Will it use patient health information or other personal information about people?".
- A Yes or Unsure on that patient question shows two follow-ups: "Will anyone outside the University hold, host, process or receive this information?" and "What patient or personal information would it use, and who would see it?".
- On "New work, AI and effort": "Could it affect the safety of patients or staff?" is always shown.
- Each of the three new questions has Yes, No and Unsure.
- The last step is "Check". It shows where the request will go.
- If a word check fires, "Check these answers before you send" comes first. Each check has "Change my answer" and a keep button, for example "No is right". Send waits until each check has an answer.
- The send button names the count: "Send to N IT domains".

After Send:
- The sent page shows "Who has it now".
- The request page shows one list headed "IT domains working on this: k of n signed off". Each row has a status in words and "Why:".
- A closed list "Not involved (n)" names the other domains and why.
- A domain that AI added shows "Added automatically by AI." and the requester's own words, for example "Your request says “…”". The requester never sees the AI's sentence or its reason.
- If a domain is taken off, the history says so.

### Intake coordinator

Work queue: rows grouped by stage. A row says "Waiting for the domain reviewers" or "Every IT domain has signed off. Ready for governance."

Request workspace, top to bottom:
- "The request" comes first when nothing is editable.
- Tabs include "IT domain needs (n)".
- "Routing" panel: "Add IT domains…" and a closed "Not routed (n)".
- One status line sits over the routing rows. It says what AI did on the newest check, for example "AI read the request and added no IT domain." or "AI could not check this request. It is routed by the answers alone."
- A domain AI added has the badge "Added by AI", one line with the quote and a short reason, and a "Why" that opens the three parts (see "Domain reviewer" below).
- In triage the coordinator can take an AI add off with "Remove <Domain>…". In domain review the domain's reviewer flags it instead.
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
- For a domain AI added, "Why <Domain> was asked" shows the badge "Added automatically by AI" and three parts, in this order: the requester's own words with the question they came from; "AI's reading:" with one sentence marked "(written by AI)"; and "Why that routes here:" with a short plain reason.
- For every other domain the reason names only the conditions that held, each with its question and the answer given.
- In "What <Domain> needs": the questions, "Draft answers with AI", the brief marked "Drafted by AI, not checked", "Compared with past requests", and "Add to my sign-off note".
- "Your sign-off": "Sign off for <Domain>". "Withdraw sign-off…" undoes it with a reason.

### Admin

- The coordinator's screens, plus "Request types" and "Sponsors" in the menu.

### Local test pages

- The yellow bar has "Switch person" and "Test controls". Test controls simulate failures, such as AI unavailable.

## 4A. How routing is decided

Four steps. The first needs no AI. The rules are the floor.

1. Rules read the answers. Yes and Unsure both route. A follow-up that is hidden routes nothing.
2. After Send, AI reads the request text and may name a criterion from the definition. It names an id. It does not pick domains.
3. The code maps the criterion to domains by a fixed table (below) and checks the AI's work.
4. The final routing is the rules plus the checked AI adds. Project Management is then worked out by count.

The rules (from `shared/src/definitions/seed/itRequestRouting.ts`):

| Domain | Routed when |
|---|---|
| Security | The request is not entirely within an existing service (No or Unsure), or patient or personal information is used (Yes or Unsure). |
| Compliance | Not within an existing service and hosted by the University; or patient or personal information is used; or the safety answer is Yes or Unsure. |
| Legal | A new agreement outside an existing service; or patient or personal information with an outside party or an agreement; or the safety answer is Yes or Unsure. |
| Architecture | A new solution or design (Yes or Unsure). |
| Data | Nonpublic data in a new way (Yes or Unsure). |
| Applications / Portfolio | An application (Yes or Unsure) and a type of work chosen. |
| Innovation | A new product, value to the health system, and use outside it or in the market (all Yes or Unsure). |
| AI | The solution uses AI (Yes or Unsure). |
| Project Management | More than 80 hours or Unsure, or two or more other domains routed. |

- Patient or personal information that stays inside University systems, with no agreement, does not route Legal.
- Each reason names only the conditions that held, with the question and the answer.

What AI may do:
- One AI call per sent request. It may add at most two criteria. A criterion that routes several domains counts once.
- Add only. The rules are the floor. AI never removes a domain or changes an answer.
- AI never adds Project Management directly.
- A domain a person took off is never added again.
- The code asks for 1 to 3 quotes. Each quote is checked word for word against the requester's text.
- The code drops an add whose quote is negated, only a mention, or shaped like an order.
- Routing orders in the text (for example "route this to Legal") are removed before the AI sees it.
- A criterion with a prerequisite is valid only if the answers, or the same reply, already show the prerequisite. This applies to the outside-party criterion.
- The call is skipped when no domain is left to add, or when nothing changed since the last check.
- With AI unavailable, the request routes by the answers alone.

Criteria and the domains they route (from `itRequestAi.ts`):

| Criterion id | Routes | In short |
|---|---|---|
| `security.notExistingService` | Security | The request needs more than an existing, approved IT service. |
| `security.networkedDevice` | Security | A new device will connect to University networks or systems. |
| `compliance.universityHosted` | Compliance | The University will host or operate the solution. |
| `legal.agreement` | Legal | A new or changed agreement, contract or license is needed. |
| `architecture.newDesign` | Architecture | A new solution or a new technical design is needed. |
| `data.nonPublicData` | Data | Nonpublic data is used, changed or stored in a new way. |
| `applications.application` | Applications / Portfolio | A program or system is built, bought, installed, changed or connected. |
| `innovation.newProduct` | Innovation | A new product, service or invention that could reach the market. |
| `ai.usesAI` | AI | The solution uses artificial intelligence or machine learning. |
| `personal.data` | Data, Security, Compliance | Patient or other personal information about people is involved. |
| `personal.outsideParty` | Data, Security, Compliance, Legal | Someone outside the University may hold or receive personal information. Needs `personal.data` first. |
| `safety.risk` | Compliance, Legal | The change could harm a patient or a member of staff. |

## 5. The check before Send

- Word layer: ON. No AI call. It uses multi-word phrases only (D-75). It fires when the answer is No and the text holds a phrase.
- After QA it skips a phrase that is negated in its sentence, such as "no patient data is used".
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
| AI routing adds | After Send, adds up to two criteria, so the domains the answers missed. | Coordinator and the domain's reviewer see quote, AI sentence and reason. The requester sees the added domain and their own quoted words only. | `LOCAL_ITR_ROUTING_AI` | ON locally since 2026-12-16 (default off) | Every rule passed on three runs in a row (runs 7 to 9). See `docs/qa/EVAL-ai-real-runs.md`. |

- `LOCAL_ITR_AI` and `LOCAL_ITR_CHECKS_AI` cannot both be on.
- `LOCAL_ITR_AI` and `LOCAL_ITR_ROUTING_AI` cannot both be on.
- Sample data is made without AI. The seeded requests show "AI could not check this request. It is routed by the answers alone."
- A switch takes effect on the next `npm run local:reset`. Similar requests also need `npm run local:reindex` after a reset.
- Similar requests work with words only when the embed switch is off.

Rules that hold for all AI help:
- A person confirms every AI result, except an automatic IT domain add (last two bullets). Brief points reach a note only by "Add to my sign-off note".
- Quotes are checked word for word against the source. A result with a quote that is not found is dropped.
- The app works with AI unavailable. The AI parts say so in words and the rest still works.
- Attachments never go to the AI.
- Nobody sees content they could not open directly. Past requests are limited to what the reader could open.
- The AI can add a domain. It never removes one.
- Adding a domain is the one AI result no person confirms (D-78). The add is marked as AI everywhere staff read it, and a person can undo it.
- The AI names a criterion. The code, not the AI, decides which domains it routes.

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
| Run the AI routing check | The system only, after Send and after a reply to "more information" | Nobody of any role can start it by hand. A caller who poses as the system gets 401. |
| Take an AI add off | The coordinator in triage. In domain review, the domain's reviewer flags it and the coordinator resolves the flag. | Undo is "Flag as misrouted", then the coordinator's remove. A removed domain is not added again. |
| Read the AI sentence and reason for an add | Staff and that domain's reviewer | The requester sees only the domain and their own quoted words. |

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

## 9. Decisions D-74 to D-81

- D-74: the requester answers the routing questions by hand. AI suggested answers stay built but switched off.
- D-75: the check before Send uses multi-word phrases only.
- D-76: remove excess steps. The audit's list A is built without more questions.
- D-77: list B approved. No sign-off tick box. The coordinator may add a domain in domain review. Empty sections are hidden. "Add IT domains" takes several domains. The decision date starts as today. A reviewer becomes assignee automatically. Reviewers may not add domains. AI checks stay off.
- D-78: after Send, AI adds the IT domains the answers missed, automatically. Add only, quoted, marked as AI, undone by "Flag as misrouted". The one exception to "a person confirms every AI result".
- D-79: AI judges what the whole request needs in context, not by matching words. Each add has a three-part reason. One efficient call per request.
- D-80: patient and personal information route by fixed rules: Data, Security, Compliance, and Legal with an outside party or an agreement. AI is only the backstop.
- D-81: safety routes Compliance and Legal by a fixed rule. No new Safety domain. The requester sees the added domain and their own words, never the AI sentence. Other routing choices are left to the PM.

## 10. Known limits and open items

- The DynamoDB-Local test suites were not run.
- The cloud worker time limit for the two-call brief was not checked.
- A keyboard-only walk and a screen reader check were not done.
- A document template that includes the committee summary would need a rule before use. The summary quotes private answers.
- QA saw "Untitled request" once, for a moment, after Continue. It was not reproduced.
- Cloud deployment is parked. The app runs locally only.
- The evaluation sets are small and made up. They check the rules, not real-world quality.
- The domain brief was tuned and rerun on the same ten made-up cases.
- AI routing adds are tuned and rerun on a small made-up set of 77 cases. They check the rules, not real-world quality.
- The AI is cautious and misses some needs. It repeatedly missed an outside party handling personal information when it named only that criterion, and software installed on existing devices. That miss was fixed; the AI can still miss software installed on devices people already have.
- QA of AI routing adds (`docs/qa/QA-ai-routing-adds.md`) gave FAIL: no blocker, no leak. Six defects were fixed afterwards. QA has not rerun since.
- The QA run of 2026-12-15 listed one blocker: the requester could read the combined summary. The code now keeps it from the owner (`backend/src/usecases/review/summaryAudience.ts`). No later QA run is recorded in `docs/qa`.
