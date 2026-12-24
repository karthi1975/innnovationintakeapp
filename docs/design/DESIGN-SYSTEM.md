# DESIGN-SYSTEM

How the frontend is styled and which components to reuse. Binding for builders. Basis: `HCI-RULES.md`, `DESIGN-intake-ux.md` section 7. The product is compact, concise and clear (Director decision D-55): every screen has one job, says each standing notice once, and spends its space on the work.

## Rules

- Fluent UI v9 only, reached through `App*` wrappers in `frontend/src/components/common/` (primitives) and `components/layout/` (frame and page-level pieces). Do not use raw Fluent components in pages.
- Style with Griffel `makeStyles`, `mergeClasses` and Fluent `tokens`. **No `.css`, `.scss`, `.sass` or `.less` file may exist under `frontend/`** (a test enforces it). Global rules go in `makeStaticStyles`.
- Griffel forbids shorthand properties. Use the helpers in `components/common/styles.ts`: `pad(v, h)`, `border(color, width, style)`, `radius(value)`.
- Combine Griffel classes only with `mergeClasses(...)`. Never build a `className` with a template string, `+` or `.join` (Griffel logs a console error; `src/test/noClassConcat.test.ts` fails the build).
- Prefer `tokens.*`. Use a literal colour only for an exact brand value, from `theme/colors.ts` (`brand`, `statusTint`).
- **No pixel length outside `theme/`.** Sizes, gaps and type come from `theme/density.ts` (next section). `src/test/density.test.ts` fails the build on a `12px`-style literal, a font size outside the scale, or `size="large"`.
- Never put a layout `className` on `FluentProvider`.
- No MCP server. For a Fluent component or prop, read the installed types under `node_modules/@fluentui/react-components` and the existing wrappers.
- Imports carry `.ts`/`.tsx` extensions. Platform code (sign-in, banner, headers) is imported only from `@platform`, never from `platform/mock` or `platform/azure`.
- Say each standing notice once per screen (see "Standing notices"). `src/test/standingNotices.test.tsx` counts them on every screen.

## Density scale (D-55)

One file, `theme/density.ts`, holds every number. Spread a `textStyle` into `makeStyles`; read `density.*` for a gap, size or width; use the `media` keys for a breakpoint. The grid is 4 px.

| Part | Name | Value |
|---|---|---|
| Gaps | `density.gap.tight` / `inline` / `field` / `section` / `page` | 4 / 8 / 12 / 16 / 24 |
| Padding | `density.pad.cardV` / `cardH` | 12 / 16 |
| | `density.pad.rowV` / `rowH` / `controlH` | 8 / 12 / 12 |
| Control height | `density.size.control` | 32 (Fluent medium; never large) |
| Smallest target | `density.size.target` | 24 x 24 (WCAG 2.2 minimum) |
| Chrome | `density.size.header` / `banner` / `row` | 48 / 24 / 44 (a request row in a list) |
| Step bar dot | `density.size.dot` | 24 |
| Widths | `density.width.form` | 720 (one question per page; the request page's narrow column) |
| | `density.width.read` | 880 (a read page: a request, a confirmation) |
| | `density.width.page` | 1320 (widest content; the header lines up with it) |
| | `density.width.measure` | 680 (longest line of quoted or answer text) |
| | `density.width.step` | 88 (a step bar item stops shrinking here, then the bar scrolls) |
| | `density.width.rail` | 384 (the analyst workspace's side column) |
| Breakpoints | `media.narrow` / `media.wide` | below 720 / from 1024 (`mediaQuery.narrow` for `matchMedia`) |
| Type | `textStyle.pageTitle` | 20 / 28 semibold, the one `h1` |
| | `textStyle.heading` | 16 / 22 semibold: a card or section heading, and the label of the one question on a page |
| | `textStyle.labelDense` | 14 semibold: a question label where many questions share the screen |
| | `textStyle.body` | 14 / 20 |
| | `textStyle.small` | 12 / 16, the smallest text there is (hints, metadata, captions) |

Other rules that follow from the scale: buttons are 32 high with a thin border, medium radius and no shadow; a card has a thin border and no shadow, and the one `prominent` card has a red top rule; there is no hero text. `visuallyHidden` (in `density.ts`) is the one way to write text only a screen reader reads.

## Theme

`theme/utahHealthTheme.ts` builds `utahHealthTheme` (light) and `utahHealthDarkTheme` from the Utah-red ramp, pins the brand background triad `#BE0000 / #A00000 / #890000`, and sets Sofia Pro with a system fallback stack (Sofia Pro is not bundled).

| Brand | Value |
|---|---|
| Utah Red | `#BE0000` (hover `#A00000`, pressed `#890000`) |
| Body text | `#1A1A1A` |
| Granite Peak / Slate Gray | `#708E99` / `#5A6872` |
| Salt Flat / page background | `#E2E6E6` / `#F5F7F7` |
| Lake Powell | `#4F868E` |
| Mountain Green / Wasatch Sunrise | `#6CC24A` / `#FFB81D` |

Status colours are dark text on a light tint (`statusTint`), each at least 4.5:1, and every status also has a word. Colour is never the only signal (WCAG 2.1 AA).

## Providers

`QueryClientProvider` -> `FluentProvider` -> `PlatformAuthGate` -> `RouterProvider`. This puts Fluent before auth (the stack default is the reverse) because the mock sign-in screen is itself Fluent UI.

## Run modes and `@platform`

`@platform` resolves to `platform/azure` when Vite runs in `production` and to `platform/mock` in every other mode (and in Vitest). `vite build` in any mode but `production` throws. Every file under `platform/mock/**` exports `__LOCAL_ONLY_DO_NOT_DEPLOY__` and must not appear in `frontend/dist` (the build test and `npm run scan:sentinel` check).

The platform contract (`platform/types.ts`): `platformKind`, `PlatformAuthGate`, `PlatformBanner`, `useCurrentUser`, `getRequestHeaders`, `handleUnauthorized`, `platformDocumentTitle`, `directoryClient`, `directoryLabel` ("Sample directory (mock)" locally, `null` in a deployed build) and `useDirectorySimulation()` (`{available, down, setDown}`; only the mock reports `available`). The azure directory is a stub that rejects, so a deployed build shows the typed fallback until the real directory is wired.

Vite 8 rejects `--mode local` for every command, so start the dev server with `--mode mock` (or no mode).

Browser storage: only the chosen mock persona id may go in `sessionStorage`. Answers never go in `localStorage`, `sessionStorage` or IndexedDB (tests cover the form and the one-screen AI page).

The mock banner is one quiet line (D-95), 28 high at desktop: the page's own tone (`banner.surface` = `surface.page`) with no line under it (the header's red rule closes it), the small semibold label MOCK MODE with no fill and no letter spacing, "Simulated sign-in, directory and data. This computer only.", a "Design gallery" link (the gallery is not in the main navigation), and "Acting as <name> (<role>)" with a quiet teal text button, Switch person. All of it is small, regular weight, in muted slate; links are the teal used elsewhere and underlined. There is no yellow, stripe, gradient, chip or box: the words, not loud colour, say it is a test version, and it cannot be dismissed. The hosted bar (`TEST SITE`) is the same bar. The product header is white, so the two cannot be confused. The patient-details reminder is not repeated here: it belongs to the forms. The person picker is one button per person, grouped under a heading per role.

## Components

### `components/common`

| Component | Props | Notes |
|---|---|---|
| `AppButton` | Fluent `Button` props except `appearance`, `as`; `variant?: 'primary' \| 'secondary' \| 'danger' \| 'dangerQuiet' \| 'ghost'` (default `secondary`); `block?` | 32 high. Use `disabledFocusable` for a blocked action, and state the reason beside it. A screen has one primary, and it is the only red button. `ghost` is the quiet button (dark teal text, no edge). `dangerQuiet` is not a quiet button: it is outlined dark red on white, for a hard-to-undo step such as "Disqualify…", always worded |
| `AppBadge` | Fluent `Badge` props except `appearance`, `color`; `variant?: 'success' \| 'warning' \| 'danger' \| 'info' \| 'neutral'`; children = the label | Always give a text label |
| `AppCard` | `title` (required), `headingLevel?: 2 \| 3 \| 4`, `prominent?`, `className?`, `children` | Title is a real heading (16 semibold); the card is a labelled group |
| `AppMessageBar` | Fluent `MessageBar` props except `children`; `title` (required); `children?` | `intent`: info, success, warning, error |
| `AppRadioGroup` | `label`, `options: {value, label, hint?}[]`, `value: string \| undefined`, `onChange(value)` | Unanswered is `undefined`, not "No" |
| `AppLink`, `AppDisclosure` | | Router link in brand style; native details/summary with a count in the title and an `onToggle` callback (used to fetch a long list only when it is opened) |
| `AppPagination` | `label`, `noun`, `pageIndex`, `pageSize`, `count`, `total?`, `hasNext`, `onPrevious`, `onNext`, `loading?` | See "Pagination" |

### `components/reviewer` and `components/routing` (staff screens)

| Component | Props | Notes |
|---|---|---|
| `AppPanel` | `title`, `headingLevel?`, `prominent?`, `aside?`, `children` | A titled section with a thin border. Not a Fluent Card (Card installs Tabster, which stalls Tab in jsdom). The `prominent` panel holds the screen's one primary action |
| `AppReasonDialog` | `title`, `intro?`, `reasonLabel`, `confirmLabel`, `variant?`, `reasonOptional?`, `onConfirm(reason)`, `onCancel`, `describeError?` | A step that needs a reason. The confirm button names the request ("Disqualify INN-2026-0003"); an empty reason is said beside the box and nothing is sent; a failure shows in the dialog and keeps the text |
| `AppReasons` | `reasons`, `fold?`, `lead?` | Why something is unavailable: a short list, or one count line that opens the whole list |
| `AppWorkspaceSteps` | `requestName`, `actions`, `extraBlocked?`, `transitions?`, `onRun`, `describeError`, `onDirectError` | The steps the server lists (forward step primary and first, disqualify marked as hard to reverse); a blocked step is `aria-disabled` with its reasons |
| `AppCarriedForward` | `items`, `questions`, `busy`, `onConfirm(items)` | Proposals with where they came from; "Confirm" per item and "Confirm all n"; confirmed ones fold into a count |
| `AppAnswerList` | `questions`, `answers`, `empty?` | Read-only label and value pairs |
| `AppRoutingPanel` | `routing`, `requestName`, `flaggedDomains`, `onDecide`, `onClear`, `onConfirm`, `describeError` | See "Staff screens" |
| `StaffOnly`, `NotAvailable` | | Show the children to the intake team, the plain "This page is not available to you." page to anyone else |

### `components/layout`

| Component | Props | Notes |
|---|---|---|
| `AppShell` | `banner?`, `nav?: {to,label}[]`, `status?`, `user?: {name, roleLabel}`, `children` | Skip link (off the top of the page by a transform until focused), banner slot above the header, `Main` nav with `aria-current`, `main#main-content`. White sticky header, 48 high, Utah Health logo, divider, uppercase product name, name and role badge on the right, thin red rule on top; content is at most 1320 wide |
| `RootLayout` | none | Route layout: `AppShell` + `PlatformBanner` + current user. The navigation has Home only |
| `AppStageStrip` | `stages: StageStripItem[]`, `onSelect?(id)`, `label?` | The stages of a request as one line of dots with the label under each. State `done` (check), `current` (filled dot, "Current stage", `aria-current="step"`), `upcoming` (hollow dot; optional `reason`), `unavailable` (required `reason`). Shape and words, never colour alone |
| `AppStepBar` | `steps: {id, name, fullName?, state}[]`, `label`, `onSelect(index)` | See "Step bar" |
| `AppSaveStatus` | `status: {kind:'saving'} \| {kind:'saved', at} \| {kind:'retrying', attempt, of} \| {kind:'failed'}`, `onRetry?` | Text always; saving and saved are a polite `status`, failures an `alert` |
| `AppRequestTypePicker` | `types: RequestTypeOption[]`, `onStart(typeId)` | Available types are compact cards; the others are one-line rows "Not available yet." + one reason sentence ("Its questions have not been added." / "Their questions have not been added."; "Until then: ..." when `untilThen` is set). Never disabled buttons |
| `usePageTitle(title)` | | Sets the tab title through the platform (`[MOCK] ...` locally) |

Hooks beside them: `useCursorPages` (`hooks/`, the cursor stack behind a pager: `{cursor, pageIndex, next(cursor), previous(), reset()}`) and `useMediaQuery` (false where `matchMedia` is missing, as in jsdom).

## Pagination (D-52)

Lists that can grow are shown a page at a time, and the server does the paging (`limit` up to 50, an opaque `cursor`, and a `total`). `AppPagination` is a `nav` with a polite status line and two buttons:

- The line is words: "Showing 1–10 of 23", "Showing 11–20" when the server gave no total, "Loading…" while the next page is on its way, "No requests to show" when empty.
- The buttons are "Previous page of requests" and "Next page of requests" (the noun comes from the caller). An end is `aria-disabled`, not `disabled`, so the button that was pressed keeps focus; pressing it does nothing.
- `useCursorPages` keeps a stack of cursors, so Previous returns to a page already seen, and the query keeps the previous page on screen while the next one loads.
- No pager is drawn when there is nothing to page (an empty list, or one page with no next).

Where it is used: Home "Your requests" (10 per page), and the History disclosure on a request (20 per page, fetched when the disclosure is first opened). "Waiting for you" on Home is its own query (first 50), so paging "Your requests" never hides something a person must act on.

## Step bar (D-52)

`AppStepBar` replaces every "Step n of N" line. It is a `nav` holding an ordered list of buttons; each is a step the person can go to.

| State | Dot | Words (for assistive technology, or visible when it matters) |
|---|---|---|
| `done` | check | "Step 2: Problem, done" |
| `current` | number | "Step 3: ..., current step"; the button has `aria-current="step"` |
| `todo` | number | "Step 4: ..., not started" |
| `attention` | warning icon | the words "Needs attention" are visible under the name |

- Every step is a real button reachable by Tab; Enter or Space jumps to it. A polite status says "Step n of N: name" after a change (hidden when the labels fit, the visible line when compact).
- A step label is never cut: not broken inside a word, never ended with "…" (no line clamp, no `text-overflow`). One rule for every row of steps or stages (`AppStepBar`, `AppStageStrip`), made once in `hooks/useLabelsFit.ts`: the row measures its labels and the width it has (a `ResizeObserver`, so zoom and a narrow column count). When every label fits whole (its longest word fits its share of the row and it wraps onto at most two lines; `labelsFit(metrics, available)` is the pure decision) the row shows the labels as before. When they do not fit it is compact: the numbered markers alone (done, current, needs attention by shape, still buttons, each named by its whole label with the state, and with the whole label as `title`), and under them one full line, "Step 13 of 14: <whole label>", wrapping if needed, with ". Needs attention" added when the current step has been tried and still needs something. In the step bar that line is the bar's one polite `role="status"` (in the wide form the same words are a hidden status), so it is announced once; in the stage strip the line is `aria-hidden` because the items already say it, and a stage's reason stays as visible lines under it. Where there is no layout to measure (a test DOM) the row is the full one. Tests inject `measureLabels`.
- The step's label in the paged form is the question's `shortLabel` when it has one, else the question's whole label (never the label cut by `stepName`; `stepLabel` in `layouts/chunking.ts`). Below 720 wide the bar becomes one button, "Step 3 of 8 · name", that opens a menu of every step with its state.
- In the paged form the last step is "Check". The state of a step: the current one is `current`; a step with a required question unanswered, that the person has visited (or after the person has visited Check), is `attention`; a step with nothing missing that was visited or has an answer is `done`; the rest is `todo`.
- Jumping first saves what is typed (the same `beforeContinue` as Continue) and does not validate: a person can leave a step and come back.
- The step is in the address as `?step=N` (1-based; N past the last question is Check). Arriving without it replaces the address; moving pushes, so the browser's Back returns to the step before. Opening a form with `?question=<id>` (a Change link) lands on that question's step.

## Forms: field registry, layouts, renderer

Forms are rendered from a definition. Nothing renders a form by hand, and nothing outside `components/fields/registry.ts` may branch on a field type (`renderer/noFieldTypeSwitch.test.ts` fails the build if it does).

### Field registry (`components/fields/registry.ts`)

`FIELD_REGISTRY: Record<FieldType, { Control, format }>`. One control per type, the same in every layout. `format(question, value)` gives the plain-text reading (check answers, read-only view, conflict dialog).

| Field type | Control | Built on |
|---|---|---|
| `shortText` | `AppTextField` | Input; patient-details reminder |
| `longText` | `AppTextAreaField` | Textarea; patient-details reminder; optional quote highlight |
| `number` | `AppNumberField` | Input type number; unit after the box |
| `money` | `AppMoneyField` | Input with "$" before; US dollars |
| `date` | `AppDateField` | DatePicker, typed entry allowed; ISO answer |
| `singleChoice` | `AppChoiceField` | Radios, never a dropdown |
| `multiChoice` | `AppMultiChoiceField` | Checkbox group; "other" reveals an Input |
| `yesNo` | `AppYesNoField` | Two radios; nothing is pre-selected, unanswered is not "No" |
| `yesNoDescribe` | `AppYesNoDescribeField` | yes/no radios + describe Textarea on Yes (kept when the answer flips) |
| `person` | `AppPersonField` | Directory combobox + typed fallback |
| `approvedSponsor` | `AppSponsorField` | Combobox over the admin-managed approved sponsor list; no directory search, no typed entry |

`AppFieldFrame` is the one frame around every control: the label (16 semibold when it is the only question on the page, 14 semibold otherwise, through `FieldEmphasisContext`), "(required)" / "(optional)" in text, "Why we ask, and an example" help (a question with no `help` shows none), status markers, the inline error, and `Question.caption`.

`Question.caption` is a line the definition puts directly under the field. It is always visible, not behind a disclosure, and is part of the control's `aria-describedby`. It is for a note that belongs to that one question (the patient-information follow-up uses it: "Describe the kinds of information only. Do not enter actual patient details."). It is not the standing reminder below.

Person field: type two or more characters, wait about 300 ms, at most 8 results, listbox follows the WAI-ARIA combobox pattern. Directory down, or no match: type a name and work email; the answer is stored with `manual: true` and shown as "Not checked against the directory". Controls read the platform's directory through `DirectoryProvider` / `useDirectory` (default: `@platform`).

Approved sponsor field (`approvedSponsor`, `components/fields/AppSponsorField.tsx`): the submitter chooses the sponsor only from the list an administrator keeps at `/admin/sponsors` (the screen is described under "Admin screens"). The person field above stays for the old directory picker, which is shown only when the local test switch "Sponsor picker" is set to "Directory search (mock testing only)". The control is an editable combobox with list autocomplete (WAI-ARIA): focus stays in the box; Down Arrow opens the list or moves down, Alt+Down opens without moving, Up moves up (both wrap), Enter chooses, Escape closes and a second Escape clears the text, Tab leaves without choosing. Filtering is on name, title, department and email (contains, any case), with no minimum length and no delay, because the list is local. Counts and failures are said in one polite status line. Nothing is said by colour alone. Label, "(required)", help and errors come from `AppFieldFrame`.

| State | What is shown (exact text) |
|---|---|
| Loading | Status: "Loading the approved sponsors…" |
| List loaded, empty box | The combobox, then the hint "Type a name, title or department, or open the list. Only approved sponsors are listed.", then the button "Show all approved sponsors", then the closed disclosure "My sponsor is not on the list" |
| List open, no text | Options in name order. Status: "‹n› approved sponsors. Type to narrow the list." ("1 approved sponsor.") |
| Typing | Status: "‹n› sponsors match." ("1 sponsor matches.") |
| Option | Line 1 the name; line 2 "‹title›, ‹department› · ‹email›". The accessible name is "‹name›, ‹title›, ‹department›, ‹email›" |
| No match | Status: "No approved sponsor matches “‹text›”. Check the spelling, or try their title or department." The "My sponsor is not on the list" disclosure opens by itself |
| No active sponsors | Status: "There are no approved sponsors yet." No box; the disclosure is open |
| List failed | Status: "The sponsor list could not be loaded." Then "Your answers are saved. You can come back and choose a sponsor later." and the button "Try again" |
| Chosen | A chip "‹name› · ‹title›, ‹department› · ‹email›" with an icon button "Remove ‹name›" and the button "Change" |
| Chosen, no longer approved | The chip stays, followed by the text "No longer an approved sponsor"; the inline error (from the shared engine) reads "‹name› is no longer an approved sponsor. Choose another sponsor from the list." |
| Chosen another way (an old typed or directory answer) | The chip, followed by "(Not checked against the directory)"; the inline error reads "“‹name›” is not on the approved list. Choose your sponsor from the list." |
| Directory search (local test switch) | Above the old picker: "Directory search (mock testing only). Turn it off in Test controls to use the approved list." |
| Read-only (staff, sent requests, check page) | "‹name› · ‹email›" for a sponsor chosen from the list; no marker for an inactive sponsor, so the name stays |

The disclosure "My sponsor is not on the list" holds the contact message. With a contact set: "Only sponsors on the approved list can be chosen. To have your sponsor added, contact ‹name› at ‹email›. You cannot send this request until your sponsor is on the list. Your answers are saved, so you can come back and finish later." (the email is a `mailto:` link). With no contact set the words "‹name› at ‹email›" become "the intake team". The field adds no save button of its own: "Save and finish later" on the form is the way out.

Long text boxes take their height from `TextAreaRowsContext` (4 by default; the AI page's idea box asks for 12). `TextHighlightContext` carries a quote to mark: when it is set and found in the text (ignoring case), a copy of the text sits under the transparent box with the words in a `<mark>`, scrolled with the box. The copy is `aria-hidden` and nothing depends on it, because the quote is also written on the suggestion.

### Standing notices

A notice that applies to a whole screen is said once on it, and the controls point at it.

| Notice | Where it is said | How controls reach it |
|---|---|---|
| "Do not enter patient details." with "Why" (the longer reason, closed) | Once at the top of a page that has a free-text box (`PhiStatement`), provided through `PhiStatementContext` by the paged layout, the sectioned layout and the AI page | Every free-text box has `aria-describedby` pointing at it, so a screen reader hears it with each box; the per-box caption is dropped |
| "Your answers are saved as you go." | The form header, while nothing else is happening (it gives way to the save status) | |
| "We do not send email. Anything we need from you appears under “Waiting for you” on the start page." | The request page, once | |
| "Draft, not sent" | A badge beside the title of a form or a draft request | |

A box rendered with no layout around it (a sample in the Gallery) still shows the caption under itself.

### Renderer (`components/renderer`)

`AppFormRenderer` is controlled. Props:

| Prop | Meaning |
|---|---|
| `definition` | `{sections, questions, views}` (`FormDefinition`) |
| `viewId` | which view; `view.layout.kind` picks the layout |
| `answers` | stored answers (`AnswerMap`); hidden answers stay in it |
| `fieldErrors?` | server or caller errors by question id |
| `meta?` | per question: `suggestion`, `carried`, `readOnly`, `origin`, `originLabel` |
| `facts?`, `phiWarning?` (default true) | |
| `conflicts?`, `onResolveConflict?` | the "Keep theirs / Keep mine" dialog |
| `onChange(id, value)`, `onBlur?(id)`, `onConfirmCarried?(id, value)` | |
| `onSubmit?`, `submitLabel?`, `onSaveForLater?`, `onBack?` | the actions on the check page |
| `page?`, `onPageChange?`, `initialPage?` | the page (step) when the parent owns it; otherwise the layout does |
| `beforeContinue?` | async; Continue and a step-bar jump say "Saving before moving on…" and stay when it answers false |
| `embedded?` | the form sits inside another screen: no outline, no actions, no statement of its own, section titles one heading level lower |
| `suggestionSlot?(question)` | where an AI suggestion card goes |

It does no fetching and no saving. Pieces: `AppQuestion` (shared states), `AppErrorSummary` (takes focus, links to each field), `AppCheckAnswers`, `AppRevealNotice` (live region for reveals and kept answers), `AppConflictDialog`. `FormPreview` wires the renderer to in-memory state for the Gallery and tests only.

Visibility and what is required come from the shared engine (`resolveVisibility`, `isRequired`, `viewComplete`), never from a rule written in the UI. A hidden question's answer stays in the answers, is not sent, and comes back if the answer is changed back.

### Layout registry (`components/layouts/registry.ts`)

- `paged`: one question or `pageGroup` per page, with the step bar above it. Buttons in this order: Continue (primary), Back, Save and finish later. Check your answers is the last step. The standing statement is said once per page.
- `sectioned`: all sections on one page, a side outline with completeness in words, runs of `chunkSize`, earlier answers in a read-only list. `density: 'compact'` for the staff form and the AI page. With `embedded` it is only the sections.

Adding a layout is one registry entry. The `routing` context of a `sectioned` view is not rendered yet.

### Field states

Each has a text marker: empty, suggested by AI ("Suggested by AI, not saved"), accepted ("Suggested by AI, accepted by you"), edited ("Suggested by AI, edited by you", also after the owner hand-edits an accepted answer), error ("Error: ..."), read-only ("Read-only. <reason>", focusable text), carried forward (to confirm / confirmed / source changed), newly revealed ("New question" + "Shown because: ..."). The server sends the AI wording in `answers[q].provenance`; the form shows it as given. The Gallery shows each, the step bar and the pager, the person field with a "directory down" switch, the conflict dialog, and round 1 (`paged`) and round 2 (`sectioned`) from the real question bank.

## Follow-up questions (D-54)

The definition says a question is a follow-up (`visibleWhen`) and names its reason (`visibleWhen.label`); the page never decides it. A follow-up shares a `pageGroup` with its parent (round 1: `flags`), so it appears directly under the parent on the same page.

- When the answer that reveals it is given, the question appears under the parent with a "New question" badge and "Shown because: <reason>.", and a polite notice says "One more question was added: <question>". Focus stays where it was; nothing moves.
- It is required when shown: Continue, the check page and Send follow the engine. The step is marked "Needs attention" once the person has been there and left it out.
- When the answer changes back, the question goes. The notice says 'Your answer to "<question>" is kept but will not be sent. It comes back if you change your answer back.' It is not counted, not required, not shown on the check page and not sent. The server returns only visible answers.
- A suggestion for a hidden follow-up is neither shown nor counted, and Accept all does not fill it; it appears when the parent becomes Yes.

## Submitter screens

Routes: `/` Home, `/new/:typeId` start (two ways), `/submissions/:id/describe` (one-screen AI intake), `/submissions/:id/edit` and `/review` (one question per page, `paged`, check page last), `/submissions/:id/respond` (`infoResponse`), `/submissions/:id/sent`, `/submissions/:id`, `/gallery`. The pinned definition is read from the server by type and version (`GET /api/types/{typeId}/definitions/{version}`); a submitter gets the part they answer.

| Piece | Where | Notes |
|---|---|---|
| `SubmissionForm` | `components/submission` | The one place the controlled renderer meets the server: the title and badge on one row, the save status, Continue held until saved, "Save and finish later", the conflict dialog, leave warnings (`LeaveGuard`: browser and in-app, only when moving to another page of the app), `SaveProblems`, AI suggestion cards, the link to switch to the AI page |
| `useAutosave` | `hooks/useAutosave.ts` | Debounced, serialised saves with `expectedVersion`; retries (`Not saved. Trying again… (n of N)`) then `Try again`; 409 with `currentAnswers` becomes "Keep theirs / Keep mine"; answers only in memory. `AutosaveTimingContext` is the test seam for the waits |
| `useSuggestionDecisions` | `components/submission` | The one hook for suggestions, used by the form and the AI page: which are open (a hidden question's is not), Use / Edit / Dismiss, "Replace your answer?" for a typed answer, and Accept all |
| `AiPrefillClient` | `services/aiService.ts` | The narrow AI interface (`requestPrefill`, `getJobStatus`, `listSuggestions`, `decide`, `decideMany`); `httpAiPrefillClient` calls the AI routes. `AiPrefillClientContext` lets a test inject a double |
| `AppAiSuggestionCard`, `AppAiTaskStatus`, `AppAiFormBar` | `components/submission` | The card (Use, Edit, Dismiss; none focused on arrival); the four task states; the progress line and Accept all |
| `AppInfoRequestBanner`, `AppStatusBlock`, `AppModeOption`, `AppLeaveDialog` | `components/submission` | `AppModeOption` is a plain section, not a Fluent Card: Card installs Tabster, which stalls Tab in jsdom |

### Home

Three zones, top to bottom: "Waiting for you" (each row says what is needed and has one secondary button) beside "Start a request" (one line per available type; the unavailable types are one-line rows), then "Your requests" (one line per request: title, state, reference, when; paged). The `h1` is "Welcome, <name>". Each zone is always drawn and says in words when it is empty ("Nothing is waiting for you.", "You have not sent in any requests yet.").

### Start page

`/new/:typeId` offers two ways in: "Describe it and let AI draft the answers" and "Answer the questions myself", as peer sections with secondary buttons (a choice has no single primary). One sentence says they can be switched at any time and answers stay. Choosing creates the draft and opens it. A type that cannot start says why and creates nothing.

### One question per page

`/submissions/:id/edit`: the title with a "Draft, not sent" (or "Asked to look again") badge, the save line, the step bar, the question, then Continue, Back, Save and finish later. The link to the other way is "Describe it and let AI draft the answers instead". `/review` is the check page: every visible answer with a Change link, what is missing and why Send is unavailable, then Send, Back, Save and finish later.

### One-screen AI intake (D-53, amended by `ARCH-guided-ai-intake`)

`/submissions/:id/describe` is one screen: the person's idea beside the whole round-1 form, led by a guide line.

- Header: "Describe your idea", the "Draft, not sent" badge, the save status, and "Answer one question at a time" (saves, then opens `/edit`; the answers stay). The patient-details reminder is said once above both panes.
- Frame (`AppTwoPane`): from 1024 wide and 600 tall (`media.twoPane`) the page is a column as tall as the window (`density.fill`) and the two regions fill what the header leaves. "Your idea" (2fr) and "Your answers" (3fr) each scroll on their own (`overscroll-behavior: contain`). Narrower or shorter (200% and 400% zoom) it is one column: the idea first, nothing scrolls inside anything, nothing sticks.
- Left, "Your idea": the narrative question in a tall box; "Why we ask, and an example" (a help link, closed; it opens the question's help text, which starts with a "Why we ask" sentence before the example, so an admin can change it); "Draft answers with AI" (secondary; "Draft again with AI" once something has been drafted; `aria-disabled` with a reason while the box is empty; before it runs again a note says what is replaced); then the one-sentence hint (`AppDraftHint`; hidden when the draft failed) and the working, done or failed status. The done sentence carries the count ("2 suggestions are ready to check. 5 other questions need your answer."); a failure names the cause in words, offers Try again and the one-question-at-a-time path, and keeps what was typed. There is no simulated AI.
- Right, "Your answers": a fixed summary (`AppAiFormBar`: "N of M answered", suggestions to check, "N need your answer", Accept all), the scrolling list (`GuidedLayout` passed to `AppFormRenderer` as `layout`), and a fixed footer (`AppSendBar`). The list is in the view's own order, the same as one question at a time, with a revealed question directly under its parent and no section headings. A sticky guide line names the next question and has "Go to next question"; answered questions fold to one line with Change at settle points only (the page opening, a draft finishing, Accept all finishing, Go to next question); typing, Use, Edit, Dismiss and choosing never fold, move or open anything. The page raises `settleKey` (`GuidedLayoutContext`) when a draft or Accept all finishes.
- A suggestion sits under its question, with the proposed value, the words it came from, and Use, Edit and Dismiss. Nothing is applied by itself. Focusing or hovering a suggestion marks its quote in the idea box. A suggestion shows beside an answer the person already typed too; Use asks "Replace your answer with the suggestion?" first.
- Accept all sends every open suggestion in one request. It never replaces a typed answer; the server says which it skipped, and a polite message gives the count and the reasons in words.
- Footer: "Check and send" (the one primary; `aria-disabled`, described by the reason) then "Save and finish later". While the form is incomplete the reason names each missing question by its short name, each a button that puts the cursor in that question ("Check and send is unavailable until 5 questions are answered: Problem, Who benefits, Sponsor, AI, Patient information."). The footer lists every question that blocks Check and send (the engine's list), so after a thin draft it can list more than the header's "need your answer" count: each listed question that has an AI suggestion waiting is marked in plain text after its link, "Title (suggestion to check), Problem, Description (suggestion to check), …", and the mark leaves when the suggestion is used or dismissed (Director's decision, 2026-12-12).
- With AI off or failing the guide, the list and the footer lead the same way: they come from the engine and the suggestions list, never from AI.

### Request page, reply page, confirmation

The request page: a back link, the title with its stage badge, the reference and type, the stage strip, one status block (where it is, who has it, what is next), the standing email line, then closed disclosures ("Your answers (7)", "What the intake team recorded", scores, files, "History (n)") each with its count. A draft shows "Continue your draft" as the one primary action. The reply page is the form for `infoResponse`: the analyst's message stays above it, and the last button names who it goes to. The confirmation says it was sent, the reference, who has it and what happens next.

## Staff screens (T14)

Routes: `/` is the **work queue** for the intake team (BA, admin) and Home for everyone else (`pages/Landing.tsx` reads the roles from `GET /api/me`); `/home` is Home for anyone; `/submissions/:id/workspace` is the analyst's workspace, wrapped in `StaffOnly`. A person who is not staff, or a request the server refuses (403), gets the plain page "This page is not available to you." and nothing of the request is read. The navigation for staff is "Work queue" and "My requests".

### Work queue

`h1` "Work queue", the request-type selector when more than one type is published, a stage selector with counts, an "Assigned to me" toggle (`aria-pressed`), and a table: reference (the link to the workspace), title, submitter, age in words ("Today", "3 days", "5 weeks", "4 months", "2 years", with the exact date in a tooltip), assignee, what needs attention (stage-aware: "New — needs triage", "Assessment in progress", "Waiting for the submitter"), and "Assign to me". The stages are the definition's stages that have a queue (`GET /api/types/{id}/definitions/{v}` as staff); a count is the `total` of a one-item read. The stage and filter are in the address (`?stage=&mine=1&type=`). 25 to a page with `AppPagination` and the server's `total`; changing stage or filter starts at page 1. Loading, empty and error are each in words, with Try again.

"Assign to me" changes the row at once (assignee, "Waiting for you"), makes the one `PUT .../assignee`, applies the answer to the row and does not read the list again; a failure puts the row back and says "Nothing changed"; a 409 puts it back and reads the page once. The write sends the list item's `version` as `expectedVersion`; there is no extra read. Assigning never locks the request (D-45).

### Workspace

Top to bottom: a compact header (reference and title, stage badge, who has it with "Assign to me", the submitter, the save status), the privacy line (said once: answers are saved as you go and stay private to the team until marked answered; the submitter sees only the marked ones), open misroute flags (Keep / Remove, each with a required reason), and the undo line while the server says it is available. Then two columns from 1024 wide:

- **Left**: the proposals carried forward (to confirm one by one or all at once), then the stage's form in the `sectioned` layout with its section outline. A stage with two editable forms offers both (`Forms for this stage`). Questions and sections appear and hide from the definition's conditions through the renderer, with the "Shown because" cue and the polite notice. Under each answered field: "Not yet visible to the submitter" with "Mark answered", or "Visible to the submitter"; "Mark all answered" says how many. "Mark answered" is a save with `commit: true`; "Still not visible to the submitter" appears only if the server leaves an answer unpublished. A stage nobody edits shows the answers read-only.
- **Right (rail)**: "Next steps" (the one primary action), "Routing", and "What the submitter said" (the round 1 answers, read-only; the earlier-answers disclosure of the layout is switched off so they are not shown twice).

`AppFormRenderer` gained `questionFooter(question)`, a node under one field (the staff form puts the visibility line there).

Steps come from `actions` of the request response; a step the server marks `WRONG_STAGE` (it cannot apply at this stage) is not shown at all. Exactly one step is primary: the furthest forward step that can be taken now (start assessment, then send to domain review); request more information and back to triage are secondary; disqualify is a quiet `ghost` button, last, marked as hard to reverse, with the server's confirm text. `AppButton` writes its variant to `data-variant` so tests can find the primary. A step with a required reason, or a confirm text, opens `AppReasonDialog`; the others are one click. A blocked step is shown with the server's reasons (more than two fold behind a count). "Send to domain review" is also blocked here with the routing reasons until routing is confirmed and current.

Routing: each domain has a state word (Routed, Not routed, Needs your decision, Cannot be decided yet), its reason in words (always visible), "Decided by hand" for manual domains (with the rule's notice and the facts to look at), and for second-pass domains a line saying it is decided after the others. Computed domains: "Add X…" / "Remove X…" (an override) and "Remove the override…"; manual: "Route to X…" / "Do not route to X…" and "Remove the decision…"; every one asks for a reason. "Confirm routing" is blocked, with what it waits for, until nothing is undecided; a confirmed routing that later changed shows "Routing changed after you confirmed it."

Conflicts: an answer save that finds a newer answer opens "Keep theirs / Keep mine"; any other write that finds the request changed shows "This request changed. Reload to see what is new." with Reload, which reads the request again and starts the screen from it.

`useWorkspaceActions` (`hooks/queries/useWorkspace.ts`) applies each response's version and view to the cache; after a write that can change what is allowed, the request is read again for its steps. The page keeps one version, the autosave's, so a step never sends a stale one.

Administrators also see "Move to another version…" in the header (`components/admin/MoveVersionDialog.tsx`): choose a published version (not the current one), give a required reason, and `POST /api/admin/submissions/{id}/definition-upgrade` runs once with the request's version. A 422 or 409 lists the server's `blockedBy` sentences in the dialog and changes nothing; on success it names the answers set aside (kept, not deleted), then reloads the workspace on the new version. The staff history is drawn from the server's own labels (`ai.generated`, `definitionUpgraded` included); there is no separate staff history screen yet.

## Admin screens (T16)

Everything under `/admin` is wrapped in `components/reviewer/AdminOnly`; everyone else gets the plain "This page is not available to you." page, and only administrators have "Request types" and "Sponsors" in the navigation (`ADMIN_NAV` in `RootLayout`). The server decides again on every call.

| Route | Page | Who |
|---|---|---|
| `/admin` | `pages/Admin/RequestTypes` (catalog, New request type) | admin |
| `/admin/types/:typeId` | `pages/Admin/DefinitionEditor` | admin |
| `/admin/types/:typeId/versions` | `pages/Admin/VersionHistory` | admin |
| `/admin/types/:typeId/versions/:version` | `pages/Admin/VersionView` | admin |
| `/admin/sponsors` | `pages/Admin/Sponsors` (the approved sponsor list and the contact) | admin |

**Catalog**: table of code (with "Locked: requests have been sent" or "Can change until the first request is sent"), name, published version, draft state with who last changed it, Edit and History. "New request type": name, identifier (made from the name), optional description, 2 to 4 letter code; the code rule says in words that it cannot be changed after the first request. Errors sit beside each box; the server's field errors are mapped to the same boxes. Renaming or changing the code of an existing type is not built.

**Editor** (`DefinitionEditor`, one primary action "Publish…" in the header, the standing line "Changes apply only to requests started after you publish." once): left, `EditorNavigator` (areas Questions by section, Pages, Routing rules, Workflow and rubric, each with a count, plus search); middle, the item editor (`QuestionEditor`, `NewQuestion`, `ViewEditor`, `RoutingEditor`, `ReadOnlyAreas`); right, `AppTabs` Preview / Checks / Changes. The selected area, item, tab and page are in the address (`?area=&item=&tab=&view=`). `AppTabs` is hand-made (roving focus, arrow keys) because Fluent's TabList installs Tabster, which stalls Tab in jsdom.

- Every edit is saved at once as one typed operation (`@intake/shared/definitions/edits`) with `baseRevision`, through one serial queue in `useDraftEditor`: the change shows immediately, the save status says "Saving…" / "Saved …" in words, and the new revision goes with the next edit. Text boxes commit on blur (`controls.tsx`), not per key.
- Questions: label, short label (up to 24), answer type from the field registry, answers, required (always / never / only when), help, caption, section; add, duplicate, move, remove. Removal first lists what depends on the question (pages, rules that read it).
- Rules (`AppConditionBuilder`, `conditionModel.ts`): rows of question, how to compare (only operators valid for that question's type), and an answer picked from that question's own answers; combine with all / any / none; the plain sentence is shown. Only earlier questions are offered; a saved rule that points to a later one is flagged and not re-sent. Unfinished rows send nothing and say what is missing. "Try it" evaluates sample answers locally with the shared `explain` and can ask the server for the saved draft. Routing rules use the same builder (computed rules offer closed questions only). The builder never shows JSON or code.
- Preview (`PreviewPane`): the real `AppFormRenderer` on the draft with sample answers, "Shown because…", and an "Edited just now" mark on the item just changed. Checks (`ChecksPane`): the local `lintDefinition` after every change plus "Check with the server"; each finding links to its item; errors disable Publish with the reason beside it. Changes (`ChangesPane`): the diff in sentences, with "Undo this change" where `undo.ts` can build one inverse edit (changed field, added item, removed item, a new or removed rule).
- Publish (`PublishDialog`): what will change, that started requests stay on their version, warnings that must be acknowledged, optional notes; 422 lists each error, 409 says the draft moved (with "Read the draft again") or that warnings need acknowledging. Discard (`DiscardDialog`) names the number of changes lost.
- Two administrators (`ConflictBar`): a 409 on the same item names who changed it and offers See theirs / Reapply mine (or Keep theirs); a change to another item merges silently with one polite notice.

**Approved sponsors** (`pages/Admin/Sponsors`, with `components/admin/sponsors/SponsorForm` and `IntakeContactPanel`; the same table and form pattern as the catalog): the list submitters choose their sponsor from. Nothing is ever deleted: a sponsor is made inactive, and the work email is unique.

- Page: title "Approved sponsors"; intro "Submitters choose their sponsor from this list. Only active sponsors can be chosen. Inactive sponsors stay on requests that already name them."; the one primary "Add a sponsor" (hidden while the form is open). Loading: "Loading the sponsors…". Failure: "We could not load the sponsors." with "Try again". No sponsors at all: "No sponsors yet. Submitters cannot send a request until at least one sponsor is added."
- Find: the box "Find a sponsor" and the radio group "Show" with "All" (the default), "Active" and "Inactive". Nothing shown: "No sponsors match “‹text›”." or "No inactive sponsors." or "No active sponsors."
- Table (hidden caption "Approved sponsors"): columns Name, Title, Department, Work email, Status, Last changed, and a button "Edit" (accessible name "Edit ‹name›"). Status is an `AppBadge` "Active" (success) or "Inactive" (neutral); a made-up record also has the badge "Sample" (info) with the tooltip "Made-up sample data for local testing." Last changed reads "‹date› by ‹name›", for example "March 2, 2026 by Ada Park".
- Form (`AppPanel`, heading "Add a sponsor" or "Edit ‹name›"): fields "Name", "Work email" (hint "Each sponsor needs a different email."), "Department", "Title", then the radio group "Status": "Active: submitters can choose this sponsor" and "Inactive: stays on requests that already name this sponsor, but cannot be chosen". Buttons "Save sponsor" (primary) and "Cancel"; "Saving the sponsor…" while it saves. Errors sit beside each box and focus moves to the first: "Enter the sponsor's name." · "Enter a work email, for example name@example.org." · "Enter the department." · "Enter the title." · "Use 120 characters or fewer." · "‹email› is already used by ‹other name›. Each sponsor needs a different email." Any other failure: the bar "The sponsor was not saved.".
- History: in the edit form, the disclosure "Changes to ‹name›" loads the history when it is first opened. Lines: "Added by ‹name›, ‹date›", "Changed ‹fields› by ‹name›, ‹date›" (the fields in words: name, work email, department, title), "Made inactive by ‹name›, ‹date›", "Made active again by ‹name›, ‹date›".
- Done (a polite status line): "‹name› added." · "‹name› saved." · "‹name› is now inactive. Drafts that name them cannot be sent until another sponsor is chosen." · "‹name› is active again." No confirmation is asked to make a sponsor inactive: it can be undone, and the message says what it does.
- Conflict: when another administrator saved first, a warning bar "Someone else changed this sponsor since you opened it." with "Their version is shown now. Make your change again."
- Contact panel (`IntakeContactPanel`, heading "Who submitters contact to add a sponsor"): when none is set, "Not set. Submitters are told to contact the intake team, with no name or email." Fields "Name or team" (hint "For example, Intake team") and "Email"; buttons "Save contact" (primary) and "Remove contact". With nothing to remove, "Remove contact" is `aria-disabled` and the line "There is no contact to remove." says why. Errors: "Enter a name or team." · "Enter an email address, for example intake@example.org." · "Use 120 characters or fewer." Done: "Contact saved." · "Contact removed." A stale save shows the warning "Someone else changed this contact since you opened it." with "Their version is shown now. Make your change again."; any other failure "The contact was not saved.".
- Local sample data: seven made-up sponsors at example.org, labelled "Sample", and the contact "Intake team (sample)" at intake.team@example.org; Riley Chen is made inactive at the end of the seed. A deployed build ships both empty.

**Read-only areas, said plainly**: workflow and rubric ("shown here to read; it cannot be edited yet"). Fully editable: questions, answers, required and show/hide rules, pages (order, membership, layout), routing rules (reason and condition). **Version history**: paged 10 to a page client-side (the API returns the whole list), with who, when, notes and counts; a version opens read-only with its diff.

## Colours by meaning, and the two rules (D-94, D-95)

Colours are named in `theme/semantic.ts` by what they mean, never by what they look like. Each has one meaning.

| Meaning | Name | Value |
|---|---|---|
| Page, card | `surface.page`, `surface.card` | the quiet tint and white |
| Text, muted text, quiet edge | `text.primary`, `text.muted`, `border.quiet` | |
| The one main button, the brand rule, the logo, the current place | `action.main` | `#BE0000` |
| Links and quiet buttons | `action.quiet` (hover `quietHover`) | `#1F4A50` dark teal |
| A step that is hard to undo | `danger` | `#890000`, outlined |
| The requester's own words | `evidence.mark` | `#FFE9A8` |
| Unchecked AI text | `ai.edge`, `ai.surface` | slate edge, `#EEF1F2` |

Two rules keep these honest:

1. **Dotted means AI wrote it and nobody has checked it.** An AI draft has a dotted edge and the words "AI draft, not checked". When a person keeps it, the edge turns solid and the words say what happened ("Added to your sign-off note"). Dotted is used for nothing else.
2. **Yellow is only the requester's words.** The mark that shows where an AI claim comes from in the request is the only yellow in the app. No warning, badge, banner or highlight uses it.

Red is never a link, and "Not started" is neutral grey. The evidence states (the mark, "Show in the request", words that are no longer in the request, and an answer the page does not show) are in the gallery under "Evidence". Titles and movement have their own guide: `docs/design/MOTION-and-titles.md`.

## Gallery

`/gallery` (a link in the mock banner) shows every wrapper in every state and is axe-tested. Add each new wrapper to it. `pages/Home/requestTypes.fixture.ts` and `pages/Gallery/stages.fixture.ts` are used only by the Gallery.

## Tests that guard the system

The analyst screens are tested against `src/test/fakeWorkspaceApi.ts` (queue, assignment, workspace, carried-forward, routing, steps, undo, flags; versions, reasons and the documented error bodies), including `Queue.test.tsx`, `Workspace.test.tsx` and a keyboard-only walk. The admin screens are tested against `src/test/fakeAdminApi.ts` (catalog, one draft per type, typed edits with `baseRevision` and the documented 409 / 422 / 400 bodies, checks, diff, publish, versions, `otherAdminEdit` for a second administrator) through `src/test/adminHarness.tsx`: `Editor.test.tsx`, `Rules.test.tsx`, `Lifecycle.test.tsx`, `Catalog.test.tsx` (access, catalog, new type, history), `KeyboardWalk.test.tsx` (admin walk) and `components/admin/*.test.ts`. `src/test/cssOf.ts` reads the CSS Griffel injected, so a breakpoint rule (sticky on wide screens, one line from 720 wide) can be asserted although jsdom runs no media queries.

`density.test.ts` (no pixel literals or off-scale type outside `theme/`), `standingNotices.test.tsx` (each notice once per screen), `noClassConcat.test.ts`, `noCss.test.ts`, `noFieldTypeSwitch.test.ts`, axe on every page, and keyboard-only walks through both ways of making a request (`KeyboardWalk.test.tsx`).
