# QA: wave 6, the admin and sign-in pages

Date: 2026-12-26. Branch `evidence-desk`, app code at `2389565`. Plan: `docs/plans/PLAN-all-screens.md` (S31 to S36). Decisions: D-102, D-103.

## What was checked

- All tests on a clean copy of `560e9f1`: 8,927 passed, none skipped. All 414 browser checks there: passed.
- After it only the admin editor and the guide changed. On `2389565`: frontend 3,507, shared 2,153, backend 3,255 and 37 in the two small suites passed, and the 78 browser checks for the admin pages, the editor and the shared look passed.
- Two runs on `2389565` were not clean. In the first the computer was overloaded: 13 page tests and one database test failed, most by running out of time, and the browser checks did not start. In the second only that database test ran out of time (60 seconds). It is the sample data loading twice while many tests share one local database: 34 seconds in a full run that passed, 9 seconds with two at a time (as GitHub runs them), 4 seconds alone. The whole backend suite then passed twice.
- Independent review, four rounds: the first three each found moments in the editor where typed words were lost; all were fixed. The fourth passed (`2389565`).
- The tester guide: every part walked on `458a8c3`, 831 checks right, 0 wrong; Part 8 walked again on `560e9f1`, 129 right, 0 wrong.

## Found and fixed

| Found | Now |
|---|---|
| Words typed in the editor while a publish or a new read of the draft finished disappeared without a message | They stay, and are saved on the new draft; a colleague's change to the same item asks first |
| Words that cannot be saved yet, and unfinished conditions, were lost when another item was opened | They are kept in the page, and the item says "Not saved" |
| The browser's Back dropped a word being typed | It is saved first |
| "Discard draft" said 0 changes would be lost while unsaved words went too | The box names everything that goes |
| "See theirs" replaced words typed in other items, and words typed after it was pressed | Only the item of the conflict, and only what was there when it was pressed; "Keep theirs" the same |
| "Discard draft" counted before a save had landed, and "Keep editing" closed the box after the discard was sent | It waits for saves, and stays until there is an answer |
| After a second decision, the requester was not told and documents showed the first date | Both follow the decision that stands |
| Dates in Excel files were read as plain numbers | Read as dates |
| PDFs printed wrong characters for signs and letters their font lacks | Written as the nearest plain text |
| A sentence in a vendor's file that tells the reader what to conclude could support a suggested score | Not accepted as evidence (a filter, not a guarantee) |

## Known limits

- (Until D-104, see `QA-known-problems.md`.) PDFs: names in scripts other than Latin print as question marks; "Ł" prints as "L". A larger font would solve it for most.
- (Until D-104.) `unzipper` stays on an older version with a published weakness, because the newer one reads our spreadsheets as empty. The weakness is in unpacking to disk, which this app never does.
- Trying a rule reads the newest 500 requests. Its speed with that many was not measured.

## Not checked

Safari and other browsers, a real screen reader, browser zoom on the editor, the real AI, the editor on a real phone, the live site.

## Later

- Run the database tests on this computer two at a time, as GitHub does, so that they do not run out of time.
- When the sample data is loaded again while an editor page is open, that page must be reloaded: until then it can overwrite a newer change without a word.
- When a colleague discards the whole draft while a change waits, "Reapply mine" puts it on the published text without a word.
- An edit the server refuses outright says "Not saved" and the box goes back to the saved text.
- Two people publish at the same moment: the second is told to look at the changes, without a button to read the draft again. Pressing Publish again puts it right.
- "Nothing to lose" can be said while an import from the library is on its way.
- Structured answers to hidden questions are not checked for size in request types other than the IT request (the whole request is limited to 1 MB).
- `fakeAdminApi.ts` forgets the revision of each item on publish; the server does not.
- When a rule change makes stored examples wrong, the editor lists one error for each.
- Speed of a rule trial on 500 requests.

## After going live: "Reapply mine" (`0745c56`)

"Reapply mine" sent the change on top of whatever was newest, so a second change by a colleague was overwritten without a word. Now it goes out over the version the person was told about; a newer change of the same item asks again, and the words are kept. "See theirs" counts as told only what is on screen, and reads at most three times. When several people save at the same moment the page says "Not saved" with "Try again" and no longer that someone changed the item.

Checked: independent review (two rounds, passed); all 414 browser checks on `eddebda`; on `0745c56` every test (backend with DynamoDB Local, two at a time) and the browser checks of the admin pages, the editor, the dialogs and the shared look.
