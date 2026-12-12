# ARCH-guided-ai-intake: leading a short description to a complete request

> Status: PROPOSAL for the Director (D-63). Nothing is built until it is approved. Architect, 2026-12-12.
> Wireframe of the recommended design: `docs/architecture/WIREFRAME-guided-ai-intake.html` (states a to g).
> Binding: `docs/design/HCI-RULES.md`, `docs/design/DESIGN-SYSTEM.md`, REQ D-18, D-23, D-44, D-51, D-53, D-54, D-55, D-62, D-63, O-13, O-25.
> Words: a **gap** is a question still to answer (defined in 5.1). This plan never calls the guide's questions "follow-up questions": D-54 uses that name for revealed questions and D-44 for analyst-approved ones.

## 1. The request, and what the screen does today

The Director (D-63, verbatim): "if the user didnot submit like this only line or couple not enough then who guidl them with follow up question dynamic ui on hte right pane make sure the right pane scrollable with two frame visible make use of material UI/UX design or innovative novel UI approach come up with plan then i will approave". The PM's reading, used here and not confirmed: lead the person through what is missing in the right pane; the pane changes with what is answered; both panes in view with the right one scrolling on its own; Material Design or a new approach may be used.

Today, verified in `frontend/src/pages/Intake/DescribeIdea.tsx` unless another file is named:
- Two columns from 1024 px (lines 58-64). The idea column is `position: sticky` and scrolls inside itself (66-75). The page itself scrolls.
- The right column is the whole round-1 form: `AppFormRenderer` with the view's layout overridden to `sectioned`, `embedded` (113-123, 316-328). `SectionedLayout` groups by section (`SectionedLayout.tsx` 151) and drops its outline when embedded (278), so this page shows Title, Description, Who benefits, AI, PHI, then Problem, Sponsor, while Form mode follows the view's order (`shared/src/definitions/seed/views.ts` 30-41).
- AI runs only when "Draft answers with AI" is pressed (160-169, 300-304). Each suggestion appears under its question with its quote and Use / Edit / Dismiss (211-227); "Accept all" is in `AppAiFormBar` (315); a suggestion stays beside a typed answer (`useSuggestionDecisions.ts` 85).
- The prompt answers a question only when the text "clearly addresses it", with a word-for-word quote (`backend/src/ai/tasks/prefill.ts` 41-42, 162). In real runs it proposed nothing for PHI (O-13). A one-line description should therefore get few suggestions (assumed, not run here); every other question is an empty field in its normal place.
- After a draft, `AppAiTaskStatus` says only "N suggestions are ready to check." (`AppAiTaskStatus.tsx` 39-53). "Check and send" and the only list of what is missing are at the very bottom of the page (333-350). Nothing names the gaps where the person is looking, and nothing says before drafting what AI needs.
- Two round-1 questions have no help text or example: "What problem or unmet need…" and "Who is the executive sponsor…" (`shared/src/definitions/seed/bank.ts` 17-36).

## 2. Decision rule, written before the scoring

**Shared frame (not scored; every alternative gets it):** two panes at 1024 px and wider with the answers pane scrolling on its own and "Check and send" always in view (5.4); the failure states of 5.7; AI still called only by the button; every question rendered by the one `AppQuestion` through the field registry.

1. An alternative that breaks AI-1, AI-2, AI-5, Dyn-1 or WCAG 2.1 AA in a way it cannot repair is eliminated.
2. Each criterion scores 3 (holds as designed), 2 (holds with a named mitigation) or 1 (works against it). Score = sum of weight x score / 3, out of 100.

| # | Criterion (where it comes from) | Weight |
|---|---|---|
| C1 | Leads a one-line submitter to every gap without recall (the request; Gulf of execution; Discoverability; Memory and load) | 25 |
| C2 | Shows at a glance what is answered, suggested and missing (Gulf of evaluation; Perceptibility; Dyn-3) | 15 |
| C3 | AI output stays a checked, quoted, per-item suggestion; no "the assistant handles it" model (AI-1; HAX G1, G11) | 15 |
| C4 | Works the same with AI off (AI-5; D-23; Learned helplessness) | 10 |
| C5 | Nothing moves under the person; a revealed question stays under its parent (Dyn-1; Slips; Structure) | 10 |
| C6 | Compact and consistent with Form mode: one renderer, one order (D-55; Consistency; the Director's SOLID preference) | 10 |
| C7 | Needs no new permission; changes standing decisions least (D-44, D-53, O-25) | 5 |
| C8 | Build and test cost (3 = low) | 10 |

3. Ties go to the lower cost. 4. Predictive, by one analyst; the think-aloud in section 9 overrides it. 5. Combining alternatives is allowed when the combination scores at least as well on C1 to C5.

## 3. Alternatives

Benchmark evidence: **V** confirmed in `DESIGN-intake-ux.md` 1.1; **U** from memory, not checked here (no web or MCP guidance was used).

**A. Guided pane: a "Next" line over a settled list.** Every round-1 question stays in the pane in the view's order. A line pinned at the top of the list names the next question that needs an answer or a check, with "Go to next question", which opens that question's "Why we ask, and an example" and puts the cursor in it. Answered questions fold to one line with Change, but only at *settle points* the person caused (opening the page, a draft finishing, Accept all, Go to next question), never while they type or click. Borrows: Material 3 "supporting pane" layout, panes scrolling independently (U); Shopify admin "Setup guide": a stable checklist, the next task open, finished ones folded (U); GOV.UK task-list status words (V); Grammarly's side panel of suggestion cards (U). Strengths: leads without moving anything; whole form still visible; same renderer and order as Form mode; identical with AI off. Weaknesses: a new layout and settle rules to test; 7 to 9 questions still share one pane (folding mitigates). D-53 amended (5.8); D-44 untouched.

**B. Gaps first.** The same form, re-sorted into "Needs your answer", "Suggestions to check" and "Answered" (folded). Borrows: Gmail Priority Inbox sections (U); GOV.UK error summary (V). Strengths: cheapest; gaps on top. Weaknesses: a question jumps group the moment it is answered (layout shift and mis-clicks, Slips); a revealed question can land away from its parent unless they move as one; order differs from Form mode and from how a person tells an idea (Mapping). D-53 amended (order); D-44 untouched.

**C. Conversation.** The pane becomes a thread: the app asks each gap in turn, the person replies, answers stack as messages. Borrows: Typeform and Intercom conversational forms; `DESIGN-intake-ux.md` 3.C (U). With the definition's wording it needs no permission; with AI-written questions it amends D-44. Strengths: one question at a time, friendly. Weaknesses: the overview disappears into scroll-back; editing an earlier answer is awkward; invites the agent model (HAX G1); with AI off the "assistant" looks broken; a chat log is harder for screen readers; a second way to show answers; highest cost; answers O-25 by implication. D-53 replaced.

**D. Coverage hint and re-draft loop.** Under the idea box, a list of what a good description covers, ticked after each draft; the person adds text and drafts again until covered. The answers pane stays as today. Borrows: Yoast SEO checklist; LinkedIn profile strength (U). Strengths: feedforward against the one-line mistake before it happens; no D-53 change; cheap. Weaknesses: leads by re-drafting, so it needs AI (20 to 95 s a loop; dead with AI off); PHI is never drafted (O-13), so the list never completes; sends more text to AI; the person still hunts for empty fields. D-53 and D-44 untouched.

**E. Gap stepper.** After a draft the pane shows one open question at a time (gaps and suggestions) with Next and Back, plus "Show all answers". Borrows: TurboTax interview (U), GOV.UK question pages (V). Strengths: one decision at a time; best attention per suggestion. Weaknesses: reverses "No paging in AI mode"; hides neighbours; a second paging mechanism beside Form mode's step bar. D-53 reversed; D-44 untouched.

## 4. Scoring and recommendation

| | C1 (25) | C2 (15) | C3 (15) | C4 (10) | C5 (10) | C6 (10) | C7 (5) | C8 (10) | Score |
|---|---|---|---|---|---|---|---|---|---|
| A Guided pane | 3 | 3 | 3 | 3 | 2 settle rule | 3 | 2 amends D-53 | 2 | **91.7** |
| E Gap stepper | 3 | 2 "Show all" | 3 | 3 | 3 | 2 | 1 reverses D-53 | 2 | 85.0 |
| D Coverage loop | 2 | 2 split view | 3 | 1 needs AI | 3 | 3 | 3 | 3 | 80.0 |
| B Gaps first | 2 | 3 | 2 accept-down-list | 3 | 1 items jump | 2 | 2 | 3 | 75.0 |
| C Conversation | 3 | 1 | 1 agent model | 2 definition wording | 2 | 1 | 1 | 1 | 56.7 |

None is eliminated by rule 1 (C's AI-5 risk is repaired by using the definition's wording). **Recommendation: A, combined with D's feedforward only:** one sentence under the idea box before the first draft saying what AI does, and one after a draft that left gaps offering "add to your description and draft again". No ticking list and no loop, so C4 and C5 stay at A's scores and the cost is one small component. Taken from E: the "Go to next question" movement, without paging.

## 5. The recommended design

### 5.1 When a description is "too short", without a word count
- A **gap** is a visible, required round-1 question with no answer and no open suggestion. A description is too short exactly when a draft leaves at least one gap. AI has never proposed an answer to the PHI question in real runs (O-13), so in practice the guide always leads to at least that one.
- **Before the first draft** nothing is judged. The hint says what AI does; the guide line already names the first question; the person may answer directly. (Wireframe a, b.)
- **After a thin draft** the result says how many suggestions and how many gaps; the guide leads in order; the hint offers drafting again. (c.) **With AI off** the guide is identical; the failure message replaces the hint. (f.)

### 5.2 Rules that order and reveal (R1 to R10)
- **R1 Order:** the view's order, as in Form mode; a revealed question directly after its parent (parent found from its own `visibleWhen` with `collectRefs`, never by id); no section headings.
- **R2 Status** (engine plus open suggestions): needs an answer; suggestion to check (also when beside a typed answer); needs a fix (answered but invalid); answered; optional.
- **R3 Next** = the first question that needs an answer, needs a fix, or has a suggestion to check. Marked by a left bar and tint (no change in height) and `aria-current="step"`, and named in the guide line.
- **R4 Go to next question** settles, opens Next's "Why we ask, and an example", and puts the cursor in its field. Nothing advances by itself (auto-advance is a slip generator, `DESIGN-intake-ux.md` 1.1).
- **R5 Settle points:** the page opens; a draft finishes; Accept all finishes; Go to next question. At a settle point every answered, valid question without a suggestion folds to one line (short name, answer, where it came from, Change). A settle that comes while the cursor is in the list waits until it leaves, except Go to next. Change unfolds one question until the next settle. Clarification (PM, 2026-12-12): "the list" is the answers list only. The idea box is in the other pane, so a settle that comes while the cursor is in the idea box happens at once; it moves nothing there (no focus, value or caret change). R6's "typing never folds" means the person's own typing or choosing in the list, not a draft finishing.
- **R6 Nothing else moves:** typing, Use, Edit, Dismiss and choosing Yes or No never fold, reorder or open help. A revealed question appears below its parent (content below moves, never content above).
- **R7 Suggestions:** unchanged. All appear at once under their questions with quote and Use / Edit / Dismiss; "Accept all" in the pane header after reading; its result sentence takes focus without scrolling.
- **R8 Drafting again:** unchanged server behaviour (replaces unchecked suggestions, keeps answers); its finish is a settle point.
- **R9 Editing an earlier answer:** Change, edit; emptying it makes it a gap again, and it can become Next.
- **R10 Check and send:** blocked by the engine's `viewComplete` exactly as today; the reason names each missing question by its short name, each a link that takes the cursor to it.

### 5.3 New text shown to people (everything else comes from the definition)
| Where | Text |
|---|---|
| Hint, before the first draft | "AI drafts an answer only when your description covers it. The questions it tries to answer are under “Your answers”; the more your description covers, the fewer you answer yourself." |
| Hint, after a draft that left gaps | "To have AI draft more, add to your description and draft again, or answer the rest under “Your answers”." |
| Draft result (added sentence) | "2 suggestions are ready to check. 5 other questions need your answer." · "There was nothing to suggest. 7 questions need your answer." · "All suggestions checked. 2 questions need your answer." ("1 question needs…" for one) |
| Pane header (added, only while suggestions wait) | "5 need your answer" |
| Guide line | "Next: ‹question label›" · "Next: ‹label› (AI suggestion to check)" · "Every question is answered. Check and send when you are ready." (announced once) |
| Guide button | "Go to next question" |
| Folded answer | "‹short name› ‹answer› ‹provenance, as today›  Change" (accessible name "Change ‹short name›") |
| Footer reason | "Check and send is unavailable until 5 questions are answered: Problem, Who benefits, Sponsor, AI, Patient information." Names are `shortLabel`, else the label; an invalid one reads "‹name› (needs a fix)". |
| Footer reason, suggestions waiting | Director's decision of 2026-12-12: the footer keeps listing every question that blocks Check and send (so the count can exceed the header's "need your answer"), and each listed question with an AI suggestion waiting is marked in plain text after its link: "Check and send is unavailable until 7 questions are answered: Title (suggestion to check), Problem, Description (suggestion to check), Who benefits, Sponsor, AI, Patient information." |

### 5.4 Layout and scrolling
- **Two panes** when the window is at least 1024 px wide and 600 px tall (new `media.twoPane`). The page fills the window under the app header. "Your idea" (2fr) and "Your answers" (3fr) each scroll on their own (`overscroll-behavior: contain`). The answers pane is a fixed header (counts, Accept all, its result) over the scrolling list (guide line sticky at its top) over a fixed footer (Check and send, Save and finish later, the reason). The primary action and why it is unavailable are always in view.
- **One column** when narrower or shorter, which includes 200% zoom on most laptops and all 400% zoom (WCAG 1.4.10 reflow at 320 px): idea first; nothing scrolls inside anything; nothing sticks except the app header; the guide line opens "Your answers" and the footer ends the page. Sticky bars at 400% zoom would cover most of a 256 px-tall view.
- `scroll-padding-top` on the list equals the guide line's height, so a focused field never sits under it. No animation anywhere; programmatic scrolling is instant.

### 5.5 Accessibility
- Two regions, "Your idea" and "Your answers" (h2). In two-pane mode the list is `tabIndex=0`, `role="group"`, named "Your answers", with a visible focus ring, so arrow and Page keys scroll it (axe `scrollable-region-focusable`); in one column it is not a tab stop.
- Focus moves only when the person presses something: Go to next question, Change, a reason link, Use / Edit / Dismiss and Accept all (both as today). A draft finishing, a reveal or a settle never moves focus.
- Polite live regions: the draft result (existing, now with the gap count); reveals and kept answers (existing `AppRevealNotice`); the Accept all result (existing); "Every question is answered…" (new, once, on the change). Next changing is not announced, or it would speak on every keystroke; it is in the guide line.
- Next is shown by shape, tint, `aria-current` and text, never colour alone. Targets at least 24 px; axe in every state.

### 5.6 Form mode
Same `AppFormRenderer` → `AppQuestion` → field registry, same engine, same suggestion card and `useSuggestionDecisions`, same check page, and now the same order. Form mode (`/edit`) does not change. The guided list is a third layout beside `paged` and `sectioned`, passed in by the page.

### 5.7 AI off and the failure switches (`ARCH-local-mock.md` 2.1)
The guide is computed from the engine and the suggestions list, never from AI, so it leads the same way whatever AI does. The failure message is today's `AppAiTaskStatus` (cause, Try again, "Answer one question at a time", "Nothing you typed has changed").
| Switch | What the person sees |
|---|---|
| Slow (20 s) | "Working…"; every question can be answered meanwhile; results arrive without moving focus; the settle waits while the cursor is in the list |
| Times out (95 s), Unavailable, Rate limited, Unusable output, Not configured | The matching `AI_ERROR_MESSAGES` cause; no suggestion; the hint is hidden; the guide and footer unchanged; Try again works |
| Normal, nothing found | "There was nothing to suggest. 7 questions need your answer." plus the after-draft hint |

### 5.8 D-53: what changes and what stays
**Stays:** one screen, no paging; the idea box beside every round-1 question; after a draft every suggestion appears at once under its question with its quote; Use / Edit / Dismiss per item; Accept all after reading; nothing filled without a click; Check and send to the existing check page; switching to Form mode keeps every answer. **Changes:** (1) the answers pane scrolls on its own between a fixed summary and a fixed Check and send; (2) a "Next" line and button lead through gaps and suggestions in order; (3) answered questions fold to one line at settle points; (4) the view's order replaces section order; (5) one hint sentence under the idea box. Proposed wording for the PM: *"AI mode is one screen: the idea box beside the whole question form, each in its own pane; the answers pane scrolls on its own between a fixed summary and a fixed Check and send. After 'Draft answers' every suggestion appears in the form at once with its quote; the person accepts, edits or rejects each one, or uses 'Accept all' after reading. A 'Next' line leads through the questions still to answer or check, in the form's order, and answered questions fold to one line. No paging in AI mode."*

### 5.9 HCI traceability
| Rule | How it is met |
|---|---|
| Gulf of execution, Discoverability | Guide line names the next question; Go to next question; reasons link to each gap |
| Gulf of evaluation, Perceptibility, Dyn-3 | Counts in the fixed header; folded answers with provenance; draft result names the gaps; honest counts when a reveal adds a question |
| Memory and load | Help with its example opens on the question being answered; answered questions fold |
| Slips vs mistakes | One-line description is a *mistake* (weak model of what AI needs): feedforward hint, examples. Mis-clicks are *slips*: nothing moves under the pointer (R5, R6) |
| Constraints, Feedback | Check and send blocked with every reason in view, each a link |
| Consistency, Affordances | One renderer, one order, one control per type; no false chips (section 6) |
| Learned helplessness, AI-5 | Guide works with AI off; every failure has Try again and the manual path |
| Dyn-1, Dyn-2 | Revealed question directly under its parent, "New question", announced; kept answers as today |
| AI-1, AI-2, AI-4 | Cards unchanged (labelled, quoted, per item); "Replace your answer?" unchanged; decisions recorded as today |
| Equity (WCAG 2.1 AA) | 5.4, 5.5; axe per state; keyboard walk |

## 6. "Material": library or patterns
| | Material UI (MUI) component library | Material Design 3 patterns, built with the Fluent `App*` wrappers |
|---|---|---|
| New dependencies | `@mui/material` plus Emotion: a second component set and a second CSS-in-JS engine beside Griffel | None |
| Rules it breaks | DESIGN-SYSTEM rule 1 ("Fluent UI v9 only"); the stack's Fluent standardization; HCI Affordances ("one field type renders as one fixed control, everywhere") unless every field is redone | None |
| Other cost | A Utah Health theme for MUI; two focus and keyboard behaviours on one screen; tests and bundle grow | Builders read M3 guidance; nothing to install |

**Recommendation: the patterns.** Taken from M3: the supporting-pane canonical layout with panes that scroll independently; window-size thinking (two panes only when there is room, otherwise stacked); outlined surfaces. Not taken: MUI components, Roboto, M3 colour roles (the brand stays), motion, and chips for the hint (a chip that cannot be pressed looks pressable, a false affordance). The novel part is the settle rule: the list re-arranges only at moments the person caused.

## 7. Code structure
| Piece | Single responsibility | Reuses |
|---|---|---|
| `components/layout/AppTwoPane.tsx` (new) | Two panes, their scrolling, the fixed header and footer of the end pane; stacks below `media.twoPane` | `density`, `media`, `useMediaQuery` |
| `components/layouts/guide.ts` (new, pure) | Status per question, order with revealed questions under parents, Next, counts, foldable | shared `collectRefs`; engine facts passed in |
| `components/layouts/GuidedLayout.tsx` (new) | Arranges a view's visible questions as the guided list: guide line, Next marker, settle and fold, Change | `LayoutContext.renderQuestion` (so `AppQuestion` and the field registry), `focusQuestion`, `notice`, `checkRows`; `guide.ts` |
| `components/layouts/AppFoldedAnswer.tsx` (new) | One answered question as one line with Change | styled like `AppCheckAnswers` rows |
| `components/submission/AppDraftHint.tsx` (new) | The two hint sentences | — |
| `components/submission/AppSendBar.tsx` (new) | Check and send, Save and finish later, the reason with links | `AppButton` |
| `AppFormRenderer.tsx`, `renderer/types.ts` (change) | Optional `layout` prop used instead of the registry entry; `CheckRow.hasSuggestion` | — |
| `AppFieldFrame.tsx` (change) | `HelpOpenContext`: help starts open when asked | native `details` |
| `AppAiFormBar.tsx`, `AppAiTaskStatus.tsx` (change) | Optional `needed` count and sentence; without it, exactly as today (door screens use the status) | — |
| `pages/Intake/DescribeIdea.tsx` (change) | Composes the above; keeps autosave, decisions and the AI job; raises `settleKey` when a draft or Accept all finishes | `GuidedLayoutContext` |

SOLID: each piece has one job (S). The guided list is added by injection, so `PagedLayout`, `SectionedLayout` and the registry are untouched (O). `GuidedLayout` honours the same `LayoutContext` contract as the other two (L). Guided-only state (`settleKey`) travels in its own React context, not in `LayoutContext` (I). The page depends on the renderer's abstraction and supplies the layout (D). Why injection and not a registry entry: registry kinds are definition data an admin publishes (`LAYOUT_KINDS`, backend `itemSchemas.ts`, admin `ViewEditor.tsx`); "guided" is how AI mode presents round 1, so registering it would change shared, backend and admin code for no admin benefit. No component hard-codes a question id except the existing `NARRATIVE_QUESTION_ID`.

**Data and API changes: none.** Gaps come from the engine and the suggestions already fetched; labels, short labels, help, captions and conditions are already in the published definition. Backend and shared code: none. If the Director approves Q4 or Q5, only definition text changes (seed help strings; an admin publish for later versions).

## 8. Task breakdown for builders
Every builder loads `.claude/skills/stack-conventions` and `docs/design/DESIGN-SYSTEM.md`. Tests are written first and must fail before the code. No new SCSS, no new dependency, no pixel value outside `theme/`.
| Id | Goal | Files owned | After | Acceptance criterion (the tests) |
|---|---|---|---|---|
| GA-1 | One breakpoint and height for two panes | `frontend/src/theme/density.ts`, `frontend/src/theme/density.twoPane.test.ts` (new) | — | `BREAKPOINT.paneHeight` 600; `media.twoPane` is `@media (min-width: 1024px) and (min-height: 600px)`; `mediaQuery.twoPane` the same without `@media`; `density.fill` = window height minus header, banner and main padding, `vh` fallback before `dvh`; `src/test/density.test.ts` passes |
| GA-2 | Two-pane frame | `frontend/src/components/layout/AppTwoPane.tsx`, `AppTwoPane.test.tsx` (new) | GA-1 | Regions named by their h2; under `media.twoPane` (read with `test/cssOf.ts`): columns `minmax(0, 2fr) minmax(0, 3fr)`, fills the rest of its parent (`flex: 1 1 auto`, `min-height: 0`), both pane bodies `overflow-y: auto` and `overscroll-behavior-y: contain`, end header and footer outside the scrolling body, `scroll-padding-top` set; no overflow rule outside the query; `matchMedia` stubbed true: end body has `tabIndex=0`, `role="group"`, the heading as name and a focus outline; stubbed false: no tabIndex; axe clean |
| GA-3 | Renderer takes an injected layout and flags suggestions | `frontend/src/components/renderer/AppFormRenderer.tsx`, `types.ts`, `renderer.test.tsx` | — | `layout` prop renders the given component with the same `LayoutContext`, registry not used; `CheckRow.hasSuggestion` true exactly when `meta[id].suggestion` is set, answered or not; every existing renderer test passes |
| GA-4 | Pure guide model | `frontend/src/components/layouts/guide.ts`, `guide.test.ts` (new) | — | From visible questions in view order and facts {answered, suggestion, required, invalid}: statuses (R2), order (R1, including a follow-up listed away from its parent), Next (R3; optional never Next; none when all done), counts {answered, toCheck, needed}, foldable (R5). Cases: one-line draft (Title and Description to check, 5 needed, Next = Title); a reveal; an invalid answer; all answered. A test fails if `guide.ts` holds a question-id literal |
| GA-5 | Help can start open | `frontend/src/components/fields/AppFieldFrame.tsx`, `AppFieldFrame.test.tsx` (new) | — | `HelpOpenContext` (default false): true renders the help open on first render; the person can close it; no help, nothing shown; existing field tests pass |
| GA-6 | Counts, draft result, hint, send bar | `frontend/src/components/submission/AppAiFormBar.tsx`, `AppAiTaskStatus.tsx`, `AppDraftHint.tsx` (new), `AppSendBar.tsx` (new), `index.ts`, `guidedPieces.test.tsx` (new) | — | Exact texts of 5.3; `AppAiTaskStatus` without `needed` renders as today; `AppSendBar`: the two buttons alone in one container, Check and send first; blocked = `aria-disabled` and `aria-describedby` the reason; one link button per missing item calling `onGoTo(id)`; axe clean |
| GA-7 | Guided layout | `frontend/src/components/layouts/GuidedLayout.tsx`, `AppFoldedAnswer.tsx` (new), `index.ts`, `GuidedLayout.test.tsx` (new) | GA-1, 3, 4, 5 | With the real seed through renderer and in-memory answers: every visible question through `ctx.renderQuestion` in guide order, no section headings; Next marker and `aria-current`; guide-line texts; Go to next settles, opens help, focuses the control; folds only at settle points and never with the cursor in the list (deferred until it leaves); Change unfolds and focuses; typing in Next folds nothing, opens no help, moves no focus; "Every question is answered…" announced on the change, not on mount; guide line sticky only under `media.twoPane`; `ctx.notice` once; axe clean |
| GA-8 | The AI page | `frontend/src/pages/Intake/DescribeIdea.tsx`, `AiMode.test.tsx`, `KeyboardWalk.test.tsx`, `GuidedAiIntake.test.tsx` (new), `docs/design/DESIGN-SYSTEM.md` ("One-screen AI intake") | GA-2, 6, 7 | Under `media.twoPane` the page is a column `density.fill` tall with `AppTwoPane` filling the rest; one-line path with the fake API (wireframe c to e): texts of 5.3, footer names in view order; focus stays put when a draft finishes, including while typing in the idea box; Go to next walk; reveal under its parent with focus kept; settle after Accept all; every AI failure code: cause, Try again, guide unchanged, no suggestion; nothing to suggest; view order; the sticky-column test replaced by GA-2's rules; the rest of `AiMode.test.tsx` and `KeyboardWalk.test.tsx` pass with wording changed only where 5.3 says; `SubmitterRehearsalDefects`, `SubmitterBrowserDefects`, `FollowUps` (all in `pages/Intake/`) and `test/standingNotices.test.tsx` pass unchanged (if one needs a change, stop and report it); only `NARRATIVE_QUESTION_ID` as an id literal; axe in states a, c, d, e, f |
| GA-9 | Browser QA (qa-tester, read-only) | `docs/qa/QA-guided-ai-intake.md` | GA-8 | Section 9 checklist, each item with evidence |
| GA-10 | Definition text, only if Q4 or Q5 is approved | `shared/src/definitions/seed/added.ts`, `bank.ts`, `seed.test.ts` | — | The approved strings, word for word; seed tests pass. GA-8 then shows the idea box's help |

**Parallel:** wave 1 GA-1, GA-3, GA-4, GA-5, GA-6 (and GA-10) have disjoint files. Wave 2 GA-2 and GA-7 are disjoint. Then GA-8, then GA-9.

## 9. Evaluation plan
**Cognitive walkthrough, one-line path** (asks: will they try the right thing; see that it is there; link it to the effect; see progress):
| Step | Verdict |
|---|---|
| 1 Types "A robot that hands out medications in inpatient rooms" | Pass. The hint has already said AI drafts only what the description covers |
| 2 Draft answers with AI; "2 suggestions are ready to check. 5 other questions need your answer." | Pass. Risk: may think they are done. Mitigated: the footer says Check and send is unavailable and why |
| 3 Where next? | Pass at two panes (guide line beside them). Narrow: the hint says "under Your answers"; the guide line opens that section |
| 4 Checks the Title suggestion, Use | Pass. Quote shown; Use never focused on arrival |
| 5 Go to next question: Problem | Risk: no help or example for this question. Q5 |
| 6 Sponsor | Risk: may not know one. Existing: directory, typed fallback, Save and finish later |
| 7 Yes to AI | Pass. "What would the AI do in this idea?" appears under it, "New question", announced; focus stays |
| 8 PHI | Pass. Its help and the caption on the revealed question say: kinds of information only |
| 9 Last answer | Pass. "Every question is answered…" announced; Check and send available |

**QA in a browser (GA-9):** at 1440x900 and 1366x768: both panes in view, only the answers list scrolls (wheel does not chain to the page), header and footer fixed, guide line sticky. 1024x560 and 600 wide: one column, no inner scrolling. 200% and 400% zoom on a 1280-wide window: no horizontal scroll, nothing sticky but the app header. Keyboard only: Tab reaches the list (ring visible), arrows scroll it, Go to next, Change and reason links work. VoiceOver smoke: region names, draft result, reveal and "Every question is answered" announcements; focus never moves while typing. Reduced motion on: nothing animates. Each AI switch of 5.7, plus the real endpoint with the one-line description and with the Director's full paragraph (record which questions got suggestions). axe on each state.

**Think-aloud (in the D-62 feedback cycle):** three to five first-time submitters start from one line. Measures: finishes unaided; "where do I…" questions; whether they read a suggestion before Use or Accept all; whether they add to the description after a thin draft; time.

## 10. Questions for the Director
**Q1. May D-53 be amended so the answers pane leads?** Options: (a) as in 5.8: own scroll, Next line and button, answered questions fold at settle points, form order. Cost: tasks GA-1 to GA-9. **Recommended.** (b) Layout only: the two scrolling panes with fixed summary and footer, but every question stays open in section order, no Next line. Cost: about half; the person still scans 7 to 9 open questions to find the gaps. (c) Gap stepper: one question at a time in the pane. Cost: reverses "No paging in AI mode" and duplicates Form mode's step bar.

**Q2. Who words the questions the guide asks?** (a) Only the definition's own question text, help and examples. No new permission. **Recommended.** (b) AI writes tailored questions shown straight to the submitter at intake (for example "Which wards would the robot serve first?"), labelled as written by AI and not checked by a person. Cost: amends D-44; a new or extended AI task (backend, shared types, frontend, tests), another AI wait, a check that the AI's wording never asks for patient details; it still falls back to (a) whenever AI is off; touches O-25. (c) AI-written questions only after an analyst approves them: that is D-44 as it stands, so it cannot help during intake.

**Q3. Does "material UI/UX design" mean the Material UI library or Material Design's patterns?** (a) Material Design 3 patterns built with the existing Fluent UI wrappers. No new dependency. **Recommended.** (b) The Material UI (MUI) library. Cost: new dependencies and a second styling engine, two kinds of controls in one app, a brand theme to build, and it breaks the design-system and stack rules (section 6).

**Q4. Should the idea box offer an example of a description that drafts well?** (a) Yes: a closed "See an example" under the box, stored as that question's help text so an admin can change it. Proposed text (made up, from your paragraph): *"I want a small robot in each inpatient room that hands out the day's medications. It reads the active medication orders from Epic, reminds the patient when a dose is due, confirms it was taken and tells the nurse if a dose is missed. Today nurses spend much of each shift on medication rounds and doses run late. It would help patients, nurses and pharmacy. It needs AI to recognise pills and doses. It would use kinds of patient information such as the medication list, seen only by the care team. Maria Gomez would be the sponsor."* Cost: GA-10 plus showing that help. **Recommended.** (b) No example; the hint sentence only.

**Q5. Should the two round-1 questions without help get "Why we ask" and an example?** (a) Yes, with these words for you to approve: Problem: *"Why we ask: reviewers start from the problem, not the solution. Example: “Nurses spend much of each shift on routine medication rounds, and doses run late when the unit is busy.”"* Sponsor: *"Why we ask: the intake team needs a named person who is responsible for the idea and can speak for it. Example: the director of your unit. Choose them from the directory, or type their name and work email."* Cost: GA-10. **Recommended.** (b) Leave them blank; the guide shows only the question.

**Q6. Test with people before or after building?** (a) Build, then think-aloud with three to five first-time submitters on the running mock in this feedback cycle, because the real AI's output on short text is the thing to test and a paper prototype cannot show it. **Recommended.** (b) Think-aloud on the wireframe first, then build. Cost: a round of sessions before any code; cheaper to change the concept, but AI behaviour is simulated.

**Contradictions with existing decisions or documents**
1. D-53 says "the whole question form" with every suggestion "in the form at once"; this plan keeps both but folds answered questions and adds a Next line (Q1).
2. Today's AI page orders questions by section while Form mode uses the view's order (section 1); this plan fixes it, which changes what testers see on the AI page.
3. D-18 says a mock AI exists "for when the endpoint is unreachable"; D-23 and HCI AI-5 say no mock AI outside tests. Pre-existing; this plan follows D-23.
4. "Follow-up question" names three things: D-54 (revealed), D-44 (analyst-approved) and the PM's reading of D-63. This plan uses "gap" and "Next".
5. HCI "Memory and load: 4 to 5 questions per visible chunk" against 7 to 9 in one pane. Pre-existing under D-53; folding and the guide mitigate.
6. `DESIGN-intake-ux.md` 1.1 lists HAX G8 "Skip all suggestions" and G17 "Answer without suggestions"; the built page has per-item Dismiss and the mode switch, no "Dismiss all". Pre-existing, not changed here.
7. `CLAUDE.md` and the stack-conventions skill say to consult a fluentui MCP server; `DESIGN-SYSTEM.md` says "No MCP server". This plan followed DESIGN-SYSTEM.
8. `density.stickyTop` (and the new `density.fill`) assume the 24 px mock banner; a deployed build has none, so the panes end 24 px short. Harmless; pre-existing.
9. `DESIGN-SYSTEM.md` "One-screen AI intake" (Check and send at the bottom, sectioned form, sticky idea column) and the sticky test in `AiMode.test.tsx` describe today's layout; GA-8 updates both.

## 11. Verified and assumed
**Verified by reading code:** every citation in section 1; `AppFormRenderer` picks its layout from `LAYOUT_REGISTRY` and passes `renderQuestion` (`AppFormRenderer.tsx` 230-280); `LayoutContext` and `CheckRow` (`renderer/types.ts`); the help is a native `details` (`AppFieldFrame.tsx` 148-153); reveal notice and "New question" marker (`AppRevealNotice.tsx`, `AppQuestion.tsx` 112-119); Accept all focuses its result without scrolling (`AppAiFormBar.tsx` 39-42); `AppAiTaskStatus` is also used by door screens; `collectRefs` exists (`shared/src/engine/condition/analyze.ts` 44); `useMediaQuery` is false in jsdom; layout kinds are validated in shared, backend and the admin editor; every round-1 question has a `shortLabel`; the AI failure switches and their timings (`ARCH-local-mock.md` 2.1); only the 48 px app header is sticky, and the mock banner sits above it in normal flow (`AppShell.tsx` 42-45, 117), so a page `density.fill` tall does not make the window scroll.
**Assumed:** which questions the real AI answers from the one-line description (no AI was called; the wireframe shows Title and Description); Material 3, Shopify, Grammarly, Gmail, Yoast and Typeform behaviour (from memory, marked U); 600 px as the shortest window for two panes (a judgement to tune in QA). The wireframe's question labels, short names, caption and the help shown in (d) are copied from the seed (`added.ts` 78-84); the typed answers in it are made up.
**Could not determine:** whether every target browser keeps scroll position when content above changes (the settle rule avoids depending on it); the real AI's wording of a title from one line.
