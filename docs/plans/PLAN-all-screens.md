# PLAN-all-screens

> From `docs/architecture/ARCH-all-screens.md` (approved, D-97). Its "Task breakdown" holds each task's goal, owned files and acceptance criterion. This plan sets order and status only.

## Rules

- One commit per task, after the PM's review. Failing test first.
- The files of tasks that run at the same time never overlap.
- A wave goes live only after the Director says yes. Given for wave 1 (D-99); asked again for each later wave.
- The five open questions are asked one at a time, each before the wave that needs it: question 4 before the first release, questions 1 and 2 before wave 4, questions 3 and 5 before wave 8.

## Order

1. S1 and S4 can start now: they add files that nobody else holds.
2. S2 and S3 wait for the uncommitted backend fixes. S5 waits for the review page (T18b).
3. S6, then S7 and S8, then S9. Then waves 2 to 8 in the order of the document.

## Status

| Task | Status |
|---|---|
| S1 to S6, T1 | Done and committed |
| S7 | Done and committed |
| S8 | Done and committed, with the shared list |
| M1 motion parts | Done and committed |
| M2 motion on the review page | Done and committed (`2fd837c`) |
| Sent page, moment 11 | Done and committed |
| S9 and T19 browser checks | Done: 125 of 125 in one run on `070b132` |
| Independent review of wave 1 | PASS on `070b132`, three small things left (`docs/qa/QA-wave1.md`) |
| Wave 2: S10 to S16 | Live since 2026-12-24 (`1376ef7`, then `9e0eca4` with H2, H10 and the tester guide). Report: `docs/qa/QA-wave2.md` |
| Wave 3: S17 to S19 | Live since 2026-12-25 (`c200172`). Report: `docs/qa/QA-wave3.md` |
| Coordinator page: a lost answer is not called "not done" | Live with wave 4 |
| Wave 4: S20 to S24 | Live since 2026-12-25 (`0195ffc`), approved by the Director the same day. Question 2 answered yes (D-100). Question 1 stays open: the server keeps sending what it sends today. Report: `docs/qa/QA-wave4.md` |
| Wave 5: S25 to S30, with two additions (D-101) | Live since 2026-12-25 (`c4d0f40`), approved by the Director the same day. Report: `docs/qa/QA-wave5.md` |
| S42 (added): the requester's earlier replies | In the requester's view, their own earlier question and reply. Owns `shared/src/policy/project.ts`, its test, and the backend tests of the requester's view |
| S43 (added): Send and Reply when the answer is lost | Part of S28 and S29: the page says it cannot tell, sends nothing twice, and Reload settles it |
| Wave 6: S31 to S36 (D-102), with the three-pane editor (D-103) | Built and checked (`docs/qa/QA-wave6.md`). Live on the test site 2026-12-26 (`c648478`) |
| "Reapply mine" fix | Live on the test site 2026-12-26 (`d7100fd`) |
| Six known problems (D-104), and four spreadsheet reading faults | Built and reviewed (`docs/qa/QA-known-problems.md`). Live on the test site 2026-12-27 (`5c6ec50`) |
| Wave 7: S37, S38 (D-105), the command bar | Built and reviewed (`docs/qa/QA-wave7.md`). Live on the test site 2026-12-27 (`01c75cc`) |
| Four small fixes after the live look (D-107), and a colleague's saved change never replaced without a word | Built and reviewed (`docs/qa/QA-wave7.md`). Live on the test site 2026-12-27 (`01c75cc`) |
| All others | Not started |

## Titles and motion (D-98)

`docs/design/MOTION-and-titles.md` applies to every page task: a page is finished only with its titles and its moments.

| id | goal | owns | done when |
|---|---|---|---|
| M1 | Times and curves, the parts that open in place, the travelling title, the moving row, drawn marks and lines | `theme/motion.ts`, `components/motion/**`, `components/progress/**`, `components/common/AppDoneNote*` | Checks 1 to 4 of the document pass on a test page |
| T1 | The page title with its line, the line that stays on scroll, tab titles | `components/layout/AppPageTitle*`, `components/layout/usePageTitle.ts` | One `h1`, no typed text in a tab title from the shared part, the line appears only when the heading is out of view |
| M2 | Moments 3, 4, 6, 7, 8, 9, 10 and the titles on the review page | the review page's files | Checks 1 to 5 pass on the review page |
