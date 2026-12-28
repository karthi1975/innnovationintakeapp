# QA: the command bar (S37, S38; D-105, D-106) and four small fixes (D-107)

Date: 2026-12-27. Branch `evidence-desk`, app code at `6a8b241`. Build only: going live is asked separately.

## What was checked

- One run on a clean copy of `6a8b241`: backend 3,338 (with DynamoDB Local), frontend 3,796, shared 2,153, tools 36 and infra 1 passed; lint, types, definitions and build clean.
- Browser checks (Chromium): 434 of 435 passed in that run. The other one is new and stopped in its own set-up (a helper read the version from the wrong place). With the helper corrected it passes, with all 34 governance checks and the 17 of the command bar. Only test files changed after the run.
- Seven rounds of independent review. The first six found faults, which were repaired; the last one (`6a8b241`) ended with a pass.
- The rule for "what was saved since you opened this page" was run on 30,000 made-up forms by the reviewer: nothing changed by the person was lost or hidden, and every note named what the server held.

## New

- The command bar: find a request by number, go to a page, or "Assign to me", with the keyboard (Command K or Control K) or by touch, for the staff roles that may do it.
- D-107: the conflict bar says who changed what, once; plain status words, full stops and US dates in the PDF; no heading alone at the foot of a PDF page; the "discarded" line goes when editing starts again.

## Faults found and fixed

| Was | Now | On the live site before this |
|---|---|---|
| Governance and domain review: after the page read again by itself, a decision or sign-off could replace a colleague's saved change without a word | It is refused once, the page says so and keeps the choices | Yes |
| Governance: "Reload to see what is new" did not show what was saved, and Record replaced it | A field not touched takes the saved value and says so; a changed one keeps the choice and names what was saved | Yes |
| A comment typed on a page opened offline was lost when the connection returned | It stays | Yes, in part |
| Governance: confirming insights and then recording gave a false "This request changed" | It records at once | No |
| Command bar: a held Enter key assigned several requests; the list moved under the pointer; the page could stay locked after the session ended | One press, one step; the list stays still; the page is free | No |
| PDF: a one-line last section could go to a new page for no reason | It stays | No |

## Later list

- Governance: deciding or changing a follow-up in between gives one unneeded "This request changed"; Reload clears it.
- Governance: a value a colleague cleared is not named; typing the same date as the prefilled one counts as not touched; Reload pressed offline does not say that it failed; after a reopen, the same outcome saved again by a colleague is not named.
- Governance with conditional questions (the shipped form has none): an older saved answer to a question that appears is shown empty; the reason in one note can go out of date.
- A door answer typed offline waits for the next edit or save; it has no "Try again" of its own.
- Android: Back with the command bar open also leaves the page.

## Not checked

- Safari, a real phone or tablet (its keyboard and screen edges), a screen reader with a person, 200% browser zoom.
- The other staff pages by touch at phone and tablet sizes (D-106): offered as the next piece of work.
