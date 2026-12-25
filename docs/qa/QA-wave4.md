# QA: wave 4, Home, the request page and lost connections

Date: 2026-12-25. Branch `evidence-desk`, app code at `5c509e0`. Plan: `docs/plans/PLAN-all-screens.md` (S20 to S24). Decision: D-100.

## What was checked

- All tests on a clean copy of `5c509e0`: exit 0 (frontend 3,042, backend 2,825, shared 2,085; 264 backend tests skipped). An earlier run on the same code had one failure, a server test that measures time, while another review used the computer; alone it passed three times.
- All 312 browser checks on `5c509e0`: 311 passed. The one that failed (`queues.spec.ts`, check 2) was running while the computer slept for 110 seconds; the whole file was run again on the same code: 63 of 63.
- Seven rounds of independent review. The first six failed; every finding that had to be fixed was fixed and checked again. The seventh passed.
- The tester guide: the changed parts were walked again on a local copy of `97002b7`, 298 checks right, 0 wrong. The fixes after it change no step of the guide.
- The submission, workspace and review tests on DynamoDB Local: 461 passed (at `a892d96`).

## Found and fixed

| Found | Now |
|---|---|
| A step whose answer was lost was called "not done" | The page says it cannot tell, holds every other write back, and Reload settles it |
| After Reload typed text could be lost, or a colleague's answer overwritten | Typed text stays; a colleague's change is shown beside it; words that cannot be put back are shown to copy |
| Offline, a step waited and was sent later by itself | "You are offline, so nothing was sent." at once, and nothing goes out later |
| A failed check of who the person is took the whole page away | The page stays, unless access was really lost |
| A second question to a requester opened with the first reply filled in | It starts empty; the first reply is kept in the staff history, and Undo puts it back |
| The governance page stayed blocked after a domain signed off again | Every Reload reads again |
| A reason counted an IT domain that had been removed, or missed one that was added | The requester and the coordinator read the same, true reason |

## Known limits

- After a reopen, a second request for information marks standing sign-offs as "needs another look" when it is sent, not only when the reply comes.
- A sign-off made while staff had unshared typing can read "needs another look" to the requester when that typing changes.
- If the browser wrongly says it is offline, steps are refused until it notices the connection again.

## Not checked

Safari and other browsers, a real screen reader, Wi-Fi really turned off (the browser's offline setting was used), the real AI, the whole guide on the live site.

## Later

- The requester's own Send and Reply have no protection yet against a lost answer (wave 5).
- The requester cannot see their own first reply while a second question is open.
- Governance, offline between its two writes: the page says the decision may have been recorded, though the second write never left. Reload settles it.
- Some lists keep old data after a failed read without saying so (the start page, the sent page, the old stage list).
- "You are offline" stays on screen after the connection is back, until the person presses again.
- Small differences from the approved mock-up on Home and the request page (order of domains, colour of the folds, spacing).
