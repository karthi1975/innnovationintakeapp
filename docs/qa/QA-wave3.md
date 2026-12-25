# QA: wave 3, the governance page

Date: 2026-12-25. Branch `evidence-desk`. Plan: `docs/plans/PLAN-all-screens.md` (S17 to S19).

## What was checked

- The page's own tests and the whole frontend suite, on a clean copy.
- Two rounds of independent review and a last look. The first two failed; every finding was fixed and checked again.
- 33 browser checks for this page (`frontend/e2e/governance.*.spec.ts`): each of the four outcomes is recorded once and read by the requester.
- The tester guide, every step walked on a local copy: 376 checks right, 0 wrong.

- All tests on a clean copy of `d00bc92`: exit 0 (frontend 2,846, backend 2,786, shared 2,044). An earlier run failed because the computer went to sleep in the middle of it.
- All 282 browser checks on `b131fcd`: 281 passed. The one that failed (`queues.spec.ts`, check 2) still looked for a heading of the old page; corrected, then 63 of 63 in that file. The page code did not change in between.

## Found and fixed

| Found | Now |
|---|---|
| A reopened request came back with the old outcome and date chosen | No outcome is ever chosen beforehand, and the date is today |
| After a lost answer a second press said "Nothing was recorded", though it was | The page says it cannot confirm it, and only Reload is offered |
| Past midnight the page changed the date without a word | The page never changes a date it has shown |
| A colleague's decision, or a withdrawn sign-off, left the page with no way on | The page reads the request again, says what happened and keeps the choices |
| Two `aria-hidden-focus` failures after the calendar was closed | Focus goes back to the date field; no failure |
| After a reopen the coordinator's page still showed the old decision | It is shown only while the request is decided |

An admin with an old page open cannot overwrite a colleague's recorded decision: the server refuses it (409).

## Not checked

Safari and other browsers, a real screen reader, a real AI draft on this page, a request from before D-90 in a real browser (tested in unit tests only).

## Later

- Coordinator's page: when an answer is lost, a step can still say "It was not done" though it may have been.
- The date picker's day buttons have names that differ from what is seen, while the calendar is open.
- An admin has no list of decided requests; the way in is the request's own address.
