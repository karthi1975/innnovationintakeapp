# QA: known problems, one batch (D-104)

Date: 2026-12-27. Branch `evidence-desk`, app code at `0ad8a61`. Build only: going live is asked separately.

## What was checked

- One run on a clean copy of `0ad8a61`: backend 3,338 (with DynamoDB Local, none skipped), frontend 3,635, shared 2,153 and infra 1 passed; all 414 browser checks passed; lint, types and build clean.
- Independent review of every part; each ended with a pass (editor `0ad8a61`, PDF `bb54e61`, spreadsheets `f060be7`).
- Two administrators at once, simulated: the reviewer's 4,000 random runs and the builder's 6,000 found nothing overwritten without a word and no words lost.
- Old and new spreadsheet reader compared on 18,000 made-up files and on two real ones; old and new PDF text compared for the request, the committee summary and an issued document.

## Fixed

| Was | Now |
|---|---|
| An editor page open while the sample data was loaded again could overwrite newer changes | Each draft has its own mark. The server refuses an edit made on an earlier one, and the page says so and keeps the words |
| A colleague discarded the draft, and the next edit went out without a word | The person is told once, by name, and nothing is sent before that |
| An edit the server refused put the old text back | The words stay, with the reason at the box |
| Two people published at the same moment: no way to read the draft again | The usual message with "Read the draft again"; one version is published |
| A further edit while "Reapply mine" was on its way could go over a change nobody had told | It is judged by what the person was told, and waits with the first |
| PDFs printed "Łukasz" as "Lukasz" and Greek or Cyrillic as question marks | Printed as typed and searchable. What the font lacks prints as "?", and the PDF says so |
| Spreadsheets were read with a component that has a published weakness | Own reader, no new package. The package scan finds nothing |
| Formulas giving 0 or FALSE disappeared, TRUE read as 1, some formatted or wrapped words were dropped | Read whole |
| What the reader left out of a file was told to nobody | Told to the person who reads the draft, and to the AI |

## Good to know

- The PDF font (Roboto, SIL Open Font License) is a little wider: a PDF can be a page longer. It is fetched when the first PDF is made, about 315 KB.
- A stored draft gets its mark when it is opened anew or discarded. Older drafts work without it. A page that was open before the update should be loaded again.
- Some damaged spreadsheets that gave part of their text are now refused as damaged; some large ones that were refused are now read.

## Not checked

Safari and other browsers, a real phone, a screen reader, the real AI, spreadsheets from Google Sheets or LibreOffice, two real people in the editor at the same time.

## Later

- Data loaded again, then one's own discard in another window, before an open page heard of it: that page is not told. Load editor pages again after loading data.
- A lost answer can show one's own change as a conflict. One press settles it.
- An item left and opened again before a refusal arrives shows the saved text; the refused words are lost if that box is then clicked and left.
- Two administrators with the same name count as one.
- Spreadsheets: a Japanese reading aid can be read in place of the text; cells over 1,000 characters and columns past 30 are cut without a note; a shared formula with an error reads "NaN"; a date in ISO form gives only the year; absolute sheet links lose the sheet names, so such a HECVAT is read as a general sheet; tags with a prefix are not read.
- A confirmed score does not say that a file was read only in part.
- `ScoreDocumentView.note` in `shared/src/api/ai.ts`: the comment still says only "where reading stopped".

## Found while the tester guide was written and followed (2026-12-28, app at `01c75cc`)

**Fixed on the branch, not yet live** (`c55bc8f`, `cf23b1e`, `fe4da3a`; third review: pass). The test site still runs `01c75cc`, so a tester still meets them, and the guide lists them under "Already known, no need to report". Number 5 is fixed only in its wording: a new request type still cannot be published or removed.

1. **First to fix:** the requester's PDF of a decided request shows the decision, but also "What the intake team recorded: Nothing yet", "Who has it now: The intake team" and "No confirmed score yet".
2. Command bar: for a request not yet yours, the first result is "Assign to me: …", so typing a title and pressing Enter assigns it instead of opening it.
3. Command bar: "We could not find ITR-…" stays while something else is typed, and hides "Nothing matches".
4. The "Your request was sent" page does not change by itself when AI adds an IT domain some seconds later.
5. A new request type can be created, but not published or removed. Once a second type exists, a page is titled "Start an IT request request".
6. Work queue: an "Only mine" list opened earlier stays old after "Assign to me", until a reload.
7. Files: after a removal the heading still says "Files (1)", old messages stay, and it says "Removed … on today".
8. "Business analyst" or "analyst" is written where the intake coordinator is meant.
9. After "Back to the intake coordinator" the requester finds the reason only under History, and the picture still says the IT domains were asked.
10. A request sent from an old draft shows the coordinator the day it was started.
11. Sponsor search: "Lukasz" does not find "Łukasz".
12. "You were signed out after one hour" also shows after signing out in another tab.
13. In a low window, red messages on the review, coordinator and sign-off areas are partly cut off.
14. Wording: "Initial version from the seed.", and "in no view" where the list says "Pages".

### For later, from the reviews of these fixes

- Command bar: `assign g` can match inside the word "assign" itself and offer the only other free request.
- A server older than the `domainWork` field makes the page fall back to the earlier wording about IT domains.
- `LostAnswer.test.tsx`, "a step in Details", failed once under load and passed on every re-run. Cause not known.
- `AppReasonStep.tsx`: `goRef` is never attached to anything.
- "analyst" is still written in `RoutingEditor.tsx` and in the person picker.
- The PDF of a request in review says "Not started" where the page says "Working on it".
- While a request is still loading, someone who tabs to another link (the top menu) loses focus to the heading when the request arrives. Read from the code, not tested. The same fault on the way-back link is fixed.
