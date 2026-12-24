# ARCH-evidence-desk

> Source requirements: `docs/requirements/REQ-innovation-intake-app.md`, decision **D-92** and open question O-39. Design: `docs/design/APPROACH-ui-innovation.md` ("the approach").
> Date: 2026-12-23. Status: **approved at GATE 1 on 2026-12-23 (D-93)**, second version, after the wireframe was seen on screen (ADR-E9 to E11 are new). Only T2 is built.
> Read against the working tree at `151debd` plus the uncommitted bug fixes. Other people were editing `frontend/src` at the time, so a line number may have moved.

How sure: **[code]** read in the source. **[run]** I ran it. **[unverified]** not checked.

## Problem & scope

A domain reviewer cannot check an AI claim where it stands. The request holding the words is folded shut higher up the page. This release puts the request beside the work, and one press on a claim shows the requester's exact words, marked.

**In this release**

1. The shared foundation: colour names, link and quiet button colour on every screen, system font, no dashed edges, one look for unchecked AI text, a quote finder, a browser test tool.
2. One page: IT domain review (`/submissions/:id/domains/:domain`).

**Not in this release**

- Any other screen's layout. The queues, the coordinator workspace, governance, Home, the request form and the admin editor get only the foundation: link colour, font, solid edges and the outlined "Disqualify…" and "Remove…". Four shared parts also show on some of them, see ADR-E1.
- Stopping a draft (ADR-E6), dark mode, command bar, streaming, chat, voice.
- Any change to workflow, roles, stored answers, prompts or who may read what.

**Must hold:** everything works with AI off. A reviewer needs no more actions than today (3, or 2 if already answered). API changes only add optional fields. No quote goes into a URL, a log or browser storage.

## Approach

```
DomainReview (reads data, decides what to show)
 |
 +- RequestTextProvider      where are these words in the answers on this page?
 |   +- EvidenceProvider     which claim is being shown now?
 |       +- AppReviewDesk    the frame: two panes, or one column (built on AppTwoPane)
 |           +- request pane   AppRequestReader > AppAnswerList > AppMarkedText
 |           |                 AppFilesDisclosure, AppSimilarRequests (as today)
 |           +- work pane      Why asked, What <Domain> needs (DoorWork), Other IT domains
 |           |                 every AI claim: AppAiDraft + AppEvidenceLink
 |           +- sign-off area  AppSignOffField (fixed under the work pane when there are two panes)

One press on a claim
  AppEvidenceLink --locate--> RequestText --place--> show(source) --> EvidenceContext.active
      two panes:  AppRequestReader opens the group, moves its pane, marks the words, says so politely
      one column: AppEvidenceLink opens the words inside the claim

Where the source id comes from
  requestDoorDraft (adds questionId to each line) -> job.inputLines -> findQuote returns the line
   -> suggestion payload.quoteQuestionId -> GET ai-suggestions -> doorService -> AppEvidenceLink
```

### What each part owns

Each part has one reason to change.

| Part | Owns | Does not own |
|---|---|---|
| `theme/semantic.ts` | What each colour means | Where it is used |
| `shared/.../locateQuote.ts` | Where words are in one text. Pure | Questions, screens |
| `components/evidence/requestText.ts` | Which answer holds a quote, or why none does. Pure | What is shown now |
| `RequestTextContext` | Gives `locate` to the claims on this page | State |
| `EvidenceContext` | Which claim is shown now | Finding words, scrolling, labels |
| `AppMarkedText` | The look of the requester's marked words | When to mark |
| `AppEvidenceLink` | The control on a claim, and the words opened in place | Moving the request pane |
| `AppRequestReader` | The request, read-only: groups, marks, moving its pane, the announcement | Files, past requests |
| `AppAiDraft` | The one look and reading order of unchecked AI text | What the claim says, what its buttons do |
| `AppReviewDesk` | The frame: heights, panes, one column | Any data |
| `AppSignOffField` | The note, the sign-off, withdrawing (as today) | Where it sits |
| `DomainReview` | Reading data and choosing what to show | Layout, colour, finding words |

Pages use wrappers only. No CSS file is added (`noCss.test.ts` fails the build). No pixel value is written outside `theme/` (`density.test.ts`).

## Key decisions (ADRs)

### ADR-E1: Name colours by meaning, and change links in the wrappers

- **Options considered:** (A) new names in `theme/semantic.ts`, changing only the wrappers and the theme's link colours. (B) Rename all direct brand uses now (about 320 in 97 files **[run]**).
- **Chosen:** A.
- **Why:** Links and quiet buttons are drawn in three wrappers, two one-off styles and Fluent's own link colour. Changing those changes every screen at once. B touches files that others are fixing, and most uses are right as they are.
- **Reverse if:** a screen still shows a red link after task T4. The browser check in T4 looks for exactly that.

**Names.** `surface.page` `#F5F7F7`, `surface.card` `#FFFFFF`, `text.primary` `#1A1A1A`, `text.muted` `#5A6872`, `text.ai` `#3B4650`, `border.quiet` `#E2E6E6`, `brand.main` `#BE0000`, `action.quiet` `#1F4A50`, `action.quietHover` `#16363A`, `danger` `#890000`, `evidence.mark` `#FFE9A8`, `evidence.line` `#1A1A1A`, `ai.edge` `#5A6872`, `ai.surface` `#EEF1F2`. Names that match a value in `colors.ts` point to it, so no value is written twice.

**Files changed for colour**

| File | Change |
|---|---|
| `theme/semantic.ts` (new), `theme/semantic.test.ts` (new) | The names, and a contrast test for each pair in use |
| `theme/utahHealthTheme.ts` | Set `colorBrandForegroundLink`, its Hover, Pressed and Selected, in the **light** theme only. This covers raw Fluent links in `AppErrorSummary`, `AppSaveStatus`, `AppFieldFrame` and `DescribeIdea` without editing them |
| `theme/colors.ts` | The font list (below) |
| `components/common/AppButton.tsx` | `ghost` text becomes `action.quiet`. New variant `dangerQuiet`. New unavailable look (ADR-E2) |
| `components/common/AppLink.tsx`, `AppInlineButton.tsx` | Text and hover colour. The underline stays: teal is only 1.78:1 against body text **[run]**, so colour alone cannot mark a link |
| `components/doors/AppExternalFormTracker.tsx`, `AppContacts.tsx` | One style each |
| `components/reviewer/AppWorkspaceSteps.tsx`, `components/attachments/AppFileRow.tsx` | "Disqualify…" and a file's "Remove…" use `dangerQuiet` |

Points a builder would otherwise miss:

- **Icons turn red on hover.** Fluent's quiet button colours its icon with `colorNeutralForeground2BrandHover`, which is Utah Red here **[code]**. `AppButton` must override the icon colour in the same nested form Fluent uses (`':hover': { '& .fui-Button__icon': ... }`), or Griffel will not replace it.
- **"Disqualify…" is a quiet button today.** Turning quiet buttons teal would make it look harmless. `dangerQuiet` is outlined, `#890000` on white, 10.2:1 **[run]**, and always worded. "Remove" rows in the admin editor stay quiet: they edit a draft that can be discarded.
- **Red that stays:** main button, header rule, current tab, step, stage and menu item, error text, and the focus ring in nine files. The ring marks "you are here", which is what red may mean.

**Yellow marks the requester's words, and nothing else.** The warning tint `#FFF1CC` is almost the evidence yellow `#FFE9A8` (1.07:1 **[run]**). Two one-line changes separate them:

| File | Change | Seen where |
|---|---|---|
| `components/doors/doorWords.ts` | `notStarted` becomes `neutral`. Not having started is not a warning. `domainProgress.ts` already shows its own "Not started" as neutral | Domain page, coordinator workspace, the requester's document list |
| `theme/colors.ts` | `statusTint.warning.background` becomes `#FFFFFF`. The amber edge `#B47B00` and brown text `#5C4000` stay | Every warning badge, the step bar, the "more information" banner and "Waiting for you" |

After this a real warning is an amber outline, and yellow fill means "the requester wrote this". Contrast goes up: text 8.55 to 9.60, edge 3.24 to 3.64 **[run]**. An orange tint was tried and dropped: it is too close to the red danger tint. Notices drawn by `AppMessageBar` use Fluent's own colours, not this tint, and do not change.

These two are **not** opt-in. A colour that means one thing on one page and another on the next has no meaning.

**Font (D-92).** `-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif`. Sofia Pro and Century Gothic both go. If Sofia Pro stayed first, people who have it installed would see a different app from everyone else. The list is in one place, so adding it back after the licence is one line.

**Shared parts that change look elsewhere.** `AppDomainBrief`, `AppPastComparisons`, `AppAiSuggestionCard` and `AppAiAddedReason` are on the domain page and also in the coordinator workspace; the card is also on the request form. They get the new AI look everywhere, and in the coordinator workspace the brief also moves below the questions. Two versions of one part would be worse. The other four AI parts (`AppFollowUps`, `AppCommitteeSummary`, `AppRoutingSuggestions`, `IdeaStart`) wait for their own screen.

### ADR-E2: Dotted means "AI, unchecked", so nothing is dashed

- **Options considered:** (A) remove every dashed edge. (B) Keep dashed for unavailable buttons and use dotted for AI.
- **Chosen:** A.
- **Why:** At one or two pixels, dashed and dotted look alike. One of them has to go.
- **Reverse if:** testers take an unavailable button for a working one.

| Where dashed is used today (complete list **[run]**) | Becomes |
|---|---|
| `AppButton.tsx` unavailable | Solid `border.quiet` edge, `surface.page` fill, `text.muted` text (5.3:1), not-allowed cursor, no hover change. The reason stays beside it in words |
| `YourRequests.tsx`, `DomainQueue.tsx`, `Queue.tsx` empty boxes | Solid `border.quiet` |
| `AppConditionBuilder.tsx` unsupported rule | Solid `text.muted` |

`components/common/styles.ts` allows `'solid' | 'dotted'` after this, so the compiler rejects a new dashed edge. The AI edge is 2 px wide: a 1 px dotted line is hard to tell from a solid one.

### ADR-E3: A quote finds its answer by stored id first, then by its words

- **Options considered**

| | (a) Store the question id with the quote | (b) Find the words on the screen only |
|---|---|---|
| Older drafts | No id | Works |
| Same words in two answers ("Yes") | Points at the answer the server matched | Cannot tell which |
| Words changed since | Cannot know on its own | Knows |
| Server change | One optional field | None |
| Text shown differs from text checked | Id still right | Can wrongly say "words are gone" |

- **Chosen:** both, in that order. The id says **where to look first**. The words in the answers on screen decide **what is marked**.
- **Why:** each covers the other's gap. The last row is real: the server checks quotes against `formatAnswerText` (`shared/src/engine/doors/format.ts`), but the page shows `formatAnswer` (the field registry). They differ for "Yes, describe" answers, money and tables **[code]**. The IT request does not use those types today, but the definitions allow them.
- **Reverse if:** after three months no stored draft lacks an id. Then drop the search across other answers.

**`locateQuote(text, quote)`** in `shared/src/engine/text/`. Pure. Returns `{ start, end }` in the original text, `'whole'`, or `null`.

- It uses the shared `normalize` (same letters, straight quotes, single spaces, lower case). A backend test already proves that function equals the server's, so spaces, line breaks and curly quotes match exactly as they did when the quote was checked.
- It finds a quote exactly when the server's `quoteIsIn` would. `'whole'` means the words are there but cannot be mapped to exact characters. The whole answer is then marked. It never marks the wrong words.
- **[run]** I tried the rule in a scratch script on 200,000 made-up texts full of odd characters: no disagreement with the server's rule, no wrong range. About one match in ten fell back to `'whole'` on that hostile set.

**`locate(source)`** in `requestText.ts`. `source` is `{ quote, questionId?, label? }`.

1. Look in the answer named by `questionId`. With no id, look in the one answer whose question has that `label`.
2. Else look in the other answers, in reading order. Answers the AI is never given (people, the sponsor, questions marked `aiExcluded`) are skipped.
3. Search the text on screen first. If the words are only in the server's form of that same answer, mark the whole answer.

| Result | On screen |
|---|---|
| `here` | "Show in the request". If other answers hold the same words, one line says so: "The same words are in 2 other answers." |
| `gone` | One sentence, once per card. With an Add button: "These words are no longer in the request, so this point cannot be added." Where nothing can be added (drafted answers, the AI's reason for a domain, the coordinator page): "These words are no longer in the request." Plus "Draft again" where a draft may be made. Nothing is marked. "Add to my sign-off note" is unavailable (ADR-E10) |
| `notShown` | The id names a question this page does not show. "These words are from an answer this page does not show." No link |

**By source**

| Source | Rule |
|---|---|
| This request's answers | As above. A reader who can open this page already receives every one of these answers **[code]** |
| Drafts made before this release | No id. Steps 1 and 2 use the label, then the words. No stored item is changed |
| Drafted answers | Today they keep no source at all, not even a label. They get the id |
| A past request | Never opens in this pane. It keeps today's "Open" link in a new tab, and only for requests the server listed for this reader. A claim about any other request is not shown, and nothing says it was left out |
| An attachment | Door drafts never read files. Draft scores can: they keep "From <file>, <place>" in words, with no link |

**What a reader may see.** The access rule stays on the server, unchanged. On the screen, a claim can open only words found in data the server already sent to this reader. There is no way to ask for more. The new id travels only beside a quote the reader already gets.

### ADR-E4: `EvidenceContext` does one job, and focus stays on the claim

- **Options considered:** (A) one press marks and moves the pane; focus stays on the button; the change is announced. (B) Focus jumps to the words, with a way back. (C) Also mark on hover and on focus.
- **Chosen:** A.
- **Why:** After looking left, the next Tab is still "Add to my sign-off note". B adds a step back for every claim. C needs a second kind of state, and the words are usually out of view until the pane moves, so a hover would often mark something nobody can see.
- **Reverse if:** a screen-reader tester cannot get from the announcement to the answer without help. Then add "Go to the words" (B) beside it.

```ts
interface EvidenceSource { claimId: string; quote: string; questionId?: string; label?: string }
interface EvidenceView {
  active: EvidenceSource | null;
  show(source: EvidenceSource): void;
  clear(): void;
}
```

- Held in memory only. The place is worked out again on every render, so a mark can never sit on text that has changed.
- Outside a provider, `AppEvidenceLink` draws nothing. The workspace and the request form keep working as they do now.

**Two panes.** The button is "Show in the request", then "Shown in the request". Both labels sit in one grid cell and the unused one is hidden (`visibility: hidden`, `aria-hidden`), so the button always has the width of the longer one and its neighbours never move. No pixel width is written. Its accessible name starts with those words and ends with the question. The reader opens the group if it was folded, moves its own scroll box (never the window), and only if the answer is not already in clear view. One polite status line says: Marked in the request, under "<question>", then up to 300 characters around the words. A sighted person gets that context by looking; this gives the same to someone listening. Escape, dismissing the claim, or showing another claim clears the mark.

**One column.** The same button is a disclosure (`aria-expanded`). The question and the answer, marked, open directly under it. The page does not move.

**Motion.** Three moments: the pane moves, the mark fades in, a dotted edge turns solid. Each takes 180 ms. With reduced motion there is none: the pane jumps and the colours change at once. The browser's own smooth scrolling has no set duration, so the pane uses a small timed function.

**The mark** is a native `<mark>`: yellow with a 2 px underline. Yellow is only 1.2:1 against white, so the underline is required.

### ADR-E5: One tree for both layouts, and the typing never remounts

- **Options considered:** (A) `AppReviewDesk` on top of `AppTwoPane`. (B) A new layout. (C) Two layouts chosen by screen size.
- **Chosen:** A.
- **Why:** `AppTwoPane` draws the same React tree in both modes; only CSS and tab stops change **[code]**. C would rebuild the form when the window is resized, which is the bug the current fixes remove.
- **Reverse if:** reviewers on a 1366 x 768 laptop say the work pane is too short. Then let the sign-off area fold to one line.

**The frame**

| Window | Result |
|---|---|
| At least 1024 wide and **660** tall | Request 2/5, work 3/5. Each scrolls on its own. The sign-off area is fixed under the work pane, at most 40% of the window height, and scrolls inside itself beyond that |
| Anything smaller, or zoomed (1280 px at 400% is 320 px wide) | One column: title, request (folded, as today), work, sign-off. Nothing scrolls inside anything, nothing is fixed |

- **Order in the page:** request, why asked, the questions, the brief and comparisons, other domains, sign-off. The sign-off is last, for keyboard and screen reader too.
- **The request is named once.** In two panes the heading is "The request", and the form's own page names follow straight under it. The fold line "The request (24)" is not drawn. In one column the fold line is drawn and the heading above it is not. If a later part has answers too ("More information"), each part gets its own group, open in two panes. One press opens a closed group.
- **"Your request" is never said to a reviewer.** `DomainReview` already turns that view name into "The request". The same small function now also turns the page name into **"About the request"**. The stored definition and the requester's form keep "Your request".
- **At most two borders.** Panels in the desk lose their border (`AppPanel flat`), the checklist items too (`AppDoorChecklist flat`), and "Work on" becomes borderless (`AppDisclosure quiet`). All three are optional and off by default, so other pages do not change.
- **Nothing lands above the typing.** Today a finished brief appears above the question boxes and pushes them down. It moves below them, on the coordinator page too. Two more things push a box today **[code]**: a drafted answer is drawn between a question and its box, and answers from other domains appear above the first question as soon as those domains save. On this page the draft goes under the box, and the other answers go after the questions. If something above still grows, the pane moves its own scroll by the same amount, so the box in use stays still.
- **Sign-off area:** the note on the left, and beside it what the button records: "You are recording: ITR-2026-0001 signed off for Security, by <name>, today." Or the reasons it is blocked, as today. The note starts at two lines, not three.

- **Why 660 and not 600.** Measured in the mock-up at 1024 x 600: the answer box was cut by 55 px. `AppTwoPane` is also used by the request form (`DescribeIdea`), where 600 is right, so 600 stays the default. `theme/density.ts` gets a second pair, `media.desk` and `mediaQuery.desk` (1024 x 660). `AppTwoPane` gets an optional `tall`: with it, its CSS and its `useMediaQuery` both use the desk pair. `AppReviewDesk` passes `tall`, and everything else on this page that asks "two panes?" (`AppRequestReader`, `AppEvidenceLink`) uses `mediaQuery.desk`, never `twoPane`. If the two were mixed, a window 620 px tall would get the wrong half of each layout.

**Rules that keep typed text**

1. `DoorWork` and `AppSignOffField` are always drawn at the same place in the tree. No `if` on screen size, evidence or loading may wrap them.
2. The two providers sit above the desk and are never conditional.
3. The page shows a full-page error only when it has nothing to show, or access is gone (403, 404). `judgeReads` in `components/reviewer/rereads.tsx` already decides this.
4. `Loaded` gets `key={id + domain}`, so one request's note never appears under another. **Not done by T2; it is part of T18.**
5. The request reader and the AI extras each sit in an `AppSectionBoundary`. If a mark fails, the note survives.

6. A quieter look never means another tree. "Work on" keeps its `details` element and only hides its line (ADR-E9), because the number of requirements can change while someone types.

**Done (T2).** A failed re-read used to replace the page and lose the typed note. The shared `rereads.tsx` (`judgeReads`, `ReReadNotice`) now keeps the page with "We could not refresh this page. What you see may be out of date. Your typing is kept." It is also on the workspace, governance and request pages. T18 builds on it and does not write its own.

**The current lost-work fixes, one by one**

| Fix | How it is kept | Test |
|---|---|---|
| `useAutosave`, `useAutosaveSession` | This page does not use them. Not touched | `useAutosaveLoss.test.tsx` passes unchanged |
| `WorkspaceLoaded` (a late tab) | Not touched. The desk has no tabs. The late arrival here is the domain work: it fills its own section and the sign-off does not move | New: type a note before the domain work loads; the same box, text and cursor are there after |
| `AppDoorQuestions` (serial saves, per-question versions, conflicts) | Its state and saving are not touched. It gains one value to pass to the card | `doorQuestionsLostWork.test.tsx`, `doorWorkVersion.test.tsx` pass unchanged |
| `AppDialog`, `AppReasonDialog`, `AppConflictDialog` | Not touched. The desk adds no dialog | `AppDialog.test.tsx` unchanged. New: text in the flag dialog survives a session that ends |
| `HostedAuthGate` (session ends) | The desk is ordinary content inside it | New: note, answer and shown claim are all there after the same person signs in again |
| Re-read failure (F5), now shared in `rereads.tsx` | Used as it is. The notice sits above the desk | `RereadKept.test.tsx` passes unchanged |

The main test holds the **same DOM element** for the note box and an answer box, then does each of these and checks the element, its text and the cursor: resize across the breakpoint, show and clear a claim, a draft finishes, a save re-reads the page, a re-read fails, the session ends and returns.

### ADR-E6: Stopping a draft comes later

- **Options considered:** (A) in this release. (B) A small release of its own, straight after this page is approved.
- **Chosen:** B. This differs from check 5 of the approach, so it is a question for the Director below.
- **Why:** Stop looks like a button but it is a change to `runJob.ts`, which runs **every** AI task, and to a job status used in about a dozen files **[run]**. Today the worker stores new suggestions and retires the old draft **before** its last status check, so simply adding `cancelled` would let a late result replace the earlier draft. Meanwhile little is lost by waiting: a draft never blocks typing or signing off, never overwrites an answer, and ends by itself in just over two minutes at the latest.
- **Reverse if:** reviewers are seen waiting for a draft they no longer want, or drafts get slower.

Recorded now so it is not designed twice:

- **Route:** `POST /api/submissions/{id}/ai-jobs/{jobId}/cancel`. Allowed when the job is `queued` or `running`. Otherwise 409, "This draft had already finished."
- **Who:** the person who asked, or anyone who may ask for the same draft (the `aiDoorDraft` rule, checked in the use-case). Never the automatic check after Send.
- **A late result:** before it stores anything, the worker moves the job from `running` to an internal `saving` state. If that fails, the job was stopped: it stores nothing and leaves the old draft alone. Clients see `saving` as `running`.
- **On screen:** "You stopped this draft. Nothing was changed." The AI call itself still finishes and is still paid for.

**The first follow-up release holds two things: Stop, and Undo for "Dismiss".** Undo is out of this release because a dismissal is saved, and the server answers 409 to any second decision on the same point **[code]**. An Undo that only brought the card back on screen would be untrue: it would vanish again on the next read. What it needs: one more decision value, `reopen`, allowed only on a dismissed point of the current draft, by the people who may dismiss it, and written to the history. Until then the way back is "Draft answers with AI".

### ADR-E7: Say how many points were left out, with a number that is true

- **Options considered:** (A) show the count already sent (`dropped` on the job). (B) Add a separate count, sent with the draft's context.
- **Chosen:** B.
- **Why:** `dropped` is already sent, but it counts **all** 21 reasons, for example "already answered". Showing it under "words not found" would be false. B counts one reason only.
- **Reverse if:** people ask why points were left out for other reasons. Then send the counts by reason; the server's log already has them.

How: the worker saves `leftOut` on the job (the count for reason `quote`). `draftContextsFor` already loads that job, so it adds `leftOut` to `draftContext` with no extra read. It then also shows after a reload and to a second reviewer, and always belongs to the draft on screen. Words: "2 AI points were left out because the words they quoted could not be found." Not "in the request", because the count includes a quote from a past request. It gives nothing away about past requests a reader may not open.

**Not built, because nothing real is behind them**

- "Reading the request", then "Checking the quotes". The server sends only `queued` and `running`. Made-up steps would be untrue. Today's one line stays.
- "One quote supports this." Every draft point has exactly one quote, so the line would be the same on each card.

**Out of date.** `gone` is worked out on screen from the answers as they are now. Nothing is stored, so it is right for old drafts too. The claim stays readable until the person dismisses it or drafts again.

### ADR-E8: Playwright and axe, with the Chrome already installed

- **Options considered**

| | Playwright and axe | Own script driving Chrome |
|---|---|---|
| New packages | 4, development only, about 19 MB on disk **[run]** | None |
| Code we own | A config and the tests | Also waiting, keyboard, media settings, isolation, reports |
| Found real bugs here | Not used yet | Yes: the QA run found F1 and F6, which jsdom missed |

- **Chosen:** Playwright (`@playwright/test`) with `@axe-core/playwright`. `axe-core` is already installed.
- **Why:** The QA run proved the value of a real browser. A hand-written driver becomes a second product. The approved plan already names Playwright.
- **Cost:** `@playwright/test`, `playwright`, `playwright-core`, `@axe-core/playwright` in the lock file, and a slower CI. They never reach a build that ships. The packages list no install step on the npm registry **[run]**, and `channel: 'chrome'` uses the installed browser, so nothing is downloaded.
- **Reverse if:** the browser job fails for reasons that are not our bugs more than once a month.

**How it runs.** The real API server with an in-memory table, sample data and a scripted AI. No Docker, no key, no outside call. `smoke.test.ts` already builds exactly this **[code]**. So the browser tests also cover the real access rules. The server file lives in `backend/test/browser/`, because lint forbids the frontend from importing the backend. Vite runs in `mock` mode on its own port, so `npm run local` can stay open.

| Check | Rule |
|---|---|
| Screenshots | 390 x 844, 768 x 1024, 1440 x 900. For people to look at, kept as a CI file. **Not compared pixel by pixel**: system fonts differ between Mac and Linux |
| Baseline | The seven screens in section 7 of the approach, at three widths. Contrast failures and sideways scroll are counted into a file. A later run fails if a count goes up |
| Domain review page | No axe failure at all, contrast included. No sideways scroll |
| Also | 1366 x 768, 320 px wide (400% zoom), reduced motion, forced colours |
| CI | A separate job on every pull request. `npm run verify` stays free of a browser. No retries: a test that fails sometimes is a failing test |

Whether GitHub's Ubuntu runner has Chrome is **[unverified]** here. If not, one CI step installs it.

Not covered by the browser tests: a session that ends. That exists only in the hosted build, and jsdom tests cover it (ADR-E5). A person must still do one pass with the keyboard alone and one with a screen reader.

### ADR-E9: The first question is on screen when the page opens

- **Options considered:** (A) a short strip that says why, then the questions, with the full reason one press away. (B) The questions first and the reason after them. (C) A smaller sign-off area only.
- **Chosen:** A.
- **Why:** B hides why the reviewer is here, and the flag belongs with that. C wins about 40 px; more than 160 are needed.
- **Reverse if:** misrouted requests are signed off instead of flagged more often than before. Then show the whole reason again.

**What the work pane says, top to bottom**

| # | Line | Notes |
|---|---|---|
| 1 | "Why Security was asked" and the badge ("Needed") on one line | The badge uses the panel's `aside`. In a `flat` panel it sits straight after the title, not at the far right |
| 2 | The reason | Up to 160 characters: the whole sentence, no fold. Longer: a closed fold, "Read the reason", or "Read the reasons (3)" when T21 sends the list. The text is never cut, split or rewritten |
| 3 | "Nobody has taken this review yet." then "Assign to me" and "Not for Security? Flag as misrouted…" as quiet buttons, one row | The sentence "If Security should not review this request..." goes. The button says it, and its dialog explains it. "You can still sign off." moves into the dialog |
| 4 | "What Security needs" and "Not started" on one line | One heading for one set of questions |
| 5 | "Draft answers with AI" as a quiet button, and the AI's status as plain text beside it | Not there with AI off. No green bar. Words below |
| 6 | The question, then its box | A drafted answer goes under the box |
| 7 | "Do not enter patient details." | **Stays**, straight under a box where people type. It is a privacy warning, not a repeat. `PhiCaption` already draws it for staff **[code]**. No look or option may hide it. It is part of the box's description for screen readers |
| 8 | "Saved when you leave the box. Only staff can read these answers." | Then the purpose line, the other domains' answers, the brief, the comparisons |

**The AI's status, beside the button**

| State | Words |
|---|---|
| Working | "Drafting from the request. This can take a minute." |
| No answer, but a brief | "No answer could be drafted. The brief is below." On the coordinator page too: it is the same sentence and the brief is below there as well |
| Answers ready, or all checked | As today |
| Failed | "Suggestions could not be produced.", the cause, "Nothing you typed has changed.", then a quiet "Try again". White fill, amber edge, dark text (the warning tint of ADR-E1), in the same row. It wraps on a narrow pane. Said at once (`role="alert"`) |

**Why sign-off is blocked.** Today the server says "Security sign-off needs: Security questions answered". The name comes from the requirement's label, in `gatingReasons` (`shared/src/engine/doors/doors.ts`). On this page that heading is gone, so the page says **"Answer the question above."**, or "Answer the required questions above." when the set has more than one question. The lead "Sign-off is blocked:" stays.

- **Where the words come from:** the client, on this page only. The server's sentence does not change, because other pages still show the name, and so does a refused sign-off.
- **How the page knows:** not by reading the sentence. The server adds one optional field, `actions.signOff.unmetRequirementIds?: string[]`, sent only when unmet requirements are the whole reason (**T21**).
- **When it applies:** the domain has one requirement, it is the only id sent, its kind is `questions`, and its answers are final when saved (`answersFinalOnSave`). In every other case, and with an older server, the server's sentence is shown as it is.

**Dropped when a domain has one requirement:** its own name, the kind word, the "Work on" line, and the bank's section title and intro ("Security, Compliance & Governance", "Can we safely deploy it?"). Every IT request domain has exactly one **[code]**. With more than one, names stay, because then they tell things apart. A second section title on the page ("More questions (optional)") also stays. A dropped title stays in the page for screen readers.

**When AI added the domain**, no person confirmed it, so this reviewer is the only check. The first quote stays in view, with its question on the line above it, and takes at most two lines: up to 150 characters, cut after a whole word and ended with "…". Further quotes, the AI's reading (in the dotted AI box, "Written by AI, not checked") and the rule go in the fold, "Read the AI's reason". If the first quote was cut, the fold starts with all of it; if not, it is not repeated. "Show in the request" always marks the whole quote. This changes one line of `ARCH-ai-routing-adds.md` §8, which asked for all of it without a press. The parts arrive as separate fields, so nothing is guessed.

**One line per reason** needs the server, because the reason arrives as one sentence. The rule trace is already stored, so nothing new is saved. Cost: one optional field, `routedReasons?: string[]`, in `reasons.ts`, `view.ts` and `api/review.ts`, and one test (**T21**). It is sent only when the lines, joined, equal the stored sentence exactly. A decision by hand, or a label changed since, sends no list and the page shows the sentence. The words are ones this reader already gets. The page works without this field, so it can be dropped.

**The height, measured in the mock-up** (the app itself is measured in T19)

| Window | Result |
|---|---|
| 1366 x 768 | The box ends at 470 px, the visible pane at 619 px. 149 px left over |
| 1024 x 600 | The box is cut by 55 px. So two panes start at 660 px (ADR-E5) |
| AI-added domain, quote of 300 characters shown whole | The quote alone took 144 px. So it is held to two lines, about 40 px |

If T19 measures too little room, the first thing to change is the box: three lines, through the existing `TextAreaRowsContext`. Do not shrink the sign-off area.

**A limit to know.** A laptop screen of 1366 x 768 shows less than 768 px of page once the browser's own bars are there. Below 660 px of height the page is one column, so many such laptops will show one column, and the request then stands first. The check is for the window sizes given.

**What this does to the coordinator page.** It shares `DoorWork`, the checklist, the questions, the AI status and the brief. All of the above is behind one option, `DoorWork look="desk"`, off by default. Three things change there anyway:

1. "Not started" turns grey and warnings lose their yellow fill (ADR-E1).
2. The brief sits below the questions, so the status says "The brief is below." (decided in the first version).
3. The AI look (ADR-E1).

### ADR-E10: Say who can read a point before it leaves the team

- **Options considered:** (A) say it beside the button, before and after the press. (B) A dialog that asks to confirm.
- **Chosen:** A. B adds an action to each point, and a dialog people always accept protects nothing.
- **Reverse if:** a comment reaches a requester that the reviewer did not mean to share.

| Moment | Words |
|---|---|
| Above the brief, always | "Drafted by AI from this request. Nobody has checked it. Only your team sees it, unless you add a point to your sign-off note." Each Add button points to this line (`aria-describedby`) |
| Just after Add, beside the button | "Added. The person who made the request can read your comment once you sign off." |
| Record line, comment empty | "You are recording: ITR-2026-0001 signed off for Security, by <name>, today." |
| Record line, comment not empty | The same, then "Your comment goes with it, and the person who made the request can read it." |
| The quoted words are gone | "Add to my sign-off note" is unavailable. Beside it: "These words are no longer in the request, so this point cannot be added." The button points to that sentence |

- The first line is shown on the coordinator page as today, because no point can be added there.
- A point added before its words went stays in the note. It is the reviewer's text by then.
- `notShown` (ADR-E3) does not block adding: those words are still in the request.
- "Use" on a drafted **answer** is not blocked. Answers are staff-only and the reviewer can change them. The card still says the words are gone.

**A leak that exists today [code].** Adding a comparison writes "Compared with INN-2026-0003 · Badge printers: ..." into the comment. The requester then reads the reference and title of someone else's request. See Director item 2. Until answered, T12 writes "Compared with a past request: ..." instead. The AI's sentence can still hold details of that request, so the message after adding a comparison is: "Added. Check it before you sign: it is about another request, and the person who made this one can read your comment."

### ADR-E11: Sign-off still unlocks when the reviewer leaves the box

- **Options considered:** (A) keep saving on leaving the box. (B) Also save after a pause in typing. (C) Let the first press on "Sign off" save and then sign.
- **Chosen:** A.
- **Why not B:** each save re-reads the review and the request and moves the version that sign-off is checked against. More saves mean more conflicts between two reviewers, and half-written answers would unlock sign-off. It is a change to how answers are saved.
- **Why not C:** the press would sign after a save the reviewer has not seen finish. If that save meets a conflict, the page would have to choose for them. Signing must follow what is on screen.
- **What it costs:** nothing against today. The count stays 3, or 2 if already answered. Going to the note, pressing Tab, or a first press on the blocked button all leave the box.
- **What helps instead:** the line under the box says when it is saved, and the sign-off area says politely "You can sign off now." when the block ends. Its place is kept free, so the button does not move under the pointer.
- **Reverse if:** testers press the blocked button and think it is broken.

## Data model (DynamoDB)

No new table, key, index or `Scan`. Only optional attributes. Older items stay valid and are not rewritten. Older code ignores the new attributes.

| Item | pk / sk | Added | Authorization |
|---|---|---|---|
| AI job | `SUB#<id>` / `AIJOB#<ulid>` | `leftOut?` (number). `inputLines[].questionId?`, removed with the text when the job ends | Written by the worker. Read as today |
| AI suggestion (door draft) | `SUB#<id>` / `AISUG#<job>#<n>` | In the payload: `quoteQuestionId?` on drafted answers and brief points; `quoteHereQuestionId?` on comparisons. Nothing for the past request's side | Written by the worker. Staff read, narrowed to the domain, as today |

The id is set by our code from the line that matched. The model never sees it and never supplies it. The prompt text does not change.

## API surface

No new route. No changed role.

| Route (method) | Handler file | Added to the response | Authorized roles |
|---|---|---|---|
| `/api/submissions/{id}/ai-suggestions` (GET) | `functions/ai/listSuggestions.ts` | `quoteQuestionId?`, `quoteHereQuestionId?` | Unchanged: staff. Brief points and comparisons only for the analyst, an admin or that domain's reviewer. A requester never gets a door draft |
| `/api/submissions/{id}/domains/{domain}` (GET) | `usecases/review/view.ts` builds it | `routedReasons?`, `actions.signOff.unmetRequirementIds?` (T21) | Unchanged. Same words as `routedReason`, one per line. The ids are ones already in `requirements` |
| `/api/submissions/{id}/doors` (GET) | `functions/doors/get.ts` | `requirements[].draftContext.leftOut?` | Unchanged. `draftContext` is staff only |

Writes on this page are as today, each checked in its use-case: sign off, withdraw, assign, flag, save answers, decide a suggestion.

## Task breakdown

**Before T1:** the current bug fixes, T2 among them, are tested and committed (D-92).

"Opt-in" means: off by default, and existing tests of that part pass unchanged.

Every task writes its test first, sees it fail, then builds. "Tests" names existing tests that change, and why. Any other existing test that breaks is a defect, not a test to edit. Paths are under `frontend/src/` unless they start with another folder.

| id | goal | owns files | acceptance criterion |
|----|------|-----------|----------------------|
| **T1** | Browser tool and baseline. No visible change | `package.json`, `package-lock.json`, `frontend/package.json`, `frontend/tsconfig.json`, `.gitignore`, `.github/workflows/ci.yml`, `frontend/e2e/{playwright.config,vite.e2e.config,baseline.spec}.ts`, `frontend/e2e/support/**`, `frontend/e2e/baseline.json`, `backend/test/browser/server.ts` | `npm run test:browser` starts its own servers with no Docker and no key, opens seven screens at three widths, saves screenshots in an ignored folder and writes the baseline. Adding a red-on-red text makes it fail. `npm run verify` starts no browser |
| **T2** | **Done.** The page keeps typed text when a re-read fails | `components/reviewer/rereads.tsx`, `pages/DomainReview/RereadKept.test.tsx`, `test/rereads.ts` | Built with the bug fixes, and used on four pages. The empty note when moving straight to another request was not part of it: see T18 |
| **T3** | Colour names, link colours, font list, one meaning for yellow | `theme/semantic.ts`, `theme/semantic.test.ts`, `theme/utahHealthTheme.ts`, `theme/colors.ts`, `components/doors/doorWords.ts` | Every text pair is at least 4.5:1, every edge that carries meaning at least 3:1. The font list holds neither Sofia Pro nor Century Gothic. No status tint has a yellow fill, and "Not started" is neutral: both are tests |
| **T4** | Teal links and quiet buttons; no dashed edge | `components/common/{AppButton,AppLink,AppInlineButton}.tsx`, `components/common/styles.ts`, `components/common/quietActions.test.tsx` (new), `components/doors/{AppExternalFormTracker,AppContacts}.tsx`, `components/reviewer/AppWorkspaceSteps.tsx`, `components/attachments/AppFileRow.tsx`, `components/admin/AppConditionBuilder.tsx`, `pages/Home/YourRequests.tsx`, `pages/DomainQueue/DomainQueue.tsx`, `pages/Queue/Queue.tsx` | No link or quiet button is red at rest, on hover or pressed, icon included. "Disqualify…" is outlined. `dashed` appears nowhere and does not compile. The baseline is no worse on seven screens. **Tests:** `AppButton.test.tsx` lines 49 to 51 require a dashed edge; they now require a solid quiet one |
| **T5** | The one look for unchecked AI text | `components/ai/AppAiDraft.tsx`, `components/ai/AppAiDraft.test.tsx` | Draft: 2 px dotted edge and the words "AI draft, not checked". Kept: solid edge and the words the caller gives. The quote always comes before the reading. No sparkle icon |
| **T6** | Find words in a text | `shared/src/engine/text/{locateQuote.ts,locateQuote.test.ts,index.ts}` | Finds a quote exactly when `quoteIsIn` does (property test). The range, normalised, contains the quote. Covers curly quotes, line breaks, double spaces, accents, joined letters, emoji and the `'whole'` case |
| **T7** | Keep the question id with the quote | `backend/src/ai/sourceText.ts`, `backend/src/ai/tasks/doorDraft.ts`, `backend/src/usecases/ai/{requestDoorDraft,shared}.ts`, `shared/src/ports/{ai,doorBrief}.ts`, `shared/src/api/ai.ts`, `backend/test/ai/doorDraft.sourceId.test.ts` (new) | Each kept quote of version 2 drafts carries the id of the answer it was found in. The prompt is unchanged, character for character. A job queued without ids still runs. Per role: a requester, another domain's reviewer and an outsider get neither quote nor id. **Tests:** `doorDraft.v2.test.ts` and `doorDraft.brief.api.test.ts`, only where they compare a whole item |
| **T8** | The true count of points left out | `backend/src/usecases/ai/{runJob,draftContextView}.ts`, `shared/src/ports/ai.ts`, `shared/src/api/doors.ts`, `backend/test/ai/leftOut.test.ts` (new) | Two unfound quotes and one "already answered" give `leftOut: 2`. Absent for older jobs and when it is 0. Never sent to a requester. No extra table read |
| **T9** | Evidence core | `components/evidence/{EvidenceContext,RequestTextContext,AppMarkedText,AppEvidenceLink}.tsx`, `components/evidence/{requestText,paneScroll,index}.ts`, and their tests | Every row of the ADR-E3 result table. Same words in three answers opens the stored one and says "2 other answers". Focus stays on the button. Escape clears. In one column the words open under the button. Outside a provider nothing is drawn. Both labels are in one grid cell, one hidden from everyone. No quote reaches the URL, console or storage |
| **T10** | The request, read-only, with marks | `components/evidence/{AppRequestReader.tsx,AppRequestReader.test.tsx,index.ts}`, `components/reviewer/AppAnswerList.tsx` | Groups open in two panes and folded in one column. With one group, "The request" is on screen once in both layouts. Page names pass through a `titleFor` option. Show opens a closed group, moves only the pane, and only when needed. One polite line names the question. No text box in the region. Without the new option `AppAnswerList` is as before |
| **T11** | The frame, and quieter shells | `components/layout/{AppReviewDesk.tsx,AppReviewDesk.test.tsx,AppTwoPane.tsx,index.ts}`, `theme/density.ts`, `components/reviewer/AppPanel.tsx`, `components/common/AppDisclosure.tsx`, `components/doors/AppDoorChecklist.tsx` | Text boxes in the work pane and the sign-off area are the same DOM elements, with text and cursor, after crossing the breakpoint both ways. The same when a domain goes from one requirement to two. When content above the box in use grows, the pane scrolls by that amount. The desk is one column at 1024 x 659 and two panes at 1024 x 660, in CSS and in tab stops alike. The request form still changes at 600: `density.twoPane.test.ts` and `AppTwoPane.test.tsx` pass unchanged. Opt-in: `tall`, `flat`, `quiet`, `bare` (a fold held open with its line hidden) and the checklist's one-requirement look |
| **T12** | The brief and past comparisons use the new parts; who can read a point | `components/ai/brief/{AppDomainBrief,AppPastComparisons}.tsx`, `components/doors/DoorWork.tsx`, `components/submission/AppAiTaskStatus.tsx` (one sentence), `services/doorService.ts`, `test/fakeDoorsApi.ts` | Quote first, then "AI's reading". One press shows the words. `gone` offers "Draft again" and Add is unavailable with the reason tied to it. All words of ADR-E10. A comparison added to the note does not name the other request. Adding turns the edge solid. The brief is below the questions, and the status says "No answer could be drafted. The brief is below." The left-out line shows when there is a count. A past request's words have no "Show in the request". `look="desk"` is passed down; without it only the three changes in ADR-E9 show. **Tests:** `brief.test.tsx` and `doorWorkBrief.test.tsx` (label, order, "above", the added words, the comparison text), `BriefSignOffNote.test.tsx` (the added words) |
| **T13** | The drafted answer card and the questions on the desk | `components/submission/AppAiSuggestionCard.tsx`, `components/doors/AppDoorQuestions.tsx` | On the domain page the card says "From this request" with its question, not "From your idea", sits under the box and has "Show in the request". The AI button and its status are one row. The line under the box says "Saved when you leave the box." On the request form and the coordinator page the layout and words are as today. No change to saving: `doorQuestionsLostWork.test.tsx` passes unchanged |
| **T14** | The reason an AI added a domain | `components/routing/AppAiAddedNote.tsx` | Each quote has "Show in the request". The AI's sentence has the dotted edge and "Written by AI, not checked". An opt-in lets the page draw the first quote and the rest apart: 150 characters or fewer are shown whole and not repeated; a longer one is cut after a whole word, and the fold starts with all of it. **Tests:** `AppAiAddedNote.test.tsx`, `AppRoutingPanel.test.tsx` and the AI-added case in `DomainReview.test.tsx` look for "(written by AI)", which the new label replaces |
| **T15** | Draft scores (older request types) | `components/ai/scoring/AppDraftAnalysis.tsx` | A rating from an answer has "Show in the request". A rating from a file names the file and place and has no link. Confirming works as before |
| **T16** | The sign-off area | `components/signoff/AppSignOffField.tsx`, `components/signoff/AppSignOffField.test.tsx` | The line beside the button names the request, the domain, the person and today, or gives the reasons it is blocked, in the page's words when the page passes them (`blockedWords`, optional), else in the server's. With a comment it adds who can read it, at the first letter typed. "You can sign off now." is said once when the block ends, and the button does not move. Existing cases pass |
| **T17a** | Gallery: colours, buttons, AI look | `pages/Gallery/{Gallery,EvidenceStates}.tsx`, `pages/Gallery/Gallery.test.tsx` | Every button variant (unavailable too), links, and the AI draft in both states are shown and pass axe |
| **T17b** | Gallery: evidence states. Design guide | The T17a files, `docs/design/DESIGN-SYSTEM.md` | The mark and all three evidence results are shown and pass axe. The guide names the colours and both rules (dotted, yellow), and no longer calls "Disqualify" a quiet button |
| **T18** | Put the page together, on top of T2 | `pages/DomainReview/{DomainReview,DomainReview.test,lostWork.test}.tsx` (`lostWork.test.tsx` is new) | Uses `judgeReads` and `ReReadNotice` as they are; `RereadKept.test.tsx` passes unchanged. `Loaded` has a key, so moving straight between two loaded requests shows an empty note. The other events in ADR-E5 keep the note box, the answer box, their text and the cursor. Text in the flag dialog survives a session that ends. **The work pane has exactly the lines of ADR-E9, in that order,** and "Your request", "Work on", the section title and its intro are not visible. A reason over 160 characters is folded and complete inside; a shorter one is in the open. Assign and Flag are one press each without opening anything. The block reads "Answer the question above." under the four conditions of ADR-E9, and the server's sentence in each other case. With AI off the page is complete. **Tests in `DomainReview.test.tsx`:** the two order tests; the "Work on" case (its line is hidden, still open); the keyboard order in the "Why" panel; the AI-added case (first quote in the open, the rest in the fold); the case that looks for "tell the intake coordinator" (now only in the dialog) |
| **T19** | Browser acceptance | `frontend/e2e/domainReview.spec.ts`, `frontend/e2e/baseline.json` | The list below passes at 390, 768 and 1440 px, and where named at 1366 x 768 |
| **T20** | The shared parts can speak once. All opt-in | `components/flags/AppFlagMisrouted.tsx`, `components/submission/AppAiTaskStatus.tsx`, `components/renderer/{AppFormRenderer,ContextAnswers}.tsx`, `components/renderer/types.ts`, `components/layouts/SectionedLayout.tsx`, `components/fields/AppFieldFrame.tsx`, `components/flags/AppFlagCompact.test.tsx` and `components/renderer/plainFrame.test.tsx` (new) | Flag: only the quiet button, its dialog also says "You can still sign off.", with sent, open and answered flags on their own full line below. AI status: plain text in the button's row, with the words of ADR-E9; a failure is short, white with an amber edge, in the same row, with its cause and a quiet "Try again". "Do not enter patient details." is still under every text box and in its description, with every option on. Form: first section title hidden but still its accessible name, no intros, earlier answers after the questions under the title "Earlier answers (read only)", a draft under its box. With every option off, nothing changes on the request form, the coordinator page or the requester's page |
| **T21** | Two optional fields: what blocks sign-off, and one line per reason. The second may be dropped | `shared/src/engine/doors/{doors,index}.ts`, `shared/src/engine/routing/reasons.ts`, `shared/src/api/review.ts`, `backend/src/usecases/review/view.ts`, `backend/test/review/reviewFields.test.ts` (new) | `unmetRequirementIds` lists exactly the requirements that `gatingReasons` names, from one shared function. It is absent when sign-off is allowed or refused for any other reason. The sentence itself is unchanged, and `doorGating.suite.ts` passes unchanged. A domain with three held rules sends three lines that, joined, equal `routedReason`. By hand, added by AI, undecided, other request types or a changed label: no field. The stored item is not changed |

**T19 checks**

1. Every claim type about this request: one press shows the exact words, marked and in view.
2. The answer is changed after the draft: "no longer in the request", and nothing is marked.
3. Queue to signed off takes 3 actions, or 2 if already answered. Opening the reason is never one of them.
4. With AI off, the same path works.
5. No axe failure, contrast included. No sideways scroll at 390 px or at 320 px.
6. The sign-off button is in view at 1440 x 900 and 1366 x 768 without scrolling.
7. While someone types in the second question and a draft arrives for the first, the box in use moves by at most one line (20 px). In two panes only.
8. No AI claim has more than two borders around it, its own included.
9. With reduced motion, nothing animates.
10. The words of a past request the reader may not open are not in any response or on the page.
11. **On opening, with no scroll and no press, at 1366 x 768 and 1440 x 900: the label of the first required question that has no answer, and its whole box, are inside the visible part of the work pane.** For a choice question: its label and first option. Run for all nine IT domains, for a reason of three rules, with a finished draft that has only a brief, with a drafted answer waiting, and for Security added by AI with a quote of 300 characters. The test compares the rectangles of the box and the pane. It does not look at a screenshot. Also at 1024 x 660, for Security, with a reason of three rules.
12. On the same opening, "Why <Domain> was asked", the badge, "Assign to me" and the flag button are in view too. The whole reason is one press away, by mouse and by keyboard.
13. Pressing "Show in the request" moves "Add to my sign-off note" and "Dismiss" by 0 px.
14. With a claim shown, the only yellow fill in the window is the requester's words. The test reads the background colour of every visible element, with a "Not started" and an "Out of date" badge on the page.
15. After adding a point, "can read your comment" is in view beside the button and in the record line. When the words are gone, Add cannot be used and its description says why.
16. At 1024 x 659 the page is one column with no inner scroll. At 1024 x 660 it is two panes. The request form is two panes at 1024 x 600, as today.
17. With a quote of 300 characters, the AI-added reason shows at most two lines of it, and one press shows the rest.
18. "Do not enter patient details." is on screen under the first box, whole, on the opening of check 11.
19. While sign-off is blocked, the words name nothing that is not on the page.
20. When a draft fails, the message is in the button's row and the box moves by at most two lines (40 px).
21. The coordinator page: same lines and buttons as the baseline, except the three changes in ADR-E9.

**Order**

```
done:  T2
after the bug fixes are committed:
  T1 -> T3 -> T4 -> T5 -> T17a -> the Director looks at the Gallery once
  T6            any time
  T7 -> T8      any time
  T21           any time, before T18
  then:
    T9 (needs T6) -> T10, T14, T15
    T11
    T16
    T20
    T12 (needs T8, T9, T11, T20) -> T13
  all of these -> T18 and T17b -> T19 -> QA -> STOP for the Director
```

- **Safe in parallel** (no shared file): T6, T7, T21 and the T1 to T5 line. Then T9, T11, T16 and T20. Then T10, T12, T14 and T15. Then T17b beside T18.
- **Never together:** T7 and T8 (both edit `ports/ai.ts`). T9 and T10 (same index file). T20 and T12 (both edit `AppAiTaskStatus.tsx`). T12 and T13 (T13 needs what T12 passes down).
- Work happens on a branch. The Director's look at the Gallery comes **before** that branch is merged: T4 is the one change every user sees at once.
- Each task is its own commit. Reverting T18 brings the old page back; the parts under it can stay.

## Risks & open questions

**Needs the Director (two items)**

1. **May "Stop" come as its own small release after this page?** The approved plan lists it as a check for this first screen (check 5). *Recommended default: yes, later* (ADR-E6). If no, add two tasks: the server change, then the button.

2. **When a reviewer adds a past-request comparison to the comment, may it name that other request?** Today it writes the other request's number and title, and the person who made this request can read them. *Recommended default: no.* It then says "Compared with a past request" (ADR-E10).

O-39 (desktop only, or phones too?) keeps its recorded default and does not block this work.

**Risks**

| Risk | What reduces it |
|---|---|
| Typed text is lost again | ADR-E5 rules, tests on the same DOM element, T2 already in |
| The folded reason is not read, and a misrouted request is signed off | The badge and the flag are always in view. A short reason and the AI's first quote are not folded. Watch the number of flags |
| Warnings look weaker without a fill | Amber edge, dark text and words stay, and the contrast is higher. The Director sees it in the Gallery first |
| A very short quote ("Yes") matches the wrong question. The server takes the first answer that holds the words, so the stored label can already be wrong today, and the id would be too | The screen says how many other answers hold the same words. A better rule on the server is a separate change |
| Drafts of the older version (`doorDraft@1`) get no id | They use the search. Moving that path is not worth touching the request form's code |
| The sign-off area crowds a short window | At most 40% of the height, two-line note, tested at 1366 x 768 |
| The brief below the questions is missed | The status line above the questions says when a draft is ready |
| Leaving the page still drops an unsent note, as today | Not in this release. D-38 forbids storing it in the browser. A warning before leaving would be a small follow-up |

**The wireframe, compared.** `docs/architecture/WIREFRAME-evidence-desk.html` follows this design and passes the height check in the mock-up. These parts must still match:

| Part | Must be | Where |
|---|---|---|
| Two panes | From 1024 x 660 | ADR-E5 |
| AI-added domain | At most two lines of the first quote, the rest in the fold | ADR-E9 |
| Why sign-off is blocked | "Answer the question above." | ADR-E9 |
| "Do not enter patient details." | Stays under the box | ADR-E9 |
| AI status | "No answer could be drafted. The brief is below." While working: "Drafting from the request. This can take a minute." | ADR-E9 |
| Words gone | One sentence per card, the one in ADR-E10 | ADR-E3, ADR-E10 |
| Error | In the button's row, white with an amber edge | ADR-E9 |

**Not verified**

- Chrome on the CI runner.
- How the page looks in Safari and Firefox. Tests run in Chrome only.
- How long the browser job takes in CI.
- The three AI architecture documents (`ARCH-ai-assistance`, `ARCH-ai-routing-adds`, `ARCH-door-requirements`) were not read in full. Their rules were taken from the code and its comments.
- The heights in ADR-E9 were measured in the mock-up by the coordinator, not in the app. That 660 px is enough follows from the 55 px; it was not tried.
- An AI-added domain in a window between 660 and 768 px tall. The box may be cut there.
- That a `details` element with a hidden `summary` looks right in Safari and Firefox.
- Whether other notes for the coordinator mention `ARCH-ai-routing-adds.md` §8. That document was not edited; its first row needs one line changed.
- No test suite was run for this document.
