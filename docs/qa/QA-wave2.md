# QA: wave 2, the coordinator page and the leave warning on the review page

# Final verdict: `9f062c9`

**PASS. Safe to go live.** H1, the only "stop", is fixed. Date: 2026-12-24.

Only the change of this commit was checked, in the hosted build in Chrome with made-up data. Everything else rests on the third look at `6c51b00`.

- **H1 fixed.** With words typed in a foot step or a domain step, Details closes by Close and Escape at 1440 and 390, and by a click beside it at 1440 (at 390 the box fills the screen). The words stay and the focus is on "Details". A step pressed inside says "Close Details, then send or cancel the open step."
- **Words typed inside Details:** closing is refused; Cancel, then Close leads out. After a colleague's change, Reload is in the box, Details opens again with the words, and the step then goes through.
- **Words left behind:** Details opens and closes, the line stays, "Delete it" works.
- **Focus:** on the done note after "Back to the intake coordinator" and after "Reopen". On its own button after Export to PDF, then on "Details" when closed. On "Details" after Move is cancelled. On the title of the next page after a link.
- **H3 fixed:** the leave warning names the message, the reason, or both, as is true. **H6 fixed:** the box is locked while sending; after a failure the words are there and can be changed. **H8 fixed.**
- **Tests:** 43 files, 480 tests pass, 2 workers.

Accepted for later: H2, H4, H5, H7, H9, and one more:

- **H10.** Cancel or Escape while a step is being sent deletes the words, but does not stop the send. If the send succeeds, the done note says so. If it fails, nothing is said and the words are gone. It needs a slow connection, a Cancel and a failure together.

No other way to get stuck is known. The other ways to lose words are H2 (administrators only) and leaving the page after the warning.

## After this verdict: `8f53fa8` (note by the PM, not by the reviewer)

The project's browser checks found two more faults on `9f062c9`; both are fixed in `b8f94f2`.

- After Reload with words typed inside Details, the box was drawn but hidden from screen readers, with the focus behind it. The words were not deleted. Built app: 0 of 5 reachable before, 40 of 40 after.
- The confirm button of Undo was not the normal red.

Browser checks on `8f53fa8` (coordinator, dialogs, review page): 146 of 147. The one failure was in the check itself; corrected, it passes 10 of 10. The reviewer has not looked at this last fix.

---

# Third look: `6c51b00`

**Verdict: FAIL. Not safe to go live yet.** One fault must be fixed first (H1). G1 to G10 are otherwise fixed.

Checked in Chrome with hosted builds, made-up data and a scripted AI, against live `2b6c271`. Date: 2026-12-24. Server, shared and infra code are the same as live (empty diff).

## Stop: fix before going live

**H1. With a typed reason on the page, the Details box can be opened but not closed.**
Steps: open "Request more information…" (or any other step), type a word, press "Details" to look at the history or a file. Press Close.
What happens: "Send or cancel the open step first. What you wrote in it is kept." The step is behind the box, where it cannot be reached. Close, Escape and a click beside the box are all refused. The only ways out are the browser's back button or a page reload, and both lose the words. Seen at 1440 and 390.
Expected: the box closes. The guard should refuse only when the typed step is inside Details itself. This was already so on `a200bea`; the second look missed it.

## Later

- **H2.** Admin editor: a conflict on the question text is shown. Before answering it, change another box of the same question. The words of the first conflict are gone, without a word; "Reapply mine" then sends only the second change. Live does the same.
- **H3.** The leave warning for a message alone says "Your reason and your message are not saved."
- **H4.** Reload reopens "Undo" with its words, also when the server no longer allows the undo. Pressing it can only be refused; Cancel works.
- **H5.** An add went through but its answer was lost. Pressing again says "Legal is already routed" and offers no Reload. Cancel works; the page shows the old state until it is loaded again.
- **H6.** Words added to a box while it is being sent are deleted when the send succeeds.
- **H7.** Slow Reload, then Cancel, then a new step typed before the page is back: an empty box "Your words, so that you can copy them" appears and the new step is closed. Its words are kept in the line.
- **H8.** After "Delete it", "Open or delete the words above first" stays, with nothing above it.
- **H9.** At 390 the line "Your reason for adding … is not sent" appears below the screen. The later refusal is in view.

## G1 to G10, each done again

| | Result |
|---|---|
| G1 | Fixed. Refused with words in a step, also for "Send to governance"; an empty open step does not hold it back |
| G2 | Fixed. In domain review the removed domain is an add, and the server takes it |
| G3 | Fixed. Reload is in the box, Details opens again with the words, and the step then goes through |
| G4 | a) fixed: refused before it starts. b) fixed. c) no words lost, but see H7 |
| G5 | Fixed. Each domain keeps its own words; the line, "Open it" and "Delete it" work |
| G6 | Fixed: "Jamie Doe cannot read your reason." |
| G7 | Fixed at 390 |
| G8 | Said inside the box now, but it made H1 plain: there is no way out |
| G9, G10 | Fixed |

## What passed

- **Words:** never in another step, domain or request. Kept through a refusal, a 409, Reload, a changed choice, a stage changed by a colleague (offered to copy), a lost answer, and signing in again. After Leave they are gone.
- **Every offered button:** each one pressed on a fresh copy of the data, as coordinator and as administrator: 475 presses on requests in triage, more information, assessment, domain review, governance and disqualified, new and older types, and on requests made by the live version. The server refused none. "Send to governance" with a chosen body also works.
- **Admin, two windows on the same thing:** question text, contact of an IT domain, sponsor form (also when the other person makes the sponsor inactive), sponsor contact. Typed words stay, the other's value is said before yours replaces it. "Reapply mine" with another save on its way: 10 of 10 right.
- **Review page and queues against live:** 28 screens (reviewers, coordinator, administrator, requesters; reviewer and coordinator screens also at 390): same words, same buttons, same pictures to the pixel. The review page asks before leaving with a comment.
- **"What the IT domains need":** Waive and undo of the waiver, also beside an open step whose words stay. "Draft answers with AI" is off for coordinator and administrator, with the reason beside it.
- **A disagreement found by AI** (the mark was put into the test data by hand): says "Found by: AI", and an add closes it.
- **Tests:** 86 files, 1076 tests pass, 2 workers.

## Not checked in the third look

Move to another version (one version only). A decided request: the sample data has none. Outside forms and documents in "What the IT domains need": the sample has none on this page. An AI that finds a disagreement by itself. Pressing sign off on the review page. Two administrator accounts (two windows of one). Real AI, a real screen reader, other browsers, the project's browser tests, axe, the PDF, the guide.

---

# Second look: `a200bea` and `6a70f07`

**Verdict: FAIL. Not safe to go live yet.** Three faults must be fixed first (G1 to G3). They are in the page; the server needs none.

Checked in Chrome with hosted builds, made-up data and a scripted AI, against live `e452c40`. Date: 2026-12-24. The main check was on `a200bea`. On `6a70f07` only its addition was checked, and G1 to G4 were repeated there. Server, shared and infra code are the same as live (empty diff).

## Must be fixed before going live

**G1. The request is sent while a removal is still open, and the removal is not done.** (Also on `6a70f07`.)
Steps: ITR-2026-0002 in triage. Press "Remove Security…", type a reason, do not press "Remove Security". Press "Send to domain review".
What happens: the request is sent at once, with Security still on it. The reason is gone, no question is asked, and sending cannot be undone. Expected: "Send or cancel the open step first", as for the other steps. The foot's button for a step without a box (`AppStepFoot`, `press`) does not ask whether another step is open.

**G2. During domain review an IT domain that was removed cannot be put back.** (Also on `6a70f07`.)
Steps: remove Applications / Portfolio in triage and send. In domain review press "Take back…", type a reason, confirm.
What happens: "Routing can only be changed at the stage With the intake coordinator." It is refused every time. The domain is also no longer under "Not needed. Add one". The live page offers it under "Add IT domains…", and the server accepts that add. The same happens after a removal because of "not for them". The only way left is to send the request back to the coordinator. Expected: in domain review offer the domain as an add, and no "Take back…".

**G3. A step in Details that fails because of a colleague's change has no way on that keeps the words.** (Also on `6a70f07`.)
Steps: Details, "Back to the intake coordinator…" or "Reopen…", type a reason. A colleague changes the request. Confirm.
What happens: the box says "Close this and reload". Close is refused ("Send or cancel the open step first"), Escape too, and Reload lies behind the box. Only Cancel works, and it deletes the reason. Expected: Reload inside the box, or Close allowed.

## Should be fixed soon: typed words

**G4. "What you typed in the open step comes back with it" is not always true.**
a) Type a message in "Request more information…". A colleague changes the request. Press "Assign to me": it is refused with this sentence. Press Reload: the message is gone. (Repeated on `6a70f07`.) Only a step that failed itself keeps its words.
b) A step fails, you add words, then press Reload: the older text comes back, without the words you added.
c) Reload is slow: words added while it loads are lost, and so is a message typed in another step.

**G5. A reason typed for one IT domain appears for another.**
Steps: press Legal, type, press Data, press Legal again to take it off. The box now asks "Why should Data review it?" and holds the reason typed for Legal. If sent, the requester reads it under Data. Going from Legal to nothing to Data starts empty, as it should.

**G6. "Then Jamie Doe can read your reason" is not true for "Take back…" and "Back to the rule…".**
After sending, neither reason is on the requester's page nor in the data of the requester or the reviewer. For Add and Remove the sentence is true when the change is still there at the send.

## Small

- **G7.** At 390 wide, "Send or cancel the open step first" is below the screen (at 1020 of 844) when an IT domain is pressed. At 1440 it is in view. Failures are in view at both sizes.
- **G8.** With text typed in the page, Details opens and its steps are refused behind it. The sentence is now also said in the box when Close is pressed.
- **G9.** A disqualified request still shows "The answer and the text disagree" with "Keep No".
- **G10.** After "Assign to me" the keyboard is at the top of the page.
- **G11.** An open page does not notice by itself that a colleague changed the stage. The next press is refused, nothing is done twice, Reload shows the new state, and the words are offered to copy when the step is gone.
- **G12.** The message for follow-up questions is lost without a question when you leave by a link. This code is the same as live.
- **G13.** Admin editor: "Keep theirs" pressed before "See theirs" shows the old text, not theirs, and each later change to that field is a conflict again until the page is loaded again. Nothing is overwritten. Live does the same.

## F1 to F17, each done again

| | Result |
|---|---|
| F1 | Fixed. "Sam Ortiz can read your reason. Lena Fox cannot." Both true |
| F2 | Fixed |
| F3 | Fixed for failures and 409, at 1440 and 390. A refusal at 390 is still out of view (G7) |
| F4 | Fixed for Add and Remove. Not true for the two new steps (G6) |
| F5 | Fixed for the plain case. See G4 for the others |
| F6 | Fixed: the same domain off and on keeps the words; Details cannot be closed with typed text. That made G3 |
| F7 | Fixed: triage after return, more information, disqualified |
| F8 | Fixed |
| F9 | Fixed: "Bea Lin asked", date and message; title "Waiting for Jamie Doe" |
| F10 | a) works in triage, never in domain review (G2). b) fixed. c) fixed; only a keyword check was seen |
| F11 | Partly (G8) |
| F12 | Fixed: "Sending…", other steps do not open |
| F13 | Fixed |
| F14 | Fixed in words ("until something else happens"). The requester's change was not repeated |
| F15 | Fixed |
| F16 | Fixed |
| F17 | Not fixed on `a200bea`. Fixed on `6a70f07` |

## The addition in `6a70f07`

- **Who joins or goes:** the sentence and what the server stored were the same in all 11 changes tried: Remove (4, one of them "not for them" in domain review), Back to the rule, Take back (3), add at a disagreement (2: alone, and with Data already there), add in domain review. Project Management joined, went, or stayed away because it had been removed by hand. The one difference is G2: "Take back" in domain review promises a change that is refused.
- **Leaving with an answer that failed to save (older type):** asks once by link, menu, page header and the browser's back button; while it retries, after it gave up, and without a network. Stay keeps the text, Leave leaves. Saved typing never asked, also when leaving at once, and was on the server. After "Try again" the text can be left. A failed answer does not block "Request more information…" or "Disqualify…"; with both unsaved one question names both.

## Also passed

- **"X joins too" before an add (`a200bea`):** 7 adds, one and two domains, Project Management there already, chosen itself, removed by hand, and another domain removed. Same as the server each time. Older types use another panel, which says nothing about joining.
- **Kept words:** never in another step or another request. Empty after Cancel. Offered to copy when the step is gone.
- **Reopen** (administrator): works, the requester reads the reason. **Follow-ups:** propose, approve, send; the requester reads the message. **Waive** in "What the IT domains need": works, only the intake team reads the reason, as it says; undo is offered. **Upload:** the file is added, and the next step on the same page works.
- **Admin editor, two windows in the same field:** the second person's words stay while typing, the conflict is said, "See theirs" and "Reapply mine" did the right thing 9 times of 9. Changes to different questions were both kept.
- **Requests made by the live version:** 12 opened, no error. **Tests** on `6a70f07`: 59 files, 754 tests pass, 2 workers.

## Not checked in the second look

Carrying out Move to another version (only one version exists; the box and its required fields were seen). Outside forms, documents and answers inside "What the IT domains need". A check found by AI. Two different administrator accounts (there is one; two windows were used). The sponsor pages. The known "Reapply mine" fault, 1 in 25, did not appear. Real AI, a real screen reader, other browsers, the project's browser tests, axe, the PDF, the guide.

---

# First look: `6ccea45`

**Verdict: FAIL. Not safe to go live yet.** Three faults must be fixed first (F1 to F3). They are small changes in the page; the server needs none.

Checked: commit `6ccea45` against the live version `e452c40`, both as hosted builds, side by side, in Chrome, with made-up data and a scripted AI. Date: 2026-12-24.

## Must be fixed before going live

**F1. The sentence before "Remove Legal" is false, and the reason goes to the requester.**
Steps: ITR-2026-0001. Legal says it is not for them. As the coordinator press "Remove Legal…".
The page says: "Takes Legal off this request. Lena Fox can read your reason."
What happens: Lena Fox can no longer open the request ("This page is not available to you"). The requester, Sam Ortiz, reads the reason on the request page, under "Not involved": "Changed by hand by the intake coordinator (not route to Legal): …". The same text feeds the requester's PDF (read in the code).
Expected: name the requester, not the reviewer. For "Keep Legal" the sentence is true: the reviewer reads the reason. The requester's data holds it too, but no page shows it.

**F2. A coordinator can no longer take over a request that a colleague has.**
Steps: assign ITR-2026-0007 to Ana Shah. Open it as Bea Lin.
Live version: "Assigned to Ana Shah", with "Assign to me" beside it, and it works. New page: only the text. The button is not in Details either. When a colleague is away, nobody can take the request. (`WorkspaceLoaded.tsx`: the button is drawn only when nobody is assigned.)

**F3. A step that failed is reported where nobody sees it.**
Steps: a request with 8 IT domains, in triage. Scroll the work pane down. Make the send fail (server error). Press "Send to domain review".
The message "That did not work." is drawn at the top of the pane, out of view, at 1440 x 900 when the pane is scrolled and at 390 always. The button looks as before, so the coordinator thinks it was sent. "This request changed. Reload…" and "Send or cancel the open step first" use the same place. The second was measured out of view at both sizes. Expected: say it beside the button.

## Should be fixed soon

**F4. "Nobody is told until you send it" leaves out who reads the reason later.**
Steps: in triage add Legal with a reason, then send. Jamie Doe reads "Why: Changed by hand by the intake coordinator (route to Legal): (your reason)" on the request page. A removal is read under "Not involved". Expected: "Nobody is told until you send it. Then Jamie Doe can read your reason."

**F5. The typed message is lost by the step the page advises.**
Steps: open "Request more information…", type a long message. A colleague changes the request. Press the button. The page says "Close this and reload" and "Nothing you did was lost". Press Reload: the message is gone, without a warning. The architecture says "Typed text stays".

**F6. More ways to lose a typed reason without a warning.**
a) Add an IT domain, type the reason, press the same domain again to change the choice: the reason is gone.
b) Details, "Back to the intake coordinator…", type, press Close: the reason is gone.

**F7. IT domains are said to be "Waiting" when nobody waits.**
A disqualified request shows "Waiting, today" for every IT domain. A request sent back to the coordinator shows "Waiting, 59 days", though it is the coordinator who has it. The same happens while the requester has the request.

**F8. "Sends it to Security, … today" also names an IT domain that has signed off already.**
Steps: ITR-2026-0002, back to the coordinator, then send again. Security keeps its sign-off and is not asked again.

**F9. While more information is asked, the page does not say what was asked or by whom.**
The approved mock-up has "Bea Lin asked" and the message. The page has an empty pane. The title line says "Waiting for you" to the coordinator, and the foot says "Waiting for Jamie Doe". The message is only in Details, History.

**F10. Three things of the live page are gone.**
a) Taking back a removal. Live: "Remove the override for Architecture…" returns it to the rule. New: it can only be added by hand, and the requester then reads "Changed by hand".
b) Why an IT domain was not asked. Live: the list "Not routed (6)", in every stage. New: only after pressing a domain to add it, so not at all in governance and after the decision.
c) Who found a disagreement: "Found by: AI" or "Found by: a keyword in the answer". A check found by AI is now not marked as such (read in the code; only a keyword check was seen in the browser).

## Small

- **F11.** With a typed reason in the page, "Back to the intake coordinator…" in Details does nothing that can be seen: the explanation is behind the box.
- **F12.** The send button does not show that it is busy. Two presses send two requests (the server refuses the second), and "Disqualify…" can be opened meanwhile.
- **F13.** Escape in "Undo …" leaves the keyboard at the top of the page. The other steps return to their button.
- **F14.** "You can undo this" is true only until something else happens. When the requester has changed one answer, undo is refused.
- **F15.** After "Added Data. The check could not be closed: press Keep No.", Keep No says "The IT domains did not change."
- **F16.** After an undo the foot says: You took the step "Disqualify (undone)". History says "Routing ai checked".
- **F17.** Older types with a form: when a save fails and the coordinator leaves by a link, the answer is lost without a warning. The live version does the same; the architecture (ADR-S7) asks for the warning.

## What a tired coordinator would misread or miss

| State | Notes, three at most |
|---|---|
| The answer and the text disagree | 1. The full question squeezes the quote into a narrow column; the left pane calls it "Nonpublic data". 2. "Add Data…" and "+ Data" are both offered, and only the first closes the check. 3. Four "Add" buttons: the first closes the check, so the other three must be found again below |
| Not for them | 1. The sentence (F1). 2. "Unavailable: 9 things to finish first" beside "First, decide about Legal" reads as more work for the coordinator |
| Triage | 1. "Waiting, 59 days" after a request came back (F7). 2. A domain that a person removed looks the same as one the rules did not need |
| More information | 1. Nothing says what was asked (F9). 2. "Waiting for you" (F9) |
| Domain review | 1. The underlined reasons are the loudest thing in a row; the state is small and grey. 2. The rows do not say who has the review; it is behind the name |
| Governance, decided | 1. The decision is not on the page in one line, as designed; it is in a closed fold. 2. Bodies are letters only (DEC, EAC, TISG) |
| 390 wide | 1. The button is after every IT domain, not always in view. 2. Failures are off the screen (F3) |
| Keyboard | 1. With 9 IT domains the last button of the foot is the 47th stop |
| Screen reader | After each step the focus goes to the done note ("Disqualify: done."). Good. A pressed reason says where it is marked. Good |

## What passed

- **Sentences that are true:** Request more information, Disqualify, Undo, Back to the intake coordinator, Send to governance (goes to the body that was chosen, and the requester is not told which), add in domain review (the requester reads the reason). Checked on the requester's page.
- **Typed text is kept** with a server error, no network, a lost answer, a 409 before Reload, end of the session and sign-in again, a resize between 1440, 800 and 390, and a second step (refused).
- **Leave warning:** link, menu and back button ask first on both pages. Stay keeps the text. On the review page: comment, an answer that failed to save, and the reason of a flag. After signing off there is no warning.
- **Rights:** requester and reviewer get "This page is not available to you", and without sign-in the sign-in page. The server, shared and infra code of the two versions is identical (empty diff), so the API answers cannot differ. They were not compared again one by one.
- **Settle, add, AI:** a check with one or more after it, a failed close, several domains with one reason, Project Management joining. AI adds are marked. With AI off or failing the page is complete and says so.
- **Older types:** form, carried answers, confirm routing, two forms, follow-ups fold, Back to assessment.
- **Live data:** 11 requests made by the live version opened, with every fold opened. No error.
- **Sizes:** the button is in view at 1440 x 900, 1366 x 768 and 1024 x 660, also with an open step. No sideways scroll at 1024, 390 and 320.
- **Tests:** 59 files, 757 tests pass (Workspace, DomainReview, routing, reviewer, layout, request, domainFacts), 2 workers.

## Not checked

Real AI. A real screen reader (only focus and live regions were recorded). Browsers other than Chrome. The browser tests, axe and the full test run. The opened PDF. Reopen and Move to another version were seen in Details and not carried out. Sending follow-up questions. The fold "What the IT domains need" was opened and not used. Uploading files. Whether a colleague's change of stage reaches an open page. Commits after `6ccea45`. The guide.
