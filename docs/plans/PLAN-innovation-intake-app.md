# PLAN-innovation-intake-app

> From: docs/architecture/ARCH-innovation-intake-app.md (§ Task breakdown is the source of truth for each task's goal, owned files and acceptance criterion; this plan sets order, parallelism and status).
> Requirements: docs/requirements/REQ-innovation-intake-app.md (Director decisions D-1 to D-50). Design: docs/design/DESIGN-intake-ux.md, docs/design/HCI-RULES.md.

## Execution order

Each slice ends with the Director checkpoint written in the ARCH task table. The next slice does not start until the Director has run the checkpoint.

### Slice 0: runnable skeleton

| id | depends on | owns files | parallel-safe with | acceptance criterion |
|----|-----------|-----------|--------------------|----------------------|
| T00 | none | see ARCH T00 | none | ARCH T00 |
| T01 | T00 | see ARCH T01 | T09 | ARCH T01 |
| T02 | T01 (final check after T03) | `shared/src/definitions/seed/**` | T03, T04, T05, T07, T09 | ARCH T02 |
| T03 | T01 | `shared/src/lint/**`, `shared/src/engine/diff/**`, `shared/scripts/lint-definitions.ts` | T02, T04, T05, T07, T09 | ARCH T03 |
| T04 | T01 | `shared/src/engine/answers/**` | T02, T03, T05, T07, T09 | ARCH T04 |
| T05 | T01 (real rules after T02) | `shared/src/engine/routing/**` | T02, T03, T04, T07, T09 | ARCH T05 |
| T06 | T04, T05 | `shared/src/engine/{workflow,attention}/**`, `shared/src/policy/**` | T09 | ARCH T06 |
| T07 | T01 | `shared/src/ports/**`, `shared/src/api/common.ts`, `backend/src/adapters/table/{ItemTable,schema}.ts` | T02, T03, T04, T05, T09 | ARCH T07 |
| T08 | T06, T07 | see ARCH T08 | T10 | ARCH T08 |
| T09 | T00 | see ARCH T09 | T01 to T07 | ARCH T09 |
| T10 | T09, T04 | see ARCH T10 | T08 | ARCH T10 |
| QA-0 | T00 to T10 | `docs/qa/QA-slice-0.md` | none | `npm run verify` and `npm run local:smoke` pass; diff reviewed against ARCH and HCI rules |

Dispatch waves: (1) T00. (2) T01 and T09. (3) T02, T03, T04, T05, T07. (4) T06. (5) T08 and T10. (6) QA-0, then Checkpoint 0.

Shared-file rule inside a wave: only the task that owns a workspace `package.json` may edit it. A builder that needs a new dependency in a file it does not own reports it instead of editing.

### Slices 1 to 10

In ARCH order: 1 submitter intake (T11, T12) · 2 BA workspace · 3 admin definition editor · 4 AI on the real endpoint (starts with V0, the endpoint check) · 5 domain review, governance, misroute · 6 scoring, summary, follow-up questions · 7 attachments · 8 attention list, palette, export, dashboard · 9 evaluation · 10 cloud adapters and deployment. Each slice's table is added here when the slice starts.

### Door requirements (ARCH-door-requirements.md, tasks D01 to D19)

Source of truth for each task's goal, owned files and acceptance criterion: `docs/architecture/ARCH-door-requirements.md` section 13.

Waves: (1) D01 and D10. (2) D02. (3) D03, D04, D05. (4) D06. (5) D07. (6) D08 and D12, then D13. (7) D14 and D15. Then QA, then Checkpoint D.
D09, D16, D11, D17 and D18 are built with T25, T26, T23, T27/T29 and T17. D19 goes before GATE 2.

## Gates
- GATE 0 (requirements) approved: yes, 2026-12-10
- GATE 1 (architecture) approved: yes, 2026-12-10
- GATE 1 for the door-requirements addition approved: yes, 2026-12-11 ("ok proceed")
- GATE 2 (pre-merge) approved: pending

## Status log
- 2026-12-10: Gate 1 approved. Plan written. Slice 0 started.
- 2026-12-10: Built and committed (`01c5934`, local `main`): slices 0 to 5 on the server (submissions, AI prefill, analyst workspace, admin definitions, domain review and governance API) and the screens for submitter intake (Form mode and AI mode), analyst queue and workspace, and the admin definition editor. QA report `docs/qa/QA-backend-slices-0-5.md` was FAIL on two findings; both were fixed, QA has not re-run.
- 2026-12-10: Director asked for a first-round demo of the two submitter intake paths. Both were driven end to end in Chrome on the real AI endpoint; runbook in `docs/demo/DEMO-first-round.md`. Rough edges found in rehearsal were sent to two builders (frontend; backend and shared).
- Not built: reviewer and governance screens (T22), extensibility proof (T17), scoring, summary and AI follow-ups (T23, T24), attachments (T25, T26), attention list, dashboard, palette, export (T27 to T29), evaluation (T30), cloud (T31 to T34).
- 2026-12-11: Director supplied door documents (EDW intake, IRQ, HECVAT, Lean Business Case). Decisions D-56 to D-59 recorded; open questions O-19 to O-28. Architect wrote `ARCH-door-requirements.md`; Director approved it. Wave 1 (D01, D10) dispatched.
- 2026-12-11: Door tasks D01 to D08, D10, D12 to D15 built; committed `5cb8512` after wave 6a. `npm run verify` passes after wave 7 (shared 1062, backend 595 + 162 skipped, frontend 539). Gap-closing builder running (door diff and publish, clearable fields, O-numbers, submitter card). Not built: D09, D11, D16, D17, D18 (tied to T25, T23, T26, T27/T29, T17), D19 walkthrough, QA.
- 2026-12-11: QA on door requirements PASS on the fifth run (`docs/qa/QA-door-requirements.md`); committed `49002c9`. D-60 (shared questions save immediately) and D-61 (finish the partly built steps) recorded. Next waves: (A) T22 and T25+D09; (B) T26+D16 and T23 then D11; (C) T24, and the Lean Business Case PDF with the export audit route; then QA and Checkpoints 5 to 7 and D.
- 2026-12-11: D-62: this is a local mock application for the feedback cycle; everything must work locally; AWS later (T31 to T34 parked). Added to the queue after waves A to C: local sample virus check and failure switches; sample set-up of IT-domain requirements and sample data for every state; then QA, a browser run of every path by the PM, and the use-case test guide the Director asked for.
- 2026-12-11: GATE 1 for the local-mock design (docs/architecture/ARCH-local-mock.md) approved by the Director: yes.
- 2026-12-12: Committed `60562fe` (finish-partly and local-mock rounds) and `78f4ea5` (five defects found by driving the app in a browser, fixed; use-case test guide in `docs/demo/TEST-GUIDE-use-cases.pdf`). D-63 recorded as a request: guided follow-up questions in AI mode when the description is too short, two panes in view with the right one scrolling. Architect asked for a plan (`docs/architecture/ARCH-guided-ai-intake.md`); nothing is built until the Director approves it.
- 2026-12-12: GATE 1 for guided AI intake (`docs/architecture/ARCH-guided-ai-intake.md`) approved by the Director: "1a 2a 3a 4a 5a 6a". Wave 1 dispatched: GA-1, GA-3, GA-4, GA-5, GA-6, GA-10.
- 2026-12-12: Guided AI intake (D-63) built: GA-1 to GA-8 and GA-10 done; QA report docs/qa/QA-guided-ai-intake.md (first verdict FAIL, 3 major, 11 minor); findings fixed by one builder (also: date field no longer opens the calendar on Enter after a typed date; AppButton unavailable look; AppInlineButton). PM verify exit 0 (frontend 930). PM browser check at 1568x782 with real AI: draft, counts, Next, Use, fold, Change shown, typing moves nothing. Not checked in a browser: narrow or short window, zoom, keyboard walk, screen reader, AI failure switches, QA re-run after fixes. Waiting at Gate 2; nothing committed.
- 2026-12-12: QA re-run verdict FAIL (no blockers; M-1 counts disagree, M-2 fold while cursor in idea box). Director decided M-1: footer lists every blocking question and marks those with a suggestion "(suggestion to check)"; sample sponsor name in the example text stays until sponsors are loaded from the admin screen. PM ruled M-2 as designed (test added). Builder fixed M-1, hardened the date field, added tests. PM verify exit 0 (frontend 946). PM browser check: footer mark shown, two panes fit at 1568x602, AI Unavailable switch handled, all-answered state reached. QA has not re-run since these last fixes. Waiting at Gate 2; nothing committed.
- 2026-12-13: ON HOLD at the Director's request ("Save current state hold you thought"). State: guided AI intake committed locally as b733839 (not pushed); sample data reset and app restarted on 2026-12-12; REQ has uncommitted D-64 (approved sponsors, list only) and O-35. Waiting on the Director, to ask one at a time when work resumes: (1) fields of an approved sponsor record (PM suggested name, work email, department, title, active switch); (2) approve or not: put the old "Why we ask" sentence back under the idea box, and make a data reset refresh the running app's question text; (3) is the help wording for the problem and sponsor questions right; (4) what a submitter does when their sponsor is not on the list. Not done: QA re-run after the last fixes (report still shows FAIL); browser checks for narrow window, zoom, keyboard walk, screen reader, other AI switches; think-aloud with first-time submitters; design and build of D-64. Next activity asked: break the work into ServiceNow stories under epic Innovation Intake.
- 2026-12-13: Hold lifted. D-64 approved sponsors: all questions answered (fields; list only; not on the list means cannot continue), Gate 0 approved, architect dispatched to write docs/architecture/ARCH-approved-sponsors.md. Still waiting on the Director: the two small fixes (idea-box "Why we ask" sentence; reset refreshing the running app) and whether the help wording is right. ServiceNow: 14 stories STRY2899647 to STRY2899660 entered by the Director under EPIC0014177.
- 2026-12-13: Gate 1 for approved sponsors (D-64) approved with all recommended options (Q1 to Q11). PM choice: keep typecheck green after every wave (AS-1 takes the two one-line backend changes, as the ARCH describes). Wave 1 dispatched: AS-1, AS-2.
- 2026-12-13: Approved sponsors (D-64) built, AS-1 to AS-13 done. QA report docs/qa/QA-approved-sponsors.md: PASS, no blocker or major, findings F1 to F5 minor. Fixed after QA: F1 (error sentence beside the field at once), F3, F4, F5 (a save changing a field and the status together now records two history events), admin filter layout, required marks on the contact boxes. PM `npm run verify` exit 0 after the fixes (tools 32, shared 1127, backend 1072 passed and 237 skipped, frontend 1012, infra 1). PM browser check on reset data: admin screen, P39 blocked then unblocked, picker search and no-match, F1 and layout fixes. Not checked in a browser: reactivate, All/Active/Inactive filter, conflict message, 400% zoom, screen reader, directory test switch, a real AI draft naming a sponsor; QA not re-run after the fixes. Open risk (QA): the send-block reads only views the send requires. Waiting at Gate 2; nothing committed.
- 2026-12-13: Approved sponsors committed locally as 38328e6 (Director: "yes"). Director approved the two small fixes ("yes please"): the idea box help again starts with the old "Why we ask" sentence (restored word for word from 78f4ea5) before the example; a data reset now reaches the running local app (the local server no longer caches published definitions; production unchanged). PM `npm run verify` exit 0 (32 / 1127 / 1073 passed and 237 skipped / 1012 / 1). PM live check: with the app running on old data the idea box showed only the example; after `local:reset` and a page reload, without a restart, it showed the restored sentence. Leftover: docs/design/DESIGN-SYSTEM.md still says "See an example" for the idea box. Not committed yet.
- 2026-12-13: The two small fixes committed locally as 1ef5893 (Director: "yes"). Help wording for the problem question confirmed by the Director ("working is good", read by the PM as "wording is good"); the sponsor help is the Q11 text approved at Gate 1. No question from this round is still open.
- 2026-12-13: Director: "please do all" and a shorter test guide. Done, not committed: PM real-AI sponsor check (listed name suggested from the list with its email; unlisted name gave no sponsor suggestion); narrow layout checked in 320 and 600 pixel frames (one column, no sideways scroll; the tools cannot resize the window); admin Inactive filter and making a sponsor active again checked. Test guide rewritten shorter (about 2,520 words from 4,980; PDF 7 pages from 11; all 41 paths) and DESIGN-SYSTEM idea-box line corrected. QA re-run 2 on guided AI intake (docs/qa/QA-guided-ai-intake.md): FAIL on R2-1 (focus lost after choosing a sponsor by keyboard); fixed with R2-3 (the Form-mode step container is now a named group); R2-2 (the "Every question is answered" message shown twice) left. PM `npm run verify` exit 0 (32 / 1127 / 1073 passed and 237 skipped / 1015 / 1); PM confirmed the focus fix on screen. QA not re-run after this fix. Not checked by anyone: screen reader, two-admin conflict message, real 400% zoom, PDF pages 2 to 7 by the PM.
- 2026-12-14: Committed `9bc4fc0`: "Add a question" moved to the top of the admin question list, with a message saying where a new question landed (Director: "yes"). D-65 recorded: NPP removed, one request type per domain (nine). Builder dispatched to change the seed catalog and tests; the running local data changes only after a reset, which wipes the Director's demo data, so the PM asks before resetting.
