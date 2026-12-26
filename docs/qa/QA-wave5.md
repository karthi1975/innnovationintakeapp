# QA: wave 5, the requester's form, check, reply and sent pages

Date: 2026-12-25. Branch `evidence-desk`, app code at `e3676cd`. Plan: `docs/plans/PLAN-all-screens.md` (S25 to S30, S42, S43). Decision: D-101.

## What was checked

- All tests on a clean copy of `e3676cd`: exit 0 (frontend 3,312, backend 2,844, shared 2,093, plus 33 in the two small suites; 283 backend tests need DynamoDB Local and are skipped there). With DynamoDB Local, on the same server code before it was committed as `4104a14`: 3,127 of 3,127.
- All 348 browser checks on `e3676cd`: 348 passed.
- Three rounds of independent review. The first two failed; every finding that had to be fixed was fixed and checked again. The third passed (`ca35a64`; only browser checks and the guide were added after it).
- The tester guide: every step walked on a local copy of `e3676cd`, 692 checks right, 0 wrong.

## Found and fixed

| Found | Now |
|---|---|
| A changed answer in a reply could open a question that was not on the page, and Send was refused | The question appears under the answer that opened it, and Send waits for it |
| Words typed after a Send whose answer was lost disappeared | The boxes can be read but not changed until it is known; words that did not go are shown to copy |
| A reply written for one question could be sent as the answer to another | The reply names its question, the server refuses it when that changed, and the page shows the new one with an empty box |
| Words kept to copy were replaced by later ones | They add up until Done |
| "Your request was not sent" when it had been, after a second question | The request's own history decides what is said |
| A failing save held the page for about 20 seconds after Send | The first failed save ends the press; nothing is sent by itself |

The third was found by reading the older code to be possible before this wave as well. It was not tried on the live site.

## Known limits

- A page that was open before the update does not name its question until it is loaded again.
- The pages follow the browser's zoom, not its separate text-size setting.
- On the test site the coordinator can only send a message, so a reply with several questions or an old answer to check again cannot be reached there by hand.

## Not checked

Safari and other browsers, a real screen reader, Wi-Fi really turned off, the real AI, a full walk on a phone, the whole guide on the live site, accepting an AI suggestion after the question changed.

## Later

- With two tabs, a follow-up answer sent from the other tab can be listed under "These words were not sent".
- Letters typed at the moment a new question replaces the old one go nowhere.
- On `/edit`, a correction is refused when only the question changed; it is kept to copy.
- "Earlier questions" shows the earlier message and reply, not the earlier follow-up answers.
- The box with words to copy stands too close to the page title.
- "You are offline" stays until the person presses again.
