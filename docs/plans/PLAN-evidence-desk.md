# PLAN-evidence-desk

> From `docs/architecture/ARCH-evidence-desk.md`. Its "Task breakdown" holds each task's goal, owned files, acceptance criterion and the T19 checks. This plan sets order and status only.
> Approved: D-92 (direction), D-93 (this page). Picture of the result: `docs/architecture/WIREFRAME-evidence-desk.html`.

## Rules for this build

- Starts only after the 2026-12-23 bug fixes are committed. Work happens on its own branch, one commit per task.
- Each builder writes the failing test first and edits only the files its task owns.
- An existing test that breaks and is not named in the task is a defect, not a test to change.
- Only the IT domain review page gets a new layout. Other screens get the colours, font, solid edges and white warnings only.

## Changed by D-94 (2026-12-23)

- The new design covers every screen. The other screens get their own mock-up, architecture and plan: `WIREFRAME-all-screens.html`, then `ARCH-all-screens.md`.
- T3: the font list starts with Sofia Pro, then the system font. Only Century Gothic is removed. This replaces the font rule in ADR-E1 and in the T3 acceptance criterion. Layouts must hold with either font.
- The stops after wave 2 and wave 6 become: the Director is shown the samples and the page, and building goes on. The Director approves before anything reaches the live site.

## Added by D-95 (2026-12-23)

- T22 (new): calm top bar on the test versions, and one thin edge on status badges. Files: `platform/mock/MockBanner.tsx`, `platform/mock/hosted/HostedBanner.tsx`, `components/common/AppStatusBadge.tsx`, their tests.
- The all-screens mock-up is revised to be calmer and shorter before the Director sees it.

## Waves

| Wave | Tasks | In parallel? | Ends when |
|---|---|---|---|
| 0 | Bug fixes committed | | The Director approves the commit |
| 1 | T1 (browser tool and baseline). T6, T7 then T8, T21 | T1, T6, T7 and T21 share no file. T8 waits for T7 | Baseline numbers written; `npm run verify` passes |
| 2 | T3, T4, T5, T17a, in this order | No | **STOP: the Director looks at the Gallery samples** |
| 3 | T9, T11, T16, T20 | Yes | All pass |
| 4 | T10, T12, T14, T15; then T13 | T12 before T13 | All pass |
| 5 | T18 and T17b, then T19 | T18 beside T17b | All 21 browser checks pass |
| 6 | Independent QA | | PASS, then **STOP: the Director approves the page** |

## Status

| Task | Status |
|---|---|
| T1 to T8, T17a, T21 | Done and committed |
| T16 | Done and committed. T18 must pass `actorName` (from `useMe`) and `blockedWords` |
| T20 | Done and committed |
| T9, T14, T15 | Done and reviewed. Committed right after T11, whose `mediaQuery.desk` they need |
| T10, T11, T12, T22 | In progress |
| T5b (new, after T12) | `AppAiDraft` takes an optional label and an optional quote, so `AppAiAddedNote` uses it instead of its own copy of the dotted box |
| All others | Not started |

## After this page

1. "Stop" for AI drafts, with undo for Dismiss (D-93, ADR-E6).
2. The other screens, in the order of `docs/design/APPROACH-ui-innovation.md` section 7.
