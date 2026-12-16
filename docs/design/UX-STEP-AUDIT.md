# UX step audit: remove excess steps (IT request)

> Date: 2026-12-15. Author: architect and HCI review. Status: proposal for the PM. LIST A is ready to build. LIST B waits for the Director.
> Scope: the IT request type as it is in the working tree today (HEAD 3172b91 plus uncommitted builder work). Other request types stay as they are, unless an item says it is a general fix.
> Evidence: the code (file paths given), the running local app walked read-only (personas sam-ortiz, bea-lin, reviewer-data; examples E1, E2, E4, E6 of `docs/demo/TEST-GUIDE-use-cases.html`), and the local API. Nothing was sent, signed, dismissed or saved during the walk.

## 0. How to read this

**What a step is.** One action the person must take: a click or tap that opens, moves on or commits; one required field filled; one required choice made. A page that loads with no action is not counted. Optional fields are not counted. Scrolling and reading are not counted, but where they are the real cost the table says so. This is a keystroke-level count in the GOMS sense (L2.7 Task analysis, `test2_notes/notes_U2.md`: "use GOMS to trim waste").

**Verdicts.** KEEP (the step earns its place; reason given), REMOVE (drop it), MERGE (fold into another step or screen), DEFAULT (the app fills it; the person can change it), DEFER (wait for a later decision or task).

**Course notes.** From the CS6750 course notes folder. Cited by lesson and file:
- `test1_notes/notes_U1.md`: R1.1 MacKenzie (Hick's law).
- `test1_notes/notes_U2.md`: L2.2 Feedback cycles (gulfs of execution and evaluation, feedforward); L2.3 Direct manipulation; L2.4 Human abilities (4 to 5 chunks, recognition over recall, "emphasize essential content, minimize clutter", "offload tasks onto interface"); L2.5 Design principles (discoverability, simplicity, mapping, perceptibility, consistency, constraints, tolerance, feedback).
- `test2_notes/notes_U2.md`: L2.6 Mental models and representations (slips, mistakes, memory-lapse; good representations "exclude extraneous details" and "make relationships explicit"); R2.6 Norman ch. 5 (designing for error, reversible actions, Swiss cheese); L2.7 Task analysis (GOMS, KLM).
- `test2_notes/notes_U3.md`: L3.6 Evaluation; R3.6 Polson et al. Cognitive walkthroughs (label following; supergoal kill-off: when a subgoal feels like the goal, the final step is skipped).
- Project rules: `docs/design/HCI-RULES.md` (cited as HCI-RULES).

## 1. Safeguards kept (not up for removal)

Every item below stays exactly as it is. The audit removes friction around them, never them.

1. A person confirms every AI result. AI suggestions are used one by one ("Use", "Edit", "Dismiss"); brief points reach a sign-off note only by "Add to my sign-off note". No "use all" button is proposed.
2. AI never removes an IT domain. Checks only add (D-74).
3. Check before Send holds Send until each check is answered (ARCH-ai-assistance S-A1).
4. Authorization checks in the Lambda handlers and staff-only views stay. No item moves a decision to the browser.
5. Reasons stay required where a decision needs an audit trail: routing changes, misroute flags (D-46), sign-off withdrawal (D-27), disqualify, back to the intake coordinator, "Approved with conditions" conditions (D-49).
6. Nobody sees content they could not open. Item A1 changes when staff door answers become final only where the requester can never read them; who can read them does not change.
7. Nothing is sent or signed automatically. Send, Send to domain review, Sign off, Send to governance and Record decision stay explicit clicks.
8. The blocked forward step stays visible with its reason ("Send to domain review: Route at least 1 domain…", "Sign-off is blocked: …"). It teaches the next step (HCI-RULES Constraints; L2.5 constraints).

## 2. Task analysis per role

### R1. Requester: from Home to a sent request

Goal: describe the request and send it to the right IT domains. Walked on E1 and read from `frontend/src/pages/Intake/IdeaStart.tsx`, `IntakeForm.tsx`, `shared/src/definitions/seed/itRequest.ts`.

| # | Step today | Kind | Verdict | Why |
|---|---|---|---|---|
| 1 | Home: "Start an IT request" | click | KEEP | The one choice of what to start. The start page is already skipped: `IdeaStart` creates the draft and opens the form when there is one startable type and no AI drafting (D-51, D-53). |
| 2 | "Setting up" flash, form opens | load | KEEP, fix | No action. The redirect is a push, so browser Back returns to `/new/itRequest`, which mounts again and creates a second draft (inferred from code). Fix: replace (A11). |
| 3 | Page 1 "In your words": the optional narrative, first on the page | optional field | MERGE (move) | The seed example E1 says the problem twice: narrative "Visitors wait at the front desk for a paper badge…", problem "Visitors wait in line at the front desk to get a badge…". D-31 asks the problem once. ARCH-intelligent-routing §4.2 rule P1 drops what duplicates an answer. Move it last in Part A as "Anything else" (A11). |
| 4 | Name, business owner (picker), business problem | 2 fields + 1 pick | KEEP | ARCH-intelligent-routing §4.1 Part A; D-31; D-69. |
| 5 | Continue | click | KEEP | Saves and validates. 4 questions per page fits 4 to 5 chunks (L2.4; HCI-RULES "Memory and load"). |
| 6 | Who benefits, expected outcome, success measure | 3 fields | KEEP | ARCH-intelligent-routing §4.1. "Needed by" is optional. |
| 7 | Continue | click | KEEP | As 5. |
| 8 | Pages 3 to 5: 8 routing choices (Yes, No, Unsure) plus follow-ups only when they apply | 8 choices | KEEP | D-74: the requester answers routing by hand. Follow-ups use `visibleWhen`, so none is asked without need. |
| 9 | Continue, 3 times | 3 clicks | KEEP | One page would hold 8 to 15 radio groups. That breaks the 4 to 5 chunk rule (L2.4). |
| 10 | Check page: read the routing preview, answer any checks | read, 0 to n choices | KEEP | Check before Send (safeguard 3). With `routingConfirmation: 'none'` this is the requester's only view of where it goes (L2.2 feedforward). |
| 11 | "Send to the intake team" | click | KEEP, reword | Nothing is sent automatically. The label is wrong when 1 or more domains are routed: the request goes straight to the IT domains (`submit` branches to `domainReview`). Reword (A11). |
| 12 | Sent page | load | KEEP, fix | Feedback. It says "Who has it now: The intake team" while the request is with IT domains, and says "at the same time" twice (A8). |

Count today: 1 + 5 fields + 1 pick + 8 choices + 5 Continue + 1 Send = **21**. Many requesters also fill the narrative first and then write the problem again, which makes 22 in practice.
Reading cost found: the help of all 12 routing questions ends with the same sentence, "Choose Unsure if you do not know. A specialist will check." (`UNSURE_HELP`), hidden behind "Why we ask, and an example". The step bar names each page after its first question ("In your words", "Who benefits", "Existing IT service"…), not after what the page is about (L2.5 mapping).

Honest result: the requester's required path is already lean. No required step can go without breaking a safeguard. LIST A cuts the duplicate typing and the reading load, and fixes two wrong labels.

### R2. Requester: come back to a draft and finish

| # | Step today | Kind | Verdict | Why |
|---|---|---|---|---|
| 1 | Home, "Waiting for you": "Continue" on the draft row | click | KEEP | Opens at the first unanswered page (`resumePoint` in `frontend/src/components/submission/resume.ts`). Recognition over recall (L2.4). |
| 2 | Remaining steps of R1 | | as R1 | |

Count today: **1** plus what is left. Nothing to cut.

### R3. Requester: see where the request is

Walked on E2 as sam-ortiz. Code: `frontend/src/pages/Home/YourRequests.tsx`, `frontend/src/pages/Submission/SubmissionDetail.tsx`, `frontend/src/components/doors/AppNeededFromYou.tsx`.

| # | Step today | Kind | Verdict | Why |
|---|---|---|---|---|
| 1 | Home row: badge "With IT domains" next to "ITR-2026-0001 · With the intake team" | read | REMOVE the contradiction | Two answers to one question (L2.5 consistency). `YourRequests` falls back to "the intake team" when nobody is assigned (A8). |
| 2 | Open the request | click | KEEP | |
| 3 | Card "What the IT domains are doing": 8 rows "<Domain> questions — Not started" | read | MERGE | The same 8 domains appear three times on one page. A requirement name ("Data questions") stands in for the domain's status (A7). |
| 4 | Status block "Who has it now: The intake team" | read | fix | Wrong while the request is with IT domains (A8). |
| 5 | Open "Which IT domains are involved, and why (8)" | click | MERGE | Same list, second time (A7). |
| 6 | Open "Domain sign-offs (0)" | click | MERGE | Same list, third time. Opens by itself only when a comment exists (A7). |
| 7 | "What the intake team recorded (0)", empty for IT request | read | DEFER | O-14 is open (hide empty sections). LIST B3. |

Count today: **3** (open + 2 disclosures). ARCH-intelligent-routing §6.2 already designs one per-domain table (planned as IR-13).

### C1. Intake coordinator: a request that routed nowhere

Walked on E6 as bea-lin. Code: `frontend/src/pages/Workspace/WorkspaceLoaded.tsx`, `frontend/src/components/routing/AppRoutingPanel.tsx`, `frontend/src/components/reviewer/AppWorkspaceSteps.tsx`.

| # | Step today | Kind | Verdict | Why |
|---|---|---|---|---|
| 1 | Work queue (landing page): open the row "Unassigned" | click | KEEP | |
| 2 | Find the request text: "What the submitter said" sits at the bottom of the narrow right rail | scroll | MERGE | The coordinator routes from this text. It belongs in the main column when nothing is editable in the stage (A9). |
| 3 | Read past the privacy line "Your answers are saved as you go and stay private…" | read | REMOVE | Nothing is editable in triage for IT request (`editable: []`). The line is untrue here (A9). |
| 4 | Read past "Answers so far": 11 collapsed disclosures (More information, Governance decision, 9 "<Domain> questions") | read | REMOVE 9, DEFER 2 | The 9 door views are always empty here: door answers live in the doors store. On E4 they say "Nothing was answered here." while Data, AI and PM have answered. That is false feedback (L2.2). Drop them (A9). The 2 empty root views wait for O-14 (B3). |
| 5 | Routing panel: "Add <Domain>…" | click | KEEP | HCI-RULES dynamic rule 5; ARCH-intelligent-routing §3.10. |
| 6 | Reason | field | KEEP | Safeguard 5. |
| 7 | Confirm in the dialog | click | KEEP | The dialog names the request; it guards a slip on the wrong row (L2.6). |
| 8 | Repeat 5 to 7 for each extra domain | 3 per domain | DEFER | Bulk add with one reason touches the audit trail. LIST B4. |
| 9 | "Send to domain review" | click | KEEP | Safeguard 7. |

Count today: **5** for one domain, **8** for two.

### C2. Intake coordinator: act on an answer the requester kept

Code: `frontend/src/components/routing/AppKeptChecks.tsx`, `backend/src/usecases/workspace/keptChecks.ts`.

In triage:

| # | Step today | Kind | Verdict | Why |
|---|---|---|---|---|
| 1 | "Answers the requester kept": "Add <Domain>…" | click | KEEP | |
| 2 | Reason | field | KEEP | Safeguard 5. |
| 3 | Confirm | click | KEEP | |
| 4 | "Dismiss" the same check | click | MERGE into 1 to 3 | After the add, the check stays open with no Add button left (`keptChecks.ts` offers only domains not routed). The queue keeps saying a kept check is open until it is dismissed. This is the supergoal kill-off pattern: the person feels done and the closing step is skipped (R3.6, `test2_notes/notes_U3.md`). A10. |

Count today: **4**.

In domain review: the panel shows only "Dismiss" and "Change the routing", and routing cannot change in that stage (`shared/src/policy/policy.ts`: `WRONG_STAGE`). The only path is "Back to the intake coordinator…" (3), add (3), dismiss (1), "Send to domain review" (1): **8**, if the coordinator thinks of it. That is a dead end on screen (L2.2 gulf of execution). LIST B2.

### C3. Intake coordinator: change the routing

| Stage | Steps today | Verdict |
|---|---|---|
| Triage | "Add/Remove <Domain>…", reason, confirm: **3** | KEEP all (safeguard 5). |
| Domain review | Not allowed. Back to the intake coordinator (3) + change (3) + send again (1): **7** | DEFER to LIST B2 (ADR-R7, IR-16). The blocked message leaks a stage id: "Routing can only be changed while the request is in "triage"." Fix the words now (A9). |

### D1. Domain reviewer: from the queue to signed off, questions answered

Walked on E2 as reviewer-data (Data has 1 required question). Code: `frontend/src/pages/Landing.tsx`, `frontend/src/pages/DomainReview/DomainReview.tsx`, `frontend/src/components/doors/{DoorWork,AppDoorChecklist,AppDoorQuestions}.tsx`, `frontend/src/components/signoff/AppSignOffField.tsx`, `frontend/src/components/common/AppDisclosure.tsx`, `backend/src/usecases/doors/answers.ts`.

| # | Step today | Kind | Verdict | Why |
|---|---|---|---|---|
| 1 | Lands on Home, which says "Nothing is waiting for you." while 1 request waits for Data review; click "Domain queue" | click | REMOVE | `Landing` sends only intake staff to their queue. The reviewer gets the requester's Home and a false statement (L2.2 gulf of evaluation). A5. |
| 2 | Open the request row | click | KEEP | |
| 3 | Open "The request", whose disclosure is titled "Your request (22)" | click | KEEP, reword | Reading the request is the work. 22 answers open by default would push the questions far down (progressive disclosure, L2.4). The title speaks to the requester, not the reviewer (L2.5 mapping). A6. |
| 4 | Answer the required question | field | KEEP | ARCH-intelligent-routing §4.2 (P3, P7). |
| 5 | Open "Work on Data questions" again: it closes by itself once the answers are complete | click | REMOVE | `AppDoorChecklist` passes `defaultOpen={r.state !== 'complete'}`; `AppDisclosure` renders `<details open={defaultOpen}>`, so React closes it when the state turns complete (inferred from code; not clicked, see §7). Nothing should close under the person (L2.5 tolerance). A3. |
| 6 | "Mark answered" | click | REMOVE for IT request | For IT request `submitterSees: 'status'`: the requester can never read door answers, so the "private until marked" layer protects nothing from them. The line after marking is false: "Marked answered. The submitter can now see these answers." The step is still silently needed: governance insights and the committee summary read committed door answers only (`backend/src/usecases/ai/insightSections.ts`, `backend/src/usecases/review/confirmInputs.ts`). Sign-off does not need it (the engine counts drafts). A reviewer who skips it signs off and governance never gets the answers: a memory-lapse slip the design invites (L2.6; R3.6 supergoal kill-off). A1. |
| 7 | Tick "I have reviewed this request and sign off for Data" | click | DEFER | A second confirmation of the same act. Withdrawal with a reason exists until the decision (D-27). REQ in scope says "checkmark plus comments (group 5)". LIST B1. |
| 8 | "Sign off for Data" | click | KEEP | Safeguard 7. |

Count today: **8** for a 1-question domain; each extra required question adds 1 (up to 6, P7).
Reading cost found on the same page: the block is said twice ("Not ready yet. Data sign-off needs: Data questions answered" at the top of the checklist and "Sign-off is blocked: Data sign-off needs: Data questions answered" by the button); a disabled "Draft answers with AI" with "AI drafting is not set up for this IT domain requirement." on every domain page; a footer "For ITR-2026-0001" that repeats the page header; "Not the right IT domain?" at the very bottom, far from "Why Data was asked", where that decision is made.

E2 routes to 8 domains. One request costs the reviewers 8 × 8 = 64 steps today.

### D2. Domain reviewer: use the AI draft and the brief

Read from code and ARCH-ai-assistance §3 S-A3, S-A4 (the running backend is one commit behind for AI). Example: a domain with 6 questions, AI drafts all 6, the brief has 2 useful points.

| # | Step today | Kind | Verdict | Why |
|---|---|---|---|---|
| 1 to 3 | As D1 1 to 3 | 3 | as D1 | |
| 4 | "Draft answers with AI" | click | KEEP | Staff ask for the draft (ARCH-ai-assistance; HAX: the person starts it). |
| 5 | "Use" on each suggestion | 6 clicks | KEEP | Safeguard 1. "Use" is never the focused button (automation bias). |
| 6 | Reopen "Work on …" after completion | click | REMOVE | As D1 5 (A3). |
| 7 | "Mark answered" | click | REMOVE for IT request | As D1 6 (A1). The AI draft context also reads only committed answers (`backend/src/usecases/ai/doorDraftContext.ts`). |
| 8 | "Add to my sign-off note" on each useful brief point | 2 clicks | KEEP | Safeguard 1. |
| 9 | Tick box | click | DEFER | LIST B1. |
| 10 | "Sign off for <Domain>" | click | KEEP | |

Count today: **16**.

### D3. Domain reviewer: flag as misrouted

| # | Step today | Kind | Verdict | Why |
|---|---|---|---|---|
| 1 | Scroll to "Not the right IT domain?" at the bottom; "Flag as misrouted…" | click | KEEP, move | D-46. Place it in "Why <domain> was asked", where the reviewer judges fit (A6). |
| 2 | Reason "Why does this not belong with your IT domain?" | field | KEEP | Safeguard 5. |
| 3 | "Send flag on <request>" | click | KEEP | |

Count today: **3**. Same after; the search goes.

### D4. Domain reviewer: withdraw a sign-off

"Withdraw sign-off…", reason, confirm: **3**. KEEP all (D-27; it is also the undo that makes LIST B1 safe).

### G0. Intake coordinator: find the request that is ready and send it to governance

Walked on E2, E3, E4 as bea-lin. Code: `backend/src/usecases/workspace/queue.ts`, `frontend/src/components/reviewer/AppWorkspaceSteps.tsx`, `frontend/src/pages/Governance/Governance.tsx`.

| # | Step today | Kind | Verdict | Why |
|---|---|---|---|---|
| 1 | Queue, "In domain review": every row says "Waiting for the domain reviewers", also E4 where every domain has signed. Open rows until one is ready (2 opens on average with 3 rows) | 2 clicks | MERGE | The queue knows and does not say (L2.2 gulf of evaluation). Say "Every IT domain has signed off. Ready for governance." (A9). |
| 2 | Find the small top link "Sign-offs and governance"; Next steps shows only "Back to the intake coordinator…" | click | KEEP, move | `OTHER_SCREENS` hides `toGovernance` from Next steps; it can also say "There is no step to take from here." (L2.5 discoverability). Show "Send to governance…" in Next steps as a link (A9). |
| 3 | Pick the governance body | choice | KEEP | A real decision; no default. |
| 4 | "Send to governance" | click | KEEP | Safeguard 7. |

Count today: **5**.

### G1. Governance: record the decision

| # | Step today | Kind | Verdict | Why |
|---|---|---|---|---|
| 1 | Open the row in the governance queue | click | KEEP | |
| 2 | "Sign-offs and governance" link | click | KEEP, move | As G0 2 ("Record the decision…" in Next steps). |
| 3 | Body | prefilled | KEEP | Already filled from the send step (`transition.ts` stores it in `gov.body`). |
| 4 | Decision | choice | KEEP, no default | D-34. The Director removed a default decision on another form (commit 40806c8). |
| 5 | Conditions, only for "Approved with conditions" | field | KEEP | D-49. |
| 6 | Date of the decision | field | DEFER | Default to today: LIST B5. |
| 7 | "Record decision for <request>" | click | KEEP | |

Count today: **5** (6 with conditions).

## 3. PM hypotheses: verdicts

| | Hypothesis (as given) | Verdict | Evidence |
|---|---|---|---|
| (a) | A start page stands between Home and the questions | **Rejected** | `IdeaStart.tsx` calls `begin("edit")` by itself when `soleType` (one startable type, no AI drafting). `GET /api/types` returns one type, `aiDraft: false`. The walk went Home → form. The test guide (F01 "press Start an IT request, then Start the questions") is stale. Left over: the push navigation (A11). |
| (b) | The requester gets one question per page | **Rejected** | The round 1 view is `{kind:'paged', chunkBy:'pageGroup'}`: 5 pages plus Check. Page 1 showed 4 questions, page 3 showed 3. Left over: page names from the first question, and the Unsure note repeated in every help (A11). |
| (c) | The narrative and the problem ask the same thing | **Confirmed in part** | Narrative first and optional; problem required; seed E1 says the same thing twice. ARCH §4.1 fixes only the id. Checks read every requester text answer (`descriptionTexts` in `shared/src/engine/checks/answerChecks.ts`), so moving the narrative loses nothing for checks or the similar-request index. Kept, moved, renamed (A11). |
| (d) | The reviewer path has needless steps (Assign, open "Work on", Mark answered, tick box) | **Confirmed in part** | "Assign to me" is not required (`backend/src/usecases/review/assign.ts`, D-45): rejected as a step. "Work on" starts open: rejected, but it closes on completion: confirmed in code (A3). "Mark answered" does nothing visible for IT request and is silently needed for insights: confirmed (A1). The tick box doubles the button: confirmed, needs a decision (B1). New: reviewers land on the wrong page (A5). |
| (e) | The coordinator workspace is cluttered | **Confirmed** | E6: privacy line with nothing editable; 11 empty disclosures, 9 of them never able to hold anything; request text at the bottom of the rail; "IT domain needs 9" with 6 "Not needed", each saying "You cannot save these answers now. You don't have access to do this." and "For ITR-2026-0003". |
| (f) | Labels repeat or contradict | **Confirmed** | "With the intake team" next to "With IT domains" (Home, Sent, request page). Block reason twice on the domain page. "For <ref>" footers. Routing reasons that repeat the question in brackets. "Marked answered. The submitter can now see these answers." when they cannot. Stage id "triage" in a message. Queue "Waiting for the domain reviewers" when all signed. Sent page says "at the same time" twice. PM reason with nested brackets: "(2 other IT domains are involved (2 or more adds Project Management))". Stage text says "IT teams", the rest says "IT domains". |
| (g) | Controls that can never work are shown | **Confirmed** | "Draft answers with AI" disabled on every domain page because `backend/src/usecases/doors/view.ts` sends a not-set-up reason instead of leaving the action out. "You cannot save these answers now" on requirements that do not apply. Kept: the blocked forward steps (safeguard 8), because the person can act on their reason. |
| (h) | Some actions live on another page or lead nowhere | **Confirmed** | Send to governance and Record decision are only on the governance page; Next steps hides them (`OTHER_SCREENS`). In domain review a kept check offers "Change the routing", which policy refuses. |

## 4. LIST A: do now

Each item stays inside the safeguards of §1 and needs no new Director decision. Where an item changes an earlier architecture choice (not a D-number), it says so; that note is part of the item.

### A1. Door answers are final on save where the requester cannot read them; no "Mark answered" there

- Steps: D1 6, D2 7. Before → after: D1 8 → 7, D2 16 → 15 (this item alone).
- Principle: simplicity, no irrelevant information (L2.5, `test1_notes/notes_U2.md`); memory-lapse slips and supergoal kill-off (L2.6 `test2_notes/notes_U2.md`; R3.6 `test2_notes/notes_U3.md`).
- On screen: on a door requirement whose `settings.submitterSees` is `'nothing'` or `'status'`, the "Mark answered" button is gone. The line under the questions reads: "Saved as you go. Only staff can read these answers." Requirements with `'statusAndContent'` keep today's button and lines.
- Files: `backend/src/usecases/doors/answers.ts` (`commitNow` is also true when the requirement's `submitterSees !== 'statusAndContent'`), `frontend/src/components/doors/AppDoorQuestions.tsx` (read `requirement.settings.submitterSees`, already in the API via `StripRequirement`), tests next to both. Add one line to `docs/architecture/ARCH-door-requirements.md` where layering is described (line 395 and 949): "Staff writes are layered only where the request owner may read the content."
- Must stay: D-41 layering for the root answers and for every `statusAndContent` requirement; D-60 shared questions; conflict handling and `baseRevs`; sign-off gating; the audit event (it records `commit: true`). Who may read door answers does not change.
- Acceptance: (1) backend test: a reviewer save on a `status` requirement without `commit` lands in `visibleAnswers`, and `committedAnswers` returns it; (2) the same save on a `statusAndContent` requirement does not; (3) UI test: no "Mark answered" button on a `status` requirement; the button and its two lines are unchanged on `statusAndContent`; (4) `insightSections` for a request whose reviewer only saved and signed off includes that domain's answers.
- Data-driven: keyed on the requirement setting, never on a type id.

### A2. No dead "Draft answers with AI" button

- Steps: none (reading). Removes one disabled control and one sentence from every domain page where drafting is not set up.
- Principle: simplicity (L2.5); a control is shown disabled only when the person can do something about the reason (HCI-RULES Constraints, read with L2.5 constraints).
- On screen: where AI drafting is not set up for the requirement, the button and "AI drafting is not set up for this IT domain requirement." are not shown. Where it is set up but blocked (for example, no permission), the disabled button and its reason stay.
- Files: `backend/src/usecases/doors/view.ts` (leave `out.aiDraft` undefined when not set up, instead of a not-allowed result), its test. `AppDoorQuestions` already hides the button when `aiDraft` is absent (`ai && aiState`); add a test there in A1's task.
- Must stay: the server still refuses a draft request where drafting is not set up.
- Acceptance: the doors view for a requirement with no draft task has no `aiDraft` field; the domain page shows no "Draft answers with AI"; a requirement with a draft task and a permission block still shows the disabled button with its reason.

### A3. A disclosure never closes under the person

- Steps: D1 5, D2 6. Before → after: −1 each.
- Principle: tolerance and feedback (L2.5); the interface must not change state the person did not ask for (L2.2).
- On screen: "Work on <requirement>" stays open after the last required answer is saved. Its badge turns "Complete" as today.
- Files: `frontend/src/components/common/AppDisclosure.tsx` and its test. Rule: `defaultOpen` sets the starting state; if it later turns true and the person has not toggled, open; if it later turns false, do nothing. General fix: the prop's name and the comment on `HelpOpenContext` already promise a starting state only.
- Must stay: disclosures that open when their content arrives (for example "Domain sign-offs" opens when a comment exists) still open.
- Acceptance: test renders `defaultOpen` true then false: still open. Test renders false then true, untouched: opens. Test renders false then true after the person closed it: stays closed.

### A4. The checklist says each thing once

- Steps: none (reading). Domain page −2 lines; coordinator tab −6 rows of noise on E4.
- Principle: good representations exclude extraneous details (L2.6 `test2_notes/notes_U2.md`); one standing message said once (DESIGN-SYSTEM).
- On screen:
  - The top "Not ready yet" warning is not shown on the domain page; the reason stays once, beside "Sign off for <Domain>" ("Sign-off is blocked: …"). The coordinator's "IT domain needs" tab keeps the warning (it has no sign-off button).
  - The footer "For <reference>" is removed everywhere; the page header names the request.
  - Requirements in state "Not needed" fold into one line at the end: "Not needed for this request (6): Security, Legal, …" with a disclosure listing each with its reason. They no longer say "You cannot save these answers now. You don't have access to do this."
- Files: `frontend/src/components/doors/AppDoorChecklist.tsx`, `frontend/src/components/doors/DoorWork.tsx` (a prop such as `blockedSummary: 'top' | 'none'`), their tests.
- Must stay: every applicable requirement, its state in words, "Waive…" where allowed, and the blocked reasons where an action is blocked.
- Acceptance: domain page shows the sign-off block text exactly once; no "For ITR-" text on the page; E4 tab shows 3 requirement rows plus one "Not needed for this request (6)" line, and no "You cannot save these answers now" text.

### A5. Domain reviewers land on their work

- Steps: D1 1, D2 1. Before → after: −1 each (per session).
- Principle: gulf of evaluation and honest system state (L2.2; perceptibility L2.5).
- On screen: a person with at least one IT domain and no intake coordinator or admin role lands on "Domain queue" (the page they open today from the menu). Home stays in the menu. On Home, "Waiting for you" lists one row per domain with work: "1 request is waiting for Data review" with the link "Open the Data queue". "Nothing is waiting for you." shows only when that count is 0 and nothing else waits.
- Files: `frontend/src/pages/Landing.tsx`, `frontend/src/pages/Home/Home.tsx`, `frontend/src/pages/Home/WaitingForYou.tsx`, their tests. Use the domain stage counts the Domain queue page already reads.
- Must stay: intake staff land on the Work queue; requesters land on Home; a reviewer can still start a request from Home.
- Acceptance: test with roles `['submitter','domain:data']` lands on the Domain queue; with `['ba']` on the Work queue; with `['submitter']` on Home. Home for reviewer-data with 1 waiting shows the row and not "Nothing is waiting for you."

### A6. Domain page: decide fit where the reason is; call the request "The request"

- Steps: D3 same count (3), no scroll to the bottom. D1 3 same count, clearer label.
- Principle: mapping and structure (L2.5: related things together); label following (R3.6).
- On screen:
  - "Why <Domain> was asked" holds, under the reason, the secondary button "Not for <Domain>? Flag as misrouted…". It opens today's dialog. The bottom panel "Not the right IT domain?" goes.
  - The request disclosure on this page reads "The request (22)", not "Your request (22)".
  - Order: Why <Domain> was asked → The request → Files → Past requests <Domain> reviewed → What <Domain> needs → (AI analysis and brief, where shown) → Your sign-off → Other IT domains.
- Files: `frontend/src/pages/DomainReview/DomainReview.tsx` and its test. `frontend/src/components/flags/AppFlagMisrouted.tsx` only if its trigger label needs a prop.
- Must stay: the flag dialog, its reason and its confirm text; flag blocks governance until resolved (D-46); "Assign to me" (optional, D-45).
- Acceptance: the flag button is inside the "Why <Domain> was asked" region; there is no "Not the right IT domain?" heading; the disclosure text is "The request (n)"; sign-off block text appears once (with A4).

### A7. Requester: one list of IT domains with status and reason

- Steps: R3 5, 6 merged into 3. Before → after: R3 3 → 1.
- Principle: make relationships explicit and bring objects and relationships together (L2.6); gulf of evaluation (L2.2). Benchmark: GitHub required checks (one row per check: name, state, details).
- On screen: one panel, open, replacing "What the IT domains are doing", "Which IT domains are involved, and why" and "Domain sign-offs":
  - Heading: "IT domains working on this: <k> of <n> signed off".
  - One row per routed domain: domain name; status in words ("Signed off on 12 November", "Working on it", "Not started"); "Why: <routing reason>"; the sign-off comment when there is one; "Sign-off withdrawn: <reason>" when withdrawn.
  - Under the rows: a closed disclosure "Not involved (<m>)" with each domain and its reason (D-24 shows every reason).
  - `AppNeededFromYou` keeps only work the requester must do. Rows the requester only watches move into this panel.
- Files: `frontend/src/pages/Submission/SubmissionDetail.tsx`, new `frontend/src/components/submission/AppDomainProgress.tsx`, `frontend/src/components/doors/AppNeededFromYou.tsx`, tests.
- Must stay: the requester sees status only for IT request door work (`submitterSees: 'status'`); sign-off comments as today; nothing staff-only reaches the requester's browser (the submitter projection does not change).
- Acceptance: on E2 the page shows exactly one list of the 8 domains, open, with heading "IT domains working on this: 0 of 8 signed off"; no domain name appears in more than one row of the page outside "Not involved"; on E4 the heading reads "3 of 3 signed off" and each row shows its comment.
- Data-driven: rows come from the routing result and the doors overview; nothing names IT request.

### A8. One rule for "who has it now"

- Steps: none (fixes a contradiction on R3 and the Sent page).
- Principle: consistency (L2.5); one representation of state (L2.6).
- On screen: one helper decides the holder everywhere: the named assignee when there is one; otherwise by the stage's `owner`: `routedDomains` → "The IT domains", `ba` or `admin` → "The intake team", `submitter` → "You". On Home, the row meta drops "With …" when nobody is named (the badge already says the stage). On the Sent page the sentence "Each one works on its part at the same time" appears once.
- Files: new `frontend/src/components/submission/holder.ts`, `frontend/src/pages/Submission/SubmissionDetail.tsx`, `frontend/src/pages/Intake/Sent.tsx`, `frontend/src/pages/Home/YourRequests.tsx`, tests.
- Must stay: named assignees still show.
- Acceptance: E2 as sam-ortiz: Home row has no "With the intake team"; request page "Who has it now: The IT domains"; Sent page for a routed request says "Who has it now: The IT domains" and contains "at the same time" once. E6: "The intake team".

### A9. Coordinator workspace and queue say what matters

- Steps: G0 1 merged (5 → 4); G0 2 and G1 2 same count, found in Next steps. C1 same count, less reading.
- Principle: discoverability (L2.5); emphasize essential content, minimize clutter (L2.4); gulf of evaluation (L2.2). Benchmark: Linear triage (the issue text in the main column, actions beside it).
- On screen:
  - "Answers so far" leaves out views whose questions are all `scope: 'door'`.
  - When no view is editable for this person in this stage, the main column starts with the request, open, titled "The request", and the privacy line is not shown. The rail no longer repeats it.
  - The tab reads "IT domain needs (<applicable count>)".
  - Next steps shows `toGovernance` and `recordDecision`, when allowed, as links: "Send to governance…" to `/submissions/<id>/governance#send` and "Record the decision…" to `#record`. "There is no step to take from here." shows only when no step at all is allowed.
  - Queue, stage owned by `routedDomains`: when every routed domain has signed off and no misroute flag is open, the row says "Every IT domain has signed off. Ready for governance." An open kept check still comes first, as today.
  - Policy message: "Routing can only be changed at the stage "<stage label>"." (for IT request: "With the intake coordinator").
- Files: `frontend/src/pages/Workspace/WorkspaceLoaded.tsx`, `frontend/src/components/reviewer/AppWorkspaceSteps.tsx`, `backend/src/usecases/workspace/queue.ts`, `shared/src/policy/policy.ts`, tests. `frontend/src/pages/Governance/Governance.tsx` only to add the two anchor ids.
- Must stay: the workspace stays staff-only; routing panel rows and reasons; the blocked "Send to domain review" with its reason; the governance page stays the place where the body is chosen and the decision recorded.
- Acceptance: E6 workspace has no "<Domain> questions" disclosure, no privacy line, and the request text in the main column. E4 Next steps has "Send to governance…" linking to the governance page. Queue in "In domain review" shows "Every IT domain has signed off. Ready for governance." for E4 and "Waiting for the domain reviewers" for E2. No message contains `"triage"`.

### A10. Adding a domain from a kept check closes that check

- Steps: C2 4 merged into 3. Before → after: C2 4 → 3.
- Principle: supergoal kill-off (R3.6 `test2_notes/notes_U3.md`): close the loop for the person.
- On screen: after "Add <Domain>…" from a kept check succeeds, that check leaves the panel and the panel says "<Domain> added. This check is closed." Dismiss stays for checks the coordinator rejects.
- Files: `frontend/src/components/routing/AppKeptChecks.tsx`, `frontend/src/pages/Workspace/WorkspaceLoaded.tsx` (after the add succeeds, call the existing dismiss for that question), tests. Owned by the same task as A9 because both touch `WorkspaceLoaded.tsx`.
- Must stay: the add needs its reason; only the check that offered the button closes; the History shows both events.
- Acceptance: test: add from a kept check → one routing override event, one dismiss for that question id, the queue's kept-check count drops by one.

### A11. Requester form: say it once, name pages by content, send to where it goes, no second draft

- Steps: R1 count stays 21; the duplicate narrative (the 22nd in practice) goes; 12 repeated help sentences, each behind a click, become 3 visible lines.
- Principle: mapping (L2.5); feedforward (L2.2); recognition over recall and minimize clutter (L2.4); designing for error (R2.6).
- On screen:
  - `basics.ideaNarrative` moves to the end of page 2 (pageGroup `aboutOutcome`, after "Needed by"). Label "Anything else the reviewers should know?", shortLabel "Anything else", help "You do not have to fill this in. Add anything the questions above did not cover. Do not include patient details." Id unchanged.
  - Page names in the step bar come from a new optional `pageLabels` map on the paged layout: `aboutRequest` "Your request", `aboutOutcome` "Outcome", `services` "IT services", `design` "Design and data", `newAndEffort` "New work, AI and effort". "Check" stays.
  - The three Part B sections get `intro: 'Choose Unsure if you do not know. A specialist will check.'`. The paged layout shows a section's intro at the top of a page whose first question starts that section. `UNSURE_HELP` is no longer appended to each help.
  - Send button: when the type routes at Send (`routingConfirmation: 'none'`), "Send to <n> IT domains" when the preview routes 1 or more ("Send to 1 IT domain" for one), else "Send to the intake coordinator". Other types keep "Send to the intake team".
  - Stage texts use "IT domains", not "IT teams" (`draft` and `domainReview` `whatHappensNext`).
  - The start redirect uses `navigate(…, { replace: true })`.
- Files: `shared/src/definitions/types.ts` (`PagedLayout.pageLabels?: Record<string, string>`), `shared/src/lint/` (a key of `pageLabels` must be a pageGroup of the view; add a rule and fixture), `shared/src/definitions/seed/itRequest.ts`, `frontend/src/components/layouts/chunking.ts`, `frontend/src/components/layouts/PagedLayout.tsx`, `frontend/src/pages/Intake/IntakeForm.tsx`, `frontend/src/pages/Intake/IdeaStart.tsx`, tests. Publish as a new definition version; requests already started keep theirs (D-28).
- Must stay: every required question and its order within routing; the narrative stays in the AI source text and the similar-request index (ARCH-ai-assistance §2, `IT_REQUEST_INDEXED_QUESTIONS`); checks before Send; the step bar (D-52).
- Acceptance: E1-like draft: step bar reads "Your request, Outcome, IT services, Design and data, New work, AI and effort, Check"; the narrative is the last field of page 2 with the new label; each Part B page shows the Unsure line once at the top and no help contains it; check page button reads "Send to 3 IT domains" when the preview routes 3; after Start, browser Back lands on Home and the create call ran once (test the `navigate` call options). Definitions without `pageLabels` or section intros render as today.

### A12. Check page: one line for what is not known yet; plain reasons

- Steps: none (reading on R1 10).
- Principle: exclude extraneous details (L2.6); plain feedback (L2.5 feedback).
- On screen:
  - When some domains cannot be decided yet, the "Not known yet" block becomes one line: "We cannot show <n> IT domains yet. Answer the questions listed above and they will appear here." The error summary above still lists the missing answers.
  - The "two or more other domains" reason reads: "<n> other IT domains are involved, and <Domain> is added when <k> or more are." No reason string has brackets inside brackets.
- Files: `frontend/src/components/routing/AppRoutingSummary.tsx`, `frontend/src/components/routing/checkPageRouting.tsx`, `shared/src/engine/routing/reasons.ts` (line 86 and the wrapper that adds the outer brackets), tests, including tests in other files that assert the old reason text (see build plan rule 3).
- Must stay: staff views keep the per-domain "Cannot decide yet for <Domain>: waiting on …" detail (`route.ts` line 72 is unchanged).
- Acceptance: incomplete E1 check page shows one "We cannot show" line; the PM reason on E4-like answers contains no "((" and no "adds".

### A13. Update the test guide and design notes

- Steps: none. Keeps testers' step counts true (the guide still describes a start page and "Save answers").
- Files: `docs/demo/TEST-GUIDE-use-cases.html` (F01, F04, plus anything A1 to A12 changed), `docs/design/DESIGN-SYSTEM.md` (start page, "Mark answered" rule, Next steps links).
- Acceptance: a tester following F01 and F04 meets no control the guide names that is not on screen.

## 5. LIST B: needs the Director's yes

Each is one question. Recommendation first.

**B1. May the sign-off tick box go, so that the "Sign off for <Domain>" button alone records the sign-off?**
- Decision touched: REQ in scope "a sign-off control: checkmark plus comments (group 5)"; HCI-RULES "Slips vs mistakes [2.6]: confirmations guard reviewer slips".
- Gain: −1 step per domain per request (D1 5 → 4; E2: −8 per request).
- Risk: an action slip signs off by mistake. Already covered: the button is disabled until the required answers exist, it names the domain, and withdrawal with a reason stays open until the decision (D-27, an undo; R2.6 "make actions reversible").
- Recommendation: yes.

**B2. May the intake coordinator add an IT domain while the request is in domain review (add only; removal stays with the misroute flag)?**
- Decision touched: ADR-R7 and IR-16 (planned later), ARCH-intelligent-routing §3.7.
- Gain: C2 in domain review 8 → 3; C3 add in domain review 7 → 3; the kept-check dead end goes.
- Risk: governance waits for one more domain; domains that signed see a newcomer. The reason stays required and the History records it.
- Recommendation: yes.

**B3. May empty sections be hidden and named in one line ("Nothing yet: More information, Governance decision") instead of shown as "(0)" disclosures?**
- Decision touched: O-14 (open; today all are shown with "(0)").
- Gain: requester page −1 to −2 empty disclosures to read past; workspace −2.
- Risk: someone looks for a section that is not there yet. The one line names it.
- Recommendation: yes.

**B4. May "Add IT domains…" take several domains in one dialog with one reason applied to each?**
- Decision touched: HCI-RULES dynamic rule 5 and ARCH-intelligent-routing §3.10 (one override, one reason).
- Gain: C1 with k domains: 3k → k + 3 (2 domains 8 → 7; 3 domains 11 → 8).
- Risk: one reason for several domains is weaker audit evidence.
- Recommendation: yes, low priority.

**B5. May the governance decision date start as today's date, shown in words and editable?**
- Decision touched: no D-number; the Director removed a default decision elsewhere (commit 40806c8).
- Gain: G1 5 → 4.
- Risk: a meeting held on another day is recorded as today if the person does not look. The field would read "Date of the decision: 15 December 2026 (today). Change it if the body met on another day."
- Recommendation: yes for the date only. Body and decision stay without a default.

**B6. May a domain reviewer become the assignee automatically on their first save or sign-off, when nobody is assigned?**
- Decision touched: D-37 and D-45 ("Assign to me", does not lock).
- Gain: removes the optional "Assign to me" click; the queue stops saying "Nobody" while someone works.
- Risk: one accidental save names the wrong person. Nothing locks (D-45), and anyone can reassign.
- Recommendation: yes.

**B7. May a domain reviewer add another IT domain (N4)?**
- Decision touched: N4 in ARCH-intelligent-routing.
- Gain: removes a message outside the app when a reviewer sees a missing domain.
- Risk: more domains per request; overlaps B2.
- Recommendation: no for now; ask again once B2 is in use.

## 6. Build plan

Rules for every task:
1. Start after the builders now in `frontend/src/components/{doors,ai/brief,signoff,routing}/**` and `frontend/src/pages/{DomainReview,Intake,Workspace,Governance}/**` have finished.
2. Each task owns only the files listed. Tests next to an owned file belong to the task.
3. If a change breaks a test in a file the task does not own, stop and report it; the PM schedules the fix.
4. Load the `stack-conventions` skill. Use the `App*` wrappers and Griffel `makeStyles`/`tokens`; add no SCSS or CSS.
5. Keep behaviour data-driven: read definition settings, never a type id.

Order: largest saving on the most frequent task first (the domain reviewer runs D1 up to 9 times per request; then the requester).

| Task | Goal (one line) | Owned files | Acceptance | Saving |
|---|---|---|---|---|
| UX-1 | A1 + A2: door answers final on save where the requester cannot read them; no dead AI button | `backend/src/usecases/doors/answers.ts`, `backend/src/usecases/doors/view.ts`, `frontend/src/components/doors/AppDoorQuestions.tsx`, their tests, `docs/architecture/ARCH-door-requirements.md` (one line) | A1 and A2 criteria | D1 −1, D2 −1; insights get the answers |
| UX-2 | A3 + A4: disclosures never close under the person; checklist says each thing once | `frontend/src/components/common/AppDisclosure.tsx`, `frontend/src/components/doors/AppDoorChecklist.tsx`, `frontend/src/components/doors/DoorWork.tsx`, their tests | A3 and A4 criteria | D1 −1, D2 −1; reading |
| UX-3 | A5: reviewers land on the Domain queue; Home is honest | `frontend/src/pages/Landing.tsx`, `frontend/src/pages/Home/Home.tsx`, `frontend/src/pages/Home/WaitingForYou.tsx`, their tests | A5 criteria | D1 −1, D2 −1 |
| UX-4 | A7 + A8: one IT domains list for the requester; one holder rule | `frontend/src/pages/Submission/SubmissionDetail.tsx`, new `frontend/src/components/submission/AppDomainProgress.tsx`, new `frontend/src/components/submission/holder.ts`, `frontend/src/components/doors/AppNeededFromYou.tsx`, `frontend/src/pages/Intake/Sent.tsx`, `frontend/src/pages/Home/YourRequests.tsx`, their tests | A7 and A8 criteria | R3 3 → 1 |
| UX-5 | A9 + A10: coordinator workspace, Next steps links, queue "Ready for governance", stage label in policy text, kept check closes on add | `frontend/src/pages/Workspace/WorkspaceLoaded.tsx`, `frontend/src/components/reviewer/AppWorkspaceSteps.tsx`, `frontend/src/components/routing/AppKeptChecks.tsx`, `backend/src/usecases/workspace/queue.ts`, `shared/src/policy/policy.ts`, `frontend/src/pages/Governance/Governance.tsx` (anchor ids only), their tests | A9 and A10 criteria | G0 5 → 4, C2 4 → 3 |
| UX-6 | A6: domain page order, flag beside the reason, "The request" title | `frontend/src/pages/DomainReview/DomainReview.tsx`, `frontend/src/components/flags/AppFlagMisrouted.tsx` (if needed), their tests | A6 criteria | D3 search removed |
| UX-7 | A11: form page names, narrative last, Unsure once per page, Send label, replace on start | `shared/src/definitions/types.ts`, `shared/src/lint/**` (new rule and fixture only), `shared/src/definitions/seed/itRequest.ts`, `frontend/src/components/layouts/chunking.ts`, `frontend/src/components/layouts/PagedLayout.tsx`, `frontend/src/pages/Intake/IntakeForm.tsx`, `frontend/src/pages/Intake/IdeaStart.tsx`, their tests | A11 criteria | R1 duplicate long text avoided; 12 help repeats → 3 lines |
| UX-8 | A12: check page one line; plain routing reasons | `frontend/src/components/routing/AppRoutingSummary.tsx`, `frontend/src/components/routing/checkPageRouting.tsx`, `shared/src/engine/routing/reasons.ts`, their tests, and other tests that assert the old reason text (by PM assignment) | A12 criteria | R1 check page reading |
| UX-9 | A13: test guide and design notes; recount the steps in §8 on the running app | `docs/demo/TEST-GUIDE-use-cases.html`, `docs/design/DESIGN-SYSTEM.md`, `docs/design/UX-STEP-AUDIT.md` (§8 only) | A13 criterion; §8 numbers match a walk | none |

Parallel and sequence:
- Wave 1, in parallel (owned files are disjoint): UX-1, UX-2, UX-3, UX-4, UX-5.
- Wave 2: UX-6 after UX-1 and UX-2 (the domain page shows their results). UX-7 can run beside UX-6 (disjoint files).
- Wave 3: UX-8 after UX-7 (both change text that the same intake tests may assert).
- Wave 4: UX-9 last.
- LIST B items, once approved, become tasks after wave 4. B1 touches `frontend/src/components/signoff/AppSignOffField.tsx`; B2 touches `shared/src/policy/policy.ts` and `frontend/src/components/routing/**`, so B2 runs after UX-5 and UX-8.

## 7. What could not be verified

- Browser Back after Start creating a second draft: read from code (`IdeaStart` push navigation and a per-mount `opened` ref). Not tried, because it would create data.
- "Work on <requirement>" closing when the last answer is saved: read from code (`AppDoorChecklist` and `AppDisclosure`). Not tried, because it saves data.
- The AI draft, the domain brief, past comparisons and combined insights on screen: the running backend is one commit behind. Read from code and ARCH-ai-assistance only. D2 counts assume one "Use" per suggestion and one "Add to my sign-off note" per point, as the code shows.
- Any flow that changes data: Send, Sign off, Withdraw, Dismiss, Flag, Add or Remove a domain, Send to domain review, Send to governance, Record decision. Counted from the dialogs' code, not clicked.
- Whether "Back to the intake coordinator" from domain review keeps sign-offs and door answers. This changes the real cost of C2 and C3 in domain review (counted as 8 and 7).
- The check-page answer-check flow (kept or changed answers): from code only.
- The requester's "More information" reply flow and the coordinator's misroute-flag resolution: not walked.
- What REQ means by "checkmark" in "checkmark plus comments (group 5)": the tick box, or the sign-off mark. That is why B1 is a question.
- Time on task: no user was timed. All numbers are action counts, not measured times.

## 8. Summary

Steps as defined in §0. Minimum path, IT request.

| Task | Steps today | After LIST A | After LIST A + B |
|---|---|---|---|
| R1 Requester: Home to sent | 21 (22 in practice with the narrative first) | 21 | 21 |
| R2 Requester: back to a draft | 1 + rest | 1 + rest | 1 + rest |
| R3 Requester: where is my request | 3 | 1 | 1 |
| C1 Coordinator: nothing routed, add 2 domains, send | 8 | 8 | 7 (B4) |
| C2 Coordinator: kept answer, triage | 4 | 3 | 3 |
| C2 Coordinator: kept answer, domain review | 8 | 7 | 3 (B2) |
| C3 Coordinator: change routing, triage | 3 | 3 | 3 |
| C3 Coordinator: add a domain, domain review | 7 | 7 | 3 (B2) |
| D1 Reviewer: queue to signed off (1 question) | 8 | 5 | 4 (B1) |
| D2 Reviewer: AI draft (6 questions) and brief (2 points) | 16 | 13 | 12 (B1) |
| D3 Reviewer: flag as misrouted | 3 | 3 | 3 |
| D4 Reviewer: withdraw sign-off | 3 | 3 | 3 |
| G0 Coordinator: find the ready request, send to governance | 5 | 4 | 4 |
| G1 Governance: record the decision | 5 | 5 | 4 (B5) |

Per request with 8 routed domains (E2), the reviewers' D1 total goes from 64 steps to 40 with LIST A, and to 32 with LIST A + B. The requester's path keeps its length: every required step there guards routing or sending. LIST A removes the duplicate narrative, the repeated help text and two wrong labels from it.
