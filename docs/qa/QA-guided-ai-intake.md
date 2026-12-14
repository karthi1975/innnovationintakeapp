# QA: guided AI intake (ARCH-guided-ai-intake, tasks GA-1 to GA-8, GA-10)

QA tester, 2026-12-12. Read-only review of the uncommitted change against `docs/architecture/ARCH-guided-ai-intake.md` (sections 5, 8, 9, 10) and `docs/design/HCI-RULES.md`. No source, test or config was edited. No real AI call, no ports touched, `.env` and `secrets.enc.env` not read.

## Re-run (2026-12-12, after the builder's fixes): Verdict FAIL

No blocker. Two major findings are new from the re-run (M-1, M-2) and the PM must decide or fix them before GATE 2. `npm run verify` is green (exit 0), and the frontend suite passed in all three runs.

Reasons, in order:
1. **M-1 (major).** After a draft with suggestions on required questions, the header, the draft sentence and the footer give different counts (for example "5 need your answer" beside "unavailable until 7 questions are answered"). ARCH 5.3 shows the footer counting the gaps only.
2. **M-2 (major).** A draft finishing while the cursor is in the idea box folds the answered questions. The Director's hard rule is "nothing folds while the person types". ARCH R5 and R6 disagree on this, and no test covers it.
3. **F-3 (major, now accepted).** The two "Change AI" clicks were added on the PM's instruction. The assertions after them are unchanged. Accepted, not a defect.

Everything else from the first run is fixed, accepted, or minor (table below).

### R1. Verify and extra runs

| Run | Command | Exit | Counts |
|---|---|---|---|
| verify | `npm run verify` at repo root | **0** | lint, typecheck (all four workspaces), lint:definitions and build:all (incl. scan:sentinel, clean) passed; test:tools 2 files / 32 tests; shared 27 files / 1095; backend 96 files passed + 9 skipped, 917 tests passed + 219 skipped; frontend 94 files / 930 passed; infra 1 file / 1 test |
| frontend run 2 | `npx vitest run` in `frontend/` | **0** | 94 files, 930 passed, 0 failed |
| frontend run 3 | `npx vitest run` in `frontend/` | **0** | 94 files, 930 passed, 0 failed |

Failing tests in any of the three runs: none. The first run's flake (`Governance.test.tsx`, "needs conditions for Approved with conditions") passed in all three runs. The test types a date and presses Enter, which opened the calendar modal in the first run. The AppDateField fix removes that path, so it is likely the root cause. Three passes do not prove it is gone.

Logs: `<scratch file>`, `<scratch file>`, `<scratch file>`.

### R2. First-run findings, now

The builder's own labels do not match this document's numbering for some items. Its "F-1" is the date field's Enter key, which is not in the first run's list. Below, the first-run ids are used.

| First-run id | Status | Evidence |
|---|---|---|
| F-1 Governance flake | **Fixed (likely), not proven** | No failure in three runs. Root cause is the date Enter path (see above); `AppDateField.tsx:40-64`, `AppDateField.test.tsx:19-44` |
| F-2 blocked "Check and send" looks enabled | **Fixed in code, not checked in a browser** | `AppButton.tsx:33-58` (`unavailableLook` for `[aria-disabled="true"]` and `:disabled`, all variants, hover and press included); `AppButton.test.tsx:34-74`. The test reads the CSS rule text, not the computed style (N-1) |
| F-3 two standing tests changed | **Accepted (PM instruction)** | `FollowUps.test.tsx:216`, `SubmitterRehearsalDefects.test.tsx:170` (one "Change AI" click each) |
| F-4 weakened assertions | **Fixed** | `AiMode.test.tsx` (about line 442) `toHaveValue('Typed here')`; blocked-reason test (about lines 451-455) checks the accessible description and the named link; `KeyboardWalk.test.tsx:118-128` `toHaveValue('Discharge checklist')` |
| F-5 reason links ghost buttons, stray gap before commas | **Fixed; target size accepted under the WCAG 2.2 inline exception** | `AppSendBar.tsx:50-57` (one sentence, `AppInlineButton`, commas are text); `AppInlineButton.tsx` (`display: inline`, no padding). The exception applies: these targets sit in a sentence and their size comes from the text's line height. ARCH 5.5 says "at least 24 px"; that is the general rule, not this case |
| F-6 "1 other question needs your answer" | **Not fixed, kept on purpose; minor** | `AppAiTaskStatus.tsx:33-34`. The builder's reason ("other" is needed once suggestions exist) is sound English, but ARCH 5.3 says "1 question needs…" for one. PM should confirm the copy |
| F-7 "Maria Gomez" sample name | **Accepted (Director)** | `shared/src/definitions/seed/added.ts:119` |
| F-8 two calculations of one count | **Not accepted: became M-1** | The builder's "they agree on the tested cases" holds only for the cases tested. See M-1 |
| F-9 second identical Accept all result does not settle | **Not fixed (minor)** | `DescribeIdea.tsx` settle block (`acceptAllResult !== lastResult`) |
| F-10 colour-contrast rule off in new axe tests | **Not fixed (minor)** | `GuidedAiIntake.test.tsx:22`, `GuidedLayout.test.tsx:24`. The contrast of the new text (Next tint, slate hint, guide line) is untested. Only the unavailable button has a manual contrast check (`AppButton.test.tsx:52-56`) |
| F-11 no test that AI is called only on the button press | **Fixed** | `GuidedAiIntake.test.tsx:186-200`. `draft()` is called only from `DescribeIdea.tsx:285` (button) and `:293` (Try again) |
| F-12 id-literal scan covers only `guide.ts` | **Fixed** | `guide.test.ts:131-142` scans six files. Grep of the new files finds no dotted id literal |
| F-13 idea pane scrolls but is not a tab stop | **Fixed in code; not checked in a browser** | `useOverflows.ts`; `AppTwoPane.tsx:76-88` (focusable group only while the idea pane overflows, under the two-pane query); `AppTwoPane.test.tsx:99-` (ResizeObserver stub). Browser not run |
| F-14 help heading mismatch in Form mode | **Fixed** | `AppFieldFrame.tsx:44-55, 162-165` (`HelpSummaryContext`); `IntakeForm.tsx:14, 27-28, 93, 122` ("See an example"); `IntakeForm.test.tsx:34-40`; `AppFieldFrame.test.tsx:43-47` |

### R3. New findings from the re-run

| Id | Severity | File:line | What is wrong | Evidence |
|---|---|---|---|---|
| M-1 | **major** | `pages/Intake/DescribeIdea.tsx` (`sendMissing` from `missingIds`, `needed` from `buildGuide`); `components/layouts/guide.ts:98-104` (`needed` counts `needsAnswer` and `needsFix` only; `toCheck` is counted apart); `components/submission/AppSendBar.tsx:51` (count = list length) | Counts disagree on one screen while suggestions wait. A required question with a suggestion is `toCheck` (not in `needed`) but is still in the engine's `viewComplete` missing list, so the footer names it. With two suggestions on required questions: header "5 need your answer"; draft sentence "5 other questions need your answer"; footer "Check and send is unavailable until 7 questions are answered: Title, Problem, Description, …". ARCH 5.3 shows the footer with the five gaps and says "5". | Code reading. Not reproduced in a test; the existing footer tests use 7 names only as a component input (`guidedPieces.test.tsx:117`) and 7 in the page (`GuidedAiIntake.test.tsx:58`, the case with no suggestions). Decision needed: count gaps in the footer and say the suggested ones separately, or count the footer's list in the header |
| M-2 | **major** | `pages/Intake/DescribeIdea.tsx` (settle effect, `settleKey`); `components/layouts/GuidedLayout.tsx:94-106` (`settle()` runs at once unless the cursor is inside the list) | A draft finishing (or Accept all) while the person types in the idea box folds the answered questions. The idea box is outside the list, so the fold is not deferred. This breaks "nothing folds while the person types". ARCH R5 says a settle waits only for the list; ARCH R6 says typing never folds. The ARCH does not decide the case. | Code reading. Test at `GuidedAiIntake.test.tsx:215-236` covers typing in the list only. Not reproduced in a browser. Fix: also defer while the idea box has focus, or the PM decides and writes it into ARCH R5 |
| N-1 | minor | `components/common/AppButton.test.tsx:46-63` | The F-2 test checks the CSS rule text, not the computed colours. Whether Fluent's own `:disabled` styles lose to the new rule depends on cascade order, which the test does not check. | Read of the test. Needs a browser check (see section 4) |
| N-2 | minor | `components/common/AppInlineButton.tsx`, `hooks/useOverflows.ts` | No test file names either. `AppInlineButton` is tested only through the `AppSendBar` text; `useOverflows` only through `AppTwoPane.test.tsx`'s ResizeObserver stub | `grep -rl "useOverflows\|AppInlineButton"` finds no `*.test.*` file |
| N-3 | minor | `components/common/AppButton.tsx` via Fluent `disabledFocusable` | A blocked "Check and send" does nothing on press: Fluent drops `onClick` under `disabledFocusable` (`@fluentui/react-aria/lib/button/useARIAButtonProps.js:84-86`). The reason stays visible and described, so it is not silent. Worth a note in the design | Read of Fluent source |
| N-4 | minor (latent) | `components/fields/AppDateField.tsx:42-46, 59-63` | `skipOpen` is set on every Enter with parseable text and cleared only when Fluent calls `onOpenChange(true)`. Fluent does call it on the Enter path (`useDatePicker.js` around line 227-236), so today it holds. A stale `true` would swallow the next open (a click on the icon) in every date field. The `open` state is also a new controlled prop on every date field | Read of Fluent source; no failing test |
| N-5 | minor | hard rules "no raw pixels" and "no new dependency" | Checked by grep and `git status` only; no automated test. The raw-pixel grep of changed and new component files finds only `0` values | Grep (section 3) |

### R4. Hard rules, again

| Rule | Result | Evidence |
|---|---|---|
| No new dependency | **Pass** | `git status` shows no `package.json` or lock file change |
| No raw pixel numbers outside `frontend/src/theme` | **Pass (manual)** | Grep of changed and new component files: no `px` literal; only `0` values (`AppInlineButton.tsx:23-30`, `AppTwoPane.tsx:41, 47, 54, 57`) |
| No question-id literals in new components | **Pass** | `NARRATIVE_QUESTION_ID` (`DescribeIdea.tsx:52`) is the only id constant, used by `IntakeForm.tsx:20, 28`; `guide.test.ts:131-142` |
| Nothing folds, moves or takes focus while the person types | **Pass in the list; fails for the idea box (M-2)** | `GuidedLayout.tsx:94-106` (deferred in the list), `:116-119, 128-137` (focus only on Go to next and Change); `GuidedLayout.test.tsx:124, 137`; idea box: M-2 |
| AI called only on the button press | **Pass** | `DescribeIdea.tsx:181` is the only `request.mutate`; called from `:285` (button) and `:293` (Try again); `GuidedAiIntake.test.tsx:186-200` |

### R5. Changed-code review (AppDateField, AppButton, AppInlineButton, useOverflows, AppTwoPane, HelpSummaryContext, AppSendBar)

- **AppDateField.** Behaviour checked against Fluent's `useDatePicker.js`: Enter on a valid date commits (`validateTextInput`) and then calls `showDatePickerPopup`, which reaches `onOpenChange(true)` and is skipped. ArrowDown and the icon are unchanged. Other users: only `fields/registry.ts:10, 28`. The date fields in the renderer, Governance, attachments and workspace tests passed. Behaviour change across every date field is intended and tested. See N-4.
- **AppButton.** Look is right for every variant and every state (`unavailableLook`, four selectors). `disabled` buttons across the app now get the same look. The check is on CSS text (N-1).
- **AppInlineButton.** A real `<button type="button">`, no padding, focus ring like AppLink. Fine.
- **useOverflows.** Correct logic. It runs only while `active`, and disconnects on cleanup. Not tested directly (N-2).
- **AppTwoPane.** Start pane is focusable only while it overflows (`:76-88`). End pane is always a tab stop in two-pane mode, which ARCH 5.5 asks for. `gridTemplateRows: minmax(0, 1fr)` (`:39`) is the right fix in principle. Layout is not verified in jsdom.
- **HelpSummaryContext.** Keyed by id, default `{}`, provided in `IntakeForm.tsx`. Correct; the id is the imported constant.
- **AppSendBar.** Check and send is `disabledFocusable` and `aria-describedby` the reason; the reason is one sentence with `AppInlineButton` links; `onGoTo(id)` per item. Counts: M-1.
- **Regressions on other screens.** Renderer tests (`renderer.test.tsx` new `layout` describe), Governance, Queue, Workspace and attachments pass in all three runs. The `AppButton` look change reaches every disabled button in the app; that is intended.

### R6. Target size, accepted or not

WCAG 2.2 SC 2.5.8 has an inline exception: a target within a sentence, or whose size is set by the line height of the surrounding text, is exempt. The reason sentence is a sentence and the links are inside it, so the exception applies. ARCH 5.5 says "at least 24 px"; the exception is the reason the builder gives, and it holds. Accepted. Visual size not measured.

## Not checked (QA could not check this)

- Visual: whether the blocked "Check and send" reads as unavailable, in the cascade (N-1, F-2); the reason sentence's size and spacing (F-5); the two-pane layout and its scroll behaviour at 1440x900, 1366x768, 1024x600 and 600 px height; zoom at 200% and 400%.
- Browser behaviour of M-2 (idea box typing while a draft finishes) and M-1 (count mismatch after a draft).
- Screen reader and keyboard walk end to end, including the focusable idea pane.
- Whether the Governance flake is gone for good (three passes only).
- Real AI calls: none made. Ports 8000, 3001 and 5173 untouched. `.env` and `secrets.enc.env` not read. `local:reset` and `local:smoke` not run.

## First run verdict: FAIL

Reasons, in order:
1. `npm run verify` exits 1. The only failing test (`Governance.test.tsx`, one case) is not part of this change and passed on the second frontend run, so it is an intermittent failure in the gate, not a defect in the guided intake. The gate is still red and must be made green (fix or quarantine the flaky test, owned outside this change).
2. "Check and send" looks fully enabled while it is blocked (F-2). The PM saw this in the browser. It breaks the HCI Constraints rule (a blocked action shows that it is blocked).
3. The builder changed two existing tests although GA-8 says to stop and report if an existing test needs a change (F-3). The substance of both tests still holds; the process rule was not followed.

No blocker found. The hard rules (no fold or focus move while typing, AI only on the button, page works with AI off, no question-id literals in `guide.ts`, no new dependency, no raw pixels outside theme, no internal ids in text, one renderer) hold in the code I read. Two of them have no test that would catch a break (see section 3).

## 1. Verify run

| Step | Result |
|---|---|
| `npm run verify` (foreground, repo root) | **exit 1** |
| lint (`eslint . --max-warnings=0`) | passed |
| typecheck (shared, backend, frontend, infra) | passed |
| lint:definitions | passed |
| test:tools | 2 files, 32 tests passed |
| shared tests | 27 files, 1095 tests passed |
| backend tests | 96 files passed, 9 skipped (105); 917 tests passed, 219 skipped |
| frontend tests (in verify) | **92 files, 906 tests: 905 passed, 1 failed** |
| infra tests | 1 file, 1 test passed |
| build:all | not reached by verify (verify stops at the failed test step); run on its own afterwards: **exit 0** |
| scan:sentinel (part of build:all) | clean (1 of 4 output folders present) |

The failing test: `frontend/src/pages/Governance/Governance.test.tsx`, "recording the decision > needs conditions for "Approved with conditions", then saves the form and records the decision" (line 111-114). Error: `Unable to find an accessible element with the role "button" and name "Record decision for INN-2026-0007"`; the DOM at that moment shows the date-picker calendar dialog still open. The file is not in `git status`, and nothing in this change touches the Governance page. It is timing-sensitive (350 ms failure after a keyboard date entry).

Second run: `npx vitest run` in `frontend/`: **exit 0, 92 files, 906 tests passed**. So the frontend suite passed once and failed once with no code change between the runs. The flake is real, but I did not run more repetitions.

Logs: `<scratch file>`, `<scratch file>`, `<scratch file>`. (An earlier background attempt wrote an incomplete log and is not used.)

## 2. Findings

Severity: blocker = must fix before merge; major = must fix or be explicitly accepted by the PM/Director; minor = improve.

| Id | Severity | File:line | What is wrong | Evidence |
|---|---|---|---|---|
| F-1 | major | `frontend/src/pages/Governance/Governance.test.tsx:111-114` | `npm run verify` exits 1 on an intermittent test that this change does not touch. The gate is red. | verify: frontend "92 files, 1 failed / 906 tests, 905 passed"; second `npx vitest run`: 906 passed. File not in `git status`. |
| F-2 | major | `frontend/src/components/common/AppButton.tsx:37-43`; `frontend/src/components/submission/AppSendBar.tsx:41` | "Check and send" is `disabledFocusable` (sets `aria-disabled`) while blocked, but `AppButton` has no disabled or `aria-disabled` style. The `primary` class sets red background, white text and red hover on every state, so the blocked button looks enabled. This breaks the HCI Constraints rule ("a blocked action is disabled and says why") for sighted users. The PM confirmed the look in a browser. The same pattern existed before this change (old `DescribeIdea.tsx` used `disabledFocusable={missing.length > 0}`), but the new footer is the place where it matters. | Code: no `aria-disabled` or `:disabled` rule in `AppButton.tsx` (lines 26-62). Test `AiMode.test.tsx:451` and `GuidedAiIntake.test.tsx:57,118` check the attribute, not the look. |
| F-3 | major | `frontend/src/pages/Intake/FollowUps.test.tsx:216`; `frontend/src/pages/Intake/SubmitterRehearsalDefects.test.tsx:170` | GA-8 says the listed standing tests "pass unchanged (if one needs a change, stop and report it)". The builder added a "Change AI" click to both, with no report in the change. The change is a direct result of the approved fold rule (R5), so the behaviour is right, but the stop-and-report rule was not followed. | `git diff` shows the two added lines. The assertions after the click are unchanged, so both tests still prove what they proved (see section 4, GA-8). |
| F-4 | minor | `frontend/src/pages/Intake/AiMode.test.tsx:442`; `frontend/src/pages/Intake/KeyboardWalk.test.tsx:125`; `frontend/src/pages/Intake/AiMode.test.tsx:453` | Assertions weakened. (a) After switching modes, the old check that the problem textbox holds "Typed here" became `getByText('Typed here')`, so the test no longer proves the answer is back in its editable field. (b) Same for "Discharge checklist" in KeyboardWalk. (c) The blocked-reason test no longer checks that the reason names the missing question; it only checks that a button named "Problem" exists. | Diff of the three files. Field-value checks were replaced by text checks. |
| F-5 | minor | `frontend/src/components/submission/AppSendBar.tsx:31, 53-56` | The missing-question links are ghost `AppButton`s (min height 32 px plus padding, `AppButton.tsx:28-35`) in a flex row with `columnGap: density.gap.tight`. The commas are separate flex items, so the gap sits before each comma: "Problem , Who benefits ,". This is the PM's second visual concern, confirmed in code. | `AppSendBar.tsx:31` (`columnGap`), `:56` (comma `<span>` as flex item). Visual size not measured. |
| F-6 | minor | `frontend/src/components/submission/AppAiTaskStatus.tsx:32-34` | With suggestions and one gap the sentence reads "1 other question needs your answer." The design (ARCH 5.3) gives "1 question needs…" for one. | Code path: `neededSentence(needed, task.count > 0)` with `other = true`. |
| F-7 | minor | `shared/src/definitions/seed/added.ts:119` | The approved idea-box example (Director's Q4) is shipped seed text and names a sponsor, "Maria Gomez would be the sponsor." ARCH Q4 calls the text "made up". Every submitter sees it. Confirm with the Director that a real name is intended in shipped seed text. | `added.ts:119`; `seed.test.ts` (new test) pins the same string. |
| F-8 | minor | `frontend/src/pages/Intake/DescribeIdea.tsx` (counts block after `const missing`) | Two calculations of the same number: the header "N need your answer" and the guide count come from `buildGuide` facts; the footer list and the Check and send gate come from the engine's `viewComplete`. They agree on the tested cases. No test asserts they agree in every case. | Read of the diff; no test named for this. |
| F-9 | minor | `frontend/src/pages/Intake/DescribeIdea.tsx` (settleKey block, `decisions.acceptAllResult !== lastResult`) | A settle is raised only when the Accept all result text changes. A second Accept all with the identical sentence would not settle, so folding would wait for another settle point. Edge case. | Code read; no test for two identical results. |
| F-10 | minor | `frontend/src/pages/Intake/GuidedAiIntake.test.tsx:22`; `frontend/src/components/layouts/GuidedLayout.test.tsx:24` | Axe runs with `color-contrast` disabled in the new tests. Contrast of the Next tint, the slate-grey hint text and the guide line is not tested. | `const noContrast = { rules: { 'color-contrast': { enabled: false } } }`. |
| F-11 | minor | `frontend/src/pages/Intake/*` (no file) | No test that AI is called only by the draft button for the new layout. Code is unchanged in that path: `draft()` is called only from the draft button and "Try again" (`DescribeIdea.tsx`, `ideaPane`). | Read of the diff. Existing `IdeaStart.test.tsx:25,50` checks POST counts on another page only. |
| F-12 | minor | `frontend/src/components/layouts/` and `components/submission/` (no test) | Only `guide.ts` has the "no question-id literal" test (`guide.test.ts:131-137`). The rule also covers `GuidedLayout.tsx`, `AppFoldedAnswer.tsx`, `AppTwoPane.tsx`, `AppSendBar.tsx`, `AppDraftHint.tsx`. Grep is clean today; nothing stops a later edit. | `grep` for `basics.`, `strat.` in those files: no match. Only id literal in the page: `DescribeIdea.tsx:52` `NARRATIVE_QUESTION_ID`. |
| F-13 | minor | `frontend/src/components/layout/AppTwoPane.tsx:48-58, 75-77` | "Your idea" pane body is also `overflow-y: auto` in two-pane mode but is not a tab stop. Axe passes because it contains focusable controls, and ARCH 5.5 requires the list only. If the idea column overflows at 600 px height, keyboard users scroll it by focusing the textarea or buttons only. | Code read. Not measured in a browser. |
| F-14 | minor | `shared/src/definitions/seed/added.ts:119` (Form mode, `AppFieldFrame.tsx` help block) | The idea-box help text now starts "I want a small robot…" but Form mode shows it under the summary "Why we ask, and an example". The heading and text do not match in Form mode. The AI page hides it (`help: ''` at `DescribeIdea.tsx`, ideaPane) and shows it as "See an example". | `AppFieldFrame.tsx:158-160` prints the summary for any question with help. |

Counts: blockers 0; major 3 (F-1, F-2, F-3); minor 11 (F-4 to F-14).

Checked and found correct (no finding): the guide texts and hint texts match ARCH 5.3 word for word (`AppDraftHint.tsx:20-22`, `GuidedLayout.tsx:27, 142`, `AppAiFormBar.tsx`, `AppSendBar.tsx:50`); `aria-disabled` plus `aria-describedby` on the blocked button (`AppSendBar.tsx:41`); the send bar's reason links call `onGoTo` (`AppSendBar.tsx:53`); the focusable named group only in two-pane mode (`AppTwoPane.tsx:85-87`); live regions are the existing draft result, the Accept all result, and one new polite status for "Every question is answered" (`GuidedLayout.tsx:181-183`); no animation or transition in the new files (grep); no new dependency (no `package.json` or lock file in `git status`); no raw pixel values outside `frontend/src/theme` in the changed files (grep of `\d+px` in changed non-theme files: none); `checkAndSend` still guards on `missing.length === 0` (`DescribeIdea.tsx:235-237`).

## 3. Per-rule and hard-rule tests

"Would fail if broken?" lists the test that would turn red. "no test" means no test would catch that break.

| Rule | Code | Test that would fail if broken | Verdict |
|---|---|---|---|
| R1 Order (view order, revealed under parent, no section headings) | `guide.ts:75-106` | `guide.test.ts:22-52`; `GuidedLayout.test.tsx:81`; `AiMode.test.tsx` "the questions are in the view's own order" (~line 296) | covered |
| R2 Status | `guide.ts:49-53` | `guide.test.ts:11-20` | covered |
| R3 Next (first needing an answer, fix or check; optional never Next) | `guide.ts:104`, `GuidedLayout.tsx:127, 160` | `guide.test.ts:54-93`; `GuidedLayout.test.tsx:81, 92` | covered |
| R4 Go to next question (settle, help open, focus) | `GuidedLayout.tsx:128-134` | `GuidedLayout.test.tsx:107`; `GuidedAiIntake.test.tsx:84` | covered |
| R5 Settle points: page open | `GuidedLayout.tsx:83` | `GuidedLayout.test.tsx:98` | covered |
| R5 Settle: Accept all | `DescribeIdea.tsx` settleKey block | `AiMode.test.tsx` "Accept all" (~line 312, Change Problem); `GuidedAiIntake.test.tsx:147` | covered |
| R5 Settle: draft finished | `DescribeIdea.tsx` settleKey block | no direct test (the draft tests check counts and focus, not folds) | **no test** |
| R5 Settle waits while cursor in list | `GuidedLayout.tsx:90-113`; `guide.ts:113-116` | `GuidedLayout.test.tsx:137, 149`; `guide.test.ts:111-115` | covered |
| R6 Typing, Use, Edit, Dismiss, Yes/No never fold/reorder/open help | `GuidedLayout.tsx:108-113, 116-119` | `GuidedLayout.test.tsx:124` (typing in Next only); Use, Edit, Dismiss and Yes/No: no test | **partial** |
| R6 A revealed question appears below its parent, content above does not move | `guide.ts:87-96` | `GuidedLayout.test.tsx:176`; `GuidedAiIntake.test.tsx:84` | covered |
| R7 Suggestions unchanged, Accept all focus stays on result | `AppAiFormBar.tsx` | existing `AiMode.test.tsx` suggestion tests (unchanged) | covered (existing) |
| R8 Drafting again (keeps answers, replaces unchecked) | unchanged | `AiMode.test.tsx` "Draft again with AI" (~line 265) | covered (existing) |
| R9 Editing an earlier answer (emptied becomes Next and shows open) | `GuidedLayout.tsx:161-162` | `GuidedLayout.test.tsx:168` | covered |
| R10 Check and send blocked with names as links | `AppSendBar.tsx:41-58` | `AppSendBar` tests in `guidedPieces.test.tsx:92-111`; `GuidedAiIntake.test.tsx:140` | covered |
| Hard: nothing folds, moves or takes focus while typing | as R5, R6 | `GuidedLayout.test.tsx:124, 137` | partial (no idea-box typing test) |
| Hard: AI called only on button press | `DescribeIdea.tsx` `draft()` | **no test** (F-11) | **no test** |
| Hard: page works with AI unavailable | `AppAiTaskStatus.tsx`, guide unchanged | `GuidedAiIntake.test.tsx:158` (failure), `:173` (nothing found); `AiMode.test.tsx` failure tests | covered |
| Hard: no question-id literals in new components | grep clean | `guide.test.ts:131-137` for `guide.ts` only (F-12) | **partial** |
| Hard: no new dependency | none | no test; checked by `git status` (no `package.json` or lock change) | manual check only |
| Hard: no raw pixel numbers outside theme | grep clean | `density.twoPane.test.ts` covers theme only; no component test | manual check only |
| Hard: no internal ids in text shown to people | `shortLabel ?? label` in `AppSendBar.tsx`, `GuidedLayout.tsx:145` | `GuidedAiIntake.test.tsx:84, 140` check the texts; no id-scan test | partial |
| Hard: one question renderer (AppQuestion) reused | `GuidedLayout.tsx:174` (`ctx.renderQuestion`) | `renderer.test.tsx` "an injected layout" (added); `GuidedLayout.test.tsx:81` | covered |

## 4. Per-task acceptance (section 8)

| Task | Met? | Evidence |
|---|---|---|
| GA-1 breakpoint and height | **met** | `theme/density.ts:23` (`paneHeight: 600`), `:31` (`media.twoPane`), `:36` (`mediaQuery.twoPane`), `:107` (`density.fill`, vh then dvh). `theme/density.twoPane.test.ts:5-23` checks each string. |
| GA-2 two-pane frame | **met** | `components/layout/AppTwoPane.tsx:28-37` (grid 2fr/3fr, flex 1 1 auto, min-height 0 under the query), `:48-58` (body overflow auto, overscroll contain, scroll-padding-top), `:83, 91` (header and footer outside the body), `:85-87` (focusable named group under the query). Tests `AppTwoPane.test.tsx:26-85` (regions, rules, focus group, one-column no tab stop, axe). |
| GA-3 injected layout and `hasSuggestion` | **met** | `components/renderer/AppFormRenderer.tsx:64` (`layout` prop), `:205` (`hasSuggestion`). `renderer.test.tsx` new describe (end of file) covers both. Existing renderer tests pass in the verify run. |
| GA-4 pure guide model | **met** | `components/layouts/guide.ts:49-53` (R2), `:75-106` (R1, R3, counts), `:113-116` (R5). `guide.test.ts` covers the four named cases (lines 56, 72, 79, 85) and the id-literal check (131-137). |
| GA-5 help can start open | **met** | `components/fields/AppFieldFrame.tsx:44-49` (`HelpOpenContext`, default false), `:156-160` (`open` attribute). `AppFieldFrame.test.tsx:23-40` (closed by default, opens when true and can be closed, nothing when no help). |
| GA-6 counts, draft result, hint, send bar | **met, one wording deviation** | `AppAiFormBar.tsx` (`needed` count, only while suggestions wait); `AppAiTaskStatus.tsx:32-54` (sentences; wording see F-6); `AppDraftHint.tsx:20-32` (texts exact); `AppSendBar.tsx:41-58` (aria-disabled, described by reason, one link per item, Check and send first). `guidedPieces.test.tsx:11-115`. Visual problem: F-2, F-5. |
| GA-7 guided layout | **met** | `GuidedLayout.tsx:83` (fold at open), `:96, 108-113` (settle, deferral), `:116-119, 128-137` (focus only on press), `:122-125` (announce once), `:164` (`aria-current`), `:181-183` (live status), `:158-179` (`renderQuestion` in guide order). `GuidedLayout.test.tsx:80-213` (order, Next, fold, Go to next, typing, defer, change, reveal, announce, sticky, axe). |
| GA-8 the AI page | **partly met** | `DescribeIdea.tsx` uses `AppTwoPane` and `GuidedLayout` (fill height at `fillPage`). Tests: `AiMode.test.tsx:268-300` (two-pane rules and order), `GuidedAiIntake.test.tsx:50-180` (states a, c, d/e, f; axe at lines 63, 81, 137, 170), `KeyboardWalk.test.tsx` updated. Not met as written: two standing tests were changed without a stop-and-report (F-3); weakened assertions (F-4). |
| GA-10 definition text | **met** | `shared/src/definitions/seed/added.ts:119` (idea-box help), `bank.ts:22` (Problem help), `bank.ts:33` (Sponsor help). `seed.test.ts:120-131` pins all three strings. Content concern: F-7. |

GA-9 is this document.

## 5. Per-rule and hard-rule summary for R1 to R10

R1, R2, R3, R4, R9, R10 covered. R5 partly covered (no test that a draft finish folds). R6 partly covered (only typing in Next is tested). R7 and R8 unchanged and covered by existing tests.

Hard rules: "AI only on press" has no test (F-11). "No ids in new components" is tested for `guide.ts` only (F-12). "No dependency" and "no raw px" are checked by hand only.

## 6. Not checked (needs a real browser or a person)

Not checked by QA (no browser run, no screen reader, no AI calls):

- Window sizes: 1440x900 and 1366x768 (both panes in view, only the answers list scrolls, wheel does not chain to the page); 1024x560 and 600 px wide (one column, no inner scrolling); the 600 px height threshold itself.
- Grid row sizing in two-pane mode. `AppTwoPane.tsx:28-37` sets no `grid-template-rows`; the list only scrolls if the grid row is constrained to the container height. jsdom cannot check this. The PM reports the right pane scrolls on its own; re-check with a long answer list and a long idea box.
- Zoom: 200% on a 1280 px window (no horizontal scroll, only the app header sticky) and 400% (reflow at 320 px).
- Keyboard walk end to end: Tab reaches the answers list with a visible focus ring; arrow and Page keys scroll it; Go to next, Change, the reason links and Use, Edit, Dismiss, Accept all all work; focus order header, list, footer.
- Screen reader (VoiceOver or NVDA): region names, the draft result, reveals, "Every question is answered", the Next line, the reason links, and that focus never moves while typing.
- Focus ring and contrast on real screens (axe colour-contrast is disabled in the new tests, F-10).
- Visual check of F-2 (is Check and send visibly enabled while blocked) and F-5 (size and spacing of the reason links).
- Reduced motion: the new code has no transitions, but the Fluent and AppButton hover styles were not checked with reduced motion on.
- Each AI failure switch from ARCH 5.7 in the real browser: slow (20 s, "Working…", results without focus move), timeout (95 s), unavailable, rate limited, unusable output, not configured, and "nothing to suggest". Tests cover the states in jsdom only.
- The real AI endpoint with the one-line description (the PM did this) and with the Director's full paragraph (which questions get suggestions); not repeated here.
- Draft-finish settle while the cursor sits in the list (fold deferred until the person leaves), and Accept all twice with the same sentence (F-9).
- Idea-box typing while a draft finishes: the settle folds answered questions while the cursor is in the idea pane. This matches ARCH R5 but was not walked in a browser.
- Form mode (`/edit`) after the change: the help heading under the idea box (F-14) and that Form mode is otherwise unchanged.
- The Governance flake (F-1): whether it fails in CI, and whether it is date-dependent (the test types 2026-03-31 while today is 2026-12-12).

## Re-run 2 (2026-12-13): Verdict FAIL

QA tester, 2026-12-13. Local mock app on 127.0.0.1:5173 (no AI button pressed, no real AI call, ports 8000, 3001 and 5173 not restarted, `.env` and `secrets.enc.env` not read). Sections above are unchanged.

Reason: **R2-1 (major, open)**. After a sponsor is chosen by keyboard, keyboard focus is lost to the page body. Fix that and re-run the walk. Nothing else open is a blocker or major.

### R2-A. Verify

`npm run verify` run once at the repo root: **exit code 0**, `build:all` and `scan:sentinel` ran after the tests (sentinel scan clean).

| Workspace | Result |
|---|---|
| backend | Test Files 103 passed, 9 skipped (112); Tests 1073 passed, 237 skipped (1310) |
| frontend | Test Files 101 passed (101); Tests 1012 passed (1012) |
| infra | Test Files 1 passed (1); Tests 1 passed (1) |

### R2-B. Status of earlier findings

| Id | Status | Evidence |
|---|---|---|
| F-1 Governance flake | Not seen (one run, passed) | frontend 101/101 files passed in this run; not reproduced, so not proven fixed |
| F-2 blocked Check and send looks enabled | **Fixed in browser** | Noor, 6 gaps: `aria-disabled="true"`, computed bg `rgb(245, 247, 247)`, text `rgb(90, 104, 114)`. Enabled: bg `rgb(190, 0, 0)` |
| F-3 two standing tests | Accepted (Director/PM ruling) | not re-checked |
| F-4 weakened assertions | **Fixed** | `AiMode.test.tsx:444` `toHaveValue('Typed here')`; `KeyboardWalk.test.tsx:130` `toHaveValue('Discharge checklist')` |
| F-5 reason links / commas | Accepted under the inline exception; spacing not measured | footer reason names render as buttons; sentence reads "Check and send is unavailable until 6 questions are answered: Problem, Description, ..." |
| F-6 "1 other question needs your answer" | **Still present, minor** | `AppAiTaskStatus.tsx:33-34`: `neededSentence(needed, true)` returns "1 other question needs your answer." PM to confirm the copy |
| F-7 "Maria Gomez" in seed text | Accepted (Director) | `shared/src/definitions/seed/added.ts:119` |
| F-8 two counts | Superseded by M-1 (Director ruling) | see M-1 |
| F-9 identical Accept all | **Still present, minor** | not re-checked; `DescribeIdea.tsx` settle block unchanged |
| F-10 colour-contrast off in new tests | **Still present, minor** | `GuidedAiIntake.test.tsx:22` and `GuidedLayout.test.tsx:24` still disable `color-contrast` |
| F-11 AI called only by the button | Fixed (no change found in the path; no AI pressed) | code read only |
| F-12 id-literal scan covers only `guide.ts` | **Fixed** | `guide.test.ts:141` scans files with `readFileSync` |
| F-13 idea pane scrolls but is not a tab stop | Code in place; **not checked in browser** | `AppTwoPane.test.tsx` present. The window is fixed at 606x713 (one column), so two-pane was not exercised |
| F-14 help heading mismatch in Form mode | **Fixed in code**; not checked in browser | the idea-box help now starts "Why we ask: if you write it here..." (`added.ts:119`); `IntakeForm.test.tsx:34`. Form-mode idea box not reached in the walk |
| M-1 counts disagree | **Director decision implemented**; not checked in browser | `AppSendBar.tsx:53-57` adds "(suggestion to check)". Header and footer counts differ by design (footer lists every blocker). Needs a draft to see on screen; not pressed |
| M-2 draft fold while typing in idea box | Ruled as designed (not a defect) | not checked, no draft |
| N-1 cascade of the disabled style | **Resolved for the blocked state in browser** | see F-2 computed values |
| N-2 no test names for AppInlineButton / useOverflows | **Fixed** | `frontend/src/components/common/AppInlineButton.test.tsx` and `frontend/src/hooks/useOverflows.test.tsx` now exist |
| N-3 blocked Check and send does nothing on press | Still present (design note), minor | code read; not pressed (blocked button not activated) |
| N-4 stale skipOpen in AppDateField | Appears addressed in code, minor | `AppDateField.tsx:45-47`: `skipOpen` is reset in a `setTimeout`. Not browser-tested |
| N-5 raw pixels and dependency checks by grep | Still present, minor (no automated test) | not re-run |

### R2-C. Browser walk (Noor Haddad, P02 "Describe my idea", keyboard only, no AI button)

Viewport 606x713 (window cannot be resized, known). All checks by keyboard (Tab, arrows, Enter, Space) unless marked "JS focus".

| # | Item | Result | Evidence |
|---|---|---|---|
| B1 | Path choice to idea page | Pass | "Describe my idea" opens `/submissions/.../describe`; page text shows "0 of 7 answered", "Next: What is a short title for your idea?" |
| B2 | Tab order at top | Pass | Tab 1 "Answer one question at a time" (visible ring); Tab 2 "Why" disclosure; Tab 3 idea box (`textarea` "Describe your idea in your own words") |
| B3 | Typing in the idea box | Pass | Typed made-up text; no fold, no move, no focus change; footer and guide unchanged |
| B4 | Tab order after the idea box | Pass | "Why we ask, and an example", then "Draft answers with AI" (focused, NOT pressed), then "Go to next question" |
| B5 | Enter on "Go to next question" | Pass | focus to the Title input; guide "0 of 7 answered \| Next: What is a short title..." |
| B6 | Typed title | Pass | count "1 of 7 answered"; "Next: What problem or unmet need does this idea address?"; answered question stays open while typing (as designed) |
| B7 | Problem, Description, Who benefits (keyboard, Tab Tab between fields) | Pass | counts 2, 3, 4 of 7; Next line names the right question each time |
| B8 | Sponsor picker, keyboard | Pass for the picker, **Fail for focus (R2-1)** | Down opens the list "6 approved sponsors. Type to narrow the list."; Down x4 moves `aria-activedescendant` to "Morgan Ellis"; Enter selects it. See R2-1 |
| B9 | Sponsor typed free text (not on the list) | Pass | typed "Zed Tester": error at once beside the field: "No approved sponsor matches “Zed Tester”. Check the spelling, or try their title or department." Cleared afterwards, error gone |
| B10 | Yes/No questions by keyboard | Pass | AI: Yes focused by Tab, Down selected "No", "5 of 7"; PHI: Down selected "No", "7 of 7 answered"; no reveal appeared |
| B11 | "Every question is answered" | Pass with minor R2-2 | `aria-live` announces "Every question is answered. Check and send when you are ready." |
| B12 | Check and send (focus and enabled state) | Pass | Tab after the PHI radio reaches "Check and send" (bg `rgb(190, 0, 0)`, enabled); Enter pressed; next page was the check page |
| B13 | Next page after Check and send | Pass | URL `/submissions/01M9S27GXBYRKBGAYR1WZ7N0A1/review?step=8`; heading "Check your answers before sending"; "Step 8 of 8 · Check"; all 7 answers listed with "Change"; buttons "Send to the intake team", "Back", "Save and finish later" (not pressed) |
| B14 | Folding on return | Pass | going Back to the describe page: 7 of 7 answered, 7 folded answers with "Change" (page-open settle works) |
| B15 | Tab after Check and send on the describe page | Pass | JS focus on "Check and send", Tab goes to "Save and finish later" (focus ring visible) |
| B16 | Blocked "Check and send" (appearance) | Pass | see F-2 values above |
| B17 | Footer reason names | Pass | six names as buttons, comma-separated |
| B18 | Focus visible | Pass for the controls checked (ring on buttons, radios, summaries, textarea). Not checked on the small "Change" links |

**P01 (Form mode), two steps by keyboard**: pass. "Start the questions"; step 1 "Step 1 of 8 · Title". Tab order: "Describe it and let AI draft the answers instead" (link, not pressed), "Choose a step" (step bar), "Why", "Why we ask, and an example", title input. Typed title; Enter on "Continue" went to "Step 2 of 8 · Problem" and focus moved to the problem textarea (after two Tabs). Minor: after Continue the focus lands on a container DIV, not the field (see R2-3).

### R2-D. New findings

| Id | Severity | Steps | Expected | Observed |
|---|---|---|---|---|
| R2-1 | **major** | Describe page (P02), type "Morgan" in the sponsor combobox or Tab to it, Down to open, Down x4 to "Morgan Ellis", Enter | Focus stays on the chosen sponsor (its Change or Remove control) or the field | `document.activeElement` is `BODY` after Enter. The input is replaced by the chip "Morgan Ellis · morgan.ellis@example.org" with "Change" and "Remove Morgan Ellis". A Tab then lands on "Remove Morgan Ellis", so the keyboard user has to find their place again. Affects WCAG 2.4.3 (focus order) for keyboard users |
| R2-2 | minor | Answer all 7 on P02, then read the page | The sentence appears once (guide line, or footer) | "Every question is answered. Check and send when you are ready." appears twice on the page (guide line and footer) |
| R2-3 | minor | Form mode step 1, Enter on "Continue" | Focus on the new step's first field (or its heading) | focus lands on a DIV containing the step text; one more Tab is needed to reach the field |

### R2-E. Not checked

- M-1 on screen: needs a draft (AI button, not pressed). M-2: not checked (as ruled, and needs a draft).
- F-13 two-pane layout and scroll (window fixed at one column), F-14 idea-box help in Form mode (step not reached in the walk), F-10 contrast, F-9.
- Visual check of F-5 spacing; zoom 200% and 400%; screen reader; reduced motion.
- AI failure switches (5.7) and the real endpoint: not run (no AI buttons pressed, by rule).
- "Save and finish later" pressed: no (final send and save not pressed). "Send to the intake team": not pressed.
- The page's "Check and send" was not pressed on the Form-mode submission.

### R2-F. Sample data changed (local mock only)

- Noor Haddad submission `01M9S27GXBYRKBGAYR1WZ7N0A1` (P02, AI path): title "Water cart test", idea text, and 7 made-up answers (sponsor Morgan Ellis); a draft, not sent. Left at the check page.
- Noor Haddad submission `01M9S2CZVBMDGCY49CX565N7EF` (P01, Form mode): title "Water cart form test"; a draft, not sent; left at step 2.
- Session switched to "Acting as Noor Haddad" via the test controls page.
- My own tab was used for all browser work and is closed. One mistake: I navigated a different, existing tab (`[MOCK] Approved sponsors`) to the test controls page by mistake, then restored it to `/admin/sponsors` (its original URL). It was not used for any QA step.
