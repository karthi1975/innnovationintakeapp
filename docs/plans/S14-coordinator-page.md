# S14: the coordinator page (`/submissions/:id/workspace`)

One list: every function and state of today's page, where it goes, and the test that proves it. "Kept" means the test is today's and must pass again after the rebuild; "changed" means the test asserts a place that goes away (dialog, tab, rail) and is rewritten with the same claim; "new" is written first (red). Built in order: (1) this list, (2) `useDeskStep`, (3) `AppStepFoot`, `OtherActions`, `StaffForm`, (4) the page, when S13's `components/routing/**` is there.

Frame: `AppReviewDesk split={2}`, request pane left (2/5) = `AppRequestPane` (short or full questions), work pane right (3/5) = what to settle, routing, form; foot = `AppStepFoot`; corner = `AppDetailsCorner` (similar requests, files, history, PDF, Other actions).

## Parts of the new page (file, one job)

| File | Job | Test |
|---|---|---|
| `useDeskStep.ts` | Pure rule: from stage, actions, flags, kept checks, routing, domains: the ONE strong action, whether it is available, and the sentence beside it when it is not | `useDeskStep.test.ts` (new) |
| `AppStepFoot.tsx` | The foot: strong button + sentence, quiet steps (Request more information, Disqualify), Undo, the step that needs a reason opens in place (`AppReasonStep`), one open at a time | `AppStepFoot.test.tsx` (new) |
| `OtherActions.tsx` | In the corner: Back to the intake coordinator / Back to assessment (reason in place), any other step the server allows (Reopen), Move to another version (admin), Export to PDF | `OtherActions.test.tsx` (new), `ExportPdf.test.tsx`, "an administrator can move one request" (kept, reworded to the corner) |
| `StaffForm.tsx` | The form the coordinator fills in (older types), carried answers, "Mark answered", save problems, the forms switch; or the read-only answers of a stage nobody edits | `StaffForm.test.tsx` (new, light), `Workspace.test.tsx` groups "carried", "private until marked", "other stages" (kept) |
| `WorkspaceLoaded.tsx` | Holds the one open-step value, autosave, the problem notice; lays the parts out. Under 300 lines | all page tests |
| `Workspace.tsx` | Reads, loading, failed, 403 (`NotAvailable`), re-read notice; the title that stays while loading | `Workspace.test.tsx` loading and failed cases (kept) |

## Every function and state of today's page

| # | Today | Goes to | Proof |
|---|---|---|---|
| 1 | Title: number, title, stage badge, back link "Work queue" (`useBackToList(id,'/')`, `openedRow`), travelling title, focus unless a step was taken | `AppPageTitle` as today; badge = `AppDomainBars` once S13/S11 give them, else the stage badge; line "Submitted by X, 3 days ago, stage" | `Workspace.test.tsx` "shows the reference, title, stage, assignee ... each once" (kept); `hooks/useBackToList.test.tsx` (unchanged) |
| 2 | Assigned to you / to X / Not assigned; "Assign to me, {name}" (one request, version from autosave) | Title line, quiet button | "Assign to me in the header is one request" (kept) |
| 3 | Link "Sign-offs and governance" (domainReview, governance, decided) | Corner "Other actions" (link to the governance page); in stage governance the strong action is that link | `OtherActions.test.tsx` (new); `CoordinatorUx` "Next steps links to the governance screen" (changed) |
| 4 | Save status (`AppSaveStatus`), `SaveProblems` | Beside the title line; `StaffForm` | "F5 ..." and W4 in `StaffLostWork.test.tsx` (unchanged) |
| 5 | Privacy line "saved as you go, private until marked answered" (only when something is editable) | `StaffForm`, top | `CoordinatorUx` "keeps the privacy line ..." / "opens the main column with The request ..." (kept) |
| 6 | Export to PDF from the answers as typed now (`AppStaffRequestExport`) | Corner, Other actions | `ExportPdf.test.tsx`; `StaffLostWork` "exports the PDF from the answers as the person sees them" (kept) |
| 7 | "Move to another version" (admin only, dialog stays) | Corner, Other actions | "an administrator can move one request" (3 tests, kept, opened from the corner) |
| 8 | Notices: "Dismissed: the check ...", "Not published" bar | Page status line (polite), same words | `KeptChecks.test.tsx`, "says so when the server did not publish an answer" (kept) |
| 9 | Changed by someone else (409): "This request changed. Reload to see what is new." + Reload; typed text stays | Same notice, top of work pane | "a step that finds the request changed says so plainly and offers Reload" and the routing 409 (kept) |
| 10 | Other failure: "That did not work." + the server's words | Same | "needs a reason" cases (kept) |
| 11 | Open misroute flags: "{Domain} was flagged ... Keep / Remove, each with a reason" | `AppSettleFirst` (S13) "{Domain} says it is not for them", Remove / Keep, reason in place; sentence from the values sent | "misroute flags (D-46)" 3 tests (changed: no dialog) |
| 12 | Undo of the last step, with a reason; "You took the step X" when it cannot be undone | Foot: "Undo "X"…" opens the reason in place; the not-possible reason in the foot | "undo my last step (D-26)" 3 tests (changed) |
| 13 | Kept checks (the answer and the text disagree): Add domain / Dismiss / Change routing; adding closes the check in the same act | `AppSettleFirst` (S13): "The answer and the text disagree"; Add (reason, one request) or Keep No; `useDeskStep` says "First, settle the answer above." | `KeptChecks.test.tsx` (8 tests, changed words), "Adding the domain a kept check offers closes that check" (3, changed) |
| 14 | Carried-forward proposals, confirm one or all | `StaffForm` | "carried-forward answers are proposals" 3 tests (kept) |
| 15 | Forms of the stage (one or several), switch settles the save first | `StaffForm` | "a stage with two forms offers both" (kept) |
| 16 | Questions appear and hide by the definition's conditions; outline | `StaffForm` -> `AppFormRenderer` as today | `Workspace.test.tsx` D-54 group (kept) |
| 17 | Private until "Mark answered" / "Mark all answered"; "Visible to the submitter" | `StaffForm` | D-25/D-41 group (3, kept) |
| 18 | Nothing editable: "The request" panel and "Answers so far" (filled views folded, empty views named in one line) | Work pane read-only; the request is in the left pane (not twice) | `EmptySections.test.tsx` (kept), "Workspace when nothing is editable" (changed: the request is the left pane) |
| 19 | Routing: rows with reasons, override / decide (manual domain), confirm (types that ask), stale, cannot change | `AppDomainRoutes` (S13); the old panel stays for types that confirm | "routing (D-11, D-14, D-48)" 5 tests, `AiAddedRouting.test.tsx` (changed) |
| 20 | "Add IT domains" with several domains and ONE reason; add-only in domain review; Project Management joins | `AppAddDomains` (S13), reason in place | `AddDomains.test.tsx` (changed) |
| 21 | AI routing line (who routed it, what AI added) | `AppDomainRoutes` | `AiAddedRouting.test.tsx` (kept claims) |
| 22 | Next steps: furthest forward step is primary, others quiet, Disqualify quiet and last, blocked step shown with its reasons, steps that cannot apply are not shown | Foot: the one strong action by `useDeskStep`; Request more information and Disqualify quiet in the foot; the rest in Other actions | "next steps show only what can apply here, with one primary (W1)" 7 tests (changed to the foot); `useDeskStep.test.ts` (new) |
| 23 | Steps needing a reason: dialog with the name of the request, "The submitter will see this", "You can undo this" | In place (`AppReasonStep`): the sentence is built from what is sent | "the analyst's steps" 5 tests (changed); `AppStepFoot.test.tsx` (new: the sentence equals the request body) |
| 24 | Governance steps are links to the governance page (Send to governance, Record the decision) | Foot: Record the decision is the strong link in stage governance; "Send to governance" needs a body: chosen in the foot, then sent here (same request as the governance page sends: `governanceBodyId`) | `CoordinatorUx` "With governance" 2 tests (changed); `useDeskStep.test.ts` |
| 25 | Routing not confirmed / not decided blocks Send to domain review, with the reason | The sentence beside the button ("First, decide about Innovation.") | W1 "confirmed routing turns stale ... blocked with the reason" (changed) |
| 26 | Tabs: IT domain needs (`DoorWork`), Summary (AI), Follow-ups (AI, sends "Request more information" with follow-up ids) | IT domain needs: a fold "What the IT domains need (n)" at the end of the work pane; Summary and Follow-ups: folds in the work pane (same parts); Follow-ups keep the `requestInfo` request | `Doors.test.tsx` (changed: fold, no tab), `AiTabs.test.tsx` (changed), "StaffLostWork W12, W14" (unchanged) |
| 27 | Similar requests (only when the definition has a corpus; 403 shows nothing; failure keeps the page) | Corner | `Similar.test.tsx` (changed place) |
| 28 | Files, with "The submitter will see this file." and the reason to remove another's file | Corner | `Files.test.tsx` (changed place) |
| 29 | Text of the submitter ("What the submitter said") beside the work | Left pane, `AppRequestPane` | `Workspace.test.tsx` "shows the submitter's round 1 answers read-only" (kept) |
| 30 | Read-only for anyone who is not the intake team: "You cannot open this page" | `Workspace.tsx` as today | `CoordinatorUx` "who may see and do these things" (kept) |
| 31 | Loading: title from the list, "Loading the request…"; failed: "We could not load ..." + Try again; 404; failed re-read notice | `Workspace.tsx` as today | `Workspace.test.tsx` (kept) |
| 32 | Typing never lost: leave warning, autosave, conflicts (Keep theirs / Keep mine), one request at a time | `StaffForm`, `UnsavedGuard` (S12) wraps the page | `StaffLostWork.test.tsx` passes unchanged |
| 33 | Own steps: the list tells the person's own step from another's change (`recordStep` by the services) | Same mutations, nothing new | `hooks/stepRecord.test.ts`, Queue and DomainQueue tests (unchanged) |
| 34 | Keyboard walk from the queue to domain review | The same walk, new controls | `KeyboardWalk.test.tsx` (changed) |
| 35 | Older types: forms, assessment stage, confirm routing, scores | `StaffForm` + the old routing panel for types that confirm | one older-type test in `Workspace.test.tsx` (new) |
| 36 | The door / domain facts in the rows (S11 box) | `AppDomainName` from S11 inside `AppDomainRoutes` | `components/domainFacts` tests |

## Decisions to confirm (asked in the report)

- The kept check blocks the button in the page though the server would allow the step (the sentence is part of the approved page).
- "Send to governance" moves to the foot with the body chosen there. Today it is on the governance page.

## Delivered (step 4, the page)

New files beyond the table above: `pages/Workspace/useCoordinatorDesk.ts` (state and writes, the ONE open step), `WorkPane.tsx`, `WorkFolds.tsx`, `StaffHistory.tsx` (+ test; the staff read of `GET /submissions/{id}/history`, drawn in the corner), `CoordinatorDesk.test.tsx` (page tests: one open step, the sentence equals what is sent, governance body, no IT domain needed, corner and dialog, done note takes the focus), `components/common/AppButtonLink.tsx`.
Parts changed outside the S14 list: `AppMatchReason` (`omitBy`), `AppSimilarRequests`/`AppSimilarItem` (`compact`), `AppDetailsCorner` (children may be a function with `close(then)`, `buttonRef`; the dialog is only mounted while open), `components/evidence` (`whole` on a quote source: marks the whole answer by its question, whatever its length; the minimum length stays only for searching words), `waitWords.openDomains` exported.
The page asks `useHasUnsaved()` (S12) before opening a second step: a typed reason keeps the first open and the page says why.

Claims that left because the approved design removed the thing (each with its replacement):
- `KeptChecks`/`CoordinatorUx`/`AddDomains`: heading "Answers the requester kept", button "Dismiss: ...", "Change the routing", the "Add IT domains" dialog with a tick box. Replaced by "The answer and the text disagree", "Keep No", only Keep when nothing can be added, the same step in place. Done words: "Added Data. This check is closed." and "Kept No. The IT domains did not change."
- `Similar.test`: "directly under Routing and above What the submitter said". Replaced by "is in the Details corner".
- `AiTabs`/`Doors`: the tabs "Answers", "IT domain needs", "Summary", "Follow-ups". Replaced by folds with the same titles; "no tab" became "no fold".
- `AiAddedRouting`: the line "The requester's answers routed this request. Nobody has to confirm it." Replaced by: no confirm step is asked and nothing says so; the AI-added domain is named in its row ("Added by AI").
- `CoordinatorUx`: "Send to governance…" as a link (now a step in the foot with the body chosen there; "Record decision" is the link in stage governance, `#record`); "the request is the main column only when nothing is editable" (the request is always the left pane); region "Next steps" is the group "Next step".
- `Workspace.test`: "A reason is required." after pressing the button with an empty box became "Write a reason first." beside a button that cannot be pressed; the dialogs for steps, undo and flags became steps in place; `Routing has not been confirmed yet` became "First, decide about Innovation." / "First, confirm the routing."; "Undo X…" is `Undo “X”…`.
- `StaffLostWork.test`: only the lines that reach a place (fold instead of tab, Details before the PDF, "Keep No" instead of "Dismiss: ...", the "Answers" tab click deleted since there is no tab).

Still not good: a blocked strong button is not red (kept from W1); short reasons now mark the whole answer, but a quote reason shorter than the minimum is still not searchable.

## Round "the look" (page beside the approved mock-up, real sample data)

Changed: the header is the typed title and ONE quiet line ("ITR-2026-0001 · Sam Ortiz, December 18 · With IT domains · Assign to me" / "Assigned to you"; no badge, no bars; the number is hidden in the h1 so its name still starts with it; the date is `createdAt`, the server sends no "sent" date on this record). "Details" is quiet, with a diamond mark and ", worth a look" when similar requests exist. "Answers so far" is drawn only when something is in it, without a card inside the card. While a foot step is open the foot shows only that step (focus returns to the opener on Cancel/Escape); the foot is at most 30% of the window (before padding), so at 1024 x 660 the work pane keeps about half of the pane. Disqualify is quiet text; only the one strong button is red. A pressable reason that wraps is left-aligned, regular weight, and says the short question name. The request pane has `pairs` (answers of up to 16 characters beside their question, longer ones under it) and its "Full/Short questions" button sits at the heading's right end (`AppReviewDesk requestAside`, `AppRequestPane toggleSlot`). The single group is not folded or named twice. History words: `historyWords.ts` ("Moved to With IT domains", "Added Legal", ...; unknown names are humanised, never raw). The foot sentence "Waiting for X and N others" is not repeated by the server's list of reasons. When nobody is routed the add line's own heading is the only one ("Who should review it?"); the "What the IT domains need (0)" fold is not drawn when empty.

New tests: `historyWords.test.ts` (16), pairs and toggle slot and `AppDetailsCorner` mark (request.test), `AppPageTitle numberUnseen`, "Project Management joins too" (`joinOnAdd` in `FakeWorkspaceApi`), text typed in a closed fold is kept (AiTabs.test), foot hides rows while a step is open (AppStepFoot.test), waiting has no list of reasons (useDeskStep.test). Written together with code, no red seen: AppPageTitle number, AppStepFoot focus return.

Claims that left: `Workspace.test` "Not assigned" text and the three places of who sent it (the one line says it; "Assign to me, INN-..." button, "Assigned to you" and "Assigned to X" kept); StaffForm "empty card with the sentence" when nothing is in it (not drawn); `Similar.test` counted one read, now at least one (the page reads once for the Details mark, again when the box opens; `failReads` in the fake); `AppReviewDesk.test` foot cap 40% became 30%.

### Last faults round
`AppReasonStep`: no space above the label, box of 2 rows that grows with the words, the "Write a reason/message first." line sits beside the button, the foot sentences are shorter ("Jamie Doe reads your message; the request waits for the reply. You can undo this."). Rows of `AppDomainRoutes` have a clear gap between them; the add-domain toggles are left-aligned. `AppPageTitle badgeUp` (opt in, used by the request page): below 1024 px "Details" is at the right end of the back link's line. Tests: AppReasonStep (2 rows, hint beside button), AppStepFoot sentences, AppPageTitle badgeUp, AppAddDomains/AppDomainRoutes (written after the code, no red seen). Claim that left: the longer foot sentence "...until something else happens" (the undo step itself still asks for a reason).

### QA wave 2 round (F1 to F16, B1 to B3)
Foot notices (`FootNotice`: failure, 409 with Reload, refusal, words to copy) stand in the foot, announced. `AppReasonStep`: box max 12vh and scrolls, button scrolled into view, "Sending…", one press one request, typed words kept when closed any way but Cancel or a send, `StepTextContext` + `KeptText` keep the words across Reload. `AppDetailsCorner guard`. `AskedNote`, `DecisionLine`, `historyWords` additions. `AppAddDomains`: "Removed by hand" with "Take back…", "Not asked (N)" in every stage. Domain rows: no waiting words unless the domains have the request. Foot sentences: undo "until something else happens", records name only domains really asked, no server reasons beside the coordinator's own work. Footer cap stays 30vh.

### QA round 3 ("Last points")
Kept words are keyed: `AppReasonStep keepKey` (callers: `foot:<step>`, `decide:<domain>:in|out`, `clear:<domain>`, `add:<domains>`, `settle:<domains>`, `flag:<id>:<way>`); `KeptText.take(key)` gives words only to the same key, once; a step opened for another key starts empty. `AskedNote` reads history pages until the end (at most 10) and shows the newest ask, or "See Details, History for what was asked." `routingPreview.joinsWith` runs the shared `computeRouting` with the chosen domains so the add sentence names who joins ("Project Management joins too"). Routing changes (decide, clear, confirm, flag resolve) refresh the IT domains list, so the fold count is true. Override clear reads "Back to the rule…". "Not asked (N)" is the plain fold "Why not the others?". Flag sentence: "<name> cannot." `PaneHead` puts the done note first. `useHasUnsaved(except)`: a failed answer ('answer') does not count as an open step.
