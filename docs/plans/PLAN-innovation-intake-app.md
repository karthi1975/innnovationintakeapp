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
