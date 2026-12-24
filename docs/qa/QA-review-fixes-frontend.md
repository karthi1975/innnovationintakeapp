# QA: frontend fixes for W1 to W17, M1, M2 and M14, 2026-12-23

> Reviewed: the uncommitted `frontend/` changes on top of `151debd` (35 changed files plus the new files).
> Independent review. Every probe ran in a scratch copy; no source or test file in the repository was changed.
> Verdict, round 3 (current): **PASS**. 0 blockers, 0 high, 2 medium, 4 low open; nothing the fixes caused blocks a commit. See "Round 3" at the end.
> Verdict, round 2: **FAIL**. 0 blockers, 3 high, 6 medium, 5 low.
> Verdict, round 1: **FAIL**. 1 blocker, 5 high, 7 medium, 7 low. The sections before "Round 2" describe round 1.

Paths are under `frontend/src`. "New" means the fixes caused it. "Old" means `151debd` does it too.

## Evidence

- Full frontend suite in the scratch copy, no artificial load: 5 runs. Two passed 1,499 of 1,499. The other three each failed the same unreliable `LostWork` test (F20); two of those also failed 2 build tests, only because my own harness file was half removed at the time.
- **Run in a browser:** Chrome 159, headless, temporary profile, real app, hosted build, in-page fake API. F1, F6, F10, F16, dialog styling, focus after Use, other account, deliberate sign-out. F1 and F6 were also run on a hosted build of `151debd`.
- **Run as jsdom probes** (real components and hooks, test fakes): F2 to F5, F7 to F9, F11 to F15, F17. The same probes were run on the `151debd` source with the new fakes to tell old from new.
- **Only read:** F18.
- **Not tested:** a screen reader, Safari, Firefox, the live site, the real server.

## Blocker

### F1 (new, W2): with a dialog open when the session ends, nobody can type on the sign-in page

`platform/mock/hosted/HostedAuthGate.tsx:78-81`

The dialog and its backdrop do disappear. But Fluent's focus trap stays active behind the page and takes the cursor away after the first letter.

At 120 ms per letter: 12 of 12 attempts failed (reason dialog and conflict dialog, mouse and keyboard, 3 each). Each field kept 1 letter: "t" of "tester-one", 1 of 11 password letters. With no dialog open, 6 of 6 worked. On `151debd`, typing worked with a dialog open too.

The sign-in page also starts as `aria-hidden="true"`, so a screen reader cannot find it. Each wrong try counts toward the sign-in lock. Reloading the page gets the person in, but loses the text this fix is meant to keep.

Expected: the trap is off while the app is behind the sign-in page. The fix needs a browser check, because the jsdom test usually passes with this bug.

When the fields were filled by script instead of typed, the rest worked: the same account got the dialog back with its text; another account and a deliberate sign-out left nothing behind.

## High

### F2 (old, W5 not finished): the analyst's workspace still overwrites a colleague silently

`pages/Workspace/WorkspaceLoaded.tsx:111-118`, `hooks/useAutosave.ts:200`

The workspace does not pass `readCurrent`. A colleague changes answer Y. I save answer X. The page moves to the newer version but still shows the old Y. I then edit Y, and the colleague's text is replaced with no dialog.

The submitter form does the same when the re-read after the conflict fails.

### F3 (old, W5 not finished): IT domain answers still overwrite a colleague silently

`components/doors/AppDoorQuestions.tsx:131`, same pattern at `:176` and `:191`

A save answers with the revisions of every question (`backend/src/usecases/doors/answers.ts:42`), and the page takes them all. If I have unsaved text in A while my save of B returns, A gets the colleague's revision, and my next save replaces their answer.

Expected: take the new revision only for the questions that were sent.

### F4 (partly new, W8 and W11): a refused "Use" or "Accept all" can overwrite a colleague

`hooks/useAutosave.ts:393`, `components/submission/useSuggestionDecisions.ts:150-154` and `:216-217`

After a 409, saving is released first and the new version is taken before the re-read finishes. Text typed meanwhile goes out under a version the page has not read. The colleague's answer to that question is replaced with no dialog. Confirmed for both buttons, and with the real 1-second pause.

Expected: keep saving on hold until the re-read is done.

### F5 (old, W1 not finished): a failed re-read still removes the workspace and the definition editor

`pages/Workspace/Workspace.tsx:50-52`, `pages/Admin/DefinitionEditor.tsx:104`

W1 is fixed on the three submitter pages. In the workspace, typing offline and then reconnecting with one failed read shows "We could not load this request", and the typed text is gone. The definition editor disappears the same way.

### F6 (old, not in the first review): after a dialog closes, the page stays hidden from screen readers

Seen with `components/reviewer/AppReasonDialog.tsx`, opened from the workspace.

After Cancel or Escape, the app keeps `aria-hidden="true"` (still there after 4 seconds) and focus goes to the page body, not the button that opened the dialog. Chrome's accessibility tree then held 2 items and 0 buttons. It recovered to 272 items once a field was clicked, although the attribute stayed.

This is also why `AddDomains.test.tsx` fails under load.

## Medium

### F7 (new, W15): "Try again" puts an older edit over a newer saved one

`components/admin/useDraftEditor.ts:143`, `:173-177`, `:188-195`

Edit a question's wording to OLD (fails), then to NEW (saved). The page still says "Not saved". Try again sends OLD, and NEW is lost. The same happens after "Reapply mine". "See theirs" is correct: it drops the failed edit of that item and keeps the others.

### F8 (old, now easier to reach): "Try again" can lose edits without saying so

`components/admin/useDraftEditor.ts:137`, `:155-159`, `:173-177`

- Two failed edits, and the first item has since been removed: the page says "Saved" and never mentions the first edit.
- Two failed edits, both changed by someone else: only the second conflict is shown.
- One failed edit that no longer applies: the page stays on "Not saved", and Try again then does nothing (new).

### F9 (new, W14): a conflict on the form tracker deletes what was typed

`components/doors/AppExternalFormTracker.tsx`, the `stale === filledFrom` block

After a conflict every field is refilled with the colleague's values. A long note is gone and is not shown anywhere. On `151debd` it stayed in the box.

### F10 (new, M2): the cursor jumps after "Use", and words land in the wrong answer

`components/submission/useSuggestionDecisions.ts:148`

It checks for typing only in the suggestion's own question. In the browser, with a 1.5-second reply, I pressed Use and typed in the title. The sentence was split: the title got "typing aw" and the other answer got "ay for a while". Both were saved.

### F11 (old, W8 for IT domains): text typed while "Use" is in flight is replaced

`components/doors/AppDoorQuestions.tsx:193`

### F12 (old, like W16): a person can conflict with themselves on an IT domain answer

`components/doors/AppDoorQuestions.tsx:118-131`

Leave the box, come back, type more and leave again before the first save returns. "Someone else changed" opens. Saves are not sent one at a time.

### F13 (old, AI rule 2): "Use" replaces typed text that could not be saved

`components/submission/useSuggestionDecisions.ts:136-145`

If the typed answer is not valid (for example too long), the server never saw it, so it cannot ask. The typed text is replaced without a question. "Edit" does ask. "Accept all" follows the same path (read, not run).

## Low

- **F14:** After about 31 seconds of failed saves, autosave stops and does not start again when the connection returns. The person must type, leave a box or press Try again. The page does say so. `hooks/useAutosave.ts:275-281`
- **F15:** After signing in again, a waiting save can take up to 16 more seconds. The file's header comment says "at once". `hooks/useAutosave.ts:281`
- **F16 (new, browser):** After signing in again as the same user, the tab title stays "Sign in" and focus is on the page body. `platform/mock/hosted/SignInPage.tsx:64`
- **F17 (old):** Add an item and rename it while the add is failing. Try again adds it with the old name and clears the message about the rename. `components/admin/useDraftEditor.ts`
- **F18 (read):** The error page is honest that recent words may be lost, but it could lose less. One failing side panel removes the whole page, and unsaved answers are not sent when the form goes. `router/routes.tsx`, `hooks/useAutosave.ts` (cleanup)
- **F19:** Some fixes have no test that fails without them. See below.
- **F20:** Four tests are unreliable. See below.

## Unreliable tests

| Test | Cause | Real fault? |
|---|---|---|
| `IntakeForm.test.tsx` "answers never reach web storage (D-38)" | "Saved" from a save made during typing satisfies the wait, then the test expects the full text. Under heavy load 2 of 80 runs failed, both with partly saved text. | **No.** No answer reached storage and no text was lost. Wait for the server value instead. |
| `AddDomains.test.tsx` "adds several domains with ONE reason" | The page stays `aria-hidden` after the dialog closes. Waiting 4 seconds did not help. Also fails on `151debd`. | **Yes, F6.** |
| `sessionEnd.test.tsx` "keeps the dialog and its text" | Sign-in does not go through. 3 of 8 runs failed under load. | **Very likely F1.** |
| `LostWork.test.tsx` "Your answers are not saved yet" (new) | Failures are switched on after typing, so the save may already be done. Failed 1 of 6 runs alone. | **No.** Switch failures on first. |

## Do the new tests protect the fixes?

I undid 60 single pieces of the fixes, one at a time, and ran the related tests. Most were caught. These were not:

- **M1:** the old "Working…" condition can come back; the M1 test passed 6 of 6 times.
- **W8:** `hold()` can do nothing.
- **W9:** the `key` on `DescribeIdea` and on `RespondToInfo` (only `IntakeForm` is tested).
- **W12:** writing the accepted draft into the cache (`useDoors.ts`).
- **W14:** the tracker version passed on in `DoorWork.tsx`.
- **W7:** the fresh Discard count, and waiting for it.
- **W15:** "See theirs" and Discard dropping failed edits.
- **W17:** `AppErrorBoundary` in `App.tsx`.
- **W2:** emptying the cache for another account, and the theme class on the portal node.
- **Smaller:** resetting the maximum wait, no save after leaving the page, `networkMode` on Send, leaving out questions in conflict, "sent" values in the re-read.

## Result per finding

| Finding | Result |
|---|---|
| W3, W4, W6, W7, W9, W10, W13, W16, W17, M1, M14 | Fixed for the case described |
| W1 | Submitter pages fixed; workspace and definition editor not (F5) |
| W2 | Works with no dialog open; blocked with one (F1) |
| W5 | Not fixed for two ordinary cases (F2, F3) |
| W8 | Fixed on the request form; not for IT domains (F11), and see F4 |
| W11 | Fixed, except when the re-read fails (F2) or a decision is refused (F4) |
| W12 | Fixed; F11 remains |
| W14 | Retry works; typed text is lost (F9) |
| W15 | Failed edits are kept, but sent in the wrong situations (F7, F8) |
| M2 | Focus moves to the answer (browser), but also when it should not (F10) |

Also checked and good: dialog styling and theme inside the new portal node; Use by keyboard on the one-screen page and the one-question form; "Replace my answer" on an answered question; no save after leaving the page; a real two-person conflict on the request form, with no loop; the workspace form keeping focus when tabs appear (existing test).

## Must fix before merge

F1, F2, F3, F4, F5, F7, F9 and F10. F6 is old, but it blocks screen reader users and should go in the same round.

---

# Round 2, 2026-12-23

Recheck of F1 to F20 on a fresh copy, plus F21 (a failed re-read on domain review, governance and the request page). The working tree changed while I worked, so I refreshed the copy. All suite, browser and single-change results below are for the refreshed tree. Some hook and draft-editor probes ran a few minutes earlier, on a copy that lacked only three new test files and one test helper.

**Verdict: FAIL.** F1, F2, F4 to F18 and F21 are fixed for the cases described. F3 is still open in one path, F19 is partly open, and F20 has one test left. Three high findings remain: two are caused by the fixes, and one is already in `151debd`.

## Evidence

- **Full frontend suite, no artificial load:** 3 runs, each 1,562 of 1,562 in 147 files.
- **Chrome 159** (headless, temporary profile, hosted build, in-page fake API): F1, F6, F10, F16, the focus timers, R3, R4, R10, R11.
- **jsdom probes** (real hooks and components, test fakes): F2 to F5, F7 to F9, F11 to F15, F17, F18, F21, R1, R2, R5 to R9, R12, R13. The probes behind R1 to R9 also ran on `151debd` source, to tell new from old.
- **Only read:** a save sent after Send. It carries the version from before Send, so the server should answer 409.
- **Not tested:** screen readers, Safari, Firefox, the live site, the real server.

## Status of F1 to F21

| Item | Status | What I saw |
|---|---|---|
| F1 | Fixed | 18 of 18 sign-ins at 120 ms per letter worked, by mouse and keyboard, with no dialog, the reason dialog and the conflict dialog. Before: 12 of 12 failed with a dialog open. The dialog and its text came back. |
| F2 | Fixed while the page is open | Not when the page is left: R2. Unsaved answers recovered by retry, "Try again", reconnect and the next keystroke. Two people on different questions, 25 rounds, twice: no false conflict, nothing lost. |
| F3 | **Partly open** | Save and "Keep mine" are fixed. "Use" is not: R1. |
| F4 | Fixed | A refused Use or Accept all now leads to a conflict, not an overwrite. |
| F5 | Fixed | The workspace and the definition editor stay, with the typed text. |
| F6 | Fixed | After reason (Cancel and Escape), conflict, leave and admin discard dialogs: not `aria-hidden`, 13 to 30 buttons exposed, focus on the opener or the edited box. |
| F7 | Fixed for the case described | New gaps in "Try again": R6, R7. |
| F8 | Fixed | Every conflict is kept and counted. |
| F9 | Fixed | Typed notes stay, with "Use theirs" and "Keep mine". |
| F10 | Fixed | The whole sentence stayed in the box being typed in. |
| F11 | Fixed | Typed text is kept and the person chooses. |
| F12 | Fixed | No conflict with yourself. |
| F13 | Fixed | Use asks first; Accept all skips the question and says so. |
| F14, F15 | Fixed | Saving restarts at once on reconnect and on signing in again. |
| F16 | Fixed | Tab title and cursor come back. |
| F17 | Fixed | Add then rename keeps the new name. |
| F18 | Fixed, but causes R2, R4 and R5 | Words are sent when the form goes. |
| F19 | Partly open | 16 of 55 single changes are still not caught. See below. |
| F20 | 3 of 4 fixed | `AddDomains` still fails often under load. See below. |
| F21 | Fixed | Same element and typed text on domain review; same page kept on governance and the request page. 403 and 404 remove the page. A failed first load shows an error and Try again works. No endless spinner. A cached copy is not shown when its read fails (workspace, request page). Moving between requests: R3. |

**Focus timers (350 and 1500 ms):** they never took focus from someone typing, tabbing, or using a second dialog opened soon after the first. One small case remains: R10.

## Open findings

### High

**R1 (new, the rest of F3): pressing Use on one IT domain question lets the next edit overwrite a colleague's answer to another question.**
`hooks/queries/useDoors.ts:114`. After Use, the cached overview takes the revisions of *all* questions but the new value of only one. Steps: a colleague answers B, I press Use on A, B still looks empty, I type in B. My text replaced theirs with no conflict. `151debd` passes the same probe. Taking only the revision of the decided question made the probe pass in a scratch copy.

**R2 (new): the save sent when the form goes can overwrite a colleague's answer.**
`hooks/useAutosave.ts:466-479` and `:141`. That save skips the checks the normal save makes. Two cases, both silent:
- The re-read after a conflict failed, so answers are held back. The person edits one and leaves.
- The person leaves while a save that will be refused is on its way, with another question just edited.

**R3 (old, also in `151debd`): jumping straight between two requests can save one request's answer into the other.**
`pages/Workspace/Workspace.tsx:64`; also `DomainReview.tsx:73` and `Governance.tsx:78`. The `key` does not contain the request id. In Chrome I opened request 2, the queue, then request 1, and went back two entries. The page said request 2 but showed request 1's answer. One edit replaced request 2's own answer. On domain review the sign-off note carries over, and on governance the chosen decision. It needs the second request to be cached and a jump in browser history; in-app links go through a list or open a new tab.

### Medium

- **R4 (new): "Leave" sends the words anyway.** The dialog says "that answer is lost". With saves failing and then working again, Chrome sent the answer 578 ms after Leave. `components/submission/LeaveGuard.tsx:27`, `useAutosave.ts:466`.
- **R5 (new): words can go out as someone else.** The account is checked when the form goes, but the save can wait up to 16 seconds for a retry. If another account signs in meanwhile, it is sent as them. Switching the test person is not checked at all. `useAutosave.ts:467`.
- **R6 (new): "Try again" can put an older draft back on screen.** If an edit is saved while the draft is being read, the older read wins. The page shows the old text, and the next edit is refused as changed by yourself. `components/admin/useDraftEditor.ts:267`.
- **R7 (new): "Try again" can overwrite your own newer edit from another tab.** `151debd` showed a conflict. `useDraftEditor.ts:297-310`.
- **R8 (old): two quick admin edits can overwrite another administrator.** The second edit takes its base revision when it is sent, not when it was typed. `useDraftEditor.ts:188`.
- **R9 (old): IT domain conflict, "Keep mine", and the re-read fails.** The dialog closes, the text is not saved, and nothing says so. `components/doors/AppDoorQuestions.tsx:198`.

### Low

- **R10 (new):** if focus is on nothing 1.5 seconds after a dialog closes, the page jumps back to the opener (scroll went from 512 to 0). `components/common/AppDialog.tsx:33`.
- **R11 (new):** signing out on purpose with unsaved words shows "You were signed out after one hour".
- **R12 (old):** in the draft editor, a removal whose reply was lost is reported as "no longer applies" although it worked. "Reapply mine" says nothing when the read fails.
- **R13 (old):** words are still lost without a message when the person leaves during a Use, or after a colleague changed a different question.
- **R14:** missing test protection and one unreliable test, below.

## Tests

**F19.** I made 55 single changes, one at a time; 39 were caught. Not caught:

- **From round 1:** fresh Discard count and waiting for it; "See theirs" dropping failed edits; emptying the cache for another account; the theme class; the maximum wait reset; `networkMode` on Send; leaving out questions in conflict; "sent" values in the re-read.
- **From round 2:** `KeepFocusToolsAlive` in `AppProviders`; the conflict check before the last save; revisions after "Keep mine" on a domain question; the cached copy after a failed read (request and workspace); the first-load state in `rereads.tsx`; `AppSectionBoundary` in the form.

**F20.** `AddDomains.test.tsx` "adds several domains with ONE reason" failed 3 of 4 runs under load. The app is fine: in Chrome the page was readable again within 250 ms. The test helper `test/renderApp.tsx` does not mount `KeepFocusToolsAlive`, which the real app does. With it mounted in my copy, the test passed 8 of 8 under load. In those 8 runs two other tests failed once each: the leave dialog test in `LostWork` (time limit) and the dialog test in `sessionEnd`.

## What still blocks a commit

- **Caused by the fixes:** R1, R2, R4 and R5. R2, R4 and R5 are all in the save sent when the form goes.
- **Already in `151debd`:** R3. It does not come from this change, but it writes one request's answer into another, so I recommend fixing it now.

R6 to R14 can follow.

---

# Round 3, 2026-12-23

Recheck of R1 to R14 on a fresh copy of the working tree. The frontend did not change while I worked.

**Verdict: PASS.** Nothing the fixes caused still blocks a commit. One new medium problem is in the draft editor (S1). It loses nothing silently and one click settles it.

## Evidence

- **Full frontend suite, no artificial load:** 2 runs, each 1,594 of 1,594 in 152 files.
- **`AddDomains` under load** (7 busy processes, run together with `sessionEnd`): 8 of 8 passed.
- **Chrome 159** (headless, temporary profile, hosted build, in-page fake API): R3 (workspace and request page), R4, R10, R11, the Tab walk for R14, and the round 2 checks for sign-in and dialogs again.
- **jsdom probes** (real hooks and components, test fakes): R1, R2, R3 (all four pages), R5 to R9, R12. The draft editor probes also ran on `151debd` and on the round 2 code.
- **Not tested:** screen readers, Safari, Firefox, the live site, the real server.

## Status of R1 to R14

| Item | Status | What I saw |
|---|---|---|
| R1 | Fixed | After Use on A, my edit of B becomes a conflict and the colleague's answer stays. |
| R2 | Fixed | Leaving after a failed re-read, or during a save that gets a 409, overwrites nothing. |
| R3 | Fixed | Chrome: after the history jump, request 2 shows and saves its own answer. The request page starts fresh too. In jsdom, no sign-off note or governance choice carries over. A re-read of the same request keeps the same element and the typed text on all four pages. |
| R4 | Fixed | Chrome: after Leave, nothing was sent in 20 seconds with the network back. |
| R5 | Fixed | Nothing is sent after another account signs in, after sign-out, or as another test person. The same account coming back still gets its save. |
| R6 | Fixed | The newer text stays, and the next edit is accepted. |
| R7 | Fixed for Try again | It is now a conflict to choose. See S3 for quick edits. |
| R8 | Fixed for the case described | The other administrator's change is kept. One narrower case remains: S2. |
| R9 | Fixed | The message appears, Try again works, and a second failure keeps the message. |
| R10 | Fixed | The page stayed at 400 after scrolling. Focus still returns on a scrolled page after Cancel, Escape and Enter. |
| R11 | Fixed | The plain sign-in page appears, with no "one hour" message, also 20 seconds later. |
| R12 | Fixed | A removal whose reply was lost counts as done. A failed read is said in words. |
| R13 | Accepted | Words given up on leaving are not sent, as in `151debd`. |
| R14 | Fixed, small gaps left | See "Tests". On the workspace page, 34 Tab and 12 Shift+Tab presses stopped at the same places with and without `KeepFocusToolsAlive`. |

**Normal quick editing raises no false conflict:** 30 edits to 3 items without waiting, and 12 quick edits while another administrator edited other items, all saved.

## Open: caused by the fixes

- **S1, medium: after one failed save, "Try again" can report a conflict with yourself.** `components/admin/useDraftEditor.ts:307-317`. Steps: one save fails, then the person removes the same item, or reorders the same view again. The second edit is held back. "Try again" sends the first edit, then says "You changed ... again (perhaps in another window)" about the second. The line stays "Not saved", and "Try again" does nothing more. "Reapply mine" finished the removal correctly. `151debd` and the round 2 code handled both cases without this message.

## Open: older, also in `151debd`

- **S2, medium:** a third quick edit can still overwrite another administrator. It happens when the reply to the first edit reports their change while the second is still being saved, because the screen still shows the old text. `useDraftEditor.ts:267`.
- **S3, low:** two quick edits can overwrite your own change from another window. `useDraftEditor.ts:195-196`.
- **S4, low:** if a reply is lost and you edit the same item again, the conflict names you as the other person. Nothing is lost silently.
- **S5 (R13), low:** words not yet sent are lost when leaving the workspace, review or governance page. Known and accepted.

## Tests

- **S6, low:** I made 28 single changes. 18 were caught, 2 only when made together (below), and 8 were not caught:
  - the `key` on `DomainReview` for another request (only another domain is tested), on `Governance` and on `SubmissionDetail`;
  - leaving out domain questions in conflict, and the revisions after "Keep mine" on a domain question;
  - the first-load state in `rereads.tsx`;
  - the theme class on the portal node;
  - the `leaving` flag at sign-out (a second check covers the tested case).
- The two "form is gone" checks in `useAutosave.ts` back each other up. Removing both makes 3 tests fail.
