# QA: wave 1 (work queue, domain queue, review page, Sent page, titles, motion)

2026-12-24. Independent check of `evidence-desk` at `2fd837c` against `origin/main`. The hosted build, sample data, a scripted AI, a real Chrome at 1440 x 900 and 390 x 844. Every person and request is made up. The checker built none of it.

**Verdict: FAIL as it is. Not safe to go live until D1, D2 and D3 are fixed.** They are small. Nothing found loses saved work or shows somebody data they may not see.

| Point | Result |
|---|---|
| 1. The diff: access, lost work, data in the wrong place | Access and data: PASS. Told something false: FAIL (D1, D2, D4 to D8) |
| 2. The tester guide, Parts 2, 3 and 5 | FAIL: 19 changes are needed (below). Every script can still be finished, at both sizes |
| 3. Two people, slow and failed network, session end, back and forward, outside links | PASS for the writes and typed text; defects D4, D5, D6, D9, D11 |
| 4. Data of the live version read by this one, and back | PASS. D8 for a sign-off without a stored hash, which no version has ever written |
| 5. HCI | Good, with the notes below |

## Defects

| Id | Blocks | Severity | What a person sees | Where | How to see it |
|---|---|---|---|---|---|
| D1 | Yes | medium | Sign-off dates are in UTC on the queues and in local time elsewhere, so an afternoon or evening sign-off shows the next day | `frontend/src/components/progress/stateWords.ts:42`, `pages/DomainQueue/DomainQueue.tsx:64` (`timeZone: 'UTC'`) | Bea, work queue, select ITR-2026-0003: AI "Signed off October 26". Its governance page: "October 25" (Utah time) |
| D2 | Yes | medium | "Only mine" looks the same on and off. When on, the page says "Nobody else is holding a request.", which is false; the filter stays in the address | `pages/Queue/Queue.tsx:523`, `components/queue/waitWords.ts:84` | Assign one request, press "Only mine" |
| D3 | Yes | medium | The title line that stays floats below the header: 28 px at 1440, 44 px at 768, 100 px at 390. Page text shows above it and is covered by it. The header's place is measured before the test bar scrolls away | `components/layout/AppPageTitle.tsx:104`, `:170` | Bea, any request page, scroll down |
| D4 | No | medium | The work queue never says who has a request (the old list had "Assignee"). A colleague's request looks free, "Assign to me" takes it without a word, and after a conflict the list "was read again" but shows nothing new | `pages/Queue/QueuePreview.tsx:136` | Two coordinators; one assigns while the other looks |
| D5 | No | medium | One failed background read (now every minute) replaces the whole domain queue with "We could not load the queue." The work queue keeps its rows and says so | `pages/DomainQueue/DomainQueue.tsx:215`, `:327`, `:348` | Fail the queue read once after the list is up |
| D6 | No | medium | A request back with the coordinator, waiting for the requester, or not taken forward still counts as "needs you" for every IT domain not signed off. Nothing can be done on it. "Assign to me" then says "It changed while you were looking", which is not true. The rows are in the live version too; the headline count is new | `backend/src/usecases/review/queue.ts` (`awaiting` read has no stage check), `DomainQueue.tsx` `failure` | "Back to the intake coordinator", then "Disqualify"; open the domain queue |
| D7 | No | low | Undo after taking a colleague's review leaves "Not assigned"; the colleague does not get it back. The work queue does put the colleague back | `pages/DomainQueue/DomainQueue.tsx:200` | Two reviewers of one IT domain |
| D8 | No | low | A sign-off with no stored hash is "out of date" to the review page and to governance, but "signed off" in the bars and both queues. The coordinator reads "Waiting for the IT domains" beside full green bars, and the reviewer is not told | `backend/src/usecases/review/queue.ts:95`, `shared/src/engine/progress/domainStates.ts:42`, against `shared/src/engine/workflow/signoff.ts:35` | Remove `answersHash` from a stored sign-off |
| D9 | No | low, older | A colleague signs first: "It was not signed off. ... look at it and try again" stands beside "Signed off by ...", there is nothing to try, and the typed comment is out of sight. The same after a lost answer, although the sign-off was recorded | `components/signoff/AppSignOffField.tsx:197` | Two reviewers of one IT domain |
| D10 | No | low, older | Governance conflict: "Nothing was recorded. Nothing was recorded." | `pages/Governance/Governance.tsx`, the CONFLICT sentence and the caller's | Two coordinators on one decision |
| D11 | No | low | After "Show it" the focus falls to the page body | `pages/Queue/Queue.tsx`, `DomainQueue.tsx` (`onShow`) | Press it with the keyboard |
| D12 | No | low | One state has two names: "Needs another look" in the queue, "Out of date: answers changed after sign-off" on the page | `components/signoff/signoffWords.ts` | A changed answer after a sign-off |

## What was checked

- Access: the new route and the domain queue as requester (2), reviewer of the domain, reviewer of another domain, reviewer of two, coordinator, administrator, unknown person, and no sign-in. The handler refuses each time. This app has no committee sign-in.
- Reviewers get names and states of other IT domains, never a flag or who has it. No request title in a tab title, the address, browser storage or the server log.
- Backend tests of these parts: 414 passed, 60 skipped (they need a database).
- Two people: assign, sign off, send back, record a decision, answer the same question at the same time. The last gives "Keep theirs / Keep mine", and both texts are shown.
- Network: failed, slow and lost answers on assign, sign-off, answer save, and list reads. Typed text stays each time. A double press sends once.
- Session ended: the typed answer and comment stay on the page and are there after signing in again.
- Back, forward, a link from outside, and switching the person: right each time; nothing of the last person is left.
- Data: 14 requests made on the live version (draft, with the coordinator, waiting for the requester, with IT domains, with governance, decided, not taken forward, withdrawn, flagged, sign-off out of date, sign-off withdrawn), half of the sign-offs without a hash. 2,264 reads on both versions differ only in the new fields and in the out-of-date sign-off moving to "needs another look". The way back: 2,654 reads, the same.

Not checked: the live site, a real database, a real AI, a screen reader, and what the other agent covers (sizes, axe, reduced motion, 200 requests).

## The tester guide: what to change

The same at 1440 and 390 unless it says so. The pictures of the queues, the review page, the Sent page and governance are all old.

**Part 2**

1. "On the Work queue, open Late booking predictor..." becomes: "On the Work queue, under **Needs you**, press the title **Late booking predictor for clinic visits**. The line under it says 'Choose who reviews it'."
2. Add once, for a wide screen: "Pressing the title opens the request. Pressing the row beside the title shows a preview on the right."
3. Lena Fox, "the same three parts" becomes: "the badge 'Added automatically by AI' and Sam's own sentence. Open **Read the AI's reason**. It shows 'AI's reading', marked 'Written by AI, not checked', and 'Why that routes here'."
4. "On the Domain queue, open the request" becomes: "On the Domain queue, under **Needs you**, press its title."

**Part 3**

5. "Scroll to What Security needs. The section Work on Security questions is already open; if you closed it..." becomes: "On the right, find **What Security needs** (on a phone, scroll down). Press **Draft answers with AI**." There is no such section to open any more.
6. "Scroll down. Sign off for Security is greyed out, and the page says 'Sign-off is blocked: Security sign-off needs: Security questions answered'" becomes: "**Your sign-off** stays at the bottom right (on a phone, scroll down). **Sign off for Security** is greyed out. Beside it: 'First, answer the question above.'"
7. "'Sign-off is blocked' goes away..." becomes: "'First, answer the question above.' goes away. The page says 'You are recording: ITR-2026-0001 signed off for Security, by Dana Cho, today.' and 'You can sign off now.' The button turns red."
8. Signed off: add "The badge beside the title says 'Signed off', and the first part of the bar is green."

**Part 5, Scripts A, B and C**

9. "Her Work queue opens on another tab." Remove.
10. "Press the tab With governance." and "Open ITR-..." become one step: "Under **Waiting on others**, press the title of ITR-2026-0007. The line under it says 'Waiting for EAC' and the number of days."
11. "On the right, under Next steps, press Record the decision.... The link Sign-offs and governance..." Remove: the title opens the governance page at once. Remove the picture of Next steps.
12. "the page 'Governance: ITR-2026-0007'" becomes: "the page headed 'ITR-2026-0007 Room booking screens outside conference rooms', with 'Governance' under it." The same for 0008 and 0006.
13. "is not in the tab" becomes "is not in the list" (three times).

**Part 5, Script D**

14. D3: "Open Shared folder..." becomes: "Under **Needs you**, press the title **Shared folder for clinic supply counts**."
15. D3: "Scroll down to What Data needs" and "Scroll down to Your sign-off" become: "On the right, under **What Data needs**" and "At the bottom right, under **Your sign-off**" (on a phone, scroll down).
16. D4: "press the tab With IT domains" and "Every IT domain has signed off. Ready for governance." become: "Under **Needs you**, 'Shared folder for clinic supply counts' says 'All signed off. Choose who decides'." The note about ITR-2026-0003 stays; its words are the same new ones.
17. D4: "The page 'Governance:' and your reference number opens" becomes: "The page headed with your reference number and 'Shared folder for clinic supply counts' opens, with 'Governance' under it." If the tester uses the preview: its red **Send to governance** only opens the request; nothing is sent yet.
18. D2: "Your request was sent" now shows a line from the request to Data and "When all have signed off, a governance body decides."
19. "The page 'Your request was sent' still says 1 IT domain" is no longer true: an IT domain that AI adds appears there as another line.

Still right: every other step of Parts 2, 3 and 5, and all of Parts 1 and 4.

## HCI: what would trouble a first-time reviewer

- **Work queue.** (1) The red button names an act it does not do: "Send to governance" and "Record the decision" only open a page. Say "Open to send" or put the three dots back. (2) Nobody sees who has a request (D4). (3) The preview of "Choose who reviews it" says nothing about the request, so it must be opened to decide.
- **Domain queue.** (1) Each row repeats the rule's question, cut off in the middle, and many rows read the same; the subject would help more. (2) The small bars have no key and no words beside them. (3) "Needs you" holds requests nobody can act on (D6).
- **Review page.** (1) Two panes that scroll on their own: the brief lies partly under the fixed sign-off and is easy to miss. (2) "Saved when you leave the box" has no "Saved" after it; "Complete" appears elsewhere. (3) "AI was added by AI" reads as a mistake; say "The AI domain".
- **Governance.** (1) The decision form starts below the fold at 1440. (2) The date reads "2026-12-23" after it is recorded, and "December 23, 2026" for the requester. (3) "Summary for the committee" stays as an empty box after the decision.
- **Sent.** (1) The circle beside each IT domain has no word. (2) "When all have signed off" reads oddly with one domain. (3) On the coordinator's route the title is small and grey, above the number.

**Must stay:** the two groups and the reason in plain words; opening at the right place for the next step; rows that never move under the reader; "First, answer the question above."; "You are recording: ..."; the title and number at the top of every page; a sign-off that stays in view; the two answers side by side in a conflict; typed text that survives a lost session; Undo that says where it was done.

## Recheck of D1 to D12 (2026-12-24, `2e8d396`)

**Verdict: PASS. Safe to go live: yes.** Each defect was looked at again with its own steps, in the hosted build and a real Chrome. What followed was looked at in `bbe3639`: the focus ring no longer touches the words below the title, the gap above the first group is normal, and the review page says "Take over from Mo Tanaka", then "Taken over from Mo Tanaka."

| Id | Result | What was seen |
|---|---|---|
| D1 | FIXED | Queue and governance page give the same day, also with the browser set to Tokyo and Honolulu |
| D2 | FIXED | "Only mine" has a tick and a border when on; the empty group says "None of yours waits for others." |
| D3 | FIXED | The line starts exactly where the header ends, at 1440, 768 and 390 and at four scroll positions |
| D4 | FIXED | "Assigned to Ana Shah" in the preview, "Take over from Ana Shah", "Taken over from Ana Shah." Undo gives it back to her |
| D5 | FIXED | The rows stay under "We could not refresh this page."; Try again clears it. The work queue does the same |
| D6 | FIXED | Requests with the coordinator, waiting for the requester or not taken forward are gone from the list and the count, also when read two to a page. A flagged one stays |
| D7 | FIXED, as decided | "Take over from Mo Tanaka", then "Taken over from Mo Tanaka." with no Undo |
| D8 | FIXED | A sign-off without a hash is "Needs another look" in both queues, on the review page and for governance; the coordinator reads which IT domains it waits for |
| D9 | FIXED | After a colleague signs first: who signed, "Your comment was not sent.", and the comment to copy. After a lost answer the second press shows the sign-off and no error |
| D10 | FIXED | "Nothing was recorded." once |
| D11 | FIXED | Focus goes to the changed request, or to the first heading when none is left |
| D12 | FIXED | "Needs another look" in the queue, the badge and the message |

Nearby: going back to a list, by link or by the browser, selects the opened row and puts focus on it. Data made by the live version still reads the same except for the changes above.

Two small notes, neither blocks: after leaving a request by the menu, the next visit to the queue also puts focus on the old row, on the test site even after switching to another person who also has that request (`frontend/src/hooks/openedRow.ts`, never cleared by other pages or by the switch); and "Nothing changed. It changed while you were looking" contradicts itself: "You did not get it. Somebody changed it first." is clearer (`pages/Queue/Queue.tsx`, `pages/DomainQueue/DomainQueue.tsx`).

## Release candidate: the way back to the queues (2026-12-24, `070b132`)

**Verdict: PASS. Safe to go live: yes.** Looked at in the hosted build and a real Chrome.

Found at `79c68a8`, checked again at `070b132`:

| Found | Now |
|---|---|
| A press on another row in the first 0.2 to 0.3 seconds after "‹ Work queue" or "‹ Domain queue" was overwritten by the old row | FIXED. 210 fast presses, arrow keys and titles from 0 ms, both queues, link and browser button, also with a processor slowed four times: all right |
| After more than five minutes on a request, the work queue selected the first row | FIXED. After 5.5 minutes the opened row is selected and has focus, by link and by browser button |
| The person's own step took the row off while focus was on the strong button, which then meant another request | FIXED in both queues. The next row is selected and focus goes to its title, not to the button. With no row left, focus goes to "Nothing needs you right now." |
| The requester's PDF showed the decision's date as "2026-12-24" | FIXED. "December 24, 2026" in the requester's and the coordinator's PDF |

Random ways back (pointer, keys, slow answers, no waiting): 220, with 1,697 checks right and 0 wrong. Also right: a first visit with a late list (focus is not taken), switching the person (the former person's row is never drawn), a link with `?sel=`, a reload, two tabs. The tester guide, walked by script: 293 right, 0 wrong.

**Left, small, does not block:**

1. Where a press on a link gives it no focus (Safari on a Mac works so; imitated in Chrome, not tried in Safari): select one row, press the title of another, go back with the browser button, and the first one is selected. The row, the preview and the button agree. Cause: `?sel=` in the address wins over the row opened (`components/queue/useQueueSelection.ts`). Let the opened row win, or write `sel` when a row is opened.
2. Pressing "Only mine" on or off forgets the chosen row and selects the first one. Focus stays on "Only mine".
3. After browser forward and back again, or after a reload, the row is right but has no focus.

Not tried: a reviewer with two IT domains, lists long enough to have pages, Safari, a screen reader.
