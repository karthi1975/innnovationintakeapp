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
