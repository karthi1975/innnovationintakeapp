# ARCH-all-screens

> Source: `docs/requirements/REQ-innovation-intake-app.md`, decisions **D-90 to D-96**, open points O-37, O-38 and O-39. Look and behaviour: `docs/architecture/WIREFRAME-all-screens.html` ("the mock-up", approved in D-96). Built on `docs/architecture/ARCH-evidence-desk.md`.
> Date: 2026-12-23. Status: **approved (D-97)**. The five questions at the end stay open.
> Read against the working tree at `b7f9e3c` on `evidence-desk`, with other people's uncommitted work in it. T18 (the review page) was not finished.

How sure: **[code]** read in the source. **[run]** taken from a recorded run (`frontend/e2e/baseline.json`). **[unverified]** not checked. I ran no test and opened no browser for this document.

## Problem & scope

The review page has the calm design. Every other screen still has the old one: a queue that shows one stage at a time and does not say who is awaited, a coordinator page with tabs and dialogs, and governance on a page of its own with the request out of sight. This work brings every other screen to the approved mock-up.

**In scope:** work queue, domain queue, coordinator page, governance, Home, request page, form, check, reply, sent, admin (types, editor, versions, sponsors), sign-in, plain pages, command bar.

**Not in scope**

- The review page itself (T18). It only gets the leave warning.
- `DescribeIdea` and `IdeaStart`. They are off for IT requests, and the mock-up does not show them.
- The PDF, viewing a file, adding a sponsor and viewing an old version. The mock-up says they stay as they are.
- Any change to workflow, roles, stored answers or prompts.
- Phones as a first target. O-39 stays open: one column works, and the desktop is designed first.
- O-37 and O-38 stay open. The pages keep today's defaults: all four outcomes close as "Decided", and no note is recorded.

**Must hold**

- D-95: calm, short, one strong action per page, each fact said once.
- Everything works with AI off.
- Access is decided in the Lambda handler.
- API changes only add. No typed text or quote goes into an address, a log or browser storage.
- No function that exists today is lost (see "Functions the mock-up does not show").

### What the mock-up needs, checked in the code

| The mock-up shows | In the code today | Verdict |
|---|---|---|
| State of each needed domain, per queue row | Not sent. A row has `routedDomains` (ids only). The server already loads each domain-review request to work out "ready" **[code]** | Small optional field. No extra read there. One more load per row in the other stages |
| Who is awaited, and the oldest wait | Not sent. Each review stores `openedAt` **[code]** | Same field |
| "Needs you" and "Waiting on others" across stages | Not possible with today's route: it reads one stage, one page at a time **[code]** | **New work:** one read route (ADR-S1) |
| A short label per question | **Exists.** `Question.shortLabel`, 24 characters at most. Every request question of the IT request has one, since 2026-12-15 **[code]** | Nothing to add. Fall back to the full question (ADR-S4) |
| The answer that made a domain necessary | The rule engine gives it, and staff and requesters already receive what it needs **[code]** | No field. One shared function (ADR-S3) |
| "The answer and the text disagree" | Exists: `WorkspaceView.keptChecks`. Closing it is `dismiss` **[code]** | Nothing |
| "It is not for them": remove or keep, with a reason | Exists **[code]** | Nothing |
| Several domains added with one reason | Exists **[code]** | Nothing |
| Undo of the last step | Exists for request information, start assessment and disqualify, with a reason, for the same person, until something else happens **[code]** | Show it only there. "Send to domain review" and "Send to governance" cannot be undone |
| Undo of "Assign to me" | Exists: assign with `oid: null` **[code]** | Nothing |
| The exact differing words of two domains | Exists: `committeeSummary` version 2 keeps two quotes per difference. It passed its evaluation on the University endpoint **[code]**. No evaluation on the hosted provider is recorded in `EVAL-ai-real-runs.md` | AI part, wave 8 |
| Follow-up questions drafted by AI | Built, but not switched on for the IT request, and no evaluation is recorded **[code]** | AI part, wave 8 |
| "Summary by AI" of one request | **Does not exist.** The only summary runs at governance | New AI task and evaluation. Question 5 |
| Similar requests with a reason | Exists: shared phrases, rare words or two excerpts **[code]** | Nothing. The hosted site matches words only (D-84) |
| Versions with who, when and a note | Exists **[code]** | Nothing |
| "Try this rule" on past requests | Does not exist. `explain` tests one condition on sample answers | **New work:** one read route (ADR-S9) |
| Sponsors active or inactive | Exists, and is reversible **[code]** | Nothing |
| Domain progress and outcome per request on Home | Not sent. A row has the stage only | Small optional fields. One load per row |
| "Answer n questions" on Home | Not sent | Small optional field |
| "n questions left" on a draft | Home already reads each draft (`useDraftResumes`) | Count it there. No field |
| "Asked 3 days ago" on the request page | `domainReviews` for the requester has no opening date | Small optional field |
| The name of the governance body before the decision | Held back from the requester until the decision **[code]** | Question 2 |

### Functions the mock-up does not show

These work today and must stay reachable. They go in the "Details" corner, under "Other actions", unless the table says otherwise.

| Function | Where it goes |
|---|---|
| Back to the intake coordinator (from domain review) | Coordinator page, "Other actions" |
| Move to another version (admin) | Coordinator page, "Other actions" |
| IT domain needs: waive, track an outside form, record kept elsewhere | Coordinator page, a fold "What the IT domains need (n)" at the end of the work pane |
| Forms the coordinator fills in (round 2 and 3 of older types), carried answers, "Mark answered" | Coordinator page, in the work pane above "IT domains", only when the stage has a form |
| Confirm routing (types that ask for it) | The routing panel of today, for those types only |
| Confirmed scores (types with a rubric) | Governance, a fold |
| "Needed from you" (domain work a requester does) | Request page, above the picture |
| A reviewer's finished requests | Domain queue, a fold "Finished", read when opened |
| Editor: search, pages, rubric, library import, sample answers | Where they are today |
| Request types: several types | The type switch stays, and is drawn only when there is more than one |

## Approach

```
                          shared, pure
   domainStates(def, request, doors)      decidingAnswers(def, answers)      computeRouting (exists)
        |                    |                     |          |                      |
   work queue route     workspace view        every "why"   rule trial <-------------+
   domain queue route   Home list (counts)
        |
        v
   screens, all built from the same parts

   AppReviewDesk (exists)   two panes, or one column
     |- request pane        AppRequestPane > AppRequestReader (exists)
     |- work pane           what to settle, who has it, what was said
     |- foot                one step, and one sentence with what it records

   AppDomainBars    how far, without names        AppDomainFacts   why, and who has it
   AppReasonStep    a reason, in place            AppDoneNote      what was just done, with Undo
   UnsavedGuard     one leave warning per page    AppDetailsCorner everything one press away
```

### Reused as it is

`AppReviewDesk`, `components/evidence/**`, `AppAiDraft`, `judgeReads` and `ReReadNotice`, `AppSignOffField`, `AppSimilarRequests`, `AppMatchReason`, `AppFilesDisclosure`, `AppPagination`, `AppMessageBar`, the export parts, `useAutosave`, `useDraftEditor`. No second copy of any of them.

### New shared parts

Each has one job.

| Part | Owns | Does not own |
|---|---|---|
| `shared/src/engine/progress` | The state of each needed domain. Pure | Who may see it |
| `shared/src/engine/routing/decidingAnswers.ts` | Which answers decided a domain. Pure | Words on screen |
| `components/progress` | The five shapes, the bars, the state words | Reading data |
| `components/queue` | The list, arrow keys, the blocks on a narrow screen | Which request needs whom (the server says) |
| `components/request/AppRequestPane` | Short or full questions | Finding and marking words |
| `components/request/AppDetailsCorner` | The corner box | What is in it |
| `components/domainFacts` | The box behind a domain's name | Routing rules |
| `components/reviewer/AppReasonStep` | A reason, the sentence, the button, Cancel | The call to the server |
| `components/layout/unsaved` | One leave warning for the page | Saving |
| `components/common/AppDoneNote` | "What was just done", with Undo | Whether undo is allowed |

## Screens

"States" lists only what is special. Every screen also has: loading ("Loading the queue…", a still picture of lines), failed ("We could not load the queue. Check your connection. Nothing you did was lost." and "Try again"), and a failed re-read (`ReReadNotice`, the page stays).

### 1. Work queue (`/`) and domain queue (`/domains`)

| | |
|---|---|
| Parts | `AppQueueBoard` from 1024 x 660 with a preview pane, `AppQueueBlocks` below that. `AppDomainBars` per row |
| Data | Coordinator: the new work list. Reviewer: today's domain queue, three reads (awaiting, needs another look, signed off), merged. Preview: the request and the workspace view or the review, read when a row is selected |
| Order | "Needs you", then "Waiting on others". Oldest first in each. 25 rows each, then Previous and Next (D-52) |
| One strong action | The next step of the selected request. "Assign to me" is quiet, with Undo |
| Keys | Up and Down move, Enter opens |
| Empty | "Nothing is waiting. New requests that need you appear here." "Nothing needs you right now." "Nobody else is holding a request." |
| Blocked | None. A row that waits says for whom |
| Too many | "Showing the 200 oldest." |
| Read-only | A signed-off request opens to read |
| AI off | Complete. Nothing here comes from AI, except a check the AI raised before Send, which is stored |

A row never says "late": no time limit was agreed.

### 2. Coordinator page (`/submissions/:id/workspace`)

| | |
|---|---|
| Parts | Desk 2/5 and 3/5. Left: `AppRequestPane`. Right: `AppSettleFirst`, `AppDomainRoutes`, `AppAddDomains`. Foot: `AppStepFoot`. Corner: similar requests, files, history, PDF, other actions |
| Data | `GET submissions/{id}`, `GET …/workspace` (with the new `domains`), the pinned definition, `GET …/doors` |
| One strong action | The first thing that is due: settle, else the step of the stage |
| Triage | Domains with "Not sent yet", or "Who should review it?" |
| More information | What was asked, and by whom. The foot says who is awaited, with Undo when allowed |
| Domain review | Domains with state and reason. Foot: body, then "Send to governance" |
| Blocked | The button stays in view and unavailable. One sentence beside it: "First, settle the answer above.", "First, decide about Innovation." or "Waiting for Security and 2 others, 5 days." |
| Governance, decided | A link to the decision, or the decision in one line |
| Changed by someone else | Today's notice with "Reload". Typed text stays |
| Read-only | A reviewer or requester gets "You cannot open this page" (server answers 403) |
| AI off | Complete |

### 3. Governance (`/submissions/:id/governance`)

| | |
|---|---|
| Parts | Desk 3/5 and 2/5. Left: `AppDomainSaid` (each domain's comment, then its answers in a fold), the request in a fold. Right: `AppDecisionForm` |
| Data | The request, the pinned definition, today's peers from the review, `GET …/doors` for the answers, history for who recorded it |
| One strong action | "Record decision". It stays unavailable until an outcome is chosen, with "Choose what was decided." |
| Sentence | `Records "Approved" by EAC, 23 December 2026. Sam Ortiz reads it at once. Only an admin can reopen it.` |
| Decided | The outcome, the body, the date, who recorded it. Admin: "Reopen…" with a reason |
| Not yet | "Governance opens when every IT domain has signed off." |
| Blocked | A domain needs another look, or a flag is open: the sentence names it and links to the coordinator page |
| AI off | Complete. Today's insights panel stays in its place until wave 8 |

The form draws every question of the request's own governance form, in its own version. A request pinned to a version from before D-90 keeps the choices of that version, "Approved with conditions" and its text box included. Today's page draws only three questions by name, so on such a request that outcome cannot be recorded **[code; whether such a request is on the live site is unverified]**.

### 4. Home (`/home`, and `/` for a requester)

| | |
|---|---|
| Parts | One list in two groups, `AppDomainBars`, one line on where it is |
| Data | `GET submissions?scope=mine` with the new optional fields, `useDraftResumes`, the domain work of a reviewer as today |
| One strong action | The first thing that needs the person. "Start an IT request" is strong only when nothing does |
| Empty | "You have not sent a request yet." |
| Fields missing | The row shows the stage name as today |
| AI off | Complete. No AI on this page |

### 5. Request page (`/submissions/:id`)

| | |
|---|---|
| Parts | One line on where it is and what is next. `AppRequestLanes`: sent, one track per domain, then governance and decided. Folds: your answers, not needed, files, history |
| Data | The requester's view, with `openedAt` per review. The rules already sent for the check page give the answers behind each domain |
| One strong action | "Answer", only when something was asked. Otherwise none |
| Domain box | Why, from the requester's own answers. A domain that staff added: the reason the server sends. A domain AI added: the fixed words and the requester's own quote (D-81). Now: started or not. Signed off: the date and the comment |
| Never on it | An open flag, an unchecked draft, the AI's own sentence, a rule's text, a staff-only answer |
| Disqualified | "Not taken forward." and the reason |
| AI off | Complete |

### 6. Form, check, reply, sent

| Page | Parts and data | States |
|---|---|---|
| Form | The list of parts (from the page labels), all questions of one part on one page, "Why we ask" behind a small icon. Foot: Continue, Back, Finish later | "3 questions still need an answer." and "Answer this question to continue." at each. Saved time in words. Saving failed: today's words and "Try again" |
| Check | Left: the word check, then "Where it goes" with each answer changeable in place. Right: the other answers | "First, answer what is missing." "First, check the answer above." After a change: "Now also Legal." with Undo. The button names the number of IT domains |
| Reply | The message, the questions asked again with the old answer, the follow-ups, the reply, on one page | "Answer every question to send." Nothing asked: today's notice |
| Sent | Tick, reference number, bars, one line on who has it, "See this request" | Still a draft: today's notice |

With AI off all four are complete. The word check is code, not AI.

### 7. Admin

| Page | Parts and data | States |
|---|---|---|
| Request types | One line per type: version and number of changes in the draft | No version yet: "Not ready yet." |
| Editor | Outline, editor, and four tabs: "Try this rule" (rules only), Preview, Checks, Changes. Foot: "Publish…" opens the sentence in place, with the note | Errors: publish is unavailable with the reason. Warnings: must be ticked, as today. Edited by someone else: today's bar |
| Try this rule | The new trial route, 600 ms after an edit is saved | "None of the 24 past requests would change." No sent request: "There are no sent requests to try it on." Failed: the rest of the editor works |
| Versions | The newest five in a box: who, when, note. "All versions" opens today's page | No note: "No note." |
| Sponsors | A list with Active or Inactive and "Make inactive", with Undo | "No sponsors yet. Nobody can send a request until one is added." |

AI is not used on any admin page.

### 8. Sign-in, plain pages, command bar

Sign-in keeps its behaviour (D-87) and gets the calm look. Plain pages: "You cannot open this page" and "We could not find that page", with one way back. The command bar is for staff and reviewers only, opens with Ctrl K or ⌘K, and has groups in this order: "On this request", "You can do now", "Requests", "Pages".

## Key decisions (ADRs)

### ADR-S1: The server says who needs what, in one read

**Options.** A: the browser reads the four stage queues and sorts them. B: one new route reads every open request of a type and groups them. C: store the group on the request and index it.
**Chosen: B.** `GET /api/queues/{typeId}/work`. It reads the stage index for each stage that has a queue, loads each request, and returns at most 200, oldest first.
**Why.** "All signed off" or "two answers disagree" is known only after the request is loaded, so A would show page 1 of each stage and call it the whole list. C is faster to read, but it must be rewritten by every change of a review, a flag, an answer or a domain's work. One missed write makes the queue wrong, and existing requests would need a one-time update.
**Cost.** About three reads per open request, 20 at a time. With 50 open requests that is 150 small reads. Speed on DynamoDB is **[unverified]**.
**Reverse if** a type has more than about 200 open requests, or the read takes over one second. Then C.
**Rejected too:** an endless page. D-52 stays: 25 per group with Previous and Next, in the browser.

### ADR-S2: Progress is one shape from one function

**Options.** A: each screen works out the state. B: one shared function, `domainStates`, used by every route.
**Chosen: B.** States: `signedOff`, `working`, `waiting`, `again`. `working` means the domain has saved an answer to its questions. A type without domain questions never shows `working`. "Who has it" is a separate fact, shown only to staff.
**Why.** Two screens must not disagree. The rule for `working` is the one the requester sees today, so nothing new is shown to them.
**Who gets what.** The coordinator: names, states, who has it, an open flag. A reviewer: names and states of the other domains, as the review page shows today, and no flags. A requester on Home: four numbers.
The bars always carry a sentence for screen readers: "5 IT domains: 1 signed off, 1 working on it, 3 waiting".

### ADR-S3: "Why" comes from the record, worked out once

**Options.** A: a new list of reasons on every route. B: a shared function over the definition and answers the reader already has. C: AI words.
**Chosen: B.** `decidingAnswers(definition, answers)` returns, per domain, the questions whose rule held and the answer. Screens turn them into "Hosted by the University: No".
**Why.** Staff already receive the answers and the whole definition. Requesters receive their answers and the rules without notes, for the check page. No field, no second truth.
**Limits.** A domain added by a person or by AI is not explained by a rule. Then the box shows the stored reason, or the stored quote. The function works on the answers now, like today's routing preview.
**Rejected: C.** A reason must be the record.

### ADR-S4: Short labels are already in the definition

**Chosen:** use `shortLabel`. When a question has none, show its full text. No code table by question id, and no new published version for this.
**Why.** A published version never changes, and the live site holds published versions. The labels were in the seed three days before the hosted site was decided (D-84), so its version should have them **[unverified on the live site]**. If it has not, the pages still work with longer lines.
Domain questions (the ones IT domains answer) mostly have no short label. Their full text is shown.

### ADR-S5: One frame for every two-pane page

**Options.** A: one frame per page. B: `AppReviewDesk` with two optional settings.
**Chosen: B.** `split` (2/5 or 3/5 for the left pane) and `startFooter` (a foot under the left pane, if a page needs it). The defaults draw the review page exactly as now.
**Size.** Two panes from 1024 x 660, as built. The mock-up says 600. The built number wins, because the foot needs the room.
**Below that:** one column. On the queue the preview is not drawn, and pressing a row opens the request. On governance the decision comes after what the domains said, with a link to it at the top.
Text boxes stay the same elements when the window changes size (ADR-E5).

### ADR-S6: A reason is given in place, and the sentence says what is recorded

**Chosen.** On the coordinator page, governance and publish, a step that needs a reason opens in place: the reason box, one sentence, the button, Cancel. Only one is open at a time. The page holds it as one value (`{ kind: 'none' | 'settle' | 'add' | 'ask' | 'end' | 'undo' | … }`), so two can never be open.
**Why.** A dialog hides the request the reason is about.
**The sentence is built from the values that are sent**, never written by hand beside them, and it must be true. Checked in the code: adding a domain in triage is not shown to the requester until it is sent, and adding one in domain review is, with the reason **[code]**.
**Dialogs stay** for: two people changed the same answer, leaving with unsaved text, and other pages.

### ADR-S7: One leave warning per page

**Known problem:** staff pages lose typed text without a warning when someone presses a link.
**Options.** A: the warning in each box. B: one guard per page, and boxes report to it. C: keep the text in browser storage.
**Chosen: B.** `UnsavedGuard` wraps a page. A box calls `useUnsaved(name, isUnsaved)`. The guard warns for links in the app and for closing the tab, and the words name what would be lost: "Your reason is not saved."
**Why.** The router accepts one blocker at a time **[from the library's documentation, unverified here]**, so A breaks when two boxes are open. C is not allowed.
The form's `LeaveGuard` becomes a thin user of the same part. Its behaviour does not change.

### ADR-S8: What the requester receives is decided on the server

**Rule.** No new requester field is worked out in the browser from staff data. Everything goes through `projectForSubmitter` or `listMine`, which copy field by field.
**New for the requester:** counts per state, the number of questions asked, the opening date per domain, and the outcome of a decided request. Each is something the request page already lets them see or count.
**Test.** One test per role asks every requester route for a request that has an open flag, an unchecked draft, a kept check, a staff-only answer and an AI-added domain, and searches the whole reply for those texts.
**Found while reading:** two older rules let AI-made text through. D-24 and D-49 let a requester read a confirmed score, and a summary once a coordinator confirmed it, and the server sends both **[code]**. The IT request has no scores, and its version 2 summary is for staff only, so nothing of this shows on IT requests. Other types can. This is question 1. Until it is answered the server stays as it is, and the new page shows them in a fold only when they are sent.

### ADR-S9: A rule is tried on the server, with rules only

**Options.** A: send every past request's answers to the admin's browser. B: the server runs both rule sets and returns the differences.
**Chosen: B.** `GET /api/admin/types/{typeId}/draft/routing-trial`. It reads sent requests of the type, at most the newest 500, runs `computeRouting` with the published rules and with the draft's on the same stored answers, and returns counts and the requests that differ. Nothing is stored.
**Why.** A would send whole requests to a browser to show a number.
**What it does not include:** domains that a person or AI added or removed, and drafts. The page says: "Tried on the rules alone."
A question that did not exist when a request was sent leaves the rule undecided. Those requests are counted apart: "3 could not be tried."
**No AI.** The same rule code runs twice.

### ADR-S10: An AI part is an addition, and it comes last

**Chosen.** Waves 1 to 7 build complete pages without new AI. Wave 8 adds AI parts, each on its own, each only after its evaluation passes on the provider in use (D-84). A page never leaves an empty place for an AI part that is off.
**Switching on.** An AI task is part of a published version. Requests already sent stay on their version, so they never get the new part. That is correct, and testers must be told.
**Today's AI stays:** the insights panel on governance and the checks before Send keep working through waves 1 to 7.

### ADR-S11: Differing words are confirmed as one draft

**The mock-up** shows Confirm and Reject on one pair of domains. **The server** stores one draft with all points and differences, and one decision for it **[code]**.
**Chosen.** One card holds the whole draft: differences first, other points in a fold, one Confirm, one Reject. No API change.
**Words that change.** The mock-up says "Only you see this until you confirm it." That is not true: every coordinator and admin can read the draft, and after confirming it is still only for them **[code]**. The line becomes "Only the intake team can read this."
**Rejected:** a decision per difference. It changes what is stored and what was evaluated.

### ADR-S12: The command bar searches what is already on hand

**Options.** A: a search route over all requests. B: the lists the person may already read.
**Chosen: B.** It reads the work list or the domain queue when it opens, and filters by reference and title. A whole reference number that is not in the list goes to today's `by-reference` route, which checks the right to read.
**Why.** A needs an index and a new rule on who may find what. B cannot show more than the queue.
Actions in the bar are links to the page where the step is. The bar records nothing, except "Assign to me".

## Data model (DynamoDB)

No new item, index, key or stored attribute. Every new field is worked out when it is read.

| Access pattern | How | Who (checked in the handler) |
|---|---|---|
| Open requests of a type | GSI2 per stage with a queue, then each request, its flags and its domain work | `stageQueue`: coordinator, admin |
| Requests of one IT domain | GSI3, as today | `domainQueue`: that domain's reviewers, coordinator, admin |
| My requests | GSI1, then each sent request on the page (25) | The person's own requests only |
| Sent requests of a type, for the trial | GSI2 for each stage except draft, newest 500, then each request | `editDefinition`: admin |

**Requests already stored.** They work without an update. Reviews have had an opening date since they exist. A request assigned before the assignee's id was kept shows the name and "Assign to me", as today.

**Versions already published.** They are not touched, and nothing in waves 1 to 7 needs a new version. Each page reads the request's own version and falls back when something is missing:

| Missing in that version | What the page does |
|---|---|
| Short label | Shows the full question |
| Page labels | Names the part after its first question, as today |
| Note about "Unsure" | Leaves the line out |
| The four outcomes of D-90 | Shows the outcomes that version has |
| Rules sent to the requester | Shows the stored reason only |

**The live test site keeps its data.** Nothing here needs a reset. A browser that is still open on the old version keeps working, because no field or route is removed. A new page that meets an older server shows the old stage view if the work list is not found.

## API surface

Two new routes. Everything else is an optional field on a route that exists.

| Method, path | Change | Who, checked in the Lambda | Failures |
|---|---|---|---|
| `GET /api/queues/{typeId}/work?assignedToMe` | **New** | Coordinator, admin (`stageQueue`). Others 403 | 404 type, 409 `TYPE_NOT_AVAILABLE` |
| `GET /api/admin/types/{typeId}/draft/routing-trial?domain` | **New** | Admin (`editDefinition`). Others 403 | 404 no draft, 422 a rule cannot be evaluated |
| `GET /api/submissions/{id}/workspace` | `domains?` | Coordinator, admin, as today | As today |
| `GET /api/queues/{typeId}/domains/{domain}` | `domains?` on a row | As today: that domain's reviewers, coordinator, admin | As today |
| `GET /api/submissions?scope=mine` | `progress?`, `questionCount?`, `decision?` on a row | Own requests only | As today |
| `GET /api/submissions/{id}` for the owner | `openedAt?` per domain review | Owner only | As today |

### Every new server field

```ts
// shared/src/api/workspace.ts
interface DomainState {
  domain: DomainId; label: string;
  state: 'signedOff' | 'working' | 'waiting' | 'again';
  since: IsoTimestamp;          // asked, or signed off
  assigneeName?: string;        // coordinator and admin only
  flagged?: true;               // coordinator and admin only
}
type WorkReason =
  | { kind: 'conflict' }                               // the answer and the text disagree
  | { kind: 'flag'; domain: DomainId; label: string }  // it is not for them
  | { kind: 'chooseReviewers'; answered: boolean }     // triage, before or after a reply
  | { kind: 'assessment' }                             // older types
  | { kind: 'chooseBody' }                             // every domain signed off
  | { kind: 'waitingDomains' }                         // names and dates are in `domains`
  | { kind: 'waitingRequester' }
  | { kind: 'waitingGovernance'; body: string };
interface WorkItem extends QueueItem {
  group: 'needsYou' | 'waiting';
  why: WorkReason;
  since: IsoTimestamp;          // the oldest open wait
  domains?: DomainState[];      // absent when none is routed
}
interface WorkListResponse { typeId: TypeId; items: WorkItem[]; total: number; truncated?: true }
WorkspaceView.domains?: DomainState[];

// shared/src/api/review.ts
DomainQueueItem.domains?: Omit<DomainState, 'assigneeName' | 'flagged'>[];

// shared/src/api/submissions.ts (requester)
SubmissionListItem.progress?: { signedOff: number; working: number; waiting: number; again: number };
SubmissionListItem.questionCount?: number;             // while more information is asked
SubmissionListItem.decision?: { outcome: string; body: string; on: string };  // only once recorded

// shared/src/policy/project.ts (requester)
SubmitterView.domainReviews[].openedAt?: IsoTimestamp;
SubmitterView.governanceBody?: string;                 // ONLY if question 2 is answered yes
SubmissionListItem.governanceBody?: string;            // the same

// shared/src/api/admin.ts
interface RoutingTrialResponse {
  revision: number;                                    // the draft revision that was tried
  tried: number; undecided: number; truncated?: true;
  perDomain: { domain: DomainId; before: number; after: number }[];
  changed: { id: string; reference?: string; title: string;
             added: DomainId[]; removed: DomainId[];
             because: { domain: DomainId; questionId: QuestionId; answer: string }[] }[];
}
```

`because` holds only answers to closed questions, because rules read no other kind.

**Order inside "Needs you".** One request has one reason. The first that applies wins: conflict, flag, choose reviewers, assessment, choose body. This is the mock-up's order.

## Task breakdown

**Before S1:** T18, T17b and T19 are committed, and so are the uncommitted backend fixes in the tree. S2 and T18 both need stable queue and review files.

Rules for every task: write the test first and see it fail. Edit only the owned files. An existing test that breaks and is not named under **Tests** is a defect. "Opt-in" means off by default. Paths are under `frontend/src/` unless they start with another folder. A wave has steps (a, b, c). Files are disjoint inside a step, so tasks in one step can run in parallel.

### Wave 1: work queue and domain queue

| id | step | goal | owns files | acceptance criterion |
|---|---|---|---|---|
| **S1** | a | The two shared functions | `shared/src/engine/progress/domainStates.ts`, `shared/src/engine/progress/domainStates.test.ts`, `shared/src/engine/progress/index.ts`, `shared/src/engine/routing/decidingAnswers.ts`, `shared/src/engine/routing/decidingAnswers.test.ts`, `shared/src/engine/routing/index.ts` | A sign-off on answers that changed since is `again`. A removed domain is left out. `working` appears only when a domain answer is saved. For every stored routing example, `decidingAnswers` names at least one answer for each domain a rule routed, and none for one added by hand. Two other domains explain Project Management by count |
| **S2** | b | The work list, and `domains` on the workspace view | `shared/src/api/workspace.ts`, `backend/src/usecases/workspace/workList.ts`, `backend/src/usecases/workspace/view.ts`, `backend/src/usecases/workspace/index.ts`, `backend/src/functions/workspace/workList.ts`, `backend/src/functions/workspace/workList.lambda.ts`, `backend/src/http/routes.manifest.ts`, `backend/src/http/routes.registry.ts`, `backend/test/authz/workspaceFixtures.ts`, `backend/test/workspace/workList.api.test.ts` | Each reason of `WorkReason` appears for the right request, and the first one wins. Oldest first. A request of 200 or more sets `truncated`. "Only mine" filters on the assignee. Requester, reviewer and no sign-in: 403, 403, 401. The old stage route answers as before |
| **S3** | b | Other domains' states on the domain queue | `shared/src/api/review.ts`, `backend/src/usecases/review/queue.ts`, `backend/test/review/reviewFields.test.ts` | A reviewer gets names and states, never a flag of another domain and never who has it. No extra read per row for a type without domain questions |
| **S4** | b | Shapes, bars, state words, the done note | `components/progress/AppStateMark.tsx`, `components/progress/AppDomainBars.tsx`, `components/progress/AppDomainStates.tsx`, `components/progress/stateWords.ts`, `components/progress/index.ts`, `components/progress/progress.test.tsx`, `components/common/AppDoneNote.tsx`, `components/common/AppDoneNote.test.tsx`, `components/common/index.ts` | Five shapes differ without colour. The bars read as one sentence. The note is announced once, takes focus only when asked, and shows Undo only when it is given one |
| **S5** | b | Two optional settings on the desk | `components/layout/AppReviewDesk.tsx`, `components/layout/AppReviewDesk.test.tsx`, `components/layout/AppTwoPane.tsx`, `components/layout/AppTwoPane.test.tsx`, `theme/density.ts` | Without the settings the output is the same as before. With `split` the left pane is 3/5. A text box survives crossing 1024 x 660 both ways |
| **S6** | c | The list with keys, and the blocks | `components/queue/AppQueueBoard.tsx`, `components/queue/AppQueueBlocks.tsx`, `components/queue/waitWords.ts`, `components/queue/index.ts`, `components/queue/queue.test.tsx` | Up and Down move, Enter opens. The spoken name of every control starts with its visible words. `waitWords` gives "Waiting for Security and 2 others, 5 days" from the data alone. axe passes |
| **S7** | d | The work queue page | `pages/Queue/Queue.tsx`, `pages/Queue/QueuePreview.tsx`, `pages/Queue/Queue.test.tsx`, `hooks/queries/useQueues.ts`, `services/queueService.ts`, `test/fakeWorkspaceApi.ts` | All states of screen 1. Assign, then Undo, leaves the request as it was. A failed assign says so and changes nothing. The preview marks the words that disagree, with the built evidence parts. If the work list is missing on the server, the old stage list shows. **Tests:** `Queue.test.tsx` is rewritten, because tabs per stage are gone |
| **S8** | d | The domain queue page | `pages/DomainQueue/DomainQueue.tsx`, `pages/DomainQueue/DomainQueuePreview.tsx`, `pages/DomainQueue/DomainQueue.test.tsx`, `hooks/queries/useDomains.ts`, `services/domainService.ts`, `test/fakeReviewApi.ts`, `test/withDomainQueues.ts` | "Security review queue". "Needs you" holds waiting and needs another look. Finished requests are in a fold, read only when it opens. A person with two domains switches between them. **Tests:** `DomainQueue.test.tsx`, for the tabs. `HomeDomainWork.test.tsx` passes unchanged |
| **S9** | e | Browser check | `frontend/e2e/queues.spec.ts`, `frontend/e2e/baseline.json` | No sideways scroll at 320, 390 and 768 px (was 267 and 380 px at 390 **[run]**). No label and name mismatch on both pages (30 of the 31 are here **[run]**). From the queue to the open request in one action with the keyboard |

### Wave 2: coordinator page

| id | step | goal | owns files | acceptance criterion |
|---|---|---|---|---|
| **S10** | a | Request pane with short or full questions, and the corner | `components/request/AppRequestPane.tsx`, `components/request/AppDetailsCorner.tsx`, `components/request/index.ts`, `components/request/request.test.tsx`, `components/evidence/AppRequestReader.tsx`, `components/reviewer/AppAnswerList.tsx` | Short labels, with the full question when there is none. The toggle keeps the mark and the place. The corner returns focus, closes with Escape, and holds similar requests, files, history, PDF and other actions. Without the new option both changed parts are as before |
| **S11** | a | The box behind a domain's name | `components/domainFacts/AppDomainFacts.tsx`, `components/domainFacts/AppDomainName.tsx`, `components/domainFacts/index.ts`, `components/domainFacts/domainFacts.test.tsx` | Says why (rule, person or AI), who has it, what it said. Nothing in it comes from AI except inside `AppAiDraft`. The requester's version takes the requester's data type, so staff data cannot be passed to it (a type test) |
| **S12** | a | A reason in place, and the leave warning | `components/reviewer/AppReasonStep.tsx`, `components/reviewer/AppReasonStep.test.tsx`, `components/reviewer/index.ts`, `components/layout/unsaved/UnsavedGuard.tsx`, `components/layout/unsaved/UnsavedGuard.test.tsx`, `components/layout/unsaved/index.ts`, `components/submission/LeaveGuard.tsx`, `components/submission/AppLeaveDialog.tsx` | The button is unavailable until there is a reason. Focus goes to the box and back to the button that opened it. With two unsaved boxes there is one warning, and it names both. **Tests:** `LostWork.test.tsx` and `IntakeForm.test.tsx` pass unchanged |
| **S13** | b | Settle, domains with reasons, add in place | `components/routing/AppSettleFirst.tsx`, `components/routing/AppDomainRoutes.tsx`, `components/routing/AppAddDomains.tsx`, `components/routing/index.ts`, `components/routing/routes.test.tsx` | Pressing a reason marks the answer in the request pane, or opens the words under it in one column. Several domains go with one reason. After "Add Legal" the check that asked for it is closed too. "Keep No" closes it and changes no domain |
| **S14** | c | The page | `pages/Workspace/Workspace.tsx`, `pages/Workspace/WorkspaceLoaded.tsx`, `pages/Workspace/useDeskStep.ts`, `pages/Workspace/AppStepFoot.tsx`, `pages/Workspace/StaffForm.tsx`, `pages/Workspace/OtherActions.tsx`, `pages/Workspace/Workspace.test.tsx`, `pages/Workspace/AddDomains.test.tsx`, `pages/Workspace/KeptChecks.test.tsx`, `pages/Workspace/CoordinatorUx.test.tsx`, `pages/Workspace/KeyboardWalk.test.tsx`, `pages/Workspace/AiTabs.test.tsx`, `pages/Workspace/Doors.test.tsx`, `hooks/queries/useWorkspace.ts` | Every state of screen 2 and every row of "Functions the mock-up does not show". The sentence equals what is sent, tested from the request body. No file is over 300 lines. An older type with a form keeps the form, autosave and "Mark answered". **Tests:** the ones listed change, because dialogs and tabs are gone. `StaffLostWork.test.tsx` passes unchanged |
| **S15** | c | The leave warning on the review page | `pages/DomainReview/DomainReview.tsx`, `pages/DomainReview/leaveWarning.test.tsx` | A comment that is typed and not signed off warns before leaving. Signing off does not warn. The other tests of the page pass unchanged |
| **S16** | d | Browser check | `frontend/e2e/coordinator.spec.ts`, `frontend/e2e/baseline.json` | Settle and add in 3 actions (4 before). The step button is in view at 1366 x 768 with no scroll. No axe failure at 390, 768 and 1440. No sideways scroll at 320 |

### Wave 3: governance

| id | step | goal | owns files | acceptance criterion |
|---|---|---|---|---|
| **S17** | a | What the domains said, and the decision form | `components/governance/AppDomainSaid.tsx`, `components/governance/AppDecisionForm.tsx`, `components/governance/restate.ts`, `components/governance/index.ts`, `components/governance/governance.test.tsx` | Outcomes, bodies and extra questions come from the request's own version: tested with today's version and with one from before D-90. No outcome is chosen beforehand (D-34). The date starts as today. The sentence changes with each choice |
| **S18** | b | The page | `pages/Governance/Governance.tsx`, `pages/Governance/Governance.test.tsx`, `pages/Governance/RereadKept.test.tsx` | All states of screen 3. "Send to governance" is only on the coordinator page now, and an old link to it lands there. Reopen is shown to an admin only, and the server refuses others. A choice that is not recorded warns before leaving. Insights and confirmed scores still show when the type has them. **Tests:** both files, for the new layout |
| **S19** | c | Browser check | `frontend/e2e/governance.spec.ts`, `frontend/e2e/baseline.json` | Each of the four outcomes is recorded once and read by the requester. The two `aria-hidden-focus` failures of this page are gone **[run]** |

### Wave 4: Home and request page

| id | step | goal | owns files | acceptance criterion |
|---|---|---|---|---|
| **S20** | a | The requester's new fields | `shared/src/api/submissions.ts`, `shared/src/policy/project.ts`, `shared/src/policy/project.test.ts`, `backend/src/usecases/submissions/listMine.ts`, `backend/test/submissions/requesterSees.api.test.ts` | The leak test of ADR-S8 passes on every requester route. An open flag changes nothing in the reply, compared byte for byte with the same request without it. A decision is sent only once it is recorded. A draft row costs no extra read. `governanceBody` is built only after question 2 is answered yes |
| **S21** | a | The picture of the request, and one line on where it is | `components/submission/AppRequestLanes.tsx`, `components/submission/whereLine.ts`, `components/submission/requestPicture.test.tsx`, `components/submission/domainProgress.ts` | Six domains fit at 1024 px. Below that it is a list. Each state is said in words. The PDF is unchanged, because it reads `domainProgress` |
| **S22** | b | Home | `pages/Home/Home.tsx`, `pages/Home/YourRequests.tsx`, `pages/Home/WaitingForYou.tsx`, `pages/Home/Home.test.tsx`, `hooks/queries/useDraftResumes.ts`, `components/submission/resume.ts` | One strong button at most. "4 questions left" counts required questions that show. Every request is on the page once. **Tests:** `Home.test.tsx`, for words and order. `HomeDomainWork.test.tsx` and `resume.test.ts` pass unchanged |
| **S23** | b | Request page | `pages/Submission/SubmissionDetail.tsx`, `pages/Submission/HistoryList.tsx`, `pages/Submission/Submission.test.tsx`, `pages/Submission/DomainProgress.test.tsx` | All states of screen 5. "Needed from you" still shows when a domain asks for work. A staff member who opens the address gets the same answer as today. **Tests:** the two listed. `Decision.test.tsx` and `NeededFromYou.test.tsx` pass unchanged |
| **S24** | c | Browser check | `frontend/e2e/home.spec.ts`, `frontend/e2e/baseline.json` | No axe failure and no sideways scroll at 320, 390, 768 and 1440 |

### Wave 5: form, check, reply, sent

| id | step | goal | owns files | acceptance criterion |
|---|---|---|---|---|
| **S25** | a | The list of parts, and "Why we ask" behind an icon | `components/layouts/PagedLayout.tsx`, `components/layouts/AppPartsList.tsx`, `components/layouts/partsList.test.tsx`, `components/fields/AppFieldFrame.tsx`, `components/fields/AppFieldFrame.test.tsx`, `components/layout/AppStepBar.tsx` | A form with page labels shows the list, any other form shows today's step bar. The icon has the name "Why we ask: …" and opens the text in place. The list is a menu below 720 px. **Tests:** `renderer.test.tsx` passes unchanged |
| **S26** | a | Saving two forms from one page | `hooks/useAutosave.ts`, `hooks/useAutosave.test.tsx` | A question can name the form it belongs to. Saves go one after another, each with the version the last one returned, so the page never conflicts with itself. Without the option all existing tests pass unchanged |
| **S27** | b | "Where it goes", changed in place | `components/renderer/AppCheckAnswers.tsx`, `components/routing/AppRoutingSummary.tsx`, `components/routing/AppAnswerChecks.tsx`, `components/routing/checkPageRouting.tsx`, `components/routing/AppRoutingSummary.test.tsx`, `components/routing/AppAnswerChecks.test.tsx` | Changing an answer shows what joins and what leaves, with Undo. A follow-up question that opens is shown before Send is available. The button's number equals the domains the server routes, for every stored example. **Tests:** the two listed |
| **S28** | c | Form and check pages | `components/submission/SubmissionForm.tsx`, `components/submission/AppSendBar.tsx`, `pages/Intake/IntakeForm.tsx`, `pages/Intake/IntakeForm.test.tsx`, `pages/Intake/KeyboardWalk.test.tsx` | All states of screen 6. "Finish later" saves first. Actions from Home to sent: no more than today. `LostWork.test.tsx` and `AiChecks.test.tsx` pass unchanged |
| **S29** | c | Reply on one page, and the receipt | `pages/Submission/RespondToInfo.tsx`, `components/submission/AppInfoRequestBanner.tsx`, `pages/Submission/FollowUpAnswers.test.tsx`, `pages/Intake/Sent.tsx`, `pages/Intake/SubmitterRehearsalDefects.test.tsx` | A question asked again shows the old answer and saves to the first form, the reply to the second. "I can't answer this" stays for a follow-up (D-44). The receipt names who has it now. **Tests:** the two listed. `FollowUps.test.tsx` passes unchanged |
| **S30** | d | Browser check | `frontend/e2e/form.spec.ts`, `frontend/e2e/baseline.json` | From start to sent with the keyboard only. Works at 390 px with one hand: the foot never covers a field |

### Wave 6: admin and sign-in

| id | step | goal | owns files | acceptance criterion |
|---|---|---|---|---|
| **S31** | a | The trial route | `shared/src/api/admin.ts`, `backend/src/usecases/admin/routingTrial.ts`, `backend/src/usecases/admin/index.ts`, `backend/src/functions/admin/routingTrial.ts`, `backend/src/functions/admin/routingTrial.lambda.ts`, `backend/src/http/routes.manifest.ts`, `backend/src/http/routes.registry.ts`, `backend/test/authz/adminSweep.test.ts`, `backend/test/admin/routingTrial.api.test.ts` | The draft with no change gives 0. Widening one rule gives exactly the requests it should, Project Management by count included. Nothing is written. No free text of a request is in the reply. Everyone but an admin gets 403 |
| **S32** | b | Try this rule, and rules as sentences | `components/admin/TryRulePane.tsx`, `components/admin/RoutingEditor.tsx`, `components/admin/conditionModel.ts`, `components/admin/tryRule.test.tsx`, `hooks/queries/useAdmin.ts`, `services/adminService.ts`, `test/fakeAdminApi.ts` | Each condition reads as a sentence, and pressing it opens only that one. A condition too complex for a sentence opens today's builder. The pane follows a saved edit, and an older reply never replaces a newer one. `Rules.test.tsx` and `conditionModel.test.ts` pass unchanged |
| **S33** | c | The editor page | `pages/Admin/DefinitionEditor.tsx`, `components/admin/EditorNavigator.tsx`, `components/admin/PublishStep.tsx`, `components/admin/PublishDialog.tsx`, `components/admin/VersionsBox.tsx`, `pages/Admin/Editor.test.tsx`, `pages/Admin/Lifecycle.test.tsx`, `pages/Admin/KeyboardWalk.test.tsx` | Publish is one step in place with the note, the number of changes and what happens to sent requests. Warnings still need a tick. **Tests:** the three listed, for the dialog. `DraftFreshness.test.tsx` and `useDraftEditor.test.tsx` pass unchanged |
| **S34** | c | Types and sponsors | `pages/Admin/RequestTypes.tsx`, `pages/Admin/Sponsors.tsx`, `pages/Admin/Catalog.test.tsx`, `pages/Admin/Sponsors.test.tsx`, `pages/Admin/SponsorsKeyboard.test.tsx` | "Make inactive" acts at once with Undo, and a sponsor someone else changed is not overwritten. Add, edit, find and the intake contact stay. No sideways scroll at 390. **Tests:** the three listed |
| **S35** | c | Sign-in and plain pages | `platform/mock/hosted/SignInPage.tsx`, `platform/mock/hosted/hosted.test.tsx`, `components/reviewer/NotAvailable.tsx`, `router/NotFound.tsx`, `router/plainPages.test.tsx` | Same behaviour and same words for a wrong name or password. One way back on each plain page. **Tests:** `hosted.test.tsx` only where it looks at layout |
| **S36** | d | Browser check | `frontend/e2e/admin.spec.ts`, `frontend/e2e/baseline.json` | A rule is changed, tried and published with the keyboard. No axe failure at 1440. One column works at 390 |

**Changed by D-103 (2026-12-26).** The editor page of S33 is now a three-pane workspace: `pages/Admin/EditorWorkspace.tsx`, `pages/Admin/useEditorPlace.ts`, `components/common/ScrollPane.tsx`, `components/admin/useOutline.ts`. A page asks `AppShell` to fill the window; no other page does. Publish and the versions open in the middle pane with the form kept behind them. Words that cannot be saved yet live in `components/admin/keptWords.ts` (page memory only). Its browser checks are `frontend/e2e/editor.{look,flow,words}.spec.ts`.

### Wave 7: command bar

| id | step | goal | owns files | acceptance criterion |
|---|---|---|---|---|
| **S37** | a | Find, go, do | `components/command/AppCommandBar.tsx`, `components/command/commands.ts`, `components/command/index.ts`, `components/command/command.test.tsx`, `components/layout/RootLayout.tsx`, `components/layout/RootLayout.test.tsx`, `components/layout/AppShell.tsx`, `components/layout/AppShell.test.tsx` | A requester has no bar and no shortcut. A reviewer finds only requests of their domains. The shortcut does nothing while a dialog is open. What is typed goes nowhere but the filter, and a whole reference number to `by-reference`. "Nothing matches" is said |
| **S38** | b | Browser check | `frontend/e2e/command.spec.ts` | From any staff page to a named request in 3 actions, keyboard only |

### Wave 8: AI parts, each released alone

| id | step | goal | owns files | acceptance criterion |
|---|---|---|---|---|
| **S39** | a | Differing words beside what the domains said (ADR-S11) | `components/governance/AppDifferingWords.tsx`, `components/governance/AppDomainSaid.tsx`, `components/governance/differing.test.tsx`, `pages/Governance/Governance.tsx` | Only after its evaluation passes on the provider in use. Both quotes are marked where they stand. Words that are gone are not marked, and the card says so. Off, rejected or failed: the page is the wave 3 page |
| **S40** | a | Follow-ups in the "Request more information" step | `components/ai/followUps/AppFollowUps.tsx`, `components/ai/followUps/followUpsStep.test.tsx`, `pages/Workspace/AppStepFoot.tsx`, `pages/Workspace/AiTabs.test.tsx` | Waits for question 3 and for its evaluation. Off: the step is a message box only |
| **S41** | b | AI summary of one request in the corner | Not planned yet | Only if question 5 is answered yes. Needs its own architecture page: task, prompt, evaluation, who may ask |

## Order, and what can go live alone

| Wave | Delivers | Can go live alone? |
|---|---|---|
| 1 | Both queues | Yes. The old pages open from them |
| 2 | Coordinator page | Yes, after wave 1. "Send to governance" exists on both pages until wave 3 |
| 3 | Governance | Yes, after wave 2, because "Send to governance" moves |
| 4 | Home and request page | Yes. Needs `components/progress` (wave 1) and `components/domainFacts` (wave 2) |
| 5 | Form, check, reply, sent | Yes. Needs wave 4 for the lines on where a request is |
| 6 | Admin and sign-in | Yes. Needs S1, S4 and S12 |
| 7 | Command bar | Yes, after wave 1 |
| 8 | AI parts | Each alone, each after its evaluation |

I kept the order you asked for. The code gives one more reason for it: waves 1 and 2 make the shared parts all later waves use. Two changes: the command bar is its own wave, because it touches the header of every page, and new AI is last.

Waves 4 and 6 share no page. If two people build, wave 6 can run beside wave 4 once wave 2 is done. Only `frontend/e2e/baseline.json` is shared, so S24 and S36 run one after the other.

Going live needs the Director's approval each time (D-94, D-96). Nothing in this plan pushes to the live site.

## Risks & open questions

| Risk | What we do |
|---|---|
| The work queue gets slow as requests grow | At most 200, 20 at a time. S2 records the time with 200 made-up requests. Over one second: ADR-S1, option C |
| A function is lost when the coordinator page is rebuilt | The table "Functions the mock-up does not show" is a checklist in S14, one test per row |
| Text is lost while typing | ADR-S7, and the lost-work tests pass unchanged |
| A requester sees staff information | ADR-S8: one leak test over every requester route, before wave 4 ends |
| The sentence beside a button is not true | It is built from what is sent, and tested against it |
| Saving two forms from the reply page conflicts with itself | S26 comes first and has its own tests |
| Older types look odd in the new frame | Their form keeps its place in the work pane. S14 and S18 test one older type |
| Many text changes break many tests | Each task names the files that may change |
| Someone else edits the same file | Waves start from a clean tree. `DomainReview.tsx` and `routes.manifest.ts` have one owner per wave |
| Staff use phones more than we think (O-39) | One column works on every page and is tested at 320 and 390 px. The answer changes the order of work, not the parts |

**Seen in passing, not part of this work.** The requester's copy of a definition includes each question's `ai` settings, such as hints for the prompt **[code]**. They hold no request data. Whoever next edits `shared/src/policy/projectDefinition.ts` should check whether the form still needs them.

### Questions for the Director

1. **May a requester read a confirmed score and a confirmed AI-drafted summary?** D-24 and D-49 say yes. The rule given for the new request page says no AI text and no scores. IT requests have neither, so this is about other request types. **Recommendation: no, stop sending both**, and keep them for staff. Until you answer, the server stays as it is.
2. **May a requester see which governance body has the request before it decides?** The approved mock-up shows "With governance (EAC)". Today the server holds the name back until the decision. **Recommendation: yes.** Until you answer, the page says "With governance".
3. **AI follow-up questions: approve each one, or start from a pasted text?** The mock-up pastes the AI's questions into the message, for the coordinator to change. D-44 says each question is approved, edited or rejected, and the requester is told that AI drafted it. **Recommendation: keep D-44**, and open the list inside the same step. Nothing waits for this before wave 8.
4. **When should it go live: wave by wave, or in two parts?** **Recommendation: two parts.** First the staff pages (waves 1 to 3), then the requester's pages (waves 4 and 5). Each group of people then sees one change, not three. Waves 6 and 7 follow when ready.
5. **Should we build an AI summary of each request?** The mock-up shows one in the "Details" corner. It does not exist: it needs a new prompt and an evaluation. **Recommendation: not now.** The request with short labels is already short, and it is the requester's own words.

O-37, O-38 and O-39 stay open. This design works with any answer to them.

## Not verified

- Speed of the work list and the trial on DynamoDB.
- What the live site's published version holds: short labels, page labels, and requests on a version from before D-90.
- That the router allows only one blocker at a time in the installed version.
- Whether the insights and brief switches are on at the live site.
- The number of tests that will change. The files are named from reading, not from a run.
- The final shape of `DomainReview.tsx`, because T18 was still being written.
