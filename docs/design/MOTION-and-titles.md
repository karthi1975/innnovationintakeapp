# Titles and motion

> D-98. Follows D-94 (University look), D-95 (calm, concise, clear) and `UI_INNOVATION_BRIEF.md` section 6. Extends ADR-E motion in `ARCH-evidence-desk.md` ("three moments"), which stays true for the review page.

## The idea

**The request travels.** A person follows one thing through this app: a request. So the request moves, and the page around it holds still. Its title travels from the list to the page. Its domains fill in as they sign off. Nothing else asks for attention.

## The test for every movement

Say what it answers. If it answers none of these, leave it out.

1. **Where did this come from, or go?**
2. **What just changed?**
3. **Is it still working?**

One movement per press. The words always say the same thing, so nobody needs to see the movement.

## Moments

| # | When | What moves | Answers | Time |
|---|---|---|---|---|
| 1 | Open a request, or go back | Its title travels between the row and the page heading. The page swaps at once | Where from | 240 ms |
| 2 | Your own step moves a request to the other group | The row slides to its new place, the others close up | Where to | 240 ms |
| 3 | A domain signs off | Its bar fills, then the tick is drawn | What changed | 200 ms |
| 4 | Press a reason or a quote | The request pane moves to the words, the mark appears | Where from | 180 ms, built |
| 5 | An answer brings in or drops an IT domain | That line opens or closes in the list. "Now also Legal." with Undo | What changed | 200 ms |
| 6 | A person keeps an AI draft | The dotted edge turns solid | What changed | 180 ms |
| 7 | Open or close a fold, or a step that needs a reason | It opens in place, the arrow turns | Where from | 160 ms, closing 120 ms |
| 8 | A step is done | The done note opens where the step was | What changed | 160 ms |
| 9 | Saving | "Saving…" becomes "Saved" with a tick | Still working | 100 ms |
| 10 | AI is reading | One thin line moves for at most 5 seconds, then rests. The words stay | Still working | 5 s at most |
| 11 | The request was sent | Its lines are drawn from the request to each IT domain, once | Where to | 480 ms in all |
| 12 | A rule is tried (admin) | Only the numbers that changed fade to the new ones | What changed | 120 ms |

Moment 11 is the one memorable moment. It shows the real domains of that request.

**When two meet, one plays.** Back on the list after a sign-off: moment 2, not 1. On a sign-off: moment 3, and the done note is there at once, in a place that keeps its size. Moment 9 may follow moment 6, because keeping a draft also saves it. Moment 1 does not play when the row is out of view.

**See it:** open `docs/design/MOTION-demo.html`. It has "Play slowly" and "Motion off".

## Never

- Loops, except moment 10 and the small turning ring while a page is first read (it stands still with reduced motion). Confetti, bouncing, parallax, hover lift, letters typed one by one, sections that slide up as the page loads.
- A counter that runs up to a number, or a progress bar for work whose progress we do not know.
- A row that moves because of somebody else while a person is reading. Say "2 new. Show them." instead.
- A wait. A button works during every movement, and the next step never waits for one to end.
- Movement of the box a person types in.

## Titles

| Rule | Example |
|---|---|
| The heading names the thing, in at most 5 words. A request is named by its own title | "Work queue", "Medication robot for inpatient rooms" |
| One line under it says what is due. No welcome text, no description of the page | "4 need you, 9 wait for others" |
| A section heading says what is in it, in at most 5 words. No heading over a single thing that names itself | "What the IT domains said" |
| A button says what it does, with the number or name it acts on | "Send to 3 IT domains", "Sign off for Security" |
| Sentence case, no full stop, no colon chains, one `h1` | |
| The browser tab puts the difference first. A request is named by its number there, because a tab title stays in the browser's history | "ITR-2026-0004 Security review · Innovation Intake" |

| Page | Heading | The line under it |
|---|---|---|
| Work queue | Work queue | 4 need you, 9 wait for others |
| Domain queue | Security review queue | 2 need you |
| Coordinator, review and governance page | The request's title, its number before it | The one thing that is due, or who is awaited |
| Home | Your requests | 1 needs you |
| Request page | The request's title | Where it is and what comes next |
| Form | The name of this part | Part 2 of 5 |
| Check | Check and send | What is missing, or where it goes |
| Reply | Answer 2 questions | Who asked |
| Sent | Your request was sent (or: Your answers were sent) | None: the picture says who has it |
| Request types, sponsors | Request types, Approved sponsors | The number of each |
| Editor | The type's name | 3 changes not published |

**The title stays with you.** When the heading of a request scrolls out of view, one line at the top keeps its number and title, so a person always sees which request a step is about. It fades in, 120 ms. It is hidden from screen readers, because the heading is still there.

## How it is built

- **No new library.** Fluent's own motion parts (`createPresenceComponent`, `Collapse`, `Fade`) for things that open in place. React's `<ViewTransition>` (React 19.3) for moment 1. Moment 2 slides the real row with `transform`, because a button inside a row could not be pressed while a view transition held it (measured in Chrome). React Router's own `viewTransition` option is deprecated and is not used.
- **One place for times and curves:** `frontend/src/theme/motion.ts`. No other file has a time or a curve. Coming in slows down at the end, leaving is shorter. The curves are Fluent's gentle ones: a steeper one is more than half open after one frame, which looks like a jump.
- **Only the title travels,** on a background of its own, so it can be read while it crosses other words. The rest of the page has no transition of its own. While it runs, clicks still work.
- **One name, one element.** Two elements with the same transition name at once is an error. The name comes from the request's id and is given only to the row that was pressed.
- **The title is there at once.** It comes from the list already read, never from the address or browser storage. If it is not known yet, the page simply opens.
- **Data that arrives** updates without a transition. Only a person's own action starts one. A second press during a movement applies at once and starts no second one.
- **Reduced motion:** nothing travels, slides or draws. Changes are immediate. One test turns it on and finds no running animation on any page.
- **Old browsers** get the change without the movement.
- Movement uses only `transform` and `opacity`, except a fold's height, the colour of an edge or a mark, and a line or tick that is drawn.

## Checked by

1. With motion on: every animation found on a page is in the table, and none is longer than the table says.
2. With reduced motion: `document.getAnimations()` is empty after every step.
3. Every step works by keyboard, focus lands in the same place with and without motion, and each change is said in words once.
4. No layout shift from a movement, and a second press during a movement works.
5. Looked at by eye, slowed down ten times, at 1440 and 390 px, and one picture from the middle of each movement: right times do not prove that anything was seen.

## Sources

- [React: ViewTransition](https://react.dev/reference/react/ViewTransition), [React Router: view transitions](https://reactrouter.com/how-to/view-transitions)
- [Fluent 2: motion](https://fluent2.microsoft.design/motion): functional, natural, consistent, appealing
- [Nielsen Norman Group: animation duration](https://www.nngroup.com/articles/animation-duration/) (100 to 500 ms, shorter when frequent) and [purpose](https://www.nngroup.com/articles/animation-purpose-ux/)
- [Heer and Robertson, 2007](https://homes.cs.washington.edu/~jheer/files/2007-AnimatedTrans-InfoVis.pdf): well-designed transitions help people follow what changed. Read as a search summary, not in full
- WCAG 2.2: [pause, stop, hide](https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide) (the 5 seconds of moment 10), [animation from interactions](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions), [page titled](https://www.w3.org/WAI/WCAG22/Understanding/page-titled), [headings and labels](https://www.w3.org/WAI/WCAG22/Understanding/headings-and-labels)
