# QA: UX and AI slices (checks A to K)

Date: 2026-12-15 (local run). Tester: QA agent. Basis: UX-STEP-AUDIT.md (LIST A, LIST B, §8), REQ D-74 to D-77, ARCH-ai-assistance §3.
Method: API probes with the persona header (python urllib, no suite run, no `npm run verify`), and the browser on http://127.0.0.1:5173 (own tab, closed at the end). Expectations were written before each check.

## Verdict: FAIL

Blocker: the requester can read the AI committee summary's "Where the domains differ" and every domain point after Confirm (defect 1). Several should-fix items follow. Most of the new behaviour works as the brief describes (see the check table).

## Defect list

| # | Severity | Defect | Reproduce / evidence |
|---|---|---|---|
| 1 | **blocker** | After "Confirm" on the committee summary, the requester (owner) receives the full summary text, including "Where the domains differ" and all "Points by domain" with the domain quotes. The brief says the requester gets the confirmed text only, never points or differences. | As jamie-doe, `GET /api/submissions/01M9YK8J0P5QXNMGWYYV5RNA1S` (200) returns `view.committeeSummary` containing "Where the domains differ" and all `Security`/`Applications`/`Project Management` points. Confirm was done as bea-lin on ITR-2026-0006. Same text is in the owner's view after the decision. |
| 2 | should fix | Focus after Escape on the "Add IT domains" dialog opened from a kept check ("Add AI…") goes to the routing panel's "Add IT domains…" button, not to the opener. | ITR-2026-0007 workspace (bea-lin). Open "Add AI…", press Escape. `document.activeElement` is the BUTTON "Add IT domains…". The opener is still on screen. |
| 3 | should fix | On a completed domain requirement the "Work on <domain> questions" disclosure starts closed, and the AI brief, "Compared with past requests" and "Draft answers with AI" sit inside it. After a reload a reviewer sees no brief until they open it. | ITR-2026-0001 Security as reviewer-security, after the answer is saved and the page reloaded: `details` "Work on Security questions" open=false; brief text absent from the page text until opened. Expected: the brief visible (E). Needs PM decision: starting state for a complete requirement. |
| 4 | should fix | Governance page still shows "Draft insights with AI" after the summary is confirmed and after the decision is recorded. | ITR-2026-0006 governance after Confirm and after "Record decision": the button is present. |
| 5 | should fix (verify expectation) | The reviewer-legal similar list for ITR-2026-0001 is not empty. It returns ITR-2025-0002 with no Security content. The brief's H expected it empty. Security's own list is empty, while the AI comparisons name ITR-2025-0002. | `GET /api/submissions/01M9YK8HBH0889AD2HZVX2VT5A/similar/domains/legal` as reviewer-legal: 200, 1 item. `…/similar/domains/security`: 200, 0 items. The legal item carries no `domainSignOff`, so no Security text leaks. PM to confirm the intended rule. |
| 6 | should fix | Coordinator and admin cannot save a domain-owned door answer (403), so the brief's check "staff save does not become assignee" can only be verified as a refusal. Policy: `saveDoorAnswers` for `ba`/`admin` is "responsible and workable" (`shared/src/policy/matrix.ts`). | `PATCH …/doors/answers` as bea-lin and as ada-park, Data requirement: 403 both times (with and without `commit`). |
| 7 | should fix (verify) | The `answersSaved` history event for an `answersFinalOnSave` requirement records `commit: false`. A1 acceptance says the audit event records `commit: true`. | history of ITR-2026-0001 after reviewer-data's save: `door.answersSaved` detail `{"requirementId":"data.questions","changedQuestionIds":["tech.dataRequirements"],"commit":false}`. |
| 8 | minor | Reviewer Home heading says "Waiting for you (1)" but the row beneath says "2 requests are waiting for Data review". | Home as reviewer-data (`/home`). |
| 9 | minor | "(0)" empty disclosures are still shown: "Show hidden (0)" in the coordinator's Similar requests panel; "Past requests Data reviewed (0)" on the domain page. | ITR-2026-0007 and ITR-2026-0001 pages. The brief's K list asks for no "(0)" sections. |
| 10 | minor | Jargon in labels: "Found by: words" (kept check and similar requests), "Matched by words and meaning (AI)". | Coordinator workspace, check page. |
| 11 | minor | Routing add error repeats the same sentence in `error.message` and `fieldErrors.domains`; the 409 `blockedBy` repeats its message. | `POST …/routing/add` duplicate domain (400): "Security is already routed." twice. `DELETE …/routing/security` (409): same sentence in `message` and `blockedBy`. |
| 12 | minor | Step 3 of the requester form shows the same "Answer … to continue" error twice (summary and inline), and the "New question … Shown because …" text repeats the question. | ITR-2026-0007 draft step 3. |
| 13 | minor | Requester's request page shows "Summary for the committee: not written yet", an internal section name. | ITR-2026-0007 page as sam-ortiz after sending. |
| 14 | minor | For a moment after "Continue" the title reads "Untitled request" and steps 1 and 2 read "not started"; a reload shows the correct state. Seen once; not reproduced after reload. | sam-ortiz, Continue from step 3 to 4 on ITR-2026-0007's draft. Server data was correct (version 12, correct title). |
| 15 | minor | Under the check page's "Found by: words", "Not needed (3)" and the check "Change" wording are fine; noted only for K. | n/a |

Known issues, seen and not new: AI quotes glue the question label to the answer ("What is the name of your request?: …", "Will this request involve Protected Health Information (PHI)?: Yes", governance quotes). "There was nothing to suggest." was not seen. The decision date has one help line on screen.

## Checks A to K

### A. Requester, new IT request (sam-ortiz) on screen: PASS with defects 12, 13, 14
- Expected: no start page between Home and the first question. Result: "Start an IT request" opened `/new/itRequest` directly. PASS.
- Expected: step bar "Your request | Outcome | IT services | Design and data | New work, AI and effort | Check". Result: exact. PASS.
- Expected: "Anything else the reviewers should know?" is the last question on Outcome, optional. Result: last question on page 2, optional. PASS.
- Expected: Unsure note once at the top of each routing page. Result: "Choose Unsure if you do not know. A specialist will check." appears once per routing page. Help texts were collapsed and not opened, so per-question help was not checked. PARTIAL.
- Expected: browser Back after Start does not leave a second draft. Result: drafts before = 1 (visitor badge). Start created one "Untitled request" draft (API count 5 after, 4 before). Back landed on Home and created no second draft. PASS.
- Expected: "machine learning" in the description plus AI "No" gives "Check these answers before you send" with Send held. Result: heading "Check these answers before you send", "1 check needs your answer. Send waits until each one has an answer.", button "Answer 1 check to send" disabled. PASS.
- Expected: "Change my answer" goes to the question and back. Result: opened step 5 with "Back to check your answers". Returned to the check. PASS.
- Expected: "No is right" releases Send. Result: "Send to 6 IT domains". PASS (label as A11).
- Expected: no double full stop. Result: the sentence reads "…pilot”. You answered No to “…”. Is No right?" PASS.
- Expected: Sent page and request page show one list "IT domains working on this: k of n signed off", open, each row with status in words and "Why:". Result: request page "IT domains working on this: 0 of 6 signed off", six rows, "Not started", each "Why:". "Not involved (3)" closed. PASS. Sent page: "Who has it now: The IT domains", "at the same time" once. PASS.
- Expected: no "(0)" empty disclosure on the requester page. Result: none. PASS (see defect 13).
- Expected: "Who has it now" the same on Home, Sent and request page. Result: Home rows show no holder text. PASS.
- Steps (clicks and required fields, Home to sent): **27**, against 21 in §8. Breakdown: Start 1; page 1 five (name, problem, owner field, owner pick, Continue); page 2 four (three fields, Continue); page 3 five (two radios, two follow-ups the audit did not count, Continue); page 4 six (three radios, PHI follow-up, application type, Continue); page 5 four (three radios, Continue); check release 1; Send 1. Plus one Continue on page 3 that failed because follow-ups were unanswered, and an optional "Change my answer" detour (2 clicks). The four follow-up answers and the check release add up the gap.

### B. Requester privacy (API): PASS
- sam-ortiz on ITR-2026-0001 (own): `GET /submissions/{id}` 200. No brief, comparison, insight, kept-check, similar or staff-history keys. `history`: 2 entries, own actions only. `ai-suggestions`: `{"items":[]}`. `/workspace` 403, `/committee-summary` 403, `/domains/data` 403, `/follow-ups` 403, `/similar` 403.
- jamie-doe (not the owner): every probe 403 (`submissions/{id}`, doors, similar, suggestions, history, workspace, summary, domain, follow-ups). PASS.
- Sent request (ITR-2026-0007) as owner: view keys contain no brief or staff items. PASS.
- Committee summary as owner after confirm: FAIL (defect 1).

### C. Domain reviewer (reviewer-data, ITR-2026-0001): PASS with defects 3, 4
- Persona "/" lands on the Domain queue (`/domains`). PASS.
- Home (`/home`): "2 requests are waiting for Data review" with "Open the Data queue". The header says "Waiting for you (1)" (defect 8). PARTIAL.
- Domain page: "Not for Data? Flag as misrouted…" sits inside "Why Data was asked". PASS. "The request (22)" label. PASS. No tick box (0 checkboxes). PASS. No "Mark answered" and the text "Saved as you go. Only staff can read these answers." on the requirement. PASS on the completed requirement, where the line was not visible in the closed disclosure; for Security it is visible. PASS.
- First save makes the reviewer the assignee without "Assign to me": Security as reviewer-security, typed one answer, blurred. The page shows "Assigned to you." without reload, "Assign to me" gone. Data was done by API (see D). PASS.
- Work on section stays open after the last required answer: Security `details` open=true after completion. PASS (A3). Data's section starts closed because it was already complete on load, which is the starting state (defect 3 covers the brief visibility).
- "Sign off for Data" alone: one click, page then reads "Signed off by Dev Patel on December 15, 2026." with "Withdraw sign-off…". PASS. Focus after sign-off not checked.
- "Withdraw sign-off…" with reason: reason field, "Withdraw sign-off on ITR-2026-0001", page then "Withdrawn by Dev Patel on December 15, 2026: QA test: withdrawn to check the withdraw path". PASS.
- "Not needed for this request (n)" line: not seen (only one requirement per domain). NOT CHECKED.
- Steps queue to signed off: Data with the answer already saved = **2** (open row, sign-off). Fresh one-question domain (Security) = **3** (open row, answer, sign-off). Against 8 before and target 4–5. PASS.

### D. Authorization (API): PASS with defect 6
- reviewer-legal on Data: PATCH answers 403; sign-off 403; `PUT assignee` 403. PASS.
- reviewer-security POST misroute flag on Data 403. PASS.
- sam-ortiz sign-off on Data 403; PATCH answers 403. PASS.
- bea-lin and ada-park PATCH Data answers 403 (defect 6). Expectation "does not become assignee" could not be exercised by a save.
- reviewer-data first save 200 (`answersFinalOnSave` true, `assignedToMe` true, version 1). History `reviewAssigned` `detail.automatic: true`. PASS.
- "Already assigned review not taken over by another reviewer's save": NOT CHECKED. Only one Data reviewer persona exists.

### E. Domain brief (reviewer-security, ITR-2026-0001): PASS with defect 3
- Context line: "Drafted from this request and past requests Security reviewed. You can open: ITR-2025-0002 … Open." No unseen count. PASS.
- Brief items: "Drafted by AI, not checked" and a quote "From this request: …" each. PASS.
- "Compared with past requests (3)" opens to items naming ITR-2025-0002 with a quote from each side. PASS.
- "Add to my sign-off note": text went into the comment box; nothing signed or saved (page reload showed an empty comment). PASS. Usable while blocked: NOT CHECKED (it was enabled).
- "Dismiss" persists after reload (PHI point gone; three points remain). PASS.
- API: requester `ai-suggestions` empty (200). reviewer-legal `ai-suggestions` empty (200). PASS.
- Brief item accepted or edited: 400 `VALIDATION` "This is a note, not an answer. It can only be dismissed." for accept and edit. PASS.
- Defect 3: the brief is hidden under the closed "Work on" disclosure after a reload once the requirement is complete.

### F. Coordinator (bea-lin): PASS with defects 2, 11
- Queue "With IT domains" row ITR-2026-0003: "Every IT domain has signed off. Ready for governance." PASS. ITR-0001 "Waiting for the domain reviewers". PASS.
- ITR-2026-0005 workspace: "The request" first in the main column. PASS. No nine empty domain sections; "IT domain needs (0)". PASS. "Nothing yet in: More information, Governance decision." one line. PASS. The privacy line is absent. PASS.
- Routing: one "Add IT domains…" button; "Not routed (9)" closed. PASS. "Similar requests" panel under Routing. PASS.
- Add two domains (Legal and Innovation) with one reason in one dialog: steps = open 1, ticks 2, reason 1, confirm 1 = **5** (audit target k+3 = 5). Result "3 routed, 6 not routed"; both rows "Changed by hand by the intake coordinator … Overridden by Bea Lin." PASS.
- Escape cancels: the dialog closed. Focus returned to "Add IT domains…" for the kept-check dialog (defect 2). PARTIAL.
- Kept check on ITR-2026-0007: panel "Answers the requester kept", "1 to look at", "Add AI…", "Dismiss". PASS. "Add AI…" opens the dialog with AI ticked. PASS. Reason, "Add AI": page showed "AI added. This check is closed." The kept check left the panel in the same act. PASS. Steps = open 1, reason 1, Add 1 = **3** (audit C2 triage 4 → 3). PASS.
- ITR-0007 routing after add: "7 routed, 2 not routed". AI routed with reason. PASS. Reviewer-ai queue not checked in UI (API only below).
- API: coordinator DELETE routing on a routed domain 409 `WRONG_STAGE`: "Routing can only be changed at the stage \"With the intake coordinator\"." (no stage id). PASS. Requester and reviewer POST routing/add 403. PASS. Admin duplicate add 400. Coordinator duplicate add 400 (defect 11).
- Reviewer-ai queue after add: NOT CHECKED in the UI.

### G. Governance (bea-lin, ITR-2026-0006): PASS with defects 1, 4
- Summary "Where the domains differ" first, with a quote from each side. PASS.
- "Points by domain" with sign-off state beside each heading ("Security — Signed off"). PASS.
- No decision, recommendation or score wording from the AI. PASS (the "Fine to proceed …" text is a quote).
- "Confirm": one click, no dialog. Confirmed view "Confirmed", "Confirmed by Bea Lin, today 10:08 PM.", structure kept. PASS. "Draft insights with AI" still shown (defect 4).
- Requester: confirmed TEXT only: FAIL (defect 1).
- Decision: date input value 2026-12-15 (today), editable. The find-tool label showed a stale value; the input was checked by JS. Recorded: body DEC, decision Approved, "Decided", "The decision for ITR-2026-0006 was recorded. The submitter can now read it." Steps = Confirm 1 + body 1 + decision 1 + Record 1 = **4** (audit G1 after B5 = 4). PASS.
- API 403 for requester `sam-ortiz` on the summary (the requester is jamie-doe). Reviewer-security 403 on the summary. PASS.

### H. Similar requests (bea-lin, ITR-2026-0001): PASS, expectation mismatch on reviewer-legal (defect 5)
- ITR-2025-0002 listed with "Decided: Approved with conditions". PASS.
- "Not similar" then "Undo" on screen: "Hidden: ITR-2025-0002 …", "Show hidden (1)", then Undo restored it. PASS.
- Requester similar 403 (API). PASS.
- reviewer-legal list on it: 1 item, no Security text. Expected empty: MISMATCH (defect 5).

### I. Export: PARTIAL
- API `POST /api/audit/exports` (scope request, format pdf): sam-ortiz 201, bea-lin 201, jamie-doe (not the owner) 403. PASS.
- UI "Export to PDF" was visible on the request and workspace pages but was not clicked. "One domain list, same wording" not checked in the exported file.

### J. Keyboard and reading: NOT CHECKED
- No Tab-only walk was done on the check page, the domain page or the Add dialog. Visual notes only: the decision date help is one line; the Add dialog's reason wording is clear; the "Found by: words" label is jargon (defect 10). Focus behaviour was checked only for Escape (defect 2).

### K. Other, and leftover wording
- Not found: "Mark answered", "With the intake team" beside "With IT domains", "Which IT domains are involved", a tick box, "triage" in any page text, "Nothing is waiting for you" for a reviewer with work.
- Found: defects 4, 8, 9, 10, 11, 12, 13.

## Steps against the audit

| Task | Audit §8 today | Measured | Note |
|---|---|---|---|
| R1 requester Home to sent | 21 | 27 | 4 follow-up answers (hosted, outside scope, PHI, application type) the audit did not count, 1 check release, 1 Continue that failed on follow-ups |
| C1 coordinator add 2 domains (triage) | 8 (after B4: 7) | 5 (add dialog) | one dialog, one reason |
| C2 kept answer, triage | 4 (after A10: 3) | 3 | open, reason, Add |
| D1 reviewer, fresh 1-question domain | 8 (after LIST A: 5) | 3 | open, answer, sign-off |
| D1 reviewer, Data already answered | 8 | 2 | open, sign-off |
| G1 governance: decision | 5 (after B5: 4) | 4 | Confirm, body, decision, Record |
| G0 send to governance | 5 | not measured | |

## Data I created (for reset)

Made-up data only. Nothing real.
- Requests: ITR-2026-0007 "QA test: visitor check-in machine learning pilot" (id 01M9YKKHEKHW8T829FFX5MSAMC), sent to 6 domains, AI added by hand. One draft "Untitled request" (id 01M9YM2E3F02XCNFMQ7K4TN01E, owner sam-ortiz). Delete or reset both.
- ITR-2026-0001: Data answer saved ("Made-up QA answer: nightly extract of synthetic visit counts") by reviewer-data, now assigned to reviewer-data. Data sign-off signed then withdrawn (reason recorded). Security answer saved ("Made-up security risk: low, synthetic test data only") by reviewer-security, now assigned to reviewer-security. One brief point dismissed (PHI). "Not similar" on ITR-2025-0002 then Undo (history has both). Export audit rows from sam-ortiz and bea-lin.
- ITR-2026-0005: Legal and Innovation added (reason "QA test: licences may need a legal check and an innovation review."). Now 3 routed.
- ITR-2026-0006: committee summary confirmed; decision recorded as DEC / Approved / 2026-12-15. Status now Decided.
- One refused write attempt was logged only by the server: none wrote data.

## Not checked, and why

- Keyboard-only walk (J): not done, time. Only Escape focus was checked.
- Reviewer-ai queue after the AI add: API only, not in the UI.
- "Not needed for this request (n)": no domain with several requirements in this data set.
- Another reviewer's save not taking an assigned review over (D): only one Data reviewer persona exists.
- Brief "Add to my sign-off note" while sign-off is blocked (E): only tested while enabled.
- Export file contents (I): not opened.
- Per-question help text under the routing questions (A): collapsed, not opened.
- Governance "Send to governance…" and the Next steps links (G0): not tested, no request in the right stage was driven through.
- Misroute flag, "Back to the intake coordinator", Disqualify, "Request more information": not touched; writes outside this slice.
- No AI button was pressed by QA. "Draft answers with AI" and "Draft insights with AI" were left as the PM set them.
