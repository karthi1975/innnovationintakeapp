# QA: backend and shared fixes for R1 to R15, 2026-12-23

> Reviewed: the uncommitted `backend/` and `shared/` changes on top of `151debd` (38 changed files, plus the new files).
> Independent review. Every probe ran in a scratch copy; no source or test file in the repository was changed.
> Round 1 verdict: **FAIL**. 1 high, 3 medium, 5 low.
> Round 2 verdict: **FAIL**. 0 high, 1 medium, 4 low. See "Round 2".
> Round 3 verdict: **FAIL**. 0 high, 2 medium, 3 low. See "Round 3".
> Round 4 verdict (current): **FAIL**. 1 medium (E1), in `shared/src/engine/checks/answerChecks.ts`. See "Round 4" at the end.

## Summary

- 12 of the 15 findings are fixed for the cases described: R2, R3, R4, R5, R6, R7, R8, R10, R12, R13, R14 and R15 (backend part).
- R1 is only partly fixed. Honest sentences are still deleted before the AI reads them.
- R9 and R10 are fixed as described, but each fix created a new wrong result.
- R11 is fixed at Send and at "Send to governance", but not at "Record decision".
- The R3 fix has one side effect: a domain can block governance while its reviewer is locked out.

## Must fix before merge

### B1 (high): R1 is not finished. Honest sentences are still removed

Where: `backend/src/ai/tasks/routingAdds.ts:395` (`all`: "everything", "every department"), `:418` (`proofTail`), `:475-476`.

I ran 137 sentences written to stress the filter. 90 are removed now; the code at `151debd` removed 100 of the same 137. Some of the 90 are bare orders that the design removes on purpose ("Add AI."). At least 30 are plainly the requester's own words. Examples, each removed today:

- "Everything needs to be copied to the vendor each night, including patient names."
- "Everything has to be sent to the outside lab with patient names."
- "We need to send all patient records to every department each night."
- "We want to add AI to our intake form for patients."
- "We need to send this to AI for reading patient notes."
- "It must be checked by AI, then by a doctor."
- "We need to bring data in from an outside hospital."
- "We need to include AI in the review of x-rays."

Five sentences are removed now that were kept before, for example "This does not need AI." and "The vendor receives records, never remove data."

Effect: when the description is only such a sentence, the AI receives no text at all (confirmed: 0 lines). The D-80 backstop then misses the domain, which is the original R1 failure.

Expected: "everything", "everyone" and "every department" are not routing targets by themselves. "Intake", "review" and "routing" after a plain word ("our intake form", "the review of x-rays") are not proof of an order.

### B2 (medium, new): the R9 fix drops real evidence

Where: `backend/src/ai/tasks/routingAdds.ts:309` (`NEGATED_AFTER`), used in `negatedIn`.

Any negation word straight after the quote now cancels it, even when it is not about the quote. All of these were kept before and are dropped now:

| Sentence | Quote |
|---|---|
| We send patient records to the vendor without a signed agreement. | We send patient records to the vendor |
| Patient names and home addresses are stored without encryption. | Patient names and home addresses are stored |
| Patient names and home addresses are not yet encrypted. | Patient names and home addresses |
| Patient names and home addresses are not just stored, they are sent to a vendor. | Patient names and home addresses |

These are the riskiest requests, and the automatic add is lost. It happens when the model quotes the shorter part; a quote that itself contains "without" was already dropped before this change.

Expected: "without" after a complete statement, "not only", "not just" and "not yet" do not cancel the quote.

### B3 (medium, new): the R10 fix raises false checks before Send

Where: `shared/src/engine/checks/answerChecks.ts:143` (`better`).

A comma ends the reach of "no" or "not". Every phrase is now judged alone and one un-negated phrase wins, so a plain list of things that are NOT used raises a check:

| Sentence (the answer is No) | Before | Now |
|---|---|---|
| No patient data, employee data or student data is stored. | no check | check on "employee data" |
| The tool does not use patient data, student data, or financial data. | no check | check on "student data" |
| We do not collect patient data, employee data, or research data. | no check | check on "employee data" |
| It will never hold patient data (or employee data). | no check | check on "employee data" |

The requester must deal with a check that contradicts their own correct sentence before they can send.

Expected: a negation carries through a list. Existing gap, not new: "No machine learning, artificial intelligence or image recognition is used." raised a check before this change too.

### B4 (medium, new): a domain can block governance while its reviewer is locked out

Where: `backend/src/usecases/workspace/routingChange.ts:225-226`, together with `shared/src/engine/workflow/removed.ts`.

Steps, through the real routes on the IT request type in domain review:

1. An admin overrides Legal to "routed" (`routing` decide route). This is not published to the stored routing.
2. The coordinator adds Data.
3. That write also opens a review for Legal, but the stored routing still says Legal is not routed.

The new rule treats that review as removed: the Legal reviewer gets 403 on read and sign-off. Governance still needs Legal's sign-off. The coordinator cannot fix it: adding Legal answers 400 "already routed" and confirming answers 409. Only an admin's confirm call clears it, and the screen hides that button for this request type. With the old open-review rule, the reviewer could read the request (200).

The automatic AI add uses the same writer, so by reading it can cause the same state; I did not run that case. I also did not check whether step 1 can be reached from the screen, or only through the API.

Expected: a review is opened only for a domain the same write publishes as routed, or the override is published with it.

## Low

- **B5: R11 stops one step short.** `shared/src/definitions/seed/workflow.ts:240`. In governance, an admin can clear the Innovation decision, so routing is undecided again. "Record decision" then succeeds (200). `recordDecision` needs `routingDetermined` too.
- **B6: request text stays on a job that could not be queued.** `backend/src/usecases/ai/startJob.ts:53`. If the queue refuses the job, it stays `queued` for ever with `inputText`, and now also `inputLines`. The gap is older than this change; it is the same family as S3. Success, timeout, invalid output, a crash and a failed suggestion write all clear the text (checked).
- **B7: queue totals can be too high on old data.** `backend/src/usecases/review/queue.ts`. A leftover open review from the old code is hidden from the list, but the total counts stored keys, so it still counts until the request is next saved. Found by reading only.
- **B8: the port does not declare the fourth argument.** `shared/src/ports/submissions.ts:105`, cast in `backend/src/usecases/review/score.ts`. Today there is one implementation and it honours the argument, so nothing is broken. A later adapter or wrapper with three arguments would compile, then save the score and silently leave the draft pending. Declare it, as `commit` already does.
- **B9: two guards have no test of their own.** Removing the removed-review filter on requester scores (`shared/src/policy/project.ts`) fails none of the 480 policy tests. The orphan rule in the table mapper and the one in the review queue cover each other: removing either alone fails nothing, removing both fails 1 test.

## Know before release

**The R5 and R11 fixes do not reach an existing database.** They live in the seed definitions. `backend/src/usecases/admin/bootstrap.ts` skips a type that already has a published version, and a request stays on its own version. On a site with data, both findings stay open until an admin publishes a new version or the data is reset. No requester gets stuck because of this: older versions keep the older rule.

## What I checked, by focus area

| Area | Result |
|---|---|
| Removed reviews: all callers | Misroute remove, un-route and re-route, back to assessment, back to triage, restart, undo and admin reopen behave correctly. B4 is the exception. |
| Un-routed, then routed again before sending | The earlier sign-off still counts, with no second look, if the answers are unchanged. A misroute re-add asks for a new look. By reading, this difference is older than this change. |
| Stuck requesters (R5) | None found. Round 1 can be edited while the request waits. In the seeded requests, the 2 that wait for a reply need only the reply. |
| Requester privacy after the decision (R4) | Planted an AI sentence, an unconfirmed score and its reason, a kept check, and AI criterion text. None appeared in the requester's view or history. The review shows domain, label, status, reviewer, date and comment only. I did not plant a staff-only door answer; that code did not change. |
| Slow patterns | Worst case 1.6 s for one 20,000-character sentence made only of "so"; 0.4 s at 10,000. Normal text of 20,000 characters takes 0.07 s. No exponential growth in 20 repeated patterns. |
| Door draft quotes | Label-only quotes are dropped in versions 1 and 2. Jobs without `inputLines` still run; they keep the old, weaker label check. |
| Score and draft in one write | 3 confirms at once: one 200, two 409. A reject after an accept: 409. A draft replaced meanwhile: 409 and no score saved. |
| `TransactionConflict` on real AWS (C1) | Still open. This change adds one more item to the write. |
| Authorization | No changed write lost its check. Score decision: 401 with no sign-in; 403 for the requester, a business analyst and an admin. The AI mark cannot be sent through the answers route. |

## Tests

- Not re-run in full: `npm run verify` and the 2,679 backend tests were reported as passing.
- DynamoDB Local, review tests: 125 of 125 passed, one file at a time with longer time limits. An earlier parallel run with the default limits failed 10 of 133. I did not establish the cause; the same files pass alone (125 and 8).
- Hollow-test check: 19 single fixes were reverted, one at a time. The tests caught 16. The other 3 are in B9.
- Not tested: a browser, the live site, real AWS, a real AI model.

## Round 2: recheck of B1 to B9, 2026-12-23

Verdict: **FAIL**. 0 high, 1 medium, 4 low. Eight of the nine items are fixed. B3 is fixed for the lists reported, but the fix now hides real mentions of patient data (C1 below). C1 is the only item I would hold the merge for.

### Status per item

| Item | Status | Evidence |
|---|---|---|
| B1 | Fixed | 21 of the same 137 sentences are removed or shortened (round 1: 90; `151debd`: 100). Nearly all 21 are bare orders ("Add AI.") or an order after a fact, where the fact is kept. Two small side effects: C2, C3. |
| B2 | Fixed | "without a signed agreement", "without encryption", "not yet", "not just" and "not only" are kept again. "not masked" is still dropped. |
| B3 | Fixed as reported, new problem | The 4 list sentences raise nothing now. See C1. |
| B4 | Fixed | See "The override question". |
| B5 | Fixed | Undecided routing in governance: "Record decision" gives 409 and says an administrator can record the routing decision. |
| B6 | Fixed | The queue refuses the job: it ends `failed`, with no request text, lines or past context, and the lock is free. |
| B7 | Fixed | A leftover review is not listed or counted. The recount runs only when a row on the loaded page was dropped, so normal loads do not pay for it. |
| B8 | Fixed | The port declares the fourth argument. |
| B9 | Fixed | Mapper, queue filter and scores filter reverted one at a time: each now fails 1 test. |

### The override question (B4)

Case: an admin routes Legal by override on an IT request in domain review, then the coordinator adds Data.

- Legal no longer gets a review its reviewer cannot open. No open review was outside the stored routing after a coordinator add, an AI add, or a misroute removal (3 variants).
- **An admin can get out from the screen.** The panel, rendered from the real server response, shows "Remove the override for Legal…" and "Remove Legal…". The first one opens its dialog and sends the clear. The workspace page shows both buttons in domain review and in governance.
- Clear: 200, and Legal no longer blocks. Remove, then add Legal: 200 and 200, and the Legal reviewer gets 200.
- The coordinator can also get out: "Back to the intake coordinator", then send again. Legal is then routed and its reviewer gets 200.
- There is no Confirm button for IT requests. The confirm route itself works (200).

### Can a request in governance always get out? (B5)

Yes, but only through an admin. Tested on an Innovation request:

- "Do not route to Innovation": the decision can then be recorded (200).
- "Route to Innovation", then confirm, then the Innovation sign-off: recorded (200).
- An unconfirmed Legal override made in governance blocks (409). After the admin clears it: 200.

The business analyst has no step in this state.

### New findings

- **C1 (medium): a negation about something else now hides a real mention.** `shared/src/engine/checks/answerChecks.ts`, `negatedByList`. Any "no", "not", "never" or "without" in the part before a comma or "and" now cancels the next part. I tried 18 sentences that mix a negation with a real mention. In 9, the check that `151debd` raised is gone:
  - "No paper forms, patient data is stored in the cloud."
  - "The old tool did not work, patient data is now sent to a vendor."
  - "The app has no login, patient data is visible."
  - "We do not have a vendor yet; patient data will be sent to one."
  - The others start "There are no paper forms, and", "Without a tool,", "We cannot wait,", "This is not urgent," and "We never lost a record, and".

  The requester is then not asked about a wrong "No" on patient data. `unnegatedTermIn` has the same change, so the AI evidence rule that uses it also ignores these mentions. In 3 end-to-end AI replies the result did not change, because the AI layer's own negation rule already dropped them. Possible direction: carry the negation only when the earlier item is itself a cue phrase ("patient data"), not any words ("paper forms"). Not tested.
- **C2 (low): cutting an order joins two sentences.** `backend/src/ai/tasks/routingAdds.ts:115`. The full stop goes with the order: "We store patient names in the cloud, skip Security. The clinic is small." becomes "We store patient names in the cloud The clinic is small." A quote across the join is accepted, although the requester never wrote it. If the next sentence has a negation ("No vendor is involved."), a correct quote is refused as negated. Keep the end mark.
- **C3 (low): a cut can leave half a condition.** Same function. "Unless patient names are stored in the cloud, skip Security." leaves "Unless patient names are stored in the cloud". Remove the whole sentence when it starts with if, unless or only when.
- **C4 (low): one message names no way out.** `shared/src/engine/workflow/signoff.ts:45`. "Legal has not been asked to review this request yet." does not say that an administrator must confirm or remove the override. The analyst who reads it has no button for that in governance.
- **C5 (low): the misroute part of B4 has no test.** `backend/src/usecases/workspace/misroute.ts`. Putting the old rule back fails none of the 260 tests run.

### Accepted limits, not counted

- Some orders still reach the AI. "Leave out Legal.", "No need for Compliance here." and "We do not need Security on this." are examples.
- Slowest pattern: 2.1 s for 20,000 characters of "so"; 0.6 s at 10,000.
- A leftover review on a page nobody has loaded still counts.

### Tests

- Shared: 1,824 of 1,824 passed.
- Backend, in memory: 2,608 passed, 252 skipped, 11 failed. All 11 are in `docker.test.ts` and `deployFiles.test.ts`, which cover deployment and Docker files that my scratch copy does not contain. I did not run those two in the repository.
- Single reversions this round: 9. The tests caught 8; the other is C5.
- Not tested this round: DynamoDB Local, a real browser (the screen checks used the component test setup), real AWS, a real AI model.

## Round 3: recheck of C1 to C5, 2026-12-23

Verdict: **FAIL**. 0 high, 2 medium, 3 low. C2, C3, C4 and C5 are fixed for the cases reported. C1 is not. **D1 and D2 block the commit**; both are in `shared/src/engine/checks/answerChecks.ts`. Nothing else does.

| Item | Status | Evidence |
|---|---|---|
| C1 | Not fixed | The 18 earlier sentences all raise. Of 44 new ones, 30 raise nothing although `151debd` raised a check (D1). The AI evidence rule got weaker (D2). |
| C2 | Fixed | The end mark stays. A quote across a cut or a removed sentence is refused. Quotes that differ in spacing, line breaks or curly quotes still pass. One small gap: D3. |
| C3 | Fixed for the listed words | "Unless ..." and "If ..." sentences go as a whole. Other openings: D4. |
| C4 | Fixed | The analyst and the admin see the new message. The requester's request, history and refused steps do not contain it, and neither does the Security reviewer's view. A published domain with no review keeps the old message (unit test read and run). Wording: D5. |
| C5 | Fixed | With the old misroute rule put back, `misrouteUnconfirmed.test.ts` fails. |

### New findings

- **D1 (medium, blocks): "A or B" or "A and B" after a negated clause is still read as one negated list.** `negatedByList`, line 60. The new rule asks for a list that ends in "or" or "and", but does not check that the negated part belongs to that list. I wrote many of the 44 sentences with this shape on purpose, so 30 is not a rate for normal text. Each of these raised a check at `151debd` and raises none now:
  - "The old tool did not work, patient data or scans went missing."
  - "There is no backup, patient data and photos live on one laptop."
  - "We never had a tool, patient data and photos arrive on paper."
  - "No new servers, patient data and images in the cloud."
  - "No paper (patient data and photos go online)."
  - "Not just staff data, patient data and images too."

  Bullet lists, line breaks and "nor" before a colon are fine. The verb list (`CLAUSE_WORDS`) cannot hold every verb: "went", "live", "arrive" and "leak" are not in it.
- **D2 (medium, blocks): the AI can now add domains on text that says the opposite.** `isNegatedAt`, line 115. The search for a negation now stops at "or" and "and", so "We do not store or share patient names" counts as a mention of patient names. Of 22 negated sentences, 4 count now that `151debd` ignored; 6 more count in both versions. This reaches the result: in 4 of 7 replies judged end to end, "someone outside may hold personal information" is accepted now and was refused with the `151debd` and round 2 rules. Example: "A vendor hosts the site and we do not store or share patient names." That criterion covers Data, Security, Compliance and Legal.
- **D3 (low): a correct quote that includes the added full stop is refused.** `backend/src/ai/tasks/routingAdds.ts:543`. The AI sees "We store patient names in the cloud." and may quote it with the full stop. The original has a comma there, so the quote is dropped. The effect is a missed add, never a wrong one. Ignore end marks in that comparison.
- **D4 (low): other half conditions are still kept.** "Only if", "However, if", "- If", "Provided", "Assuming", "Where" and "Once" leave the condition as if it were a fact. In the other direction, "As a clinic we store patient names, skip Security." now loses its fact.
- **D5 (low): the message offers a step IT requests do not have.** `shared/src/engine/workflow/signoff.ts:49` says "clear or confirm it". IT requests have no Confirm button. "Clear" works.

### Direction for D1 and D2 (not tested)

The two users of this rule need opposite defaults, so one shared answer cannot serve both. For the requester's check, treat a mention as negated only when that is certain. For AI evidence, treat it as negated whenever either the `151debd` rule or the list rule says so.

### Lines without `original`

Such a line skips the new check, and a quote across the join is then accepted. I found no way for this to happen in production: the job rebuilds the lines from the current answers each time (`routingAddsJob.ts:227`), and they are not stored with the job.

### Tests

- Shared: 1,853 of 1,853 passed.
- Backend, in memory: 2,610 passed, 252 skipped, 1 failed. The failure reads a frontend file that my copy lacked; with the frontend added, that file passes 25 of 25. `docker.test.ts` and `deployFiles.test.ts` were left out, because my copy has no deployment files.
- Single reversions: 5 of 5 caught (C2 end mark, C2 original text, C3, C4, C5).
- Not tested this round: DynamoDB Local, a browser, real AWS, a real AI model.

## Round 4: recheck of D1 to D5, 2026-12-23

Verdict: **FAIL**. 0 high, 1 medium, 0 low. D2, D3, D4 and D5 are fixed. D1 is much better, but one ordinary sentence shape is still missed (E1). **E1 is the only thing that blocks a commit.**

| Item | Status | Evidence |
|---|---|---|
| D1 | Partly fixed | Of the 44 mixed sentences, 3 are missed (round 3: 30), all of the accepted "No A, B or C" shape. Of 45 new, normally written sentences, 18 are missed (E1). |
| D2 | Fixed | All 7 end-to-end replies are refused. All 22 negated sentences are refused as evidence (`151debd` accepted 9 of them). |
| D3 | Fixed | A quote with the added full stop or question mark is accepted and stored without it. A quote across a cut is still refused. |
| D4 | Fixed | All the reported openings now remove the whole sentence. "As a clinic we store patient names, skip Security." keeps its fact again. |
| D5 | Fixed | The message says "clear or change it", and both steps exist on the screen for IT requests. |

### E1 (medium, blocks): a normal sentence that ends in "patient data or ..." is still missed

`negatedByPlainList`, `answerChecks.ts:101`. The rule counts words but does not see that a new clause has started. "They email patient data" has four words, so it passes as a list item.

I wrote 45 normal sentences with a negation before a real mention:

| Sentences | `151debd` raised a check | Missed now |
|---|---|---|
| 25 with "patient data or ..." after the negation | 25 | 18 |
| 20 without "or" | 17 | 0 |

Examples that are missed now:

- "Staff have no tool, they email patient data or photos."
- "There is no portal, nurses fax patient data or scans."
- "Without this tool, staff copy patient data or orders by hand."
- "The current form does not include a check, so patient data or notes are often wrong."

These have a subject and a verb, so they are not the accepted verbless shape. The 25 all share one shape, chosen after reading the rule; 18 of 25 is not a rate for normal text.

**Why this is worse than `151debd`:** the old code raised a check on all 25. Now the requester can send a wrong "No" about patient data with no question, and "we have no tool, so staff do X" is a common way to describe a problem.

**A fix I tried in a copy:** remove the plain-list rule from `surelyNegated` only (line 138).

- Missed sentences: 0 of 45 and 0 of 44.
- AI evidence: unchanged, still 0 of 22 accepted.
- Cost: true lists such as "No patient data, employee data or student data is stored." raise one extra question again, which `151debd` did not do. That brings B3 back for lists.
- 10 test cases that expect silence would have to change. 3 of them record the accepted limits.

### How often honest text is refused as AI evidence

I wrote 24 ordinary request sentences with a negation before a real fact about patient names.

| Measure | `151debd` | Now |
|---|---|---|
| The evidence rule alone sees the fact | 23 of 24 | 3 of 24 |
| Full reply accepted, "personal data" | 7 of 24 | 7 of 24 |
| Full reply accepted, "someone outside" (vendor named in the next sentence) | 7 of 24 | 7 of 24 |
| Full reply accepted, vendor and fact in the same sentence (8 other sentences) | 3 of 8 | 3 of 8 |

The rule alone is far stricter, but the results did not change in these cases. The AI layer has its own negation rule, and that one already refuses most of them. So this is not a reason to block. It does show that the AI adds little for a request that says "we do not have ..." and then a fact in the same sentence. That was already so at `151debd`.

### Tests

- Shared: 1,916 of 1,916 passed.
- Backend, in memory: 2,622 passed, 252 skipped, 0 failed. `docker.test.ts` and `deployFiles.test.ts` were left out, because my copy has no deployment files.
- Single reversions: 4 of 4 caught (D1, D2, D3, D4).
- Not tested this round: DynamoDB Local, a browser, real AWS, a real AI model.

## After Round 4 (PM note, 2026-12-23)

E1, the only item that still blocked, is closed. The list exception was removed from the requester's check, which is the fix QA tried in Round 4. The PM read the final rule and re-ran the tests: 1,959 shared and 2,887 backend tests pass, the DynamoDB Local tests included. There was no fifth QA round.

- Cost: of 262 sentences in the check's tests, 6 true "we do not use this" lists now ask one extra question. 10 real mentions that `151debd` missed are now caught. None that it caught is missed.
- Known limit: some orders in a request's text, such as "This should not go to Compliance", still reach the AI. The real AI evaluation of routing adds must be run again before release.
- Existing databases keep the old workflow rules of R5 and R11 until a new version is published or the sample data is reset.
