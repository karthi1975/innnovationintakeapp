# Approach: bringing the UI Innovation Brief into this app

> Date: 2026-12-23. Author: PM (Claude Opus 5.6). Input: `UI_INNOVATION_BRIEF.md`.
> Status: **DIRECTION APPROVED by the Director on 2026-12-23 (D-92). Nothing is built yet.** It covers phases 1 and 2 of the brief (audit, three concepts) and a plan for the rest. It is written to be checked by a second model first (section 12), then approved by the Director.
> Based on commit `151debd` plus the fixes in progress on 2026-12-23.

How sure each claim is: **[seen]** on a real screenshot in `docs/demo/tester-guide/` (test site, 2026-12-18), **[code]** read in the source, **[inferred]** my reasoning, **[proposed]** a new idea.

---

## 1. The recommendation in short

1. **Use the brief's principles. Do not use its stack or all of its patterns.** The app has no chat box and is not a template. It already has a design system, HCI rules and 91 recorded decisions. A rebuild in Tailwind and shadcn/ui would throw that away for looks, and the brief itself says to keep a stack that works.
2. **Build one idea well: every AI claim opens the requester's own words beside it.** I call this the *Evidence desk* (concept A). The app already checks every AI quote word for word. The screens do not let a person use that. It is the app's most distinctive strength and it is almost invisible.
3. **Add three smaller changes:** colours that each mean one thing, one marker for unchecked AI text, and queues that say who is holding a request up.
4. **Start with the IT domain review page,** then stop for approval before touching any other screen.
5. **Do not start until the current bug fixes are tested and committed.** They change the same files.

What I would not build: a chat panel, voice, streamed AI text, or an AI that picks the screen's components. Section 5 gives the reasons.

---

## 2. App context (the blanks in the brief)

| Brief asks | Answer | Basis |
|---|---|---|
| Name and purpose | Innovation Intake, University of Utah Health. One form for any IT request. Fixed rules send it to up to nine IT domains at once. Each signs off. Governance records a decision. | [code] |
| Main users | Requesters (rare, first-time). Intake coordinator, domain reviewers and admins (frequent, expert). | `HCI-RULES.md` |
| Most frequent task | **A domain reviewer reads one request and signs off.** One request has one requester and usually one coordinator, but up to nine reviews. | [inferred], please confirm |
| Where it is used | Not recorded. Assumed: staff at a desktop, requesters on any device. | **Open, question 1** |
| Patient data | None allowed. Every free-text page says not to enter it. Stored requests can still describe sensitive projects. | D-38, O-5 |
| Brand to keep | Utah Red `#BE0000`, University of Utah Health logo, Sofia Pro. | `DESIGN-SYSTEM.md` |

---

## 3. Audit

### 3.1 What exists

| Topic | Today |
|---|---|
| Framework | React 19, Vite 8, TypeScript 6, React Router 8, TanStack Query 5 [code] |
| UI library and styling | Fluent UI v9 (9.75.3) through `App*` wrappers. Griffel `makeStyles`. No CSS files: a test fails the build if one appears [code] |
| Forms | Request questions are drawn from stored definitions by one renderer. The governance page is the exception: its three questions are written in the code [code] |
| Data flow | Page, query hook, service, Axios client, Lambda-style handler, use-case. Access is decided on the server [code] |
| AI | Typed results only. Every quote is checked word for word by code before anyone sees it. Results arrive by polling, not streaming [code] |
| Main screens | Home, request form (step by step, or one-screen AI), request page, work queue, coordinator workspace, domain queue, **domain review**, governance, admin editor |

### 3.2 The five biggest usability problems

**1. A reviewer cannot check an AI claim where it stands.** [seen: `15-brief.jpg`] [code: `DomainReview.tsx`]
The brief says "Nurses walk long distances to fetch medications". The request holding those words is folded shut higher up the page, as "The request (24)". To check a quote, the reviewer scrolls up, opens it, finds the question, remembers the words and scrolls back. The likely result is that people trust the claim or ignore it.

**2. AI text is louder than the evidence for it.** [seen] [code: `AppDomainBrief.tsx`]
The AI's sentence is bold, 14 px, on a strong blue-green tint. The person's real words under it are 12 px, plain. The interpretation should be the quieter of the two.

**3. Red means everything.** [seen: `11-coordinator.jpg`] [code: `AppButton.tsx`, `AppLink.tsx`]
Links, quiet buttons, the main button, the current tab and the brand rule are all Utah Red. "Assign to me" (harmless) and "Disqualify…" (serious) are the same red text. The separate danger red is only 1.55:1 against brand red, so few people could tell them apart.

**4. The queue does not say who is holding a request up.** [seen: `10-queue.jpg`] [code: `QueueItem`]
"Assignee: Nobody" sits beside "What needs attention: Unassigned", which says the same thing twice. Only one stage shows at a time. For a request with the IT domains, the row does not say which domains have signed or which are still waiting.

**5. Boxes inside boxes, with the main action at the bottom.** [seen: `15-brief.jpg`, `16-signoff-ready.jpg`]
An AI point sits four borders deep. The right quarter of the page is empty at 1180 px while the work scrolls. "Sign off" comes after everything else.

### 3.3 Smaller findings

- AI has no look of its own. It shares its tint with stage badges, "New question", "In progress" and "Decided by hand". Eight files add a sparkle icon. [code]
- The font depends on the computer. Sofia Pro is not bundled, and the next choice is Century Gothic, a much wider face, wherever it is installed. [code: `theme/colors.ts`]
- A dark theme is defined but never used. Brand colours are written directly in about 310 places in 94 files, so dark mode cannot simply be switched on. [code]
- Colour contrast is not machine-tested. The accessibility tests run without a real browser, and the contrast rule is switched off where I checked. [code]
- No automated test opens a real browser at phone, tablet or desktop size. [code]
- An AI draft cannot be stopped once started. There is no cancelled state. [code]
- When a quote fails the check, the AI point is dropped, and the screen does not say so, although the server counts it. [code]
- A command palette (D-37) and a dashboard (D-36) were approved for version 1 and never built. [code]

### 3.4 What already meets the brief, and must not be lost

- Every AI result is labelled, quoted, and accepted, edited or dismissed one by one.
- Everything works with AI off.
- No invented confidence percentages.
- Blocked actions say why. Reason dialogs keep the text after a failure.
- No unsafe HTML, no model output run as code, no answers in browser storage.
- History records what AI did and who decided.
- Step counts were already cut: a reviewer needs 2 to 3 actions, down from 8 (`DESIGN-current.md` section 8).

---

## 4. Three concepts

### Concept A: Evidence desk (recommended)

**Idea:** the request is always open on one side, your work is on the other, and every claim opens the exact words it came from.

```
1440 px, IT domain review
+----------------------------------------------------------------------------+
| < Domain queue                                                             |
| ITR-2026-0001  Medication robot for inpatient rooms     [Waiting for you]  |
+--------------------------------------+-------------------------------------+
| THE REQUEST              (scrolls)   | SECURITY REVIEW           (scrolls) |
|                                      |                                     |
| What business problem are you        | Why Security was asked              |
| trying to solve?                     | Patient information: you said Yes   |
| ==Nurses walk long distances to==    |                                     |
| ==fetch medications==, which takes   | : AI draft, not checked           : |
| time away from patients.             | : "Nurses walk long distances to  : |
|                                      | :  fetch medications"             : |
| Who will use it?                     | : AI's reading: aims to cut       : |
| Inpatient nurses                     | : walking time.                   : |
|                                      | : [Shown in the request]          : |
| Will it use patient information?     | : [Add to my note]  [Dismiss]     : |
| Yes                                  |                                     |
|                                      | Risk classification? (required)     |
| Files (2)   Past requests (0)        | [_________________________________] |
|                                      +-------------------------------------+
|                                      | Note  [________________________]    |
|                                      | [Sign off for Security]   (fixed)   |
+--------------------------------------+-------------------------------------+

390 px: one column. The words open inside the claim, not elsewhere.
+----------------------------+
| : AI draft, not checked  : |
| : "Nurses walk long..."  : |
| : [Show in the request v]: |
| :   What business problem: |
| :   ==Nurses walk long== : |
| :   ==distances...==     : |
+----------------------------+
```

- **Signature interaction:** press "Show in the request" and the request pane moves to that answer and marks the words. Hovering or focusing the claim marks them too. The one-screen AI form already has this behaviour and tests for it, although that form is switched off for IT requests today (D-74).
- **Type and colour:** Sofia Pro or a system font, 14 px body. Neutral surfaces. Red only for the brand and the one main action.
- **Patterns used:** evidence view, approval restatement, action trail with undo, attention queue.
- **Main risk:** two scrolling panes can confuse people and waste space on small laptops. Reduced by reusing `AppTwoPane`, which already falls back to one column when the window is narrow, short or zoomed.

### Concept B: Nine tracks

**Idea:** every request is a set of parallel tracks, so anyone can see what is moving and what is stuck.

```
+----------------------------------------------------------------------------+
| Needs you (2)                                                              |
|  ITR-0005  Two more licences      no domain routed        [Open]           |
|                                                                            |
| Waiting on others (3)                                                      |
|  ITR-0001  Medication robot       3 of 8 signed                            |
|    Security signed | Legal waiting, 6 days | Data waiting, 6 days | ...    |
|  ITR-0002  Student portal         4 of 5 signed                            |
|    Compliance waiting, 2 days                                              |
+----------------------------------------------------------------------------+
```

- **Signature interaction:** press a waiting domain to see what it still needs.
- **Type and colour:** dense table type with aligned numerals. Status is a word plus a shape.
- **Patterns used:** attention queue, action trail.
- **Main risk:** it improves watching work, not doing it. The reviewer's page, the most used screen, barely changes.

### Concept C: Command desk

**Idea:** staff work from the keyboard. One bar finds, goes and acts, and you can point at anything and ask about it.

```
+----------------------------------------------------------------------------+
| [ Search or jump to...                                         Ctrl K ]    |
+----------------------------------------------------------------------------+
| Selected: "Legal, added by AI"                                             |
|  > Why was Legal added?      > Remove Legal...     > Open the agreement    |
|    answer                                            answer                |
+----------------------------------------------------------------------------+
```

- **Signature interaction:** select an item, then ask "why?".
- **Type and colour:** the densest of the three. Shortcuts shown beside every action.
- **Patterns used:** command bar, point and ask, generated components.
- **Main risk:** asking questions is a new AI feature. It needs its own evaluation on both AI services before use. It also helps experts only.

### Why A

| | A Evidence desk | B Nine tracks | C Command desk |
|---|---|---|---|
| Fixes the top problem | Yes | No | Partly |
| Helps the most used screen | Yes | A little | Partly |
| Needs new AI behaviour | No | No | Yes |
| Needs server changes | One small field | One queue field | New AI task |
| Unique to this app | High: quotes are already verified | Medium | Low: common elsewhere |
| Risk | Medium | Low | High |

**Recommendation: A, plus the domain progress line from B in the queues.** From C, keep only the command bar (already approved as D-37), later, for finding and going, with no AI.

---

## 5. The brief, point by point

### 5.1 Patterns

| Pattern | Decision | Reason |
|---|---|---|
| Evidence view | **Build first** | The core of concept A |
| Attention queue | **Build** | Problem 4. The data mostly exists |
| Approval card | **Adapt** | Say the exact values beside the button ("You are recording: Approved, by TISG, today"). No extra dialog: D-77 removed one on purpose |
| Action trail with undo | **Adapt** | History, undo and withdraw exist. Make "Undo" easier to find near what it undoes |
| Command bar | **Later** | Approved as D-37. Needs a visible button too |
| Generated components | **Adapt** | Keep typed results. Our code picks the component from the result type, never the model |
| Dry run | **Later, admin only** | "How would past requests route under this draft rule?" is useful and needs no AI. Needs the Director's yes |
| Editable plan | **Already there** | Routing is the plan: shown before Send, changed by the coordinator with a reason |
| Point and ask | **Not now** | New AI feature, needs an evaluation first |
| Voice | **No** | Shared offices, sensitive projects, no hands-busy task |

### 5.2 Where I disagree with the brief

| Brief says | I recommend | Why |
|---|---|---|
| Stream AI results | **Do not stream AI text.** Show each step in words ("Reading the request", "Checking the quotes"), then the checked result | Quotes are verified after the model finishes. Streaming would show words nobody has checked, then take some away |
| The agent returns `{ component, props }` | The agent returns data. Code maps the type to a component | Safer, already how it works, and the layout stays testable |
| Tailwind, shadcn/ui, AI Elements, assistant-ui, LangGraph | None of them | Fluent UI is the University standard here. There are no chat threads or long agent runs |
| New `DESIGN.md` | Update `docs/design/DESIGN-SYSTEM.md` and link it from `CLAUDE.md` | Two design files would drift apart |
| Colours in OKLCH | Semantic names, hex values. OKLCH listed for reference | Brand values and Fluent's colour ramp are hex |
| "Main task takes fewer steps" | "No more steps than today, and faster to check a claim" | Steps were already cut from 8 to 2 or 3. Cutting further would remove a safeguard |
| Users can stop the agent at any time | Yes for drafts a person starts. Not for the one automatic check after Send | Nobody is watching that check. Its result can be undone instead |
| Show patient identity on action screens | Show **request** identity (reference and title) | The app holds no patient records |
| Screenshots in light and dark | Light now. Prepare colours for dark, build it only if wanted | Question 3 |

### 5.3 Facts I checked

- **Accessibility dates.** The brief's HHS dates are right: May 11, 2027 for 15 or more employees. **It misses an earlier one.** The Justice Department's ADA Title II rule covers public bodies and is due **April 26, 2027** for those serving 50,000 or more people. A public university may fall under both. Plan for April and ask the compliance office. ([HHS notice](https://www.federalregister.gov/documents/2026/05/11/2026-09266/extension-of-compliance-dates-for-nondiscrimination-on-the-basis-of-disability-accessibility-of-web), [DOJ notice](https://www.govinfo.gov/content/pkg/FR-2026-04-20/html/2026-07663.htm))
- **AI Elements.** The older Vercel package does carry a notice that it moves to shadcn/ui. It does not affect us.
- **Not checked:** container queries in our Griffel version. The plan uses the existing breakpoints instead.

---

## 6. Design rules for concept A

### 6.1 Two rules people can learn

1. **Dotted edge = AI wrote it and nobody has checked it. Solid edge = a person recorded it.** When a person accepts AI text, the edge turns solid. The words "AI draft, not checked" are always there too, so nothing depends on seeing the edge.
2. **Yellow mark = the requester's own words.** Used for nothing else.

Two things use a dashed edge today and must change first: unavailable buttons and empty boxes.

The sparkle icon goes. The label and the edge do its job.

### 6.2 Colours, each with one meaning

| Token | Value | OKLCH | Used for | Contrast |
|---|---|---|---|---|
| `surface.page` / `surface.card` | `#F5F7F7` / `#FFFFFF` | 97.5% 0.002 197 / 100% 0 0 | Backgrounds | |
| `text.primary` | `#1A1A1A` | 21.8% 0 0 | Text | 17.4:1 on white |
| `text.muted` | `#5A6872` | 50.9% 0.023 239 | Labels, details | 5.7:1 on white, 5.3:1 on page |
| `border.quiet` | `#E2E6E6` | 92.2% 0.004 197 | Dividers only | Decorative |
| `brand` | `#BE0000` | 50.3% 0.207 29 | Main button, current place, logo rule | White text 6.6:1 |
| `action.quiet` | `#1F4A50` | 38.1% 0.048 208 | **Links and quiet buttons (red today)** | 9.8:1 on white |
| `danger` | `#890000` | 39.6% 0.162 29 | Disqualify, remove, discard. Always outlined and worded | 10.2:1 on white |
| `evidence.mark` | `#FFE9A8` | 93.7% 0.086 92 | The requester's quoted words, with an underline | Text on it 14.5:1 |
| `ai.edge` | `#5A6872`, dotted | 50.9% 0.023 239 | Edge of unchecked AI text | 5.7:1 on white |
| `ai.surface` | `#EEF1F2` | 95.6% 0.003 220 | Background of unchecked AI text | Text `#3B4650` on it 8.5:1 |

Success, warning and stage badges keep today's colours. `evidence.mark`, `ai.surface` and its text colour are new values, not official brand colours. The mark is only 1.2:1 against white, so the underline is required.

### 6.3 Type, density and motion

- **Type:** keep the current scale and D-55 (compact). One family. Remove Century Gothic from the fallback list. Use aligned numerals for ages, counts and references.
- **Order inside an AI point:** the quote first at 14 px, then "AI's reading" in regular weight.
- **Boxes:** at most two borders deep. Use headings and space instead.
- **Motion:** three moments only, 150 to 200 ms: the pane moving to the quoted words, the mark appearing, and a dotted edge turning solid. None of it when the person asks for reduced motion.

### 6.4 Every state

| State | On screen | Today |
|---|---|---|
| Empty | What a draft will do, and a button | Mostly there |
| Loading | A placeholder the size of the result, step in words | Words only |
| Streaming | Not used (section 5.2) | |
| Waiting for approval | "AI draft, not checked" | There, restyled |
| Partial result | "2 points were left out because their words were not found in the request" | **Missing** |
| Low confidence | What it rests on, in words: "One quote supports this" | There in part |
| No source found | "No answer could be drafted from the request's own words" | There |
| Error with retry | Cause, Try again, what to do by hand | There |
| Offline | "Not saved. Trying again" | Being fixed now |
| Stopped by the user | "You stopped this draft. Nothing was changed" | **Missing** |
| Out of date | "These words are no longer in the request. Draft again" | **Missing, new** |

---

## 7. Screen by screen

| Order | Screen | What changes | Size |
|---|---|---|---|
| 1 | **IT domain review** | Request beside the work. Claims open their words. Sign-off always in view | L |
| 2 | Coordinator workspace | Same frame. Each routing reason opens its words. If an answer says No and the text says otherwise, both show together | L |
| 3 | Governance | Same frame. Each domain difference opens both domains' words. The decision is restated beside the button. The questions come from the definition, not the code | M |
| 4 | Work queue and domain queue | "Needs you" first, then "Waiting on others". One line per request: "3 of 5 signed. Waiting for Legal, 6 days" | M |
| 5 | Request page and Home | New colours. Domain progress in the same words staff see. AI's private sentence stays hidden from requesters (D-81) | S |
| 6 | Request form and one-screen AI form | New colours and AI marker only. The flow stays. Its 27 actions are mostly real questions. The AI form is off for IT requests today (D-74), so it comes last | S |
| 7 | Admin editor | New colours only | S |

At 390 px the queue becomes a list of short blocks instead of a table that scrolls sideways.

**No request can be shown as "late".** The app has no agreed time limits, so queues show age and never judge it.

---

## 8. How it is built

### 8.1 Frontend pieces

| Piece | Job | Replaces or reuses |
|---|---|---|
| `theme/semantic.ts` | The colour names in 6.2 | Direct brand colours, moved file by file |
| `AppAiDraft` | The one look for unchecked AI text | Separate styling in eight files |
| `EvidenceContext` | Which quote is shown now: `show`, `clear`, `active`. Nothing else | The highlight code on the one-screen AI form |
| `AppRequestReader` | The request, read-only, with marked words | Extends `AppAnswerList` |
| `AppEvidenceLink` | "Show in the request" | New |
| `AppReviewDesk` | The two-pane frame for staff pages | Built on `AppTwoPane` |
| `AppDomainProgress` | "3 of 5 signed" and who is waiting | New |
| `AppRestate` | The exact values beside a final button | New |

All go in the Gallery with every state. Pages still use wrappers only, and no CSS files are added.

### 8.2 Server changes: small and additive

| Change | Why | Risk |
|---|---|---|
| Optional question id beside each stored quote | Briefs and summaries keep only the question's label today. AI-added domains already have the id | Low. Older drafts search the answers for the words |
| Optional domain progress on a queue row | The row lists routed domains but not their state | Medium. The architect must check read cost and that a row shows only what the reader may see |
| A `cancelled` job state and a stop request | "Stop" on a draft | Medium. A result that arrives after Stop must be ignored |
| Send the count of dropped points to the screen | Partial results | Low. Already counted |

No route, role, workflow or stored answer changes. Existing API fields keep their meaning.

### 8.3 Privacy and access

- The quoted words never go in the web address, logs or browser storage.
- A quote from a past request opens only if the reader may open that request.
- The combined summary quotes private domain answers. It stays staff-only.
- Both rules are enforced on the server today and get a test on each new path.

---

## 9. Plan and stopping points

| Step | Work | Finished when |
|---|---|---|
| **0. First** | Finish, test and commit the bug fixes in progress, then the rest of the 2026-12-23 review in its agreed order | Full checks pass. The Director approves the commit |
| **1. Baseline** | New branch. Add a real-browser test tool (Playwright with axe, development only). Capture the seven screens at 390, 768 and 1440 px. Record contrast failures, sideways scroll and step counts | Numbers written down. No visible change |
| **2. Foundation** | Colour names, AI marker, font list, dashed-edge clean-up, contrast test | Gallery shows every state. All tests pass |
| **3. One screen** | IT domain review only, all states, made-up data | Section 10 passes. **STOP: the Director approves** |
| **4. Roll-out** | Screens 2 to 7, one commit each, QA after each | Section 10 passes for each |
| **5. Later, each needs a yes** | Command bar, dashboard, rule dry run, dark mode | Decided one at a time |

- Step 2 changes links and quiet buttons on **every** screen at once. That is the one exception to "screen by screen", because two link colours in one app would be worse.
- Each screen can be undone alone by reverting its commit. No stored data changes shape in a way older code cannot read.
- The brief and this plan both follow the project's gates: architecture first, then builders, then independent QA.

---

## 10. Acceptance checks for this app

| # | Check | How |
|---|---|---|
| 1 | From any AI claim, one press shows its exact words, marked | Browser test on every claim type |
| 2 | If the words are gone, the screen says so and marks nothing | Browser test |
| 3 | Reviewer actions, queue to signed off: no more than today (3, or 2 if already answered) | Counted as in `UX-STEP-AUDIT.md` |
| 4 | Everything works with AI off | Existing switch, every screen |
| 5 | Stop keeps the person's own text, and a late result is ignored | Unit and browser test |
| 6 | Final actions show exact values: request, domain or body, decision, date | Browser test |
| 7 | WCAG 2.1 AA: contrast in a real browser, visible focus, keyboard only, 400% zoom | axe in a browser, plus a manual keyboard and screen-reader pass |
| 8 | No sideways page scroll at 390 px | Browser test, seven screens |
| 9 | Nothing jumps when a result arrives | Layout shift measured in the browser |
| 10 | Typed text survives: a late tab, a refresh, a sign-in that ends, two people editing | The new lost-work tests must still pass |
| 11 | No reader sees a quote they could not open directly | Server tests per role |
| 12 | None of the brief's banned looks | Design review |
| 13 | Existing tests pass. A changed test says why | Full `verify` |

**Test with people.** Write the pass rule before seeing results (`HCI-RULES.md`). Proposed: five staff, new page against old, the task "Is this AI statement true?". Pass if at least four find the source without help and the middle time is lower than today. The Director may change these numbers.

---

## 11. Risks

| Risk | What reduces it |
|---|---|
| The redesign brings back lost-text bugs. Those bugs came from pages being rebuilt while someone typed | Step 0 first. Check 10. The form stays mounted when panes change |
| Reviewers trust AI more because it looks better sourced | Quote first, AI's reading second. The label stays until a person acts |
| Two panes are cramped on small laptops | One column below 1024 px wide or 600 px tall. Test on a 1366 x 768 laptop |
| Staff miss the red links | One gallery review before step 2 lands |
| Long requests make the left pane hard to use | Questions grouped under headings, words found by one press |
| Hundreds of tests look for today's words | Keep labels where they work. Change words only with a reason |
| Scope grows | Step 5 items stay out until asked for |

---

## 12. Checking this with another model

### What to give it

1. This document and `UI_INNOVATION_BRIEF.md`.
2. `docs/design/HCI-RULES.md`, `docs/design/DESIGN-current.md`, `docs/design/DESIGN-SYSTEM.md`.
3. Screenshots `10-queue.jpg`, `11-coordinator.jpg`, `12-why.jpg`, `15-brief.jpg`, `16-signoff-ready.jpg` from `docs/demo/tester-guide/`.
4. If it can read code: `frontend/src/pages/DomainReview/DomainReview.tsx`, `frontend/src/components/ai/brief/AppDomainBrief.tsx`, `frontend/src/components/layout/AppTwoPane.tsx`, `frontend/src/theme/`.

**Do not give it** `.env`, `secrets.enc.env`, anything in `docs/reference/`, or `docs/qa/QA-full-review-2026-12-23.md` (internal).

### Prompt to paste

```
You are reviewing a design proposal. Do not rewrite it and do not write code.

Read APPROACH-ui-innovation.md, the brief it answers, and the other files.
The app is a health system's IT intake tool. It uses Fluent UI, and a person
must confirm AI results, with one exception described in DESIGN-current.md.

1. Check the five usability problems in section 3.2 against the screenshots
   and code. Mark each: confirmed, wrong, or overstated. Give the evidence.
2. Is the domain review page the right first screen? Argue the other side.
3. Is concept A better than B or C for these users? What would make it fail?
4. Section 5.2 disagrees with the brief nine times. For each, say who is right.
   Look hardest at "do not stream AI text" and "keep Fluent UI".
5. Find what is missing: accessibility, privacy, access rules, small screens,
   very long requests, a request with nine domains.
6. Check that the colour table does what it claims, including contrast and
   colour-blind readers. Is a dotted edge a clear enough sign for AI text?
7. List any claim you could not verify.

Finish with: APPROVE, APPROVE WITH CHANGES (list them), or REJECT (say why).
Rank your points by how much they matter. Say so if you find no serious problem.
```

### The claims most worth attacking

1. The reviewer's page is the most used screen. I worked this out from the process, not from usage data.
2. Reviewers want to check AI claims. If they rarely do, the queue (concept B) may matter more.
3. Not streaming is right even if drafts feel slow.
4. A dotted edge is understood without being taught.
5. Changing red links to dark teal is acceptable to the brand owner.

### What would change my mind

- Usage data showing coordinators do most of the work: start with the workspace.
- Reviewers mostly on phones: the side-by-side desk is the wrong centre, and the queue comes first.
- Drafts regularly taking more than about 10 seconds: show checked points one at a time as each passes. Still never unchecked text.

---

## 13. Decisions for the Director

**To approve:** concept A, with domain progress in the queues, starting with the IT domain review page. This includes changing links and quiet buttons from red to dark teal on every screen.

**Three questions the project files cannot answer:**

1. Where do reviewers and coordinators work: desktop only, or phones and tablets too?
2. Does the University have a licence to use Sofia Pro as a web font in this app? Until then I would use the system font everywhere, so every computer looks the same.
3. Do you want dark mode in the first release? I recommend not yet.

---

## 14. Limits of this document

- The screenshots are from 2026-12-18 at about 1180 and 780 px. I did not run the app for this document or view it at 390 or 1440 px. Step 1 does that.
- No user was interviewed or timed. The five problems come from reading screens and code.
- The colours were checked by calculation, not on a screen or with colour-blind users.
- The sizes in section 7 are relative (S, M, L), not time estimates.
