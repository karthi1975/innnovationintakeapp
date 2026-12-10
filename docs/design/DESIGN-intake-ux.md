# DESIGN-intake-ux

> Status: REVISED for the Director's GATE 1 decisions. Low-fidelity design; no code. Written against `docs/requirements/REQ-innovation-intake-app.md` as it stands on 2026-12-10 (Director decisions D-1 to D-50, the "Added at GATE 1" scope, open questions O-1 to O-6).
> Other inputs: `docs/requirements/question-bank.md`, `docs/design/HCI-RULES.md`, `docs/PROJECT-PLAN.md` §7 and §8.
> Everything scored here is predictive (one analyst, no users). It does not replace the think-aloud sessions in §9.

**How rules are cited.** Rules from `HCI-RULES.md` are cited by name in bold: the principle rules (**Discoverability**, **Simplicity**, **Affordances**, **Mapping**, **Perceptibility**, **Consistency**, **Flexibility**, **Equity**, **Ease**, **Comfort**, **Structure**, **Constraints**, **Tolerance**, **Feedback**, **Documentation**), the concept rules (**Gulf of execution**, **Gulf of evaluation**, **Memory and load**, **Slips vs mistakes**, **Learned helplessness**, **Synthesizability**, **Distributed cognition**, **Value-sensitive design**), the dynamic-behaviour rules as **Dyn-1** to **Dyn-6**, and the AI rules as **AI-1** to **AI-5**, numbered in the order that file lists them.

**Fixed by the requirements and used throughout:**

- Round 1 is seven questions (D-1): title, problem or unmet need, short description, who benefits, executive sponsor (a person from the University directory, D-12), uses AI (yes/no), involves PHI (yes/no).
- Round 2 is 25 questions plus 15 closed routing facts (D-2: 14 yes/no and estimated hours). Round 3 is 41 questions. Eight questions are in both rounds.
- Nine sign-off domains (D-3). Innovation has no computed rule (D-14). Project Management routes on more than 80 hours or two or more of the other eight domains (D-11).
- The two renderer modes built in v1 are named `paged` and `sectioned`. The hybrid layout is approved (D-22): `paged` for submitter intake, `sectioned` for staff and for read-only pages.
- Reference numbers have the form type-year-sequence, for example INN-2026-0007, and are assigned when a request is sent (D-35). A draft has none.
- There is no mock AI in the running app (D-23). Notifications are in the app only (D-39). Unsaved answers are never kept on the device (D-38).

**Open questions are never given a value here.** Where O-1 to O-6 touch a screen, the screen shows a designed "not yet known" state: O-1 in §6.5, O-3 in §6.6, O-5 in §6.3 and §6.13, O-6 in §6.1. O-2 and O-4 block deployed stages and have no screen.

**Two things this document assumes and asks to have confirmed:**

- Stage names in wireframes follow the workflow table in the architecture document (Draft, Triage, More info, Assessment, Domain review, Governance, Decided, Disqualified, Withdrawn). They are definition data. Submitters see a second, plain-language label per stage (First review, Detailed review, Sign-offs, Decision), which is a proposal under **Mapping**.
- The BA fills rounds 2 and 3 while talking with the submitter or reading their material, so does not answer in question-bank order. This is an assumption about BA practice.

Small behaviours that the requirements do not mention are marked "(proposal)" where they appear. "Request" in this document is what the requirements call a submission; the word changed because the app now takes several request types. The screen keeps the name "My submissions".

---

## 1. Benchmark review

Evidence column: **V** = confirmed against the cited page on 2026-12-09 or 2026-12-10; **S** = secondary source only; **U** = from memory, unverified.

### 1.1 Intake, review workspace and AI

| Source | Pattern | Why it works (HCI terms) | Where we adopt it | Where we deliberately do not | Ev. |
|---|---|---|---|---|---|
| GOV.UK: question pages | "Start by asking one question per page"; a Back link at the top of every question page | Cuts working-memory load to one decision (**Memory and load**); narrows the gulf of execution for a first-time user; an error can only be about the thing in front of you (**Feedback**) | Submitter intake in Alternative A and in the recommendation (`paged`) | BA rounds 2 and 3: 25 and 41 questions at one per page costs an expert 25 to 41 page turns and hides neighbouring answers (**Flexibility**) | V |
| GOV.UK: task list ("complete multiple tasks") | A hub listing tasks with a status each: Completed, Incomplete, Cannot start yet, There is a problem | Externalises progress (**Perceptibility**, **Distributed cognition**); "Cannot start yet" is a visible, explained constraint (**Constraints**) | Status vocabulary for sections, sign-off checks and unavailable request types; Alternative C in full | As the submitter's entry page. GOV.UK says to use it "only … for longer transactions" over several sessions and to simplify first; round 1 is 7 questions | V |
| GOV.UK: check answers | One page listing every answer with a "Change" link; after a change the user returns to the check page; new follow-up questions are asked first, then back to check | Recognition over recall before an irreversible step (**Tolerance**); closes the **Gulf of evaluation** before Submit | Review-answers page in every alternative; skipped optional answers shown as "Not provided" | Generic "Submit" label. The button names the action: "Send to the intake team" | V |
| GOV.UK: error summary | Summary at the top of the page titled "There is a problem", takes keyboard focus, links to each field, always paired with an inline message | Two levels of **Feedback**: where the errors are, then what each is; works for screen-reader users (**Equity**) | The shared form frame, all alternatives, and the admin editor's check results (§6.7). With autosave it appears on Continue (`paged`) or on Review (`sectioned`), not on every keystroke | Showing it for incomplete-but-valid drafts; a draft may always be saved incomplete | V |
| TurboTax interview | Guided one-step-at-a-time flow; help opens in a slide-out on demand; navigation shows progress and what is coming | Progressive disclosure (**Simplicity**); help in context (**Documentation**); expectation-setting reduces anxiety for a user who is being judged (**Value-sensitive design**) | "Why we ask, and an example" disclosure on every question; a "what happens next" page after Submit | Chatty reassurance screens and upsell interruptions; pages that exist only to pace the user | S |
| TurboTax "why we ask" link wording | A per-question explanation of why the question is asked | Same as above | The disclosure label | n/a | U |
| Typeform | One question at a time, keyboard-first: Enter to continue, letter keys pick a choice | Low load, strong focus, fast for keyboard users | Enter-to-continue on single-line and choice questions in `paged` mode | Auto-advance on selection (a slip generator; disorients screen-reader users); full-screen animation; letter-key choice shortcuts (WCAG 2.1 SC 2.1.4 requires single-character shortcuts to be remappable, switchable off, or focus-scoped) | U |
| GitHub pull request: required checks | Required status checks "must pass before the pull request can be merged" | The blocked action stays visible and says what blocks it (**Constraints**, **Learned helplessness**); each check owns its own evidence (**Synthesizability**) | Domain sign-off panel: one row per routed domain with state, who, when; the governance action and "Send to domains" are unavailable with the reason in words | A casual "merge anyway" bypass. Our equivalent is the Admin reopen/correct action with a logged reason | V (rule), U (merge-box layout) |
| Linear: triage | A team inbox; each item gets Accept (1), Decline (2), Mark duplicate (3) or Snooze (H); a comment is offered on decline | A queue with a small closed set of outcomes turns triage into recognition; single keys suit a daily expert (**Flexibility**) | BA queue: a closed action set (Open round 2, Return to submitter, Disqualify); list navigation by keyboard | Optional reason on decline: our Disqualify reason is required. Snooze and duplicate are not in the requirements. Bare single-key shortcuts work only while the queue list has focus and are listed in the visible menu | V |
| Linear: command menu and shortcut hints in menus | Cmd/Ctrl+K palette; menus show each action's shortcut | Accelerators discoverable from the slow path | Shortcut shown beside every menu item; the palette itself (D-37, §6.11) | A palette as the only route to any action | U |
| GitHub command palette | Opened with Ctrl+K or Cmd+K from anywhere; "navigate, search, and run commands directly from your keyboard"; the shortcut can be changed in accessibility settings | One entry point for going somewhere and doing something | Shortcut, and the three groups (actions, requests, pages) in §6.11 | Modes switched by typed prefix characters: recall, not recognition | V (shortcut and purpose); U (prefix modes) |
| Linear Inbox | A notification centre inside the product for items a person created, is assigned or is mentioned in; mark read, snooze, delete; "Show unread first" | In-app list in place of email | A list in the product of what concerns me (D-39, §6.10) | Snooze and delete for items that still need an action: an obligation could be dismissed by a slip. §6.10 derives "Waiting for you" from request state instead | V |
| GOV.UK: file upload | "You should only ask users to upload something if it's critical to the delivery of your service"; choose a file or drop it; error wording per cause ("The selected file must be smaller than 2MB", "The selected file must be a CSV or ODS", "The selected file contains a virus") | Upload kept optional; one sentence per failure cause | Optional upload, button plus drop area, the error sentences (§6.13) | Required uploads | V |
| Time-limited "Undo" after a consequential action (mail clients' "Undo send") | The action completes, then a short-lived Undo is offered | Forgiveness for slips without a confirmation on every action | Undo offered at once after the action (§6.12) | A window measured in seconds: D-26 and D-27 end the window at an event, not a clock, so no one is hurried | U |
| Export of the current filtered list (issue trackers, admin dashboards) | "Export" on a list exports the rows the current filter shows | The file matches what is on screen | Export dialog states the filter and the row count (§6.14) | Silent export of everything regardless of the filter | U |
| Stripe Dashboard | Object detail page with header facts, sections, and a chronological timeline; `?` lists keyboard shortcuts | The timeline answers "how did it get here" without asking a colleague (**Synthesizability**, **Distributed cognition**) | Request detail: header (stage, owner, age), body, History timeline including AI events (**AI-4**); `?` opens the shortcut list | "Validate on blur" as a universal rule: blur validation runs for format errors only; "required" is checked on Continue/Review | V (`?` shortcuts), U (timeline, blur validation) |
| Microsoft HAX guidelines (18) | G1 Make clear what the system can do; G2 how well; G8 efficient dismissal; G9 efficient correction; G10 scope services when in doubt; G11 make clear why the system did what it did; G17 global controls | Sets a correct mental model of the assistant and makes being wrong cheap | G1/G2: one sentence at the describe-your-idea box. G9: Accept, Edit, Reject per item (**AI-1**). G11: the quoted source text on every suggestion. G10: no suggestion when no supporting text is found. G8: "Skip all suggestions". G17: "Answer without suggestions" | G13 Learn from user behaviour and G12 Remember recent interactions: no personalisation or cross-request memory in v1 | V (titles) |

### 1.2 Form builders, rule builders and directory pickers (for the admin definition editor and the person field)

| Source | Pattern | Why it works (HCI terms) | Where we adopt it | Where we deliberately do not | Ev. |
|---|---|---|---|---|---|
| Google Forms | Branching by jump: "Based on a responder's answers, you can send them to a certain section of the form" | Simple author model for short forms | Nothing structural | Jump logic. A jump lives on the answer and says where to go; our condition lives on the question it controls and says when it shows ("Shown only when…"). The second form is what the linter, the "Used by" list and **Dyn-1** need | V |
| SurveyJS Survey Creator | Tabs: Designer, Preview ("view and take the survey as a respondent", with a device selector), Logic ("displays and allows you to edit logical rules that specify the survey flow"), JSON Editor | One place lists every rule (**Discoverability**); preview closes the author's gulf of evaluation | A single Routing rules list and a "Used by" list on every question; "Preview as" on the draft at phone and desktop width | A raw JSON tab for admins (bypasses the builder's closed choices; not needed in v1); drag-and-drop canvas as the only way to arrange questions | V |
| Typeform logic map | A visual map of branches between questions | Shows the whole flow at once | Nothing in v1 | A graph canvas: no Fluent base, hard to make keyboard- and screen-reader-accessible | U |
| Airtable filter conditions | "Each level of a condition group can have multiple conditions, but only a single conjunction"; groups nest to "a maximum depth of three levels" | One conjunction per group makes AND/OR grouping impossible to misread (**Constraints**). This is exactly the ambiguity in the Innovation rule (O-1) | Rule builder and visibility-condition builder: one ALL/ANY per group, nested groups drawn as boxes, depth capped at two | Three levels: no rule in the source needs more than two | V |
| Stripe Radar rules | "Test rule", then a "Review new rule" page showing "how this rule performs against your recent payments"; simulation over "the last 6 months"; "Rules only apply to future payments"; a "Rule activity" log with the rule "before and after the update" | The author sees consequences on real data before committing (**Gulf of evaluation**); catches rules that match nothing or everything | "Try it" on chosen fact values, and a count against existing requests, before publish; the statement that a published version applies only to requests started afterwards; version history with before and after | Typed rule syntax (`{attribute} {operator} {value}`): we use closed pickers. Percentage rollout and shadow mode: pointless at this volume. An LLM that writes rules: AI-generated definitions are out of scope | V |
| Jira Cloud workflow editor | "you can edit an active workflow, then select Update workflow to apply your changes, or choose to discard them"; "We restrict what you can do to an active workflow because it might impact other spaces" | Edits are separated from the live workflow and can be thrown away (**Tolerance**) | Draft separate from published; Discard draft; the reason for every restriction stated in words | Mutating the live workflow in place: ours publishes a new immutable version and existing requests keep theirs. A diagram canvas as the primary editor: ours is a list (accessible, lintable) | V |
| Jira (older documentation) | Editing an active workflow creates a draft; on publish the original can be kept as an inactive backup | Same | "Start a new draft from v6" in version history | n/a | S |
| Terraform plan | The plan "lets you preview the changes" and "does not actually carry out the proposed changes" | Separates deciding from doing; the change list is the confirmation (**Slips vs mistakes**) | The publish dialog is a plan: every change in words, then who is affected, then the commit button | Nothing; only the pattern is borrowed | V |
| Canvas "Student View" | An instructor views the course as a test student; a coloured border surrounds the window; a "Leave Student View" button exits; refreshing does not exit | A mode that cannot be mistaken for the real thing (**Dyn-4**: a mode must be visible) | "Preview as submitter / BA" banner and border with an explicit Leave; the same treatment for local mock mode (§6.8) | A persistent test user whose data lingers: preview saves nothing | S |
| Microsoft Graph Toolkit people picker | Type-ahead search of the organisation; chosen people rendered as tokens; separate loading and no-results states (default text "We didn't find any matches."); single or multiple selection. With basic-profile permission only name and email fields are returned | Recognition over recall for names; a chosen person is unambiguous data, not typed text (**Constraints**) | The states of the person field (§6.2); results show name and email only | The component itself: the toolkit is deprecated, with full retirement on 2026-08-28. Showing job title or department: not available with a basic-profile permission | V |
| WAI-ARIA Authoring Practices: combobox | "DOM focus remains on the combobox" while `aria-activedescendant` points at the highlighted option; Down Arrow moves into the list, Enter accepts, Escape closes; `aria-expanded` reflects the list | The accessible contract for a type-ahead (**Equity**) | Keyboard and screen-reader behaviour of the person field | n/a | V |

Notes that the tables cannot carry:

1. **GOV.UK contradicts a blanket "one per page".** The same guidance says related questions can share a page when research shows it helps. So chunk size is a view-definition property, not a renderer constant.
2. **GOV.UK's reasons for one thing per page are partly engineering reasons** (Service Manual: it helps to "save a user's answers automatically as they go" and "handle branching questions and loops"). Those are the two things a schema-driven renderer finds hardest, which is why `paged` is the cheapest mode to build.
3. **Nothing benchmarked covers AI prefill of a form with evidence.** The AI card designs are derived from **AI-1** to **AI-5** and HAX, not copied from a product.
4. **No benchmarked form builder checks its own output against usability rules.** The definition linter's HCI checks (§6.7) are this project's own, derived from `HCI-RULES.md`.
5. **Fluent UI v9:** a `react-tag-picker` package directory exists in the Fluent repository (V); its API and every other base component named in §7 are from memory. That v9 has no stepper, timeline, command-palette or diagram component is also from memory, unverified. The requirements rule out an MCP server, so none was consulted.
6. **Gate 1 additions:** the "undo send" and "export the filtered list" rows are from memory and unverified. That a human approving each AI-drafted question before it is sent is an established pattern is also from memory; HAX G9 (support efficient correction) and G11 (make clear why the system did what it did) are the verified basis used in §6.15. That some browsers use Ctrl+K for their own search box is from memory.

Sources: [GOV.UK question pages](https://design-system.service.gov.uk/patterns/question-pages/) · [GOV.UK Service Manual, form structure](https://www.gov.uk/service-manual/design/form-structure) · [GOV.UK complete multiple tasks](https://design-system.service.gov.uk/patterns/complete-multiple-tasks/) · [GOV.UK check answers](https://design-system.service.gov.uk/patterns/check-answers/) · [GOV.UK error summary](https://design-system.service.gov.uk/components/error-summary/) · [GitHub: about status checks](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/collaborating-on-repositories-with-code-quality-features/about-status-checks) · [Linear triage](https://linear.app/docs/triage) · [Stripe web Dashboard](https://docs.stripe.com/dashboard/basics) · [Microsoft HAX design library](https://www.microsoft.com/en-us/haxtoolkit/library/) · [Appcues on TurboTax (secondary)](https://www.appcues.com/blog/how-turbotax-makes-a-dreadful-user-experience-a-delightful-one) · [Google Forms help](https://support.google.com/docs/answer/7322334) · [SurveyJS Creator user interface](https://surveyjs.io/survey-creator/documentation/end-user-guide/user-interface) · [Airtable: filtering records using conditions](https://support.airtable.com/docs/filtering-records-using-conditions) · [Stripe Radar rules](https://docs.stripe.com/radar/rules) · [Jira Cloud: work with issue workflows](https://support.atlassian.com/jira-cloud-administration/docs/work-with-issue-workflows/) · [Terraform plan](https://developer.hashicorp.com/terraform/cli/commands/plan) · [Canvas Student View, an institutional guide (secondary)](https://help.ithaca.edu/TDClient/34/Portal/KB/ArticleDet?ID=1667) · [Microsoft Graph Toolkit people picker](https://learn.microsoft.com/en-us/graph/toolkit/components/people-picker) · [WAI-ARIA APG combobox](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/). The Typeform help pages returned 403 and could not be read. · [GitHub command palette](https://docs.github.com/en/get-started/accessibility/github-command-palette) · [Linear Inbox](https://linear.app/docs/inbox) · [GOV.UK file upload](https://design-system.service.gov.uk/components/file-upload/)

---

## 2. Task analysis

S = slip (right intention, wrong action); M = mistake (wrong intention or wrong model). Per **Slips vs mistakes**: constraints, undo and confirmation answer slips; wording, examples and visible state answer mistakes.

### 2.1 Submitter

**Goal:** get an idea in front of the right people with one sitting's effort, and later find out what happened to it and why.

| # | Step | Information needed | Likely slips and mistakes | What the interface does |
|---|---|---|---|---|
| 1 | Arrive, sign in, choose a request type | Is this the right place? Which type is mine? How much work is it? | M: thinks a full business case is needed and leaves; M: tries to start a type that has no questions | Start page (§6.1): one type can be started and has the only button; the other three are listed with "Cannot be started yet" and the reason; "7 questions. You can stop and come back." |
| 2 | Describe the idea in free text (optional) | What the box does, what happens to the text | M: expects the AI to submit for them; M: tells the story of a real patient | One-sentence scope and limits (HAX G1, G2); the patient-details statement sits between the label and the box (§6.3); "Answer without suggestions" is an equal-weight choice (**AI-5**) |
| 3 | Confirm or correct suggested answers | Which answers came from AI, and from which words; what to do if none came | M: accepts a wrong suggestion because it reads well (automation bias); S: accepts the wrong card; M: suggestions fail and the person thinks the form is broken | Evidence quote on every card; Accept is never the default-focused action; accepted answers stay marked and editable; Undo on the toast (**AI-1**, **Tolerance**); a failed AI task says "Suggestions could not be produced", offers "Try again" and leaves every question answerable by hand (**AI-5**, D-23) |
| 4 | Answer the remaining questions | What the question means in their terms; whether it is required | M: "Involves PHI: Yes" read as an invitation to describe patients; M: cannot find the sponsor by name | Help with the source's examples (**Documentation**); PHI question help says what Yes means and not to add patient information; person field offers email search and a typed fallback (§6.2); no schema ids (**Mapping**) |
| 5 | Stop and resume | Was it saved? Where was I? | M: closes the tab believing work is lost, or believing a draft was sent; M: closes or reloads while a save is failing, believing autosave has it | Persistent "Saved 10:42" text; "Save and finish later" leads to a page stating "This is a draft. It has not been sent."; resume opens at the first unanswered question (**Perceptibility**, **Ease**); the "Not saved. Trying again…" state says what will be lost and holds Continue (§6.16, D-38) |
| 6 | Review answers | Everything they said, in one place | S: wrong sponsor chosen from similar names; M: thinks Change restarts the form | Check-answers page shows the sponsor's name and email; Change returns to the check page after the edit; one line above the button: "Check that nothing above identifies a patient." |
| 7 | Send | What happens next, who has it, how to refer to it | M: expects an email (none is sent); M: thinks they can still edit; M: quotes the title when asking about it and staff cannot find it | Confirmation page: the reference number, assigned now (D-35), in large text with "Use this number if you contact us"; "A business analyst now reviews it"; "We do not send email. Anything we need from you appears under Waiting for you when you sign in"; link to the request (**Gulf of evaluation**) |
| 8 | Return for status, a request for information, or the outcome | Stage, owner, anything asked of them, the outcome and its reasons | M: cannot find the request for information; M: reads "Triage" as rejection; M: lost among dozens of analyst answers when all they wanted was the status; M: reads an answer in a round still being written as final; M: reads a sample score as a real judgement | "Waiting for you" on the home page and in the header (§6.10); request page (§6.4): status, owner and next step first and never collapsed; "You have been asked a question" banner above everything; disqualification reason or governance decision with conditions directly under the status; analyst answers (marked "being written" while a round is open), routing reasons, sign-off comments, confirmed scores with the sample label, the committee summary, files and history behind disclosures (**Value-sensitive design**, **Simplicity**) |
| 9 | Answer questions from the intake team (the analyst's own, or AI-drafted ones the analyst approved) | What is asked, by whom, why; what happens after | M: thinks the questions are optional or automatic; M: cannot answer one and stops; M: answers with a patient story | One question per page, "Asked by A. Shah, business analyst"; "I can't answer this" with an optional note; the patient-details caption; a check page and "Send answers to A. Shah"; confirmation says the request is back with the analyst (§6.15) |
| 10 | Add a supporting file (optional) | Whether a file is needed; what must not be in it; who will see it | M: uploads a screenshot showing a patient record; M: thinks a file replaces the answers; S: picks the wrong file | Upload is never required and the page says so; the patient-details statement for files and a per-file confirmation before the file is added; "Suggestions do not read attached files"; the chosen file is named on the Add button; Remove on own files (§6.13) |
| 11 | Keep a copy (export own request) | What the copy contains; that it will not update | M: treats the PDF as live; M: leaves it on a shared computer | Export dialog lists what goes in, says the file is saved on this device and does not update, and names the request on its button (§6.14) |

### 2.2 Business analyst

**Goal:** move each request to a defensible outcome (disqualified with a reason, returned, or routed and prepared for governance) with the least re-reading and re-typing.

| # | Step | Information needed | Likely slips and mistakes | What the interface does |
|---|---|---|---|---|
| 1 | Scan the queue, pick the next item | What is waiting for me; age, stage, owner, what is waiting on whom | S: opens an item a colleague is already working; M: oldest item overlooked; M: believes "Assign to me" starts the assessment; S: assigns the wrong rows in bulk | "Waiting for you" first (§6.10); owner column and "Assign to me" on the row, in the bulk bar, in the request header and in the palette; assigning changes the owner only and says "Stage unchanged"; taking a request someone else owns asks first and names both people; default sort by age; saved filters (**Flexibility**); a stale write is rejected with a readable conflict message (§6.11) |
| 2 | Read round 1 | The submitter's own words | M: skims and misses the PHI flag | Round 1 answers pinned as context while working later rounds (**Memory and load**); flags shown as text labels, not colour alone (**Equity**) |
| 3 | Complete round 2 (25 questions) | Which questions remain; what the submitter already said; who will read this, and from what moment | S: types into the wrong long-text field among many similar ones; M: writes blunt internal notes not knowing the submitter will read them; S: tabs out of a box mid-thought, which makes the answer visible (D-41) | Section outline with counts; label stays visible above a tall textarea; a fixed line at the top of rounds 2 and 3: "The submitter sees an answer when you leave its box or mark it answered. While you are typing, only staff can see it."; each answer carries its state in words: "Draft saved 10:42 · staff only" while typing, "Saved 10:42 · visible to the submitter" after leaving the box or pressing "Mark as answered" |
| 4 | Confirm carried-forward answers (D-13, D-31, D-32) | What the submitter said in round 1 | M: treats the submitter's "Uses AI: No" as verified and moves on; M: rewrites the submitter's problem statement and loses their words; M: takes the pre-filled data-access fact as established | "Uses AI", "Involves PHI" and "Problem or unmet need" arrive prefilled, marked "From round 1" and "To confirm"; PHI = Yes also pre-fills "new access to non-public data" as Yes, "To confirm"; none counts as answered, and no routing rule reads them, until the BA presses Confirm or changes them; refining the problem keeps the submitter's wording beside the analyst's (§6.5) |
| 5 | Answer the 15 routing facts | AI's proposed value and the quote behind it | M: confirms a suggested fact without reading the quote; S: picks the wrong yes/no in a dense list | Each fact row shows the quote and its source question; a fact is unanswered until a person chooses; adequate row height (**Comfort**); change is logged (**AI-3**, **AI-4**) |
| 6 | Read the routing result; decide Innovation; override if needed | For each of 9 domains: routed or not and why; that Innovation is theirs to decide; the numbers behind Project Management | M: assumes the system decided Innovation; M: does not see why Project Management routed; S: overrides the wrong domain | One row per domain with its reason in words (**Dyn-5**); Innovation card says "Rule not yet confirmed", shows its four facts and requires an explicit choice with a reason; "Send to domains" is unavailable until then and says so; Project Management shows hours and the count of other domains; Override names the domain and requires a reason |
| 7 | Disqualify, return to the submitter, or start the assessment; undo one of them | Consequence of each action; that the reason is shown to the submitter at once; how long it can be taken back | S: Disqualify on the wrong request; M: writes a reason unfit for the submitter to read; M: believes undo erases the record; M: expects to undo next week | Dialog names the request on the button ("Disqualify INN-2026-0042"), requires a reason, and states "The submitter will see this reason straight away." and "You can undo this, with a reason, until something else happens on this request." Afterwards the request header keeps "Undo disqualify…" for as long as it is allowed and then says why it is not; the undo dialog says the submitter has already been able to see the action and will see the undo (§6.12, D-26) |
| 8 | Complete round 3 (41 questions) | Round 2 answers for the 8 shared questions | S: overwrites a carried-forward answer without meaning to refine it | Carried-forward state: prior value shown, tagged "From round 2", with Refine and "Restore round 2 answer" |
| 9 | Follow sign-offs; choose the governance body; record the decision | Which domains are outstanding; the five bodies; the four decisions; conditions, date | M: records a decision before all domains sign; S: picks the wrong body from five acronyms; M: reads a sample score as real; M: expects to undo a recorded decision as they can a disqualification | Governance action unavailable until all routed domains have signed, with their names (**Constraints**); body is five radio options with full names, none preselected (D-4); decision is four radio options, none preselected (D-34); every score is labelled as a sample (§6.6); the card says before recording that only an Admin can reopen a decision |
| 10 | Ask the submitter follow-up questions with AI help | What the AI proposes and why; that nothing is sent until approved | M: approves every suggestion unread (automation bias); M: sends a question the submitter already answered; M: an AI question invites a patient story; S: sends while some are still unreviewed | One suggestion per row with the answer it found thin and a quote; Approve, Edit, Reject per question and no "Approve all"; "Check that no question asks for patient details."; the Send button counts what goes and says what stays; at most five suggestions per run, and the BA cannot add one from scratch (D-44); when the AI task fails, "Try again" and the ordinary "Return to submitter…" with a typed message remain (§6.15) |
| 11 | Answer a reviewer's misroute flag | Which domain, who flagged, why | M: ignores it because the domain "is routed anyway"; S: removes the wrong domain | The flag is an item under "Waiting for you" and a marked row in the routing panel with the reviewer's reason; two named actions, "Remove Security…" and "Keep Security…", each with a required reason that the reviewer and the submitter see (§6.11) |
| 12 | Export a request or the queue; attach a file | What the file will contain; who sees an attached file | M: expects the whole queue when a filter is on, or the reverse; M: shares a sample score as real; M: attaches an internal file not knowing the submitter sees it | Export dialog states the filter in words and the row count, and the sample-rubric label travels into the file (§6.14); the attach area says "The submitter will see this file." (§6.13) |
| 13 | Jump to a request or an action from the keyboard | That the palette exists; what it accepts | M: never finds it; M: expects it to search answer text; S: Enter on the wrong result | A visible "Search or jump to…  Ctrl K" control in the header; placeholder "Reference number, title or action"; consequential actions open their usual dialog, which names the request (§6.11) |

### 2.3 Domain reviewer

**Goal:** discharge my domain's responsibility for this request quickly and visibly, without being held responsible for anyone else's.

| # | Step | Information needed | Likely slips and mistakes | What the interface does |
|---|---|---|---|---|
| 1 | Find what needs my sign-off | Items routed to my domain, their age | M: nothing is sent outside the app, so does not know to look until they sign in | "Waiting for you" with a count in the header on every page and as the first block of the home page (§6.10); queue pre-filtered to "Waiting for my domain"; "Assign to me" shows colleagues who has picked an item up. What remains unmet is item 1 in §5 |
| 2 | Understand why it came to me; say so if it should not have | The routing reason and the facts behind it; for Innovation, the BA's own reason | M: believes it was misrouted and ignores it; M: believes flagging removes the duty to sign; M: uses the flag to object to the idea itself | Routing reason at the top of the review page; a hand-routed or overridden domain shows who decided and their reason; "Flag as misrouted…" takes a required reason, goes to the BA who owns the request, and says the domain stays on the sign-off list until the BA decides (§6.11, D-37; **Learned helplessness**) |
| 3 | Read the relevant answers | The answers that matter to my domain | M: reads everything and tires; or reads too few | Sections mirror the submitter's (**Structure**); the questions and facts behind my domain's routing are listed first |
| 4 | Review the AI draft analysis (only where scoring is on) | Draft score, rationale, source quotes; that the rubric is a sample | M: treats the draft as a finding; M: treats a sample score as real | "Draft, not confirmed" until this named reviewer confirms (**AI-3**); "Sample rubric: not for real decisions" on the card and beside every number (§6.6) |
| 5 | Sign off with a comment; withdraw it if wrong | What signing means; that it is for my domain only; who reads the comment; how long it can be withdrawn | S: signs the wrong request; M: thinks signing approves the whole request; M: writes a comment unfit for the submitter; M: expects to withdraw after the decision | Control reads "Sign off for Security"; other domains' controls are read-only with "Only Legal reviewers can sign this"; caption "The submitter will see this comment as soon as you sign."; "Withdraw my sign-off…" stays on the reviewer's own row, with a required reason, until the governance decision is recorded, and then says why it is gone (§6.12, D-27; **Tolerance**) |
| 6 | See the overall state | Who else has signed; what blocks governance | M: assumes governance proceeds once they sign | Checks panel lists all routed domains and the blocked governance step with its reason |

### 2.4 Admin (definition editor)

**Goal:** change what the app asks, how it routes and how a request moves, without breaking a rule, without surprising people who are mid-request, and leaving a record of what changed and why.

| # | Step | Information needed | Likely slips and mistakes | What the interface does |
|---|---|---|---|---|
| 1 | Open the editor, choose the request type | Which type; which version is live; whether a draft exists and who is in it | M: edits Innovation believing it is another type; S: two admins change the same draft | Type and "Draft from v7 · 4 changes" always in the header; one draft per type; "R. Patel is also editing this draft"; saves are version-checked and a clash opens the same conflict dialog as everywhere else |
| 2 | Find the thing to change | Where a question is asked; what depends on it | M: changes a question without knowing a rule reads it | Search and section filter; every question, option and fact shows "Used by" (rules, visibility conditions, carry-forward, AI tasks) before it is touched |
| 3 | Edit wording, help text, options | How it reads to the person answering | M: IT vocabulary or acronyms; M: believes the edit changes requests already in flight; S: edits the wrong one of several similar questions | The question is rendered beside the edit panel with the real field control; "Changed" marker and "Undo change" per item; fixed line "Changes apply only to requests started after you publish"; linter warns on missing help text and on labels that look like ids (**Mapping**, **Documentation**) |
| 4 | Set round and role, required, visibility condition | Question order; what the condition refers to | M: condition refers to a later question or to itself; M: question ends up shown in no round; M: a required question that can be hidden | The condition builder offers only earlier, closed questions; forward references and cycles are linter errors; "shown in no round" is a warning (**Constraints**) |
| 5 | Retire a question, option or fact | What stops working | M: removes a fact a routing rule depends on; S: retires the wrong item | There is no delete of anything published, only Retire (older versions keep it). Retire lists "Used by" in the dialog and names the item on the button; if anything still uses it, the check reports an error and Publish is unavailable (§6.7, check results) |
| 6 | Edit a routing rule | The closed facts available; how conditions group; how the rule behaves on real requests | M: AND/OR grouped wrongly; M: a rule that routes nothing, or everything; M: reason text no longer matches the conditions; S: "is Yes" chosen for "is No" | One ALL/ANY per group, groups drawn as boxes; a plain-language sentence regenerated on every change; reason text generated from the conditions unless Custom is chosen; "Try it" with chosen fact values; count against existing requests; linter: contradictory conditions are an error, "routes 0 of N" and "routes all N" are warnings, a custom reason older than its conditions is a warning |
| 7 | Leave or change the Innovation rule | That its grouping is unconfirmed (O-1) | M: builds a guessed grouping and switches it on | The rule's mode is "Decided by hand" with "Rule not yet confirmed". Switching to "Computed from facts" requires a note naming who confirmed the rule; the note is shown in version history |
| 8 | Edit workflow stages and transitions | Which stages exist; who may move a request; what each move needs | M: a stage with no way out; a stage nothing leads to; a move no role may make; S: wrong target stage | A list editor, not a canvas; "Path check" recomputed on every change; each of these is a linter error naming the stage; retiring a stage shows how many requests on older versions still use it |
| 9 | Edit the rubric | Criteria, weights, scale | M: weights do not total; M: forgets the rubric is a sample | Running total beside the weights; "Sample rubric" marker fixed on the tab and on every score in the app (§6.6) |
| 10 | Preview | How the draft looks and behaves for a role | M: takes "checks passed" to mean "works for people" (**Dyn-6**) | "Preview as submitter / BA" runs the real renderer on the draft with a sample request; banner, border and Leave; the publish dialog shows which roles were previewed in this draft |
| 11 | Check the draft | What is wrong and where | M: ignores warnings | Errors block Publish; every warning needs either a fix or "Keep as is, with a note"; every finding links to its item |
| 12 | Publish | What changes; who is affected; whether it can be undone | S: presses Publish too early; M: expects in-flight requests to change; M: expects to edit the published version later | Publish dialog (§6.7): every change in words, counts of who is affected, a required reason, a button that names type and version, and the statement that a published version cannot be edited, only superseded |
| 13 | Afterwards: confirm, or go back | Which version each request uses | M: cannot explain why two requests show different questions; M: expects a publish to fix a request already under way | Version shown in every request header for staff; History lists versions with "in use by N requests"; "Start a new draft from v6"; "Move to version…" on one request, with what would change and a required reason (E7, D-28) |
| 14 | Create a request type (D-30) | What a submitter will see; what the reference code is for; when the type becomes startable | M: names the type with an acronym; M: expects it to be startable at once; M: picks a code already in use; M: leaves no "what to do instead" line | E0 (§6.7): plain name with "No acronyms", one-sentence description, reference code with its example number and "cannot be changed after the first request is sent", "what to do instead" line; the page says the type cannot be started until a version with a round 1 question is published; the linter reports a duplicate code as an error and an acronym-only name or a missing "what to do instead" line as warnings |

---

## 3. Three alternatives

### 3.0 What all three share (the frame)

**Consistency** says definitions change content, never interaction. So the following is one implementation used by every layout mode and every screen in §6, and it is not what distinguishes the alternatives:

- **Header strip:** product name, "Search or jump to…  Ctrl K" (§6.11), "Waiting for you" with its count (§6.10), round and stage in words (**Dyn-4**), save status as text ("Saving…", "Saved 10:42", "Not saved. Trying again…"), user menu. Staff also see the definition version ("v7").
- **Reference number:** shown wherever a request appears: lists, headers, dialogs and their buttons, history rows, the attention list, the palette, exports (D-35). A draft shows "Draft, no reference number yet"; the number is first shown on the confirmation page.
- **Stage strip:** all pipeline stages always shown; unreachable ones are marked in text with the reason (**Discoverability**). Submitters see the plain-language labels.
- **Field contract:** one control per field type and the shared states in §7.5.
- **Autosave:** each answer is saved when the field loses focus and about 1.5 seconds after typing stops. Saves carry the request's version counter. Save status changes are announced to assistive technology (WCAG 4.1.3). Nothing unsaved is written to the device: no browser storage of any kind (D-38). A failed save keeps the text in the field, retries, and shows the "Not saved. Trying again…" state of §6.16; it never navigates away.
- **Conflict:** if the server rejects a stale version, the user sees who changed what and when, with "Keep theirs" and "Keep mine" per field (**Learned helplessness**).
- **Session:** no timeout dictates pace (**Memory and load**). If the sign-in token cannot be renewed, the person signs in again without the page reloading; if a reload cannot be avoided, a dialog first names the answers that will be lost (§6.16).
- **Hidden answers (Dyn-2):** when an answer change hides answered questions, the answers are kept, marked excluded, and restored if the answer changes back. The check-answers page lists them under "Not included because of your answer to …".
- **Patient-details caption (O-5):** every free-text box that is stored on a request carries the same one-line caption (§6.3).
- **Who will read this, and when:** every box whose content the submitter will see (rounds 2 and 3, sign-off comments, disqualification and return reasons, override and hand-routing reasons, governance conditions, attached files) says so in words, with the moment it becomes visible. A BA answer becomes visible when the BA leaves the field or marks it answered; while it is being typed it is autosaved as a staff-only draft (D-41, amending D-25). Reasons for stage changes are visible to the submitter unless an Admin has hidden that kind of change (D-48); where one is hidden the caption reads "The submitter will not see this reason." D-24 adds routing reasons, confirmed scores and the committee summary.
- **Undo and its limits:** accepting a suggestion shows an Undo toast. A BA can undo their own disqualify, request for information or start of assessment, with a reason, until the next event on the request (D-26); a reviewer can withdraw their own sign-off, with a reason, until the governance decision is recorded (D-27). Each dialog states its undo window before the action, and the request keeps the undo control, or the reason it has gone, afterwards (§6.12). A recorded governance decision can be reopened only by an Admin, and its card says so.
- **AI task failed (AI-5, D-23):** every AI task (suggested answers, routing-fact suggestions, draft analysis, committee summary, follow-up questions) has four visible states: not started, "Working…", done, and "Failed". Failed reads "Suggestions could not be produced." with the cause when it is known ("No AI key is set up here." or "The AI service did not answer."), a "Try again" button, and the manual path beside it, unchanged: "Or answer the questions yourself. Nothing you typed has changed." The running app never substitutes made-up suggestions.
- **Check answers and confirmation pages** follow the GOV.UK pattern in every mode.
- **A local run** adds a fixed MOCK MODE banner above the header on every screen (§6.8).

**Layout mode as view-definition properties** (illustrative property names for the architect; the renderer partitions the visible questions into chunks and the mode decides how chunks are shown and navigated):

| Property | Values | Effect |
|---|---|---|
| `layout` | `paged`, `sectioned` | The two modes built in v1 (Alternatives A and B). Alternative C would need a third mode, which is not built |
| `chunkBy` | `question`, `group`, `section` | What one page (`paged`) or one card (`sectioned`) contains |
| `outline` | `stepLabel`, `side` | How the section outline is shown |
| `context` | `none`, `earlierAnswers`, `routing` | What the side panel carries |
| `summary` | `checkAnswers`, `readOnlyInPlace` | Review style |
| `aiEntry` | `none`, `freeText` | How suggestions start |
| `density` | `comfortable`, `compact` | Spacing; compact is for reviewer views only |

Branching in the current question bank is thin: one explicit condition (`sec.aiExplainability` shown when `risk.aiReliance` is yes), the describe box of `yesNoDescribe`, and the "Other" text of `strat.areas`. All three designs must handle branching correctly, and with the admin editor (D-8) more of it can be published at any time.

The screens in §6 (request-type picker, person field, patient-details warning, the submitter's view of a request, the Innovation decision, governance, the admin editor, the local run, the dashboard, and the Gate 1 additions in §6.10 to §6.16) are the same in all three alternatives. The wireframes below show what differs.

---

### 3.A Alternative A: Interview (`paged`)

One question (or one tight group) per page for everyone. The submitter gets the GOV.UK/TurboTax interview. The BA gets the same mode at `chunkBy: section` plus a one-at-a-time focus queue in the Linear triage style.

**A1. Intake**

```
+------------------------------------------------------------------------+
| U of U Health  Innovation idea                  Saved 10:42   J. Doe v |
| Draft > First review > Detailed review > Sign-offs > Decision          |
+------------------------------------------------------------------------+
| < Back                                         Round 1 · Your idea     |
| Question 2 of 7   [######..................]                           |
|                                                                        |
| What problem or unmet need does this idea address?        (required)   |
| Describe it the way you would to a colleague.                          |
| > Why we ask, and an example                                           |
| +--------------------------------------------------------------------+ |
| |                                                                    | |
| |                                                                    | |
| +--------------------------------------------------------------------+ |
| Do not enter patient details.                                          |
|                                                                        |
| [ Continue ]     Save and finish later                                 |
+------------------------------------------------------------------------+
```

**A2. Review answers**

```
+------------------------------------------------------------------------+
| < Back                              Round 1 · Check your answers       |
| Check your answers before sending                                      |
|------------------------------------------------------------------------|
| Title                    Bedside discharge checklist app       Change  |
| Problem or unmet need    Nurses re-enter discharge steps in…   Change  |
| Executive sponsor        Maria Gomez · m.gomez@example.org     Change  |
| Uses AI                  Yes   (Suggested by AI, accepted)     Change  |
| Involves PHI             Yes                                   Change  |
|------------------------------------------------------------------------|
| Check that nothing above identifies a patient.                         |
| What happens next: a business analyst reviews this and may ask you a   |
| question. We do not send email; look under "Waiting for you" here.     |
| [ Send to the intake team ]     Save and finish later                  |
+------------------------------------------------------------------------+
```

**A3. BA triage queue (focus queue, one item at a time)**

```
+------------------------------------------------------------------------+
| Triage   4 of 12 new    [ Filters v ]  [ View as list ]     ? Shortcuts|
+------------------------------------------------------------------------+
| INN-2026-0042  Bedside discharge checklist app     Submitted 3 days ago|
| J. Doe · Nursing Informatics           Uses AI: Yes · Involves PHI: Yes|
|------------------------------------------------------------------------|
| Problem   Nurses re-enter discharge steps in three systems…            |
| Idea      A tablet checklist that writes back to the record…           |
| Benefits  Inpatient nurses, discharge planners                         |
| Sponsor   Maria Gomez · m.gomez@example.org                            |
|------------------------------------------------------------------------|
| [ Open round 2  1 ]  [ Return to submitter…  2 ]  [ Disqualify…  3 ]   |
| < Previous  K                                              Next  J >   |
+------------------------------------------------------------------------+
```

**A4. BA request detail with routing panel (routing is its own step)**

```
+------------------------------------------------------------------------+
| INN-2026-0042 Bedside discharge checklist app  Assessment · Owner: you |
| Steps: 1 Round 2 (done) > 2 Routing facts (done) > [3 Routing] > 4 R3  |
+------------------------------------------------------------------------+
| Routing result                           4 routed · 1 needs you        |
| Domain        Result         Why                                       |
| Security      Routed         Not an existing service scope             |
| Data          Routed         New access to non-public data             |
| AI            Routed         Anticipated to use AI                     |
| Project Mgmt  Routed         3 other domains routed (rule: 2 or more)  |
| Innovation    Your decision  Rule not yet confirmed       [ Decide… ]  |
| Legal         Not routed     No agreement involved        [ Override ] |
| … 3 more not routed                                        Show all    |
|------------------------------------------------------------------------|
| Send to domains: unavailable. Waiting for your Innovation decision.    |
| < Back to routing facts                        [ Continue to round 3 ] |
+------------------------------------------------------------------------+
```

**A5. Domain sign-off, governance blocked**

```
+------------------------------------------------------------------------+
| INN-2026-0042   Sign-off for: Security       Stage: Domain review      |
+------------------------------------------------------------------------+
| Why this came to Security: not an existing service scope.              |
| > Answers relevant to Security (6)     > All answers                   |
|                                                                        |
| [ ] I have reviewed this request for Security                          |
| Comment (required to sign off)                                         |
| +--------------------------------------------------------------------+ |
| +--------------------------------------------------------------------+ |
| The submitter will see this comment. Do not enter patient details.     |
| [ Sign off for Security ]      Flag as misrouted…                      |
|------------------------------------------------------------------------|
| Governance cannot start yet. Waiting for: Security, Data.              |
| Signed: AI (R. Kim, 8 Dec) · Project Mgmt (L. Ortiz, 9 Dec)            |
+------------------------------------------------------------------------+
```

**A6. AI suggestion card (one per question page)**

```
| What problem or unmet need does this idea address?        (required)   |
| +-- Suggested by AI · check before accepting -----------------------+  |
| | Nurses re-enter the same discharge steps in three systems, which  |  |
| | delays discharge and causes missed steps.                         |  |
| | From your description: "…we type the same discharge steps into    |  |
| | three places and things get missed…"                              |  |
| | [ Use this answer ]  [ Edit first ]  [ Write my own ]             |  |
| +-------------------------------------------------------------------+  |
| Suggestion 2 of 4 · Skip all suggestions                               |
```

- **Branching:** a revealed question becomes the next page. Adjacency is in time, not space, so the page carries a cue: "One more question because you answered Yes to 'Uses AI'." The count changes from "3 of 7" to "3 of 8" and the change is announced (**Dyn-1**, **Dyn-3**). A short describe box (`yesNoDescribe`) is revealed in place on the same page. Hidden pages drop out of Back/Continue; their answers follow **Dyn-2**.
- **Autosave and errors:** saved on Continue and on the shared autosave triggers. Validation runs on Continue; the error summary lists at most the errors of this page. Resume opens the first unanswered page. Each page has its own URL, so browser Back works.
- **Mobile:** this is the native shape of a phone form: one column, one question, Continue within thumb reach, nothing sticky competing with the on-screen keyboard. The focus queue (A3) also works on a phone; the routing table (A4) becomes one card per domain.
- **Build cost in a schema-driven renderer: low.** A chunk router (URL per chunk), next/previous computation from the evaluator's visible list, and a progress count. No scroll tracking, no sticky layout.
- **Honest weaknesses:** the BA side is poor. Round 3 becomes 8 section pages with earlier answers a page away; the BA cannot keep answers, carried-forward values and routing reasons in view together; the focus queue hides the shape of the backlog unless "View as list" is used. For submitters the section outline shrinks to a step label, which weakens **Discoverability** and **Perceptibility**, and a submitter who cannot answer one question must have an explicit "Skip for now" where the question is optional, or "Save and finish later" where it is required.

---

### 3.B Alternative B: Sectioned workbench (`sectioned`)

One scrolling page per round, questions grouped in section cards of 4 to 5, a sticky outline with completeness, a sticky save/review bar. The BA gets a master-detail workbench: queue table, then a three-column detail page (outline, form, context rail with routing, checks and history).

**B1. Intake**

```
+------------------------------------------------------------------------+
| U of U Health  Innovation idea                  Saved 10:42   J. Doe v |
| Draft > First review > Detailed review > Sign-offs > Decision          |
+----------------------+-------------------------------------------------+
| Round 1 · Your idea  | 1. About the idea                               |
|                      | Title (required)                                |
| 1 About the idea     | [_____________________________________________] |
|   3 of 4 answered    | Do not enter patient details.                   |
| 2 People and flags   | What problem or unmet need does this address?   |
|   0 of 3 answered    | (required)   > Why we ask                       |
| 3 Check and send     | [_____________________________________________] |
|   Cannot start yet:  | [_____________________________________________] |
|   4 answers missing  | Do not enter patient details.                   |
|                      | Short description (required)   …                |
+----------------------+-------------------------------------------------+
| Saved 10:42          4 required answers left      [ Review answers ]   |
+------------------------------------------------------------------------+
```

**B2. Review answers (same page, read-only in place)**

```
+----------------------+-------------------------------------------------+
| Round 1 · Review     | Check your answers before sending               |
|                      | 1. About the idea                        [Edit] |
| 1 About the idea     |   Title           Bedside discharge checklist…  |
|   Complete           |   Problem         Nurses re-enter discharge…    |
| 2 People and flags   |   Description     A tablet checklist that…      |
|   Complete           | 2. People and flags                      [Edit] |
| 3 Check and send     |   Sponsor         Maria Gomez · m.gomez@…       |
|   You are here       |   Uses AI         Yes (Suggested by AI,accepted)|
|                      |   Involves PHI    Yes                           |
+----------------------+-------------------------------------------------+
| Check that nothing above identifies a patient.                         |
| [ Send to the intake team ]     Back to editing                        |
+------------------------------------------------------------------------+
```

**B3. BA triage queue (table)**

```
+------------------------------------------------------------------------+
| Queue  [ New 12 ] [ Mine 5 ] [ Waiting on submitter 3 ] [ All ]        |
| Filter: Stage v  Domain v  Age v   Saved filters v    Search [_______] |
+------------------------------------------------------------------------+
| [ ] Reference      Title                 Stage       Owner     Age     |
| [ ] INN-2026-0042  Bedside discharge c…  Triage      -         3 days  |
| [ ] INN-2026-0041  Sepsis alert tuning   Triage      A. Shah   5 days  |
| [ ] INN-2026-0039  Clinic wayfinding k…  Assessment  you       9 days  |
| [ ] INN-2026-0037  Voice notes for rou…  Review 2/4  you       12 days |
+------------------------------------------------------------------------+
| 2 selected: [ Assign to me  A ]  [ Assign to… ]  Export v  ? Shortcuts |
| J/K move · Enter open · Ctrl K search or jump · menus show shortcuts   |
+------------------------------------------------------------------------+
```

**B4. BA request detail with routing panel (right rail)**

```
+------------------------------------------------------------------------+
| INN-2026-0042 Bedside discharge checklist app Stage: Triage Owner: you |
| [ Return to submitter… ] [ Disqualify… ]  Actions v   v7 · Saved 10:42 |
+-----------------+----------------------------------+-------------------+
| Round 2         | The submitter sees an answer     | [Routing] Checks  |
| 1 Strategic 3/3 | once you leave its box.          |  History          |
| 2 Clinical  4/4 | 6. Security, Compliance & Gov.   | Routed so far (4) |
| 3 Financial 5/7 | Will this involve PHI?           | Security          |
| 4 Technical 2/5 |  (o) Yes ( ) No                  |  not an existing  |
| 5 Risk      -   |  From round 1 · J. Doe, 3 Dec    |  service scope    |
| 6 Security  0/1 |  To confirm  [Confirm] [Change]  | Data · AI         |
| 7 UX        0/3 |                                  | Project Mgmt      |
| 8 Operations0/2 | Routing facts          8 of 15   |  3 other domains  |
| Routing facts   | Existing service scope?          | Needs you (1)     |
|   8 of 15       |  ( ) Yes (o) No  AI: No, "new    | Innovation: rule  |
| Round 3 (later) |  tablet app…" [Confirm]          |  not yet confirmed|
|                 | Self hosted?  ( ) Yes ( ) No     |  [ Decide… ]      |
|                 |                                  | Not routed (4) v  |
+-----------------+----------------------------------+-------------------+
```

**B5. Domain sign-off, governance blocked (Checks tab of the rail)**

```
+-----------------+----------------------------------+-------------------+
| Sections        | Why this came to Security:       | Routing [Checks]  |
| Relevant to     |  not an existing service scope   |  History          |
|  Security (6)   |                                  | Domain sign-offs  |
| 1 Strategic     | Sign off for Security            | Done  AI          |
| 2 Clinical      | [ ] I have reviewed this request |   R. Kim, 8 Dec   |
| …               | Comment (required)               | Done  Project Mgmt|
| 8 Operations    | [______________________________] |   L. Ortiz, 9 Dec |
|                 | The submitter will see this      | Waiting  Security |
|                 | comment. Do not enter patient    |   you can sign    |
|                 | details.                         | Waiting  Data     |
|                 | [ Sign off for Security ]        |   only Data can   |
|                 | Flag as misrouted…               | ----------------- |
|                 |                                  | Governance:       |
|                 |                                  | cannot start yet. |
|                 |                                  | Waiting for 2:    |
|                 |                                  | Security, Data    |
+-----------------+----------------------------------+-------------------+
```

**B6. AI suggestion card (inline on every suggested field, all visible at once)**

```
| Short description (required)                Suggested by AI · not saved|
| +-------------------------------------------------------------------+  |
| | A tablet checklist that writes discharge steps back to the record.|  |
| +-------------------------------------------------------------------+  |
| From your description: "…a checklist on the tablet that fills in       |
| the chart…"                                                            |
| [ Accept ]  [ Edit ]  [ Reject ]              3 suggestions to review  |
|                                               Next suggestion v        |
```

- **Branching:** a revealed question is inserted directly below its trigger with a left border, the text "Shown because you answered Yes", and a polite announcement (**Dyn-1**). The outline count updates (**Dyn-3**). Insertions happen only below the field that has focus, so content the user is reading never jumps. A removed question collapses to a one-line "Not needed because…" for the rest of the visit instead of vanishing.
- **Autosave and errors:** shared autosave per field. Format errors show on blur; required-ness is checked on "Review answers", which moves focus to the error summary; each summary link scrolls to and focuses the field. The outline marks sections "There is a problem".
- **Mobile:** the weak point. The side outline collapses to a top "Section 1 of 2" menu; the sticky bar shrinks to save status plus one button; the BA right rail becomes a bottom sheet. With the on-screen keyboard open, two sticky bars leave little room, and WCAG 1.4.10 reflow at 320 px needs care.
- **Build cost: medium.** Outline with live completeness, scroll tracking, sticky regions, a three-column responsive layout, and the context rail with tabs. Long-text-heavy rounds make a very long page; section cards need collapse/expand state.
- **Honest weaknesses:** for a first-time submitter all 7 questions and several AI cards arrive at once; with every suggestion visible the easy path is to accept down the page without reading the evidence (automation bias, against the spirit of **AI-1**). Errors can be far from the button that revealed them. 41 questions on one page strains **Memory and load** unless sections are collapsed by default. The patient-details caption repeats under every free-text box on screen, which `paged` avoids by showing one box at a time.

---

### 3.C Alternative C: Task-list hub with conversational start (not built in v1)

A hub page lists tasks with statuses; each task opens its questions; the hub is where you start, resume and finish. The AI start is a conversation-shaped panel. The BA gets a board by stage and a request hub whose tasks open in a side drawer. It would need a third layout mode.

**C1. Intake (hub, with the conversational start as task 1)**

```
+------------------------------------------------------------------------+
| U of U Health  Innovation idea                  Saved 10:42   J. Doe v |
| Draft > First review > Detailed review > Sign-offs > Decision          |
+------------------------------------------------------------------------+
| Your idea: Bedside discharge checklist app (draft, not sent)           |
| You have completed 2 of 4 tasks.                                       |
|------------------------------------------------------------------------|
| 1  Describe your idea in your own words (optional)       Completed     |
| 2  About the idea                 4 questions            Completed     |
| 3  People and flags               3 questions            Incomplete    |
| 4  Check and send                                        Cannot start  |
|                                    yet: finish task 3 first            |
|------------------------------------------------------------------------|
| [ Continue with task 3 ]                                               |
+------------------------------------------------------------------------+
```

**C2. Review answers (task 4, grouped by task)**

```
+------------------------------------------------------------------------+
| < Back to your tasks                        Task 4 · Check and send    |
| About the idea                                         Change section  |
|   Title           Bedside discharge checklist app                      |
|   Problem         Nurses re-enter discharge steps…                     |
| People and flags                                       Change section  |
|   Sponsor         Maria Gomez · m.gomez@example.org                    |
|   Uses AI         Yes   (Suggested by AI, accepted)                    |
|   Involves PHI    Yes                                                  |
|------------------------------------------------------------------------|
| Check that nothing above identifies a patient.                         |
| [ Send to the intake team ]     Back to your tasks                     |
+------------------------------------------------------------------------+
```

**C3. BA triage queue (board by stage)**

```
+------------------------------------------------------------------------+
| Board   Filter: Domain v  Owner v  Age v      [ View as table ]        |
+-----------------------+-----------------------+------------------------+
| Triage (4)            | Assessment (3)        | Domain review (2)      |
| INN-2026-0042         | INN-2026-0039         | INN-2026-0037          |
| Bedside discharge…    | Clinic wayfinding…    | Voice notes for…       |
| 3 days · PHI · AI     | 9 days · you          | 12 days · 2 of 4 signed|
| Move to v             | Move to v             | Move to v              |
|                       |                       |                        |
| INN-2026-0041 …       | INN-2026-0038 …       |                        |
+-----------------------+-----------------------+------------------------+
| More columns: Governance (3) · Decided (9) · Disqualified (2)     >    |
| Each card has a "Move to" menu; dragging is optional, never required.  |
+------------------------------------------------------------------------+
```

**C4. BA request detail with routing panel (hub; a task open in a drawer)**

```
+-------------------------------------------+----------------------------+
| INN-2026-0042 Bedside discharge checklist | Task 3 · Confirm routing  X|
| Stage: Assessment · Owner: you            | Routed (4)                 |
|-------------------------------------------| Security                   |
| 1 Round 2 questions (25)      Completed   |  Not an existing service   |
| 2 Routing facts (15)          Completed   |  scope                     |
| 3 Confirm routing             Incomplete  | Data                       |
| 4 Round 3 questions (41)      Incomplete  |  New non-public data access|
| 5 Domain sign-offs            Cannot      | AI                         |
|                               start yet   |  Anticipated to use AI     |
| 6 Governance decision         Cannot      | Project Mgmt               |
|                               start yet   |  3 other domains routed    |
|-------------------------------------------| Needs your decision (1)    |
| History (14 events)                  Show | Innovation: rule not yet   |
|                                           |  confirmed    [ Decide… ]  |
|                                           | Not routed (4)        Show |
+-------------------------------------------+----------------------------+
```

**C5. Domain sign-off, governance blocked (sign-offs are tasks)**

```
+------------------------------------------------------------------------+
| INN-2026-0042 Bedside discharge checklist app   Stage: Domain review   |
|------------------------------------------------------------------------|
| 5 Domain sign-offs                                    2 of 4 completed |
|   5a AI                 R. Kim, 8 Dec  "No model risk…"   Completed    |
|   5b Project Mgmt       L. Ortiz, 9 Dec                   Completed    |
|   5c Security           Your domain                       Incomplete   |
|      [ Open sign-off for Security ]                                    |
|   5d Data               Only Data reviewers can sign      Incomplete   |
| 6 Governance decision                                     Cannot start |
|      yet: waiting for Security and Data                                |
+------------------------------------------------------------------------+
```

**C6. AI suggestion card (conversation panel plus "what I understood" list)**

```
+----------------------------------+-------------------------------------+
| Describe your idea               | What I understood (AI, check each)  |
| Do not enter patient details.    |                                     |
| You: We type the same discharge  | Problem                             |
| steps into three places and      |  Nurses re-enter discharge steps…   |
| things get missed. A tablet      |  from "…same discharge steps into   |
| checklist could fill the chart.  |  three places…"                     |
|                                  |  [ Accept ] [ Edit ] [ Reject ]     |
| Assistant (AI): I drafted 3 of 7 | Who benefits                        |
| answers from that. I could not   |  Inpatient nurses                   |
| find: sponsor, PHI, uses AI.     |  from "…we type…" (weak evidence)   |
|                                  |  [ Accept ] [ Edit ] [ Reject ]     |
| [ Add more detail…            ]  | Sponsor: nothing found. You will be |
| [ Go to my tasks ]               | asked in task 3.                    |
+----------------------------------+-------------------------------------+
```

The assistant does not put its own questions to the submitter. AI follow-up questions exist in v1 (D-40, §6.15), but they are proposed to the BA and reach the submitter only after the BA approves them. "Conversation" here means the person may add text more than once and see the understood list update; a new suggestion never replaces an item the person has accepted or edited (**AI-2**).

- **Branching:** inside a task, questions behave as in B. At hub level a branch can add or remove a whole task; the hub shows the new task with "Added because you answered Yes to 'Uses AI'" and never renumbers silently. Statuses, not counts, carry progress, so **Dyn-3** holds without arithmetic surprises.
- **Autosave and errors:** shared autosave. A task saved with an invalid answer gets the status "There is a problem", so an error is two steps from its field (hub, then task). The hub is the resume point.
- **Mobile:** the submitter hub is a simple list and works well. The two-pane conversation stacks. The BA board does not fit a phone and falls back to the table; drawers become full-screen pages.
- **Build cost: high.** A task-status engine, the hub page, and still an inner mode for the questions of each task, so C contains most of A or B. Add the conversation panel with incremental re-suggestion, the board with an accessible non-drag move, and drawers with focus management.
- **Honest weaknesses:** for 7 questions the hub is an extra navigation layer that GOV.UK itself advises against for short transactions. The conversation shape invites the model that the assistant is an agent who will ask and handle everything (HAX G1 at risk), and it makes the no-AI path look like a missing feature. Board columns hard-code "a stage per column", which strains now that an Admin can add stages by publishing; and stage-by-drag invites slips that the workflow rules then reject.

---

## 4. Evaluation

### 4.1 Decision rule, written before the scores

1. An alternative that breaks a binding rule in a way the mode cannot repair is eliminated for that role.
2. Submitter side is ranked on the first-time-user rules: **Simplicity**, **Memory and load**, **Feedback**, **Discoverability**, **Equity** (including phone), and **AI-1**. Reviewer side is ranked on **Flexibility**, **Structure**, **Perceptibility**, **Dyn-5**, **Synthesizability**.
3. A hybrid is allowed only if both modes run inside the one shared frame of §3.0, so **Consistency** holds.
4. Ties go to the lower build cost.
5. These scores are a predictive evaluation by one analyst. Think-aloud results (§9) override them.

Caveat: the rule above and the scores below were written by the same person. The Director should read and amend 4.1 before reading 4.2.

Scale: 3 = satisfies the rule as designed; 2 = satisfies it with a named mitigation; 1 = works against the rule.

### 4.2 Rules that discriminate

| HCI rule | A Interview | B Sectioned | C Hub | Reason for the difference |
|---|---|---|---|---|
| **Discoverability** | 2 | 3 | 3 | A reduces the outline to a step label; needs the stage strip and a "see all questions" link |
| **Simplicity** | 3 | 2 | 2 | B shows all at once; C adds a navigation layer |
| **Perceptibility** | 2 | 3 | 3 | Section completeness is only visible at the end in A |
| **Consistency** | 3 | 3 | 2 | C has two navigation levels and a drawer variant; more ways for views to differ |
| **Flexibility** (reviewers) | 1 | 3 | 2 | A forces sequence on experts; C needs a hub round-trip per task |
| **Equity** (WCAG, phone) | 3 | 2 | 2 | B: sticky regions, reflow, long page for screen readers. C: board, drawers |
| **Ease** (resume) | 3 | 2 | 3 | A resumes at a page, C at the hub; B resumes at a scroll position |
| **Structure** | 2 | 3 | 3 | A flattens sections into a sequence |
| **Feedback** (errors) | 3 | 2 | 2 | A: the error is on the page that caused it. B: distance. C: two hops |
| **Memory and load** | 3 submitter / 1 BA | 2 | 3 | A hides earlier answers from the BA; B puts 7 (or 41) on one page |
| **Learned helplessness** | 2 | 3 | 3 | In A a submitter can stall on one unknown answer |
| **Synthesizability**, **Distributed cognition** | 2 | 3 | 2 | B keeps History and Checks beside the work; A and C put them a click away |
| **Dyn-1** revealed question next to trigger | 2 | 3 | 2 | A: next in time, not in space. C: may appear as a new task |
| **Dyn-3** honest progress | 2 | 3 | 3 | A's "3 of 7" becomes "3 of 8"; honest but unsettling |
| **Dyn-5** routing shows reason | 2 | 3 | 2 | Only B shows reasons, and the Innovation decision, while the facts that drive them are being edited |
| **Dyn-6** walkthrough of every path | 3 | 2 | 2 | A's paths are enumerable page by page |
| **AI-1** per-item suggestion with evidence | 3 | 2 | 2 | A gives each suggestion full attention. B invites accept-down-the-page. C blurs suggestion and agent |
| **AI-5** works without AI | 3 | 3 | 2 | C's first task and its signature panel are absent |

Rules that do **not** discriminate, because the shared frame, the data layer or the screens of §6 satisfy them equally in all three: **Affordances**, **Mapping**, **Comfort**, **Constraints**, **Tolerance**, **Documentation**, **Gulf of execution**, **Gulf of evaluation**, **Slips vs mistakes**, **Value-sensitive design**, **Dyn-2**, **Dyn-4**, **AI-2**, **AI-3**, **AI-4**. They still bind (§8 traces each to a mechanism); they just do not help choose.

### 4.3 Role tasks

| Task (from §2) | A | B | C | Note |
|---|---|---|---|---|
| Submitter: first request on desktop | 3 | 2 | 2 | 7 questions: A is shortest to understand, B shortest to complete |
| Submitter: first request on a phone | 3 | 2 | 3 | |
| Submitter: start from free text and confirm suggestions | 3 | 2 | 2 | |
| Submitter: stop and resume | 3 | 2 | 3 | |
| Submitter: answer a request for information | 3 | 2 | 3 | A deep-links to the one question; B to a position on a page |
| Submitter: read status, reasons, analyst answers, comments, decision | 3 | 3 | 3 | Same page in all (§6.4) |
| BA: scan and prioritise the queue | 2 | 3 | 2 | A hides the backlog shape; C's board lacks sortable age |
| BA: round 2 while talking to the submitter | 1 | 3 | 2 | Needs free order and neighbours in view |
| BA: confirm carried-forward answers and facts | 2 | 3 | 2 | In B the round 1 answer, the fact and the routing effect are on one screen |
| BA: round 3 with carried-forward answers | 1 | 3 | 2 | |
| BA: read reasons, decide Innovation, override | 2 | 3 | 2 | |
| BA: disqualify or return with a reason | 3 | 3 | 3 | Same dialog |
| Reviewer: find my items | 3 | 3 | 2 | |
| Reviewer: sign off for my domain | 3 | 3 | 3 | A's single-purpose page is the least error-prone |
| Reviewer and BA: see what blocks governance | 2 | 3 | 3 | |
| Admin: edit, check, preview, publish | same | same | same | The editor is not rendered by a layout mode (§6.7) |
| **Build cost** (lower is cheaper) | Low | Medium | High | C includes an inner A or B and a third mode |

Totals are deliberately not summed: the rows are not equally important and a sum would hide that A scores 1 on the BA's two largest tasks.

### 4.4 What the matrix says, plainly

- A is the best submitter design and the worst BA design.
- B is the best BA and reviewer design and a mediocre first-time and phone design.
- C is never worst and never best, and costs the most. Its one clear win, statuses as honest progress, can be borrowed without adopting the hub.

**Effect of the Director's decisions on the scores.** None changed rank, and no cell moved by a full point:

- Round 1 at 7 questions (D-1) strengthens the case against a hub for submitters.
- Carry-forward confirmation (D-13) and the hand decision for Innovation (D-14) add two BA tasks where the fact, its source and its effect on routing should be visible together. They widen B's lead for the BA.
- What the submitter may read (D-10) makes the request page long. It is read-only and the same in every alternative; it is best rendered `sectioned` behind disclosures, so submitters now meet `sectioned` when reading, never when answering.
- The admin editor (D-8) means questions and stages can change without a release. That raises the weight of **Dyn-6**, where A's page-by-page paths are easiest to walk, and it weakens C's stage-per-column board.
- The Gate 1 additions (attention list, command palette, attachments, export, undo, follow-up questions; D-26, D-27, D-37, D-39, D-40) sit in the shared frame or on the request, so they are the same in all three alternatives and move no score. Two points favour the approved hybrid slightly: approved follow-up questions reach the submitter as a short `paged` set, and the BA reviews AI-proposed questions as a list with evidence beside each, which is what `sectioned` is for.

---

## 5. Recommendation

**The hybrid is approved (D-22): inside one frame, people who are answering for the first time get `paged`; people who are working or reading get `sectioned`. From Alternative C take only the status vocabulary (Completed, Incomplete, Cannot start yet, There is a problem) for section outlines, sign-off checks and unavailable request types. Do not build the hub, the board or the conversation panel in v1.**

Concretely:

| View | `layout` | `chunkBy` | `outline` | `context` | `aiEntry` |
|---|---|---|---|---|---|
| Round 1 (submitter) | `paged` | `question`; the two yes/no flags share one page | `stepLabel` + stage strip | `none` | `freeText` |
| Request for information, including approved follow-up questions (submitter) | `paged` | `question` (only the asked questions) | `stepLabel` | `none` | `none` |
| Request page: analyst answers and comments (submitter, read-only) | `sectioned`, collapsed | `section` | disclosures | `none` | `none` |
| Round 2 with routing facts, round 3 (BA) | `sectioned` | `section` | `side` | `earlierAnswers` + `routing` | routing-fact suggestions inline |
| Domain review | `sectioned`, read-only + sign-off | `section` | `side` | `routing` (Checks tab first) | draft analysis where scoring is on |
| Governance decision (BA) | `sectioned` | one card | none | Checks | `none` |
| Admin definition editor | not a rendered view: purpose-built screens that use the same frame and field controls | | | | |

Reasons, in order of weight:

1. **Two user groups, two designs** is the first rule in `HCI-RULES.md`, and the matrix agrees: no single mode scores above 2 for both groups. A novice with 7 questions gets one decision per screen, local errors and a phone-native layout. An expert with 25 to 41 questions, 15 facts and a hand decision gets free order, neighbours in view and reasons beside the facts.
2. **It is the cheapest pair, and the two modes are one renderer.** `paged` is `sectioned` with a chunk size of one and a router instead of a scroll container; both sit on the same evaluator, field registry, autosave and error summary. The hub costs more than both together and GOV.UK's own guidance says not to use a task list for a short transaction.
3. **It is the safest shape for AI.** One suggestion per page with its evidence resists accept-without-reading for the person least able to judge the output; for the BA, routing-fact suggestions sit in the same row as the closed question and the quote, and the routing reasons update in the rail as facts are confirmed (**AI-1**, **AI-3**, **Dyn-5**).

Mitigations the recommendation must carry, from its own weak scores:

- `paged`, **Discoverability/Perceptibility**: stage strip always visible; "See all 7 questions" link on the start page; step label names the section.
- `paged`, **Learned helplessness**: "Skip for now" on every optional question and "Save and finish later" on every page; the check page lists what is still missing with links.
- `paged`, **Dyn-1/Dyn-3**: the added-question cue and announced count change described in 3.A.
- `sectioned`, **Memory and load**: sections collapsed by default except the current one; 4 to 5 questions per card; long sections split by the subsections the source already gives or by sub-cards.
- `sectioned`, **Equity**: rail becomes a bottom sheet under 1024 px; single-key shortcuts scoped to the focused list and switchable off.
- Both, because an Admin now chooses the mode per view: the linter warns when a submitter-answered view is `sectioned`, when a `paged` view exceeds 15 questions, and when a card would hold more than 5.

**What would reopen the decision** (D-22 stands unless one of these is observed):

- Round 1 grows past roughly 15 questions (now possible by a publish) or needs input from more than one person or session: build the hub as a third mode and give submitters `paged` tasks inside it.
- Think-aloud (§9): two or more of five submitters fail to finish unaided, or ask "how many more?" or abandon mid-way on the `paged` flow, while a `sectioned` prototype does not show it: move submitters to `sectioned` with collapsed sections. This is a one-property change in the view.
- BAs turn out to complete round 2 in question order from a script: `paged` at `chunkBy: section` becomes viable for them and the rail matters less.
- NPP, AI or EDW (O-6) arrive with a long submitter round: that type's view may need the hub; Innovation's views are untouched.

**Remaining conflicts and gaps between the requirements and the HCI rules** (for the PM, architect and Director; none is resolved here):

1. **In-app notifications only (D-39) vs Gulf of evaluation and Perceptibility.** The attention list (§6.10) tells a person what is waiting once they are in the app. Someone who does not sign in still learns nothing: a submitter asked a question, or a reviewer with a new item, can leave a request waiting indefinitely. The design says "We do not send email" wherever a person might expect one; the gap that remains is outside the interface.
2. **Tolerance vs where undo stops (D-26, D-27).** Undo ends at the next event on the request, and a recorded governance decision is reversible only by an Admin. A BA who notices a wrong disqualification after the submitter has reacted, or a wrong recorded decision, cannot take it back. The interface says so before the action and afterwards (§6.12). "The next event" is not defined in the requirements; the interface shows whatever the server says ended the window.
3. **Value-sensitive design and Gulf of evaluation vs what is withheld from the submitter (D-46, D-48).** A misroute flag is hidden from the submitter until the BA resolves it, and an Admin can hide the reasons for a kind of stage change. In both cases the submitter can see that a request is paused or moved without seeing why. The request page still names who has it and what happens next; it does not invent a reason. (BA typing is no longer exposed: D-41 keeps an answer staff-only until the BA leaves the field or marks it answered. Leaving a box by accident still publishes it, and the cue says so.)
4. **Tolerance and Ease vs "never kept on the device" (D-38).** With no local copy, a lost connection followed by a closed or reloaded page loses the unsaved answers. §6.16 limits the loss to one page for submitters and says so plainly, but cannot prevent it.
5. **Tolerance vs fixed definition versions (D-28).** A request started on a faulty version stays on it until an Admin moves it, one request at a time, with a reason (E7). There is no bulk move, by decision.
6. **Dyn-6 (every configured path walked before release) vs one Admin publishing (D-29).** Decided: one Admin publishes when the automatic checks pass. The design records which roles were previewed and requires a reason, so a skipped preview is visible, but nothing makes a second person look.
7. **Consistency ("definitions change content, never interaction") vs layout as a view property.** An Admin can switch a view between `paged` and `sectioned`. The frame stays identical and the linter warns, but the interaction within a form can change by publish.
8. **Gulf of execution ("one front door") vs the request-type picker (D-7, D-30).** The submitter makes one classification choice, and an Admin can now add more types. It is harmless while only Innovation can be started. Each further startable type raises the wrong-door risk ("my idea uses AI: is it Innovation or AI?"); the only defences are the plain names and descriptions an Admin writes, and there is no move between types.
9. **Mapping and Learned helplessness vs the three types without content (O-6).** The type editor now has a plain name, a description and a "what to do instead" line (E0), so the gap is content, not design: until their owners supply those lines, NPP, AI and EDW show an acronym and no alternative.
10. **Simplicity and Mapping vs what the submitter may read (D-10, D-24).** About 70 analyst answers, the routing reasons for nine domains, confirmed scores and the committee summary, all in analyst vocabulary, are open to a novice. Progressive disclosure keeps the status first, but the content is not written for them. Confirmed scores built on the sample rubric are shown to the submitter with the sample label; a submitter may still take the number to heart.
11. **Flexibility ("bulk actions") vs required per-item reasons.** Disqualify, override, sign-off, undo and misroute flags each need a specific reason, so bulk is limited to assign, filter and export. Assigning does not lock a request: any BA can still act on it (D-45).
12. **Memory and load (4 to 5 per chunk) vs section sizes.** Sections 3 and 5 have 9 questions each, section 4 has 8, round 1 has 7, and there are 15 routing facts. The renderer splits cards; the linter warns.
13. **O-5 (not confirmed as approved for patient information) vs attachments and export.** A caption can stop typed patient details; it cannot see inside a file. §6.13 adds a per-file confirmation, which is a reminder, not a check. Exports and opened attachments put request content on the device, which D-38 avoids for unsaved answers; §6.14 says so on the dialog. Warning fatigue remains a risk across captions, the file statement and the export line.
14. **Person field (D-12, D-33).** A basic-profile directory permission returns name and email only, so two people with the same name are told apart by email alone. The typed fallback is decided (D-33) and is labelled "Not checked against the directory" wherever it appears.
15. **Flexibility vs Equity and Discoverability for the command palette (D-37).** Ctrl/Cmd+K may collide with a browser or assistive-technology shortcut, and a shortcut alone is invisible. The header control is the guaranteed route; the palette holds nothing that a menu does not.
16. **Field types.** The question bank's seven types are not enough: `yesNo`, `number`, `date` and a sign-off type are required, and are listed in §7.1.
17. **AI calls may exceed 29 seconds** (PROJECT-PLAN §6): suggestions must be able to arrive after the person has started typing, which makes **AI-2** a layout requirement (the card sits beside a typed answer), not only a data rule. AI reads typed answers only; reading attached files is not designed.
18. **Discoverability and Learned helplessness vs uploads switched off when deployed (D-43).** In a deployed stage without malware scanning nobody can add a file. §6.13 shows the Files area with the reason in words and no dead control, but it cannot offer another way to send a file.
19. **Dashboard (D-36).** The audience is decided; the age bands are not, and §6.9 leaves them unset.

---


## 6. Screens that are the same in every alternative

### 6.1 Request-type picker (start page) [D-7, O-6]

The start page is the picker; choosing a type is not an extra step. A type can be started when it has a published version with at least one round 1 question. That is derived from the definitions, not a switch, so the first publish of an NPP definition makes its card live with no code change.

```
+------------------------------------------------------------------------+
| U of U Health  Intake                                       J. Doe v   |
+------------------------------------------------------------------------+
| Waiting for you (1)   INN-2026-0031: you have been asked a question    |
|                                                [ Answer the question ] |
|------------------------------------------------------------------------|
| What would you like to send in?                                        |
|                                                                        |
| +--------------------------------------------------------------------+ |
| | Innovation idea                                                    | |
| | [one-sentence description from the Innovation definition]          | |
| | 7 questions. You can stop and come back; your answers are saved.   | |
| | See all 7 questions                                                | |
| | [ Start an Innovation idea ]                                       | |
| +--------------------------------------------------------------------+ |
|                                                                        |
| Other request types                                                    |
|   NPP   Cannot be started yet. Its questions have not been added.      |
|   AI    Cannot be started yet. Its questions have not been added.      |
|   EDW   Cannot be started yet. Its questions have not been added.      |
|                                                                        |
| Your submissions (2): 1 draft, 1 in first review    See my submissions |
+------------------------------------------------------------------------+
```

- **Wording for an unavailable type, exactly:** status "Cannot be started yet." then reason "Its questions have not been added." If the type has a "what to do instead" line (a field of the type, E0 in §6.7), it follows: "Until then: <the type's text>". No fallback text is invented when that line is empty; the linter warns the Admin that a listed type has no such line.
- Unavailable types are text rows, not disabled buttons: a disabled button cannot take focus, so its reason would be lost to keyboard and screen-reader users (**Constraints**, **Equity**). They are read in order after the Innovation card.
- Each type shows the plain name and one-sentence description an Admin entered for it (D-30). NPP, AI and EDW show only their acronyms here because nobody has supplied those lines yet (item 9 in §5). The Innovation description is definition text, shown here as a placeholder.
- The first block is the attention list (§6.10). It is one line when nothing is waiting ("Nothing is waiting for you.") so a first-time submitter still meets the start card first.
- A time estimate ("about N minutes") is added only after §9.2 measures it.
- After "Start": the describe-your-idea page (§6.3), then question 1.

### 6.2 Person field (executive sponsor) [D-12]

A single-selection type-ahead over the University directory. It searches by name or email after two characters, waits about 300 ms after the last keystroke, and shows at most eight results, each as name and email (the only fields a basic-profile permission returns).

```
1 Empty
   Who is the executive sponsor?                              (required)
   Start typing a name or email. We search the University directory.
   [ ________________________________________________________ ]

2 Typing, fewer than 2 characters: no search yet; the hint stays.

3 Loading
   [ mar_____________________________________________________ ]
   | Searching the directory…                                  |

4 Results                      announced: "3 people found"
   [ mar_____________________________________________________ ]
   | Maria Gomez      m.gomez@example.org                      |
   | Marcus Lee       marcus.lee@example.org                   |
   | Mark Tanaka      m.tanaka@example.org                     |
   | Can't find them? Enter a name and email yourself          |

5 No match
   [ marq____________________________________________________ ]
   | No one found for "marq". Check the spelling, try their    |
   | email, or enter a name and email yourself.                |

6 Directory unavailable
   The directory search is not working right now.  [ Try again ]
   You can carry on: enter the sponsor yourself.
   Name [______________________]  Work email [__________________]
   This will be marked "Not checked against the directory".

7 Chosen (from the directory)
   Who is the executive sponsor?                              (required)
   [ Maria Gomez · m.gomez@example.org   x ]            Change

8 Chosen (typed)
   [ Maria Gomez · m.gomez@example.org   x ]            Change
   Not checked against the directory.
```

- **Fallback when the directory is unavailable or has no match (D-33):** a typed name and work email, stored and labelled "Not checked against the directory" everywhere the person appears (check answers, the request page, the BA view, exports). The BA sees "Typed by the submitter. Not checked against the directory." with a "Find in directory" action. The submitter is never blocked (**Learned helplessness**).
- More than eight matches: "Showing the first 8. Keep typing to narrow."
- Keyboard and screen reader follow the WAI-ARIA combobox pattern: focus stays in the text box, Down Arrow moves through results, Enter chooses, Escape closes; the result count and the loading and failure messages are announced.
- The chosen person is a chip with a remove button whose accessible name is "Remove Maria Gomez". Choosing replaces the text box (single selection), so there is no state where text and chip disagree.
- AI prefill never fills this field: a name in free text is not a directory identity. It may say "You mentioned 'Dr. Gomez'. Search for them?" which puts the text in the search box and nothing more (**AI-2**).
- Local run: results come from a sample directory and the list is headed "Sample directory (mock)".

### 6.3 Patient-details warning [O-5]

Whether the system may hold PHI is open, so the interface must warn at every free-text box without becoming wallpaper. Three fixed pieces of wording, used nowhere else and never reworded:

| Piece | Exact wording | Where |
|---|---|---|
| Caption | "Do not enter patient details." | Directly under every free-text box whose content is stored on a request: answers, describe boxes, the describe-your-idea box, reasons, comments. Hint style (same size and colour as help text), no icon, no colour, not dismissible. Part of the field's accessible description, so it is read with the label |
| Statement | "Do not enter patient details. Describe the idea without names, record numbers, dates of birth or anything else that could identify a patient." with a "Why" disclosure: "This site has not been confirmed as approved to hold patient information." | Once per form, where the person first meets free text: on the describe-your-idea page between the label and the box; at the top of a `sectioned` round; at the top of the definition editor |
| Check line | "Check that nothing above identifies a patient." | Once, on check answers, directly above the Send button |

```
+------------------------------------------------------------------------+
| < Back                                     Innovation idea · Start     |
| Describe your idea in your own words (optional)                        |
| We will suggest answers to some of the 7 questions from what you       |
| write. Suggestions can be wrong; you check each one.                   |
|                                                                        |
| Do not enter patient details. Describe the idea without names, record  |
| numbers, dates of birth or anything else that could identify a         |
| patient.   > Why                                                       |
| +--------------------------------------------------------------------+ |
| |                                                                    | |
| +--------------------------------------------------------------------+ |
| Do not enter patient details.                                          |
| [ Suggest answers ]     [ Answer without suggestions ]                 |
+------------------------------------------------------------------------+
```

Why this does not become noise:

- One wording, one position, one style. People learn it once and stop re-reading it, but it is always in view at the moment of typing, which is the only moment it matters.
- No pop-up, no toast, no confirmation tick-box, no repeat on closed questions. A modal on every text box would be dismissed by habit (a slip the design would be training).
- In `paged` mode one box is on screen, so the caption appears once. In `sectioned` mode it repeats under each box; that is the requirement's cost and is why the statement appears only once per page.
- The "Involves PHI?" question is where the warning is most likely to be misread. Its help text reads: "Answer Yes if the idea would use patient information. Do not put any actual patient information on this form."
- Not in the requirements, offered as an option: a non-blocking hint when text looks like a record number or date of birth. It is not designed here.

### 6.4 The submitter's view of a request [D-10, D-24, D-25, D-41, D-46, D-48, D-49]

The submitter may read status and owner, history, any request for information, the disqualification reason, the BA's round 2 and 3 answers once the BA has left each field or marked it answered, the routing reasons (including override and hand-decision reasons), each domain's sign-off comments, confirmed scores, the committee summary, and the governance decision with conditions. They never see an AI draft that no person has confirmed. The order below keeps the answer to "where is it and is anything needed from me?" first and uncollapsed; everything else is one click away and stays closed until asked for.

```
+------------------------------------------------------------------------+
| < My submissions                                            Export v   |
| Bedside discharge checklist app          INN-2026-0042 · Innovation    |
| Draft > First review > Detailed review > [Sign-offs] > Decision        |
|------------------------------------------------------------------------|
| Where it is      Sign-offs: 2 of 4 domains have signed                 |
| Who has it now   Security reviewers and Data reviewers                 |
| What is next     When all four have signed, the intake team takes it   |
|                  to a governance body for a decision.                  |
| Last change      9 Dec · L. Ortiz signed off for Project Management    |
| Nothing is needed from you right now. We do not send email. Anything   |
| we need from you appears under "Waiting for you" when you sign in.     |
|------------------------------------------------------------------------|
| > Your answers (7)                                                     |
| > What the intake team recorded: first review (25 answers, 15 facts)   |
| v What the intake team recorded: detailed review (being written)       |
|     18 of 41 answered so far · last change today 10:42                 |
|     You see each answer once the analyst has finished writing it.      |
|     Answers may still change until this review is finished.            |
|     ...                                                                |
| > Which IT domains are involved, and why (4 of 9 involved)             |
| v Domain sign-offs (2 of 4)                          1 new since 8 Dec |
|     AI             Signed   R. Kim, 8 Dec    "No model risk beyond…"   |
|     Project Mgmt   Signed   L. Ortiz, 9 Dec  "Needs a project lead…"   |
|     Security       Waiting                                             |
|     Data           Waiting                                             |
| > Scores (1 confirmed)                                   sample rubric |
| > Summary for the committee (not written yet)                          |
| > Files (2)                                                            |
| > History (14 events)                                                  |
+------------------------------------------------------------------------+
```

The top block changes with the state; the disclosures below it do not move:

```
Asked a question (shown above everything else)
| You have been asked 2 questions                     A. Shah, 5 Dec     |
|   [ Answer the questions ]                                             |

Disqualified
| Where it is      Not going forward (disqualified) · 9 Dec              |
| Reason given     "Duplicates a project already funded this year."      |
|                  A. Shah, business analyst                             |
| What is next     Nothing more will happen to this request. Questions   |
|                  about the decision: contact A. Shah.                  |

A disqualification that was undone (D-26)
| Where it is      First review                                          |
| Last change      9 Dec · A. Shah undid the disqualification of 9 Dec:  |
|                  "Disqualified the wrong request."                     |

Decided
| Where it is      Decided · 14 Jan                                      |
| Decision         Approved with conditions · by TISG                    |
| Conditions       "Pilot on one unit; security review of the vendor."   |
| Recorded by      A. Shah, business analyst                             |
```

Two of the disclosures, opened:

```
| v Which IT domains are involved, and why (4 of 9 involved)             |
|     Security       Involved       New access to non-public data: Yes   |
|     Innovation     Involved       Decided by A. Shah, 5 Dec:           |
|                                   "New to the organisation."           |
|     Legal          Not involved   Changed by A. Shah, 5 Dec (the rules |
|                                   said involved): "No contract is      |
|                                   needed for a pilot."                 |
|     Architecture   Not involved   No new system or integration         |
|     ...                                                                |
| v Scores (1 confirmed)                                                 |
|   SAMPLE RUBRIC: made-up criteria and weights. Not for real decisions. |
|   AI             3.4 of 5 (sample rubric)   Confirmed by R. Kim, 8 Dec |
|   Security, Data, Project Mgmt: no confirmed score yet                 |
```

- **Progressive disclosure, concretely:** eight disclosures, all closed on arrival except those holding something new since the last visit. Each label carries a count so its size is known before opening. Opened sections render `sectioned`, read-only, in the same section order the BA used (**Structure**).
- **Analyst answers appear one by one, when each is finished (D-25 as amended by D-41).** An answer reaches the submitter when the BA leaves its field or marks it answered; text the BA is still typing is staff-only and is not sent to the submitter's browser. If the BA reopens a visible answer, the submitter keeps seeing the last finished wording until the BA leaves the field again. While a round is open its label says "being written", with how many are answered and when the last one changed, and the line "Answers may still change until this review is finished." When the BA finishes the round the label changes to its counts.
- Analyst answers are headed "Written by A. Shah, business analyst, for the intake team" so the submitter knows whose words and for whom. Carried-forward answers show both values when they differ: "You said: No. The analyst recorded: Yes." For "Problem or unmet need" (D-31) both wordings are shown: "You wrote: … The analyst refined it to: …".
- **Routing reasons (D-24).** All nine domains are listed, involved or not, each with its reason in words (**Dyn-5**). A hand decision or an override shows who decided, when, their reason, and what the rules had said. Domain names are staff vocabulary; each has a one-line description from the definition where one exists.
- **Scores (D-24).** Only scores a named person has confirmed are listed, each with who confirmed it and when. A domain with only an unconfirmed AI draft reads "no confirmed score yet"; the draft, its number and its rationale are not sent to the submitter's browser at all. Showing sample-rubric scores to submitters, with the label, is the Director's decision (D-49). The sample-rubric label is on the section and beside each number (§6.6). Where scoring is switched off the section reads "Scoring is not available yet."
- **Committee summary (D-24, D-49).** Shown once a BA has confirmed it; before that the label reads "not written yet". It is headed "Summary prepared for the governance body by A. Shah (drafted with AI, checked by A. Shah)".
- Domain rows show the domain, state, reviewer, date and comment. A withdrawn sign-off (D-27) reads "Withdrawn by R. Kim, 10 Dec: <reason>" and the domain returns to Waiting. A misroute flag is not shown to the submitter while it is open; once the BA has resolved it, the flag, the BA's answer and both reasons appear in History (D-46). The reason for a stage change is shown unless an Admin has hidden that kind of change (D-48); a hidden reason leaves the event in History without its text.
- Files, export and questions from the intake team are in §6.13, §6.14 and §6.15.
- Disqualified wording is plain and leads with the state, then the reason in the BA's words, then who to contact. No apology text, no euphemism (**Value-sensitive design**). An undone action is stated as plainly, with its reason; nothing is quietly removed from History.
- Stage labels here are the submitter-facing ones; "Triage" never appears.
- On a phone the top block is the first screen; disclosures follow.


### 6.5 Routing panel details [D-11, D-13, D-14, D-31, D-32, O-1]

**Carried-forward from round 1.** The submitter's "Uses AI" and "Involves PHI" answers prefill the matching later questions and routing facts. Which later items match is definition data, visible to the Admin as "Carries forward from". Two more things carry forward. "Problem or unmet need" is the source's `strat.problem` question, answered by the submitter in round 1 and not asked again (D-31): in round 2 the BA sees the submitter's text marked "From round 1 · J. Doe (submitter)" and "To confirm", with "Confirm as written" and "Refine"; refining keeps the submitter's wording visible above the analyst's. And when the submitter answered "Involves PHI: Yes", the routing fact "new access to non-public data" arrives as Yes, marked "From round 1: Involves PHI = Yes" and "To confirm" (D-32); a No answer pre-fills nothing. In every case the value is shown, but it is not yet the BA's answer:

```
| Is the solution anticipated to use AI?                     (required)  |
|   (o) Yes   ( ) No                                                     |
|   From round 1 · J. Doe (submitter), 3 Dec                To confirm   |
|   [ Confirm ]   [ Change ]                                             |
```

- Until Confirm or Change, the item counts as unanswered in the outline ("To confirm" is its own status), and no routing rule reads it: the AI domain shows "Cannot be worked out yet: confirm 'Uses AI'".
- Confirm records the BA as the one who answered; Change opens the control. The submitter's round 1 answer is never altered. History shows both.
- An AI suggestion and a carried-forward value can both exist for one fact; they sit side by side with their sources, and the BA picks.

**Innovation: decided by hand.** The system shows the four facts and makes no recommendation.

```
+------------------------------------------------------------------------+
| Innovation                                      Needs your decision    |
| Rule not yet confirmed. The app does not decide this domain; you do.   |
|                                                                        |
| The four Innovation facts (from Routing facts)                         |
|   New product invention                   Yes   A. Shah, 9 Dec         |
|   Has health system value                 Yes   A. Shah, 9 Dec         |
|   Is either external and internal         No    A. Shah, 9 Dec         |
|     (wording from the rule; its meaning is not yet confirmed)          |
|   Has market introduction potential       Not answered       Answer    |
|                                                                        |
| Send this request to Innovation?                           (required)  |
|   ( ) Route to Innovation      ( ) Do not route to Innovation          |
| Reason (required)                                                      |
| [__________________________________________________________________]   |
| Do not enter patient details.                                          |
| [ Save decision ]                                                      |
+------------------------------------------------------------------------+
| Send to domains: unavailable. Waiting for: your Innovation decision.   |
+------------------------------------------------------------------------+
```

After the decision the card collapses to one row: "Innovation · Routed by hand · A. Shah, 9 Dec · 'New device concept with licensing interest' · Change".

- Neither option is preselected and there is no default; "Save decision" is unavailable until both a choice and a reason exist, and says which is missing.
- The words "Rule not yet confirmed" appear on the card, in the routing list row and in the checks panel. No computed result, score or AI suggestion is shown for the decision itself; AI may suggest the four facts, as for any fact.
- "Send to domains" is unavailable until the decision is saved, and its reason line names the decision (**Constraints**). The same reason comes from the server.
- Domain reviewers for Innovation, and the submitter, see "Routed by hand" with the BA's reason, not a rule reason (**Dyn-5**).
- When the rule's author answers O-1, an Admin changes the rule's mode in the editor (§6.7) and this card is replaced by an ordinary computed row. No screen is rebuilt.

**Project Management.** The row always shows the two inputs and the rule in words, because its result depends on the other rows:

```
| Project Mgmt  Routed       3 other domains routed (Security, Data, AI);|
|                            rule: 2 or more. Estimated hours: 60;       |
|                            rule: more than 80.                         |
| Project Mgmt  Cannot be    1 other domain routed so far; estimated     |
|               worked out   hours: 60. Waiting for: your Innovation     |
|               yet          decision.                                   |
```

The second state appears only when the Innovation decision could change the answer; if hours already exceed 80, or two others are already routed, Project Management is settled without waiting.

### 6.6 Governance decision and scoring [D-4, D-5, D-34, O-3]

```
+------------------------------------------------------------------------+
| Governance decision for INN-2026-0042            Stage: Governance     |
| All 4 routed domains have signed.                          See checks  |
|------------------------------------------------------------------------|
| Governance body (required)                                             |
|   ( ) DEC    [full name from the definition]                           |
|   ( ) EAC    [full name from the definition]                           |
|   ( ) TISG   [full name from the definition]                           |
|   ( ) AAC    [full name from the definition]                           |
|   ( ) DG     [full name from the definition]                           |
| Decision (required)      ( ) Approved                                  |
|                          ( ) Approved with conditions                  |
|                          ( ) Deferred                                  |
|                          ( ) Declined                                  |
| Conditions               [__________________________________________]  |
|                          The submitter will see these conditions.      |
|                          Do not enter patient details.                 |
| Date of decision (required)   [ pick or type a date ]                  |
| Only an Admin can reopen a decision once it is recorded.               |
| [ Record decision for INN-2026-0042 ]                                  |
+------------------------------------------------------------------------+
```

- The body is chosen by the BA from all five, as five radio options (the fixed control for a single choice), none preselected. There is no automatic suggestion of a body.
- While any routed domain is unsigned, the whole card is present but the button is unavailable: "Cannot record yet. Waiting for: Security, Data."
- The decision is four radio options, none preselected: Approved, Approved with conditions, Deferred, Declined (D-34). The list is definition data an Admin can edit. Choosing "Approved with conditions" makes Conditions required (D-49); the other three leave it optional. What "Deferred" does to the stage is workflow data and is not designed here.
- The button names the request, and the line above it states who can reverse the action. D-26 does not cover a recorded decision, so it stays Admin-only (item 2 in §5).

**Scoring uses a sample rubric.** Every place a score, a criterion or a rubric-based rationale appears carries the label, and each number carries it again so a cropped screenshot is still honest:

```
+-- Draft analysis for Security · Draft, not confirmed ------------------+
| SAMPLE RUBRIC: made-up criteria and weights. Not for real decisions.   |
| Score  3.4 of 5 (sample rubric)                                        |
| Criterion                    Weight   Draft score   Why (AI draft)     |
| Data sensitivity (sample)    40%      4 (sample)    "…writes to the…"  |
| Integration risk (sample)    60%      3 (sample)    "…three systems…"  |
| [ Confirm as R. Kim ]   [ Edit ]   [ Discard draft ]                   |
+------------------------------------------------------------------------+
```

- The label is driven by one property of the rubric definition, so no screen can omit it: draft analysis cards, the committee summary, any dashboard figure built on scores, and the rubric tab in the editor.
- Where scoring is switched off (deployed stages until the real rubric exists), the score area is still present and says: "Scoring is not available yet. The scoring rubric has not been supplied." (**Discoverability**: unavailable, with the reason.)
- How a real rubric replaces the sample one is not designed, because O-3 is open.
- "Draft, not confirmed" (**AI-3**) and "sample rubric" are separate labels and both show when both apply.

### 6.7 Admin definition editor [D-8, D-28, D-29, D-30]

Purpose-built screens inside the shared frame. An Admin works on one draft per request type; the draft is checked by the linter and published as a new immutable version; requests keep the version they started with. The editor is desktop-first.

The header is the same on every editor screen: request type, "Draft from v7 · 4 changes", save status, and three actions: Preview as, Check draft, Publish. Tabs: Questions, Rounds and roles, Routing rules, Workflow, Rubric, History. The statement "Changes apply only to requests started after you publish." sits under the header at all times.

**E0. Request types (D-30)**

```
+------------------------------------------------------------------------+
| Request types                                   [ New request type ]   |
|------------------------------------------------------------------------|
| Name              Code   Status                          Requests      |
| Innovation idea   INN    v7 published · can be started   31      Edit  |
| NPP               NPP    No published version            0       Edit  |
| AI                AI     No published version            0       Edit  |
| EDW               EDW    No published version            0       Edit  |
+------------------------------------------------------------------------+

+------------------------------------------------------------------------+
| New request type                                                       |
|------------------------------------------------------------------------|
| Plain name (required)                 [____________________________]   |
|   What a person would call it. No acronyms. Shown on the start page.   |
| One-sentence description              [____________________________]   |
|   Required before the type can be published.                           |
| Reference code (required)             [____]                           |
|   2 to 4 letters. Used in reference numbers such as NPP-2026-0001.     |
|   Cannot be changed after the first request of this type is sent.      |
| What to do instead, while it cannot be started                         |
|                                       [____________________________]   |
|   Shown on the start page after "Until then:".                         |
| Start from       ( ) An empty definition   ( ) A copy of Innovation v7 |
| Show on the start page before it can be started      ( ) Yes   ( ) No  |
| [ Create request type ]   Cancel                                       |
| The new type cannot be started by anyone until a version with at least |
| one round 1 question is published.                                     |
+------------------------------------------------------------------------+
```

- The list shows, per type, the status in the same words the start page uses, and how many requests use it. "Edit" opens the same four fields, then the type's definition editor (E1 to E6).
- The plain name, description and "what to do instead" line are what §6.1 renders, so the Admin sees the submitter's words while writing them: a "How it will look on the start page" preview sits beside the form (**Mapping**, **Gulf of evaluation**).
- Check results: a reference code already in use is an error; a name that is only capital letters, a missing description, and a missing "what to do instead" line are warnings.
- The reference code is 2 to 4 letters and fixed after the type's first request (D-50).
- Neither option of the two radio groups is preselected. Creating a type never makes it startable.
- Retiring or deleting a type is not in the requirements and is not designed.

**E1. Question list and edit panel**

```
+------------------------------------------------------------------------+
| Definitions   Type: [ Innovation v ]      Draft from v7 · 4 changes    |
| Saved 10:42          [ Preview as v ]  [ Check draft ]  [ Publish… ]   |
| Changes apply only to requests started after you publish.              |
+------------------------------------------------------------------------+
| [Questions]  Rounds and roles  Routing rules  Workflow  Rubric  History|
+-------------------------------------+----------------------------------+
| Search [__________]  Section: All v | Edit question          Changed   |
| 6. Security, Compliance (7)         | Question text (required)         |
|   Will this involve PHI?   R2       | [If AI is involved, how will…  ] |
| > If AI is involved, how…  R3 cond. | Help text ("Why we ask")         |
|   What is the anticipated… R3       | [______________________________] |
|   Are there regulatory…    R3       | Answer type     Long text    v   |
| 7. User Experience (6)              | Asked in        [ ] R1 [ ] R2    |
|   How will this impact…    R2       |                 [x] R3 · by BA   |
|   …                                 | Required        ( ) Yes (o) No   |
| [ + Add question ]                  | Shown only when                  |
|                                     |  "Does it rely on AI…" is Yes    |
| How it will look:                   |  [ Edit condition ]              |
|  If AI is involved, how will        | Used by: nothing else            |
|  explainability be handled?         | [ Undo change ]                  |
|  [__________________________]       | [ Retire this question… ]        |
+-------------------------------------+----------------------------------+
```

- The list mirrors the sections the submitter and BA see. Each row shows its rounds and a "cond." tag when a visibility condition applies. Ids are shown only in a secondary "Details" disclosure and cannot be edited.
- "How it will look" renders the question with the real field control from the registry, so the Admin sees what a person will see, not a description of it.
- Options of a choice question are edited as a list in the same panel: add, relabel, reorder, retire. Each option shows "Used by" when a rule or condition reads it.
- "Shown only when" uses the same condition builder as routing rules (E2), limited to earlier, closed questions.
- The Rounds and roles tab is the same information turned sideways: a grid of questions by round with the role that answers, plus the layout mode of each view (`paged` or `sectioned`) and its chunk size.

**E2. Rule builder**

```
+------------------------------------------------------------------------+
| Routing rules > Compliance                           Changed in draft  |
| Mode  (o) Computed from facts   ( ) Decided by hand                    |
|------------------------------------------------------------------------|
| Route to Compliance when  [ ALL v ]  of these are true                 |
|   [ Existing service scope    v ]  [ is No   v ]                 [ x ] |
|   [ Self hosted               v ]  [ is Yes  v ]                 [ x ] |
|   [ + Add condition ]   [ + Add group ]                                |
|------------------------------------------------------------------------|
| In plain words                                                         |
|   Route to Compliance when the request is not in an existing service   |
|   scope and it is self hosted.                                         |
| Reason shown when it routes            (o) Generated   ( ) Custom      |
|   "Not an existing service scope, and self hosted"                     |
| Reason shown when it does not route                                    |
|   "Existing service scope" or "Not self hosted", whichever applies     |
|------------------------------------------------------------------------|
| Try it   Existing service scope [ No v ]  Self hosted [ Yes v ]        |
|          Result: Routed. "Not an existing service scope, and self…"    |
| Against 38 existing requests with these facts: routes 9, not 29        |
+------------------------------------------------------------------------+
```

- The first drop-down in a row offers only closed facts and closed questions; free-text answers are not listed, with a line saying why (**Constraints**). The second offers only the operators that fit: "is Yes / is No" for yes/no, "is / is one of" for choices, "is more than / is at least / is less than" for numbers.
- One ALL/ANY per group. "+ Add group" nests a box inside the current one, to a depth of two. The plain-words sentence uses "and", "or" and "either … or …" to mirror the boxes exactly; it is generated, never typed.
- Reason text is generated from the conditions unless Custom is chosen. A custom reason shows the generated one beside it for comparison.
- "Try it" evaluates the draft rule on chosen values. The count line runs the draft rule over existing requests (in local mode, the seeded ones) and links to the lists. Nothing is changed by either.
- The Project Management rule shows its second-pass input ("number of other domains routed") as a read-only operand with an explanation.
- **Innovation in the builder:** mode is "Decided by hand", with the banner "Rule not yet confirmed. BAs decide this domain themselves, with a reason." The condition area is available for drafting, but switching the mode to "Computed from facts" opens a dialog that requires who confirmed the rule and when.

**E3. Workflow editor**

```
+------------------------------------------------------------------------+
| Workflow                                         1 problem in draft    |
+---------------------------+--------------------------------------------+
| Stages (9)                | Stage: Assessment                          |
|  1 Draft        submitter | Name for staff        [ Assessment       ] |
|  2 Triage       BA        | Name for submitters   [ Detailed review  ] |
|  3 More info  submitter ! | Owner                 [ BA v ]             |
|  4 Assessment   BA        | In the BA queue       [x]                  |
|  5 Domain review domains  | Can be edited here    Round 2, Round 3,    |
|  6 Governance   BA        |                       Routing facts        |
|  7 Decided      end       | Ways out of this stage (3)                 |
|  8 Disqualified end       |  Send to domains  ->  Domain review        |
|  9 Withdrawn    end       |    by BA, Admin · needs Round 3 complete,  |
| [ + Add stage ]           |    routing decided                         |
|                           |  Disqualify  ->  Disqualified              |
| Path check                |    by BA, Admin · reason required          |
|  Every stage can be       |  Request information  ->  More info        |
|  reached: Yes             |    by BA, Admin · reason required          |
|  Every stage leads to an  |  [ + Add a way out ]                       |
|  end: No (More info) !    |                                            |
+---------------------------+--------------------------------------------+
```

- A list, not a diagram: every stage and every way out is a row that can be reached by keyboard and read in order. A read-only picture of the flow can be added later without changing the editor.
- "Path check" recomputes on every change and names the stage at fault. The same findings appear in Check draft as errors.
- Each way out sets: target stage, who may do it, what must be complete, whether a reason is required. Roles are the app's roles; which directory groups hold them is deployment configuration, not edited here.
- A stage cannot be deleted, only retired, and the dialog states how many requests on earlier versions still use it.

**E4. Check results before publish**

```
+------------------------------------------------------------------------+
| Check draft: Innovation, draft from v7                Checked 10:44    |
| There is a problem: 2 errors must be fixed before you can publish.     |
| 3 warnings each need a fix or a note.                                  |
|------------------------------------------------------------------------|
| Errors                                                                 |
|  1 Rule "Compliance" uses the fact "Self hosted", which this draft     |
|    retires. Restore the fact, or change the rule.                      |
|    [ Go to the rule ]   [ Go to the fact ]                             |
|  2 Stage "More info" has no way out that leads to an end stage.        |
|    [ Go to the stage ]                                                 |
| Warnings                                                               |
|  3 Rule "Legal" would route 0 of 38 existing requests.                 |
|    [ Go to the rule ]   [ Keep as is, with a note… ]                   |
|  4 Section "Risk" asks 9 questions in round 3. The guide is 4 to 5     |
|    per group; the form will show it as 2 groups.   [ Keep, note… ]     |
|  5 Question "Is a vendor already chosen?" has no help text.            |
|    [ Go to the question ]   [ Keep as is, with a note… ]               |
| Passed: 41 checks                                               Show   |
|------------------------------------------------------------------------|
| Publish: unavailable. 2 errors.                        [ Check again ] |
+------------------------------------------------------------------------+
```

- Same shape as the form error summary: a heading that takes focus, then each finding in plain words saying what is wrong and how to fix it, with a link to the item (**Feedback**, **Consistency**).
- Errors block. Warnings do not, but each must be answered with a fix or a note; the notes are published with the version. This is how "a rule that routes nothing" is caught without forbidding a rule that is meant to be rare.
- The checks include usability checks derived from `HCI-RULES.md`: more than 5 questions per visible group; a question with no help text; a label that looks like an id; a rule reading a free-text answer; a submitter view set to `sectioned`; a `paged` view over 15 questions; an unavailable request type with no "what to do instead" line.

**E5. Publish confirmation**

```
+------------------------------------------------------------------------+
| Publish Innovation v8                                                  |
|------------------------------------------------------------------------|
| What changes (4)                                                       |
|  Question  wording   "What is the estimated development cost?"         |
|                      was "… (CapEx)?"   now "… (one-time cost)?"       |
|  Question  added     "Is a vendor already chosen?"  Round 2, BA        |
|  Rule      changed   Compliance: added "Self hosted is Yes"            |
|  Stage     changed   Assessment: new way out "Back to triage"          |
| Who is affected                                                        |
|  Requests started after you publish use v8.                            |
|  44 existing requests keep the version they started with (12 drafts,   |
|  32 sent). Nothing in them changes.                                    |
|  On new requests: BAs see 1 new question; Compliance may receive       |
|  fewer requests. Submitters: no change.                                |
| Checked    0 errors · 1 warning kept with a note                       |
| Previewed  as submitter: yes · as BA: not in this draft                |
| Why are you publishing? (required)                                     |
| [__________________________________________________________________]   |
| A published version cannot be edited or deleted. To undo it, publish   |
| a new version started from an earlier one.                             |
| [ Publish Innovation v8 ]      Cancel                                  |
+------------------------------------------------------------------------+
```

- The dialog is the plan: nothing here is a surprise after the button is pressed. Changes are grouped by kind and written as sentences with before and after.
- "Who is affected" always states three things: which requests get the new version, how many keep their old one, and which roles will see a difference.
- "Previewed" is a record, not a gate. It makes a skipped preview visible to the publisher and, through History, to everyone else (D-29; item 6 in §5).
- The button names the type and the version (**Tolerance**). The reason is stored with the version (**Distributed cognition**).

**E6. Version history**

```
+------------------------------------------------------------------------+
| History: Innovation                                                    |
| Version  Published       By         Why                    In use by   |
| Draft    not published   you        4 changes              -           |
| v7       8 Dec, 14:10    R. Patel   Added vendor question  9 requests  |
| v6       2 Dec, 09:30    R. Patel   Split the Risk section 31 requests |
| v5       21 Nov, 16:02   R. Patel   First published        4 requests  |
|------------------------------------------------------------------------|
| v7 compared with v6: 1 question added, 1 rule changed           Show   |
| [ View v6 (read-only) ]    [ Start a new draft from v6 ]               |
+------------------------------------------------------------------------+
```

- Every version is viewable read-only in the same editor screens. Any two can be compared in the same words the publish dialog uses.
- "Start a new draft from v6" is the only undo for a publish. It replaces the current draft only after a confirmation that names what would be discarded.

**E7. Move one request to another version (D-28)**

Every request, including a draft, stays on the version it started with. An Admin can move one request, from "Actions" in that request's header:

```
+------------------------------------------------------------------------+
| Move INN-2026-0042 from v6 to v7                                   X   |
|------------------------------------------------------------------------|
| What changes for this request                                          |
|   2 questions added: they will be unanswered                           |
|   1 question retired: its answer is kept in History, no longer shown   |
|   1 routing rule changed: routing is worked out again. Legal would     |
|     become involved and would need to sign.                            |
| Why are you moving it? (required)                                      |
| [__________________________________________________________________]   |
| The submitter and the analyst will see the move and this reason in     |
| History. To go back, move it to v6 again.                              |
| [ Move INN-2026-0042 to v7 ]   Cancel                                  |
+------------------------------------------------------------------------+
```

- One request at a time; there is no bulk move. The dialog lists consequences in words before the reason is asked (**Gulf of evaluation**), and the button names the request and the version (**Slips vs mistakes**).
- If the server refuses the move, the dialog shows the server's reason in place of the button. Which moves are refused is not stated in the requirements.

**Preview as submitter / BA.** Runs the real renderer on the draft with a sample request, at desktop or phone width. A fixed banner and a border mark the mode: "Preview of the Innovation draft, as a submitter. Nothing you enter is saved. [ Leave preview ]". Refreshing does not leave it. The preview lists the branches in the draft ("3 paths: Uses AI yes/no; …") so each can be walked (**Dyn-6**).

### 6.8 Local run: mock sign-in, real AI [D-15, D-18, D-23, O-2]

Locally, sign-in, the directory and the database are mocked. AI is not: a local run calls the real University endpoint when a key is present, and the running app has no mock AI (D-23). The sign-in screen and the banner do not exist in a deployed build: the screen has no route there, and the banner cannot render.

```
+========================================================================+
| MOCK MODE · this computer only · sign-in, directory and data are       |
| simulated · AI suggestions are real: do not enter patient details      |
+========================================================================+
| Pick who to be                                 This is not a sign-in.  |
|                                                                        |
|  Submitter         ( ) Jamie Doe · has 1 draft                         |
|                    ( ) Sam Rivera · has requests at several stages     |
|  BA                ( ) Ana Shah                                        |
|  Domain reviewer   ( ) Rae Kim · AI       ( ) Lee Ortiz · Project Mgmt |
|                    ( ) Dana Cho · Security   Show the other 6 domains  |
|  Admin             ( ) Ravi Patel                                      |
|                                                                        |
| [ Continue as the selected person ]                                    |
| No password is asked because these people and requests are made up.    |
| Sample requests exist at every stage. To start over, run the reset     |
| command (see the README).                                              |
+------------------------------------------------------------------------+
```

On every other screen in a local run, a banner sits above the product header and cannot be dismissed:

```
+========================================================================+
| MOCK MODE · Acting as Ana Shah (BA) · [ Switch person ]  [ Mock v ]    |
+========================================================================+
```

- **Unmistakable, by more than colour:** the words "MOCK MODE" in the banner, a patterned (striped) band that the real header never uses, and "[MOCK]" at the start of the browser tab title. The University brand header is not used on the pick-a-person screen, so it cannot be mistaken for the real sign-in.
- **Pick-a-person** is a radio list grouped by role, at least one persona per role and one per domain, each with a hint of the sample data they own. "Switch person" in the banner returns here, keeping the current page where the new person is allowed to see it and otherwise saying why not.
- **AI on a local run is real or it has failed; it is never simulated.** With a key, suggestions, draft analyses, summaries and follow-up questions come from the University endpoint and are labelled exactly as in a deployed stage ("Suggested by AI"). Because the text typed is really sent, the banner carries the patient-details line. With no key, or when a call fails, the AI task shows "Failed" with the cause ("No AI key is set up on this computer."), "Try again", and the manual path (§3.0). No screen shows an invented suggestion.
- **Mock menu** (local only), so the Director can see states that matter for the HCI rules without waiting for a real failure: Directory behaves as Normal / Slow / No match / Unavailable; Saving behaves as Normal / Fails and retries / Fails until "Try again" / Conflict. It has no AI entry. To see the AI failure state, start the app without the key; a slow AI call cannot be forced.


### 6.9 Dashboard [D-36]

```
+------------------------------------------------------------------------+
| Dashboard                                       As of 10 Dec, 10:42    |
| By stage         Triage 4 · More info 1 · Assessment 3 ·               |
|                  Domain review 2 · Governance 3 · Decided 9 ·          |
|                  Disqualified 2                                        |
| By domain        waiting / signed   Security 2 / 5 · Data 1 / 4 ·      |
|                  AI 0 / 6 · …                                          |
| Open items by age   [age bands to be set], each band a count           |
| Recent activity  9 Dec  L. Ortiz signed INN-2026-0037 for Project Mgmt |
|                9 Dec  A. Shah disqualified INN-2026-0035               |
+------------------------------------------------------------------------+
```

- Every number has a text label and is a link to the matching filtered list; stage names and order match the stage strip; the time the figures were read is shown.
- No meaning is carried by colour alone. No score-based figure appears unless it carries the sample-rubric label.
- **Who sees it (D-36):** BA, Admin and domain reviewers. Submitters have no dashboard; their home page is the start page with the attention list. A reviewer sees the same counts as a BA, but a count is a link only where that person may open the list behind it: for a reviewer, their own domain's waiting and signed lists. Other counts are plain text, so no link leads to a refusal.
- "Export" on the dashboard exports the figures shown, with the "as of" time (§6.14).
- Age bands are not stated in the requirements and are left unset.

### 6.10 Attention list: "Waiting for you" [D-39]

Notifications exist only inside the app. The home page opens with what is waiting for the signed-in person, and the header carries the same count on every page.

```
+------------------------------------------------------------------------+
| U of U Health  Intake   [ Search or jump to…  Ctrl K ]       A. Shah v |
| Queue   Dashboard                                Waiting for you (3)   |
|------------------------------------------------------------------------|
| Waiting for you (3)                               As of 10:42  Refresh |
|   INN-2026-0041  Sepsis alert tuning                                   |
|     The submitter answered your 2 questions · today 08:15     [ Open ] |
|   INN-2026-0037  Voice notes for rounds                                |
|     R. Kim flagged Security as misrouted · yesterday          [ Open ] |
|   INN-2026-0031  Remote consent kiosk                                  |
|     All 4 domains have signed. A decision can be recorded.    [ Open ] |
|                                                                        |
| New since your last visit (2)                         Mark all as seen |
|   INN-2026-0039  L. Ortiz signed off for Project Management · 9 Dec    |
|   INN-2026-0035  A. Shah recorded a decision: Declined, by DEC · 9 Dec |
|                                                                        |
| Not assigned to anyone: 4 in Triage                     See the queue  |
+------------------------------------------------------------------------+
```

What puts an item under "Waiting for you":

| Role | Item | It leaves the list when |
|---|---|---|
| Submitter | A question from the intake team (§6.15); a draft that has not been sent | The answers are sent; the draft is sent or deleted |
| BA (requests they own) | The submitter answered; a reviewer flagged a domain as misrouted; every routed domain has signed; a sign-off was withdrawn; AI follow-up questions are waiting for review; an AI task they started has failed | The BA takes the next action on that request |
| Domain reviewer | A request routed to their domain and not signed (nobody assigned, or assigned to them); the BA answered their misroute flag | They sign, or the domain is removed from the request; they open the answer |
| Admin | As a BA | As a BA |

- **Two lists with two rules.** "Waiting for you" is worked out from the state of the requests, so it cannot be dismissed, snoozed or lost by a slip, and its count equals the matching queue filter. "New since your last visit" is information only; it clears when the request is opened or with "Mark all as seen" (**Slips vs mistakes**, **Perceptibility**).
- **Header:** the words "Waiting for you" and the count, never an icon alone (**Equity**). Zero reads "Nothing waiting". Activating it opens the same list as a panel: first five items and "See all". A change in the count is announced politely and never interrupts typing; there is no sound and no toast.
- **Each item** gives the reference number, the title, what happened as a sentence with who and when, and one action named for the task (**Gulf of execution**).
- **Freshness is stated, not implied.** The list is read when a page loads and when the window regains focus, and shows "As of 10:42" with Refresh. It does not claim to be live (**Gulf of evaluation**).
- **Empty:** "Nothing is waiting for you." For staff, the unassigned count and the queue link remain. For a submitter, "Requests in progress: 2 · See my submissions" follows, so zero is not read as "nothing is happening".
- **Limit, said where it matters:** the confirmation page, the request page and the sign-off confirmation each say "We do not send email." (item 1 in §5).
- **Slips and mistakes:** M: reads an information row as a task, answered by the two headings and by buttons only on tasks. S: opens the wrong item, answered by title plus reference number on every row. M: believes a cleared count means the work is done, answered by deriving the list from state. M: waits for an email, answered by the "We do not send email" lines.

### 6.11 Assign to me, flag as misrouted, command palette [D-37, D-45, D-46]

**Assign to me.** One action, in four places that all do the same thing: the queue row, the bulk bar, the request header ("Owner: nobody  [ Assign to me ]") and the palette.

- No dialog: the action is safe and reversible ("Unassign", and Undo on the toast). The toast reads "INN-2026-0042 assigned to you. Stage unchanged.", which answers the mistake that assigning starts the assessment.
- Assigning shows who is working a request; it does not lock it. Any BA can still act on a request a colleague owns (D-45), and the header then reads "Owner: A. Shah" beside the action so the person knows whose work they are touching.
- When someone else owns the request the control reads "Take over from A. Shah…" and asks once, naming both people. When someone took it between page load and click: "A. Shah took this at 10:41. Nothing changed.  [ Take over… ]  [ Leave it ]".
- Reviewers can assign within their own domain's queue (D-45) ("Reviewing for Security: nobody  [ Assign to me ]"). It shows colleagues who has picked it up; it does not change who in the domain may sign.
- Bulk assign names the count on the toast ("3 requests assigned to you. Undo").

**Flag as misrouted** (reviewer to BA), from the review page beside the sign-off control:

```
+------------------------------------------------------------------------+
| Flag INN-2026-0042 as misrouted to Security                        X   |
|------------------------------------------------------------------------|
| Why should Security not review this request? (required)                |
| [__________________________________________________________________]   |
| Do not enter patient details.                                          |
| This goes to A. Shah, the business analyst who owns the request.       |
| The submitter does not see the flag until the analyst has decided.     |
| Security stays on the sign-off list until the analyst decides.         |
| [ Flag as misrouted to Security ]   Cancel                             |
+------------------------------------------------------------------------+

In the Checks panel afterwards
| Flagged  Security · by you, 9 Dec · waiting for A. Shah  Withdraw flag |

In the BA's routing panel
| Security   Routed · New access to non-public data: Yes                 |
|   Flagged as misrouted by R. Kim, 9 Dec: "Uses only public data."      |
|   [ Remove Security… ]   [ Keep Security… ]      each needs a reason   |
```

- A reviewer can flag only their own domain. The title and the button name the request and the domain. The flag is about the routing, and the dialog's question says so, which separates it from an objection to the idea (that belongs in the sign-off comment).
- While a flag is open, the Checks panel shows "Security: flagged as misrouted, waiting for the analyst" and the governance action stays unavailable with that reason (**Constraints**, **Discoverability**).
- The BA answers with one of two named actions. "Remove Security…" is the existing override with a reason; "Keep Security…" records a reason and returns the item to the reviewer's attention list. The flag is hidden from the submitter while it is open, and it blocks governance until the BA removes or keeps the domain (D-46). Once resolved, the flag and both reasons are visible to the reviewer and, in History, to the submitter.
- If the request has no owner, the flag appears in the BA queue with a "Misroute flag" marker and in the unassigned count.
- **Slips and mistakes:** M: thinks the flag ends the duty to sign, answered by "stays on the sign-off list". S: flags the wrong request, answered by the named button and by "Withdraw flag". M: the BA overlooks it, answered by the attention item and the marked routing row.

**Command palette.** Opened with Ctrl+K (Cmd+K on a Mac) or from the visible header control "Search or jump to…  Ctrl K".

```
+------------------------------------------------------------------------+
| > disq|                    Reference number, title or action       Esc |
|------------------------------------------------------------------------|
| Actions on INN-2026-0042 Bedside discharge checklist app               |
|   Disqualify…                                             opens a form |
|   Send to domains      cannot do now: waiting for your Innovation      |
|                        decision                                        |
| Requests                                                               |
|   INN-2026-0035  Clinic sign translation · Disqualified                |
| Pages                                                                  |
|   Dashboard                                                            |
|------------------------------------------------------------------------|
| Up/Down to move · Enter to choose · everything here is also in a menu  |
+------------------------------------------------------------------------+
```

- **Three groups, always in this order:** actions on the open request, requests (by reference number or title), pages. With nothing typed it lists the open request's actions and recently opened requests. No typed prefixes or modes to remember (**Memory and load**).
- **Nothing lives only in the palette.** Every entry is also a button or menu item, and menus show the shortcut (**Flexibility**: an accelerator on top of the visible path, never instead of it).
- **Same rules as the buttons.** Actions come from the workflow check the server uses. An action that is not allowed is listed with its reason and cannot be chosen (**Constraints**). Requests are searched on the server within what the person may open, so a submitter finds only their own.
- **It never completes a consequential action.** Choosing "Disqualify…" opens the usual dialog, which names the request and asks for the reason (**Slips vs mistakes**).
- **No result:** "Nothing matches 'xyz'. Check the reference number, or open My submissions." The placeholder says what is searched; answer text is not.
- **Keyboard and assistive technology:** a modal dialog holding a combobox and a list; the result count is announced; Escape closes and returns focus to where it was. The shortcut uses a modifier key, so it works while a text field has focus without stealing typed characters. It is listed under `?`.
- **Everyone has it,** submitters included (start a new request, open one of mine, answer a waiting question). On a phone the header control opens it full-screen.

### 6.12 Undo and withdrawal [D-26, D-27]

| Action | Who can take it back | Until | Offered as | Afterwards |
|---|---|---|---|---|
| Accept an AI suggestion | The same person | The answer is next edited | Undo on the toast; the answer stays editable | Edit the answer |
| Disqualify; return to the submitter (including sending follow-up questions); start the assessment | The BA who did it | The next event on the request | "Undo…" on the toast, a line in the request header, and the Actions menu; a reason is required | The header says what ended the window; an Admin can reopen with a reason |
| Sign off for a domain | The reviewer who signed | The governance decision is recorded | "Withdraw my sign-off…" on their own row in Checks; a reason is required | The row says the decision was recorded; an Admin can reopen |
| Record the governance decision | Admin only | | Stated on the card before recording | Admin reopen with a reason |
| Publish a definition | Nobody | | Stated on the publish dialog | Start a new draft from an older version |

```
While undo is allowed
+------------------------------------------------------------------------+
| INN-2026-0042 Bedside discharge checklist app                          |
| Stage: Disqualified · Owner: you                      v7 · Saved 10:40 |
|------------------------------------------------------------------------|
| You disqualified this request today at 10:40.                          |
| [ Undo disqualify… ]   You can undo this until anything else happens   |
|                        on this request.                                |
+------------------------------------------------------------------------+

The undo dialog
+------------------------------------------------------------------------+
| Undo disqualify for INN-2026-0042                                  X   |
|------------------------------------------------------------------------|
| The request goes back to: Triage · Owner: you                          |
| Why are you undoing it? (required)                                     |
| [__________________________________________________________________]   |
| The submitter has been able to see the disqualification and its reason |
| since 10:40. They will also see that it was undone, and this reason.   |
| [ Undo disqualify for INN-2026-0042 ]   Cancel                         |
+------------------------------------------------------------------------+

When the window has closed
| You asked the submitter for information on 9 Dec.                      |
| Undo is no longer available: the submitter answered on 10 Dec.         |
| An Admin can reopen or correct this request.                           |

A reviewer's own row in Checks
| Done   Security · you, 9 Dec                  Withdraw my sign-off…    |
```

- **Before the action,** the disqualify, return and start-assessment dialogs each carry the line "You can undo this, with a reason, until something else happens on this request." The sign-off control carries "You can withdraw this, with a reason, until the governance decision is recorded."
- **After the action,** the control does not vanish with the toast: the header line stays for as long as undo is allowed, and is then replaced by the reason it is not (**Discoverability**: unavailable, with the reason; **Tolerance**).
- **The window is an event, not a clock.** Nobody is hurried (**Memory and load**), and the interface never guesses: whether undo is allowed, and what ended it, come from the same server check as every other action.
- **Own actions only.** A colleague sees "Disqualified by A. Shah" or "Signed by R. Kim" with no undo control, and the text "Only A. Shah can undo this; an Admin can reopen it."
- **Undo does not erase.** History keeps both events and both reasons (**Synthesizability**), and because the submitter sees stage changes and their reasons at once unless that kind is hidden (D-48), the dialog says they may already have seen the original.
- **Withdrawing a sign-off:** the dialog reads "Security goes back to Waiting. A governance decision cannot be recorded until Security signs again. The analyst and the submitter will see the withdrawal and your reason." The BA gets an attention item. After the decision the row reads "Cannot be withdrawn: the governance decision was recorded on 14 Jan."
- **Slips and mistakes:** S: undo on the wrong request, answered by the named button. M: believes undo removes the record, answered by the dialog text. M: expects to undo days later, answered by the standing header line and its reason.

### 6.13 File attachments [D-40, D-42, D-43, O-5]

```
+------------------------------------------------------------------------+
| Files (2)                                                              |
|------------------------------------------------------------------------|
| Do not add files that contain patient details. Look inside             |
| screenshots, spreadsheets and documents for names, record numbers,     |
| dates of birth and photos before you add them.                    Why? |
|                                                                        |
| workflow-sketch.pdf   240 KB   J. Doe (you), 3 Dec    Open   Remove…   |
| vendor-quote.xlsx     88 KB    A. Shah, 5 Dec         Open             |
| unit-layout.png       removed by A. Shah, 6 Dec: "Showed a patient     |
|                       name on a whiteboard."                           |
|                                                                        |
| [ Choose a file ]   or drop a file here                                |
| PDF, Word, Excel, PowerPoint, PNG, JPEG, text, CSV · up to 25 MB each  |
| Up to 20 files and 100 MB on one request · so far: 2 files, 0.3 MB     |
|                                                                        |
| Ready to add: ward-photo.png · 1.2 MB                                  |
| [ ] I have looked inside this file. Nothing in it identifies a         |
|     patient.                                                           |
| [ Add ward-photo.png ]   Cancel                                        |
+------------------------------------------------------------------------+

States of one file
| Adding ward-photo.png… 40%                                     Cancel  |
| ward-photo.png was not added. The connection failed.  [ Try again ]    |
| The selected file must be smaller than 25 MB.                          |
| The selected file must be a PDF, Word, Excel, PowerPoint, PNG, JPEG,   |
| text or CSV file.                                                      |
| This request already has 20 files. Remove one to add another.          |
| Files on one request can total 100 MB. This file would go over that.   |
| Checking ward-photo.png for viruses…                                   |
| The selected file contains a virus. It was not added.                  |
| Confirm that you have looked inside the file.                          |

A deployed stage without malware scanning (D-43)
+------------------------------------------------------------------------+
| Files (0)                                                              |
|------------------------------------------------------------------------|
| Files cannot be added on this site yet. Every file is checked for      |
| viruses before it is accepted, and that check is not set up here.      |
| Describe what the file would have shown in your answers instead.       |
+------------------------------------------------------------------------+
```

- **Where:** an optional page at the end of round 1, before check answers ("Add files, if they help. You can skip this."); the "Files" disclosure on the submitter's request page; a "Files" tab in the staff rail. Submitters, BAs, Admins and domain reviewers (on requests routed to their domain) can add files. Files belong to the request, not to a question, and are never required (D-42; GOV.UK: ask for an upload only when the service cannot work without it).
- **The patient-details statement for files** uses §6.3's wording with one addition: it tells the person to look inside the file, because the page cannot. "Why?" opens the same reason as §6.3. The per-file confirmation is unticked every time. The Add button is always available; pressing it without the tick gives the message above beside the tick box (**Constraints** for the slip of adding without thinking; a button that is merely unavailable would hide its reason). This is a reminder, not a check (item 13 in §5).
- **Who sees a file (D-42):** everyone who may open the request, including the submitter. Where staff add a file the area says "The submitter will see this file."
- **Remove (D-42):** a BA or Admin can remove any file, with a reason. Anyone else can remove only their own files, and only until the next stage change; after that their rows read "Only a business analyst can remove this now." The dialog names the file on its button ("Remove workflow-sketch.pdf") and says "The file cannot be brought back; you can add it again." The row stays as text with who, when and why, so History still makes sense (**Synthesizability**).
- **Open** downloads the file to the device; a line under the list says so once: "Opened files are saved on this device."
- **AI does not read files (D-42).** Files are never sent to the model. The describe-your-idea page and the follow-up panel say "Suggestions do not read attached files."
- **Nothing is kept on the device by the app (D-38):** an upload interrupted by closing the page is lost, and the progress row says "Keep this page open until the file is added."
- **Keyboard and assistive technology:** a real button opens the file chooser; dropping a file is an extra, never the only way. Progress, success and failure are announced. Each row's actions carry the file name ("Remove workflow-sketch.pdf").
- **Phone:** the chooser may offer the camera. The statement already names photos.
- **Limits (D-42):** 25 MB per file, 20 files and 100 MB per request; PDF, Word, Excel, PowerPoint, PNG, JPEG, text and CSV. The limits and the running total are shown before choosing, and each limit has its own sentence. A file over a limit is refused before upload starts.
- **Uploads off (D-43):** in any deployed stage without malware scanning, the Files area is present and says why nothing can be added, as text and not as a disabled button; the optional files page is left out of round 1 so nobody meets a step that cannot be done; Open and Remove still work for any files already there. With scanning on, a new file shows "Checking … for viruses…" and is listed only when the check passes. On a local run uploads are on and the MOCK MODE banner applies.
- **Slips and mistakes:** M: a screenshot shows a patient record, answered by the statement, the tick and staff removal with a reason. S: wrong file chosen, answered by the name on the Add button and by Remove. M: believes the file replaces the answers, answered by "if they help" and by the questions staying required.

### 6.14 Export to PDF or Excel [D-40, D-47]

```
One request ("Export" in the request header)
+------------------------------------------------------------------------+
| Export INN-2026-0042                                               X   |
|------------------------------------------------------------------------|
| Format    ( ) PDF, to read or print    ( ) Excel, to sort or filter    |
| What goes in: what you can see on this request, and nothing more       |
|   [x] Status, owner and history                                        |
|   [x] Answers: rounds 1 to 3 and the routing facts                     |
|   [x] Routing with reasons; sign-offs with comments                    |
|   [x] Confirmed scores (sample rubric, labelled); committee summary    |
|   [x] Names of attached files (the files themselves are not included)  |
| Not included: AI drafts that nobody has confirmed.                     |
| The file is saved on this device and will not update. On a shared      |
| computer, delete it when you have finished.                            |
| [ Export INN-2026-0042 ]   Cancel                                      |
+------------------------------------------------------------------------+

A queue ("Export" in the filter bar)
+------------------------------------------------------------------------+
| Export 14 requests                                                 X   |
|------------------------------------------------------------------------|
| These are the requests your filter shows now:                          |
|   Stage: Triage · Owner: anyone · Age: any                             |
| Format    ( ) Excel, to sort or filter    ( ) PDF, to read or print    |
| One row per request, with the columns on screen: reference number,     |
| title, stage, owner, age. Answers are not included; export a single    |
| request for those.                                                     |
| The file is saved on this device and will not update.                  |
| [ Export 14 requests ]   Cancel                                        |
+------------------------------------------------------------------------+
```

- **The file matches the screen.** A request export holds what that person may see, built by the server from the same read rules as the page: a submitter's export of their own request contains no unconfirmed draft and nothing the page does not show. A queue export holds the rows the filter shows, and the dialog states the filter and the count in words (**Gulf of evaluation**).
- **Every page and sheet carries:** the reference number and title, the stage at the time, the definition version, and "Exported by A. Shah, 10 Dec 2026 10:42". Every score carries the sample-rubric label beside the number, in the file as on the screen (§6.6).
- **Format** is two radio options with what each is for. The button names the request or the count (**Slips vs mistakes**).
- **Progress and failure:** "Preparing the file…" does not block the page; when ready, "Your file is ready. Download". On failure: "The export could not be made. Try again." Nothing half-made is offered.
- **Who can export (D-47):** staff, for what they can already see; a submitter, for their own request and their own "My submissions" list. A queue or list export has the list columns only, no answers. Every export is logged in History, so who took a copy is known (**Value-sensitive design**).
- **The files themselves must be accessible:** a tagged PDF with headings and reading order; an Excel sheet with one header row, no merged cells and no meaning carried by colour. This is a requirement on the build, not a screen.
- **Slips and mistakes:** M: treats the file as live, answered by "will not update" and the export time on every page. M: expects all requests while a filter is on, answered by the stated filter and count. M: passes on a sample score as real, answered by the label inside the file. M: leaves a copy on a shared computer, answered by the line on the dialog.

### 6.15 AI follow-up questions [D-40, D-44]

AI proposes at most five questions per run for one request. The BA approves, edits or rejects each and cannot write one from scratch (D-44). The submitter is shown only approved questions, after the BA sends them.

```
The BA's panel
+------------------------------------------------------------------------+
| Follow-up questions for INN-2026-0042                                  |
| Nothing here reaches the submitter until you send it.                  |
|------------------------------------------------------------------------|
| [ Suggest follow-up questions ]    up to 5 each time                   |
|                                                                        |
| 1  Suggested by AI · not reviewed          Answer type: Long text v    |
|    "Which units would pilot this, and for how long?"                   |
|    Why: the answer to "Who benefits" names no unit.                    |
|      From the submitter: "…nurses on the wards would use it…"          |
|    [ Approve ]   [ Edit ]   [ Reject ]                                 |
| 2  Approved by you · edited from an AI suggestion   Answer: Yes / No   |
|    "Is there a product in mind, or would this be built here?"          |
|    [ Change ]   [ Take back approval ]                                 |
|                                                                        |
| Check that no question asks for patient details.                       |
| [ Send 1 question to the submitter… ]      1 not reviewed stays here   |
+------------------------------------------------------------------------+

When the AI task fails
| Follow-up questions could not be produced. The AI service did not      |
| answer.  [ Try again ]  Or use "Return to submitter…" with a message.  |

The submitter's page (one question per page)
+------------------------------------------------------------------------+
| Question 1 of 2 from the intake team            INN-2026-0042          |
|------------------------------------------------------------------------|
| Which units would pilot this, and for how long?                        |
| Asked by A. Shah, business analyst · 5 Dec                             |
| Drafted with AI and checked by A. Shah.                                |
| [__________________________________________________________________]   |
| Do not enter patient details.                                          |
| ( ) I can't answer this      Note (optional) [____________________]    |
| [ Continue ]    Save and finish later                                  |
+------------------------------------------------------------------------+
```

- **A person stands between the model and the submitter (AI-3).** A suggestion is "not reviewed" until the BA acts on it. There is no "Approve all", and Approve never has the default focus. Only approved questions are sent; the Send button counts them and says what stays behind.
- **Each suggestion shows why (AI-1; HAX G11):** the answer the model found thin and the words it read. "Nothing to ask" is a valid result and is shown as such, not as a failure.
- **Edit and Reject are as close as Approve (HAX G9).** An edited question is marked "edited from an AI suggestion"; every approve, edit and reject is a History row with the BA's name (**AI-4**).
- **Sending is the request for information.** The confirmation dialog lists the questions, names the request, says the stage becomes More info and the submitter becomes the owner, and carries the D-26 line: it can be undone, with a reason, until the submitter answers.
- **Failure (D-23, AI-5):** the message above, with "Try again". Follow-up questions have no hand-written form (D-44), so the manual path is the ordinary "Return to submitter…" action with a typed message, which never depends on the model.
- **Answer types (D-44):** long text, yes/no, or single choice. The AI proposes the type; the BA can change it and, for single choice, edit the options. The submitter gets the registry's usual control for that type.
- **These questions belong to the request,** not to the definition: they do not change the versioned question set and are not reused on other requests.
- **For the submitter:** the item appears under "Waiting for you" and as the banner on the request page. Questions are answered `paged`, with the same caption, autosave and check page as round 1; the last button reads "Send answers to A. Shah". Afterwards: "Your answers went to A. Shah. Your request is back in First review."
- **Honest origin:** the page names the analyst who is asking and says the question was drafted with AI and checked by them. The wording is the Director's (D-44).
- **"I can't answer this"** keeps a submitter from being stuck on a question they cannot answer (**Learned helplessness**; D-44).
- **Slips and mistakes:** in §2.1 step 9 and §2.2 step 10.

### 6.16 Not saved, retrying [D-38]

Unsaved answers are never kept on the device. The answer a person has just typed exists only in the page until the server has it, so the page says so the moment a save fails.

```
`paged` (submitter)
+------------------------------------------------------------------------+
| Round 1 · Draft                      Not saved. Trying again… (2 of 5) |
|------------------------------------------------------------------------|
| ! Your last answer is not saved yet.                                   |
|   Keep this page open. We are trying again.                            |
|   If you close or reload this page, that answer will be lost. This     |
|   site does not keep unsaved answers on your computer.                 |
|                                                                        |
| Question 3 of 7                                                        |
| Short description (required)                                           |
| [ A checklist nurses complete at the bedside before discharge…      ]  |
| Do not enter patient details.                                          |
| [ Continue ]  waits until this answer is saved                         |
+------------------------------------------------------------------------+

When the retries have stopped
| ! Not saved. We could not reach the server.                            |
|   Your answer is still in the box. Check your connection, then         |
|   [ Try again ]. Keep this page open if you want to keep the answer.   |

`sectioned` (staff)
| INN-2026-0042 …                 3 answers not saved. Trying again…     |
| Describe the clinical problem                              Not saved   |
| [ Send to domains ]  cannot do now: 3 answers are not saved yet        |
```

- **Three save states, in words:** "Saving…", "Saved 10:42", and "Not saved. Trying again…", which becomes "Not saved." with "Try again" when the automatic retries stop. The first failure is announced at once to assistive technology; the return to "Saved" is announced politely. Colour is never the only signal (**Perceptibility**, **Equity**).
- **Nothing is written to the device:** no browser storage of any kind, and answer fields opt out of the browser's own form history. The typed text stays in the field for as long as the page is open.
- **`paged`:** Continue is held ("Saving before moving on…") and stays on the page if the save fails, so at most one page of answers is ever at risk (**Constraints**).
- **`sectioned`:** the person can keep working; each unsaved field is marked "Not saved" beside its label, and the header counts them. Stage actions are unavailable with the reason until every answer is saved. An analyst answer has three states of its own, always in words: "Not saved" (in the page only), "Draft saved 10:42 · staff only" (autosaved while typing), and "Saved 10:42 · visible to the submitter" (after leaving the field or "Mark as answered", D-41).
- **Leaving:** the browser's leave-page warning appears while anything is unsaved. In-app links ask first: "Leave and lose 1 unsaved answer?  [ Stay ]  [ Leave ]".
- **Recovery:** when a retry succeeds the banner is replaced, for a few seconds, by "All answers are saved." and the status returns to "Saved 10:44".
- **Sign-in expiry:** the person signs in again without the page reloading. If that is impossible, a dialog names the unsaved answers that will be lost before anything reloads.
- **Slips and mistakes:** M: trusts autosave and closes the tab, answered by the banner and the leave warning. M: reloads to "fix" it, answered by the banner naming reload. S: presses Continue repeatedly, answered by the held button. The loss that remains is item 4 in §5.

---

## 7. Component inventory

Names are proposals. All are thin wrappers over Fluent UI v9 with Griffel `makeStyles` and theme tokens; no SCSS. Base components are named from memory of the v9 library and should be checked against the installed version.

### 7.1 Field types (field registry: one fixed control each, per **Affordances**)

The first seven are the question bank's proposed types. The last four are **required additions**: without them round 1, the routing facts, governance and sign-off cannot be expressed as definitions.

| Field type | Wrapper | Fluent v9 base | Notes |
|---|---|---|---|
| `shortText` | `AppTextField` | `Field` + `Input` | Carries the patient-details caption |
| `longText` | `AppTextAreaField` | `Field` + `Textarea` | Auto-grow; label stays visible above tall text; caption |
| `singleChoice` | `AppChoiceField` | `Field` + `RadioGroup` | Always radios, never a dropdown. Used for the governance body |
| `multiChoice` | `AppMultiChoiceField` | `Field` + `Checkbox` group | "Other" reveals an `Input` in place |
| `yesNoDescribe` | `AppYesNoDescribeField` | `AppYesNoField` + `Textarea` | Describe box revealed on Yes, kept per **Dyn-2** |
| `person` | `AppPersonField` | `TagPicker` (single selection) + `Tag`; `Input` × 2 for the typed fallback | Directory type-ahead; eight states in §6.2 |
| `money` | `AppMoneyField` | `Field` + `Input` with `contentBefore` "$" | Decimal keypad on phones |
| `yesNo` (required addition) | `AppYesNoField` | `Field` + `RadioGroup` (horizontal) | Round 1 flags and 14 routing facts. Radios, not a `Switch`: unanswered must differ from No |
| `number` (required addition) | `AppNumberField` | `Field` + `Input` | Estimated hours; unit as `contentAfter` |
| `date` (required addition) | `AppDateField` | `Field` + `DatePicker` | Governance decision date; typed entry always allowed |
| `signOff` (required addition) | `AppSignOffField` | `Checkbox` + `Textarea` + `Button` | Button label includes the domain; "visible to the submitter" caption |

### 7.2 Frame and layout

| Wrapper | Purpose | Fluent v9 base |
|---|---|---|
| `AppShell` | Header, navigation by role, skip link | layout + `TabList`, `Menu`, `Avatar` |
| `AppStageStrip` | All stages, current marked in text, unreachable with reason; staff or submitter labels | composed: `Badge`/`Text`; no native stepper |
| `AppSaveStatus` | "Saving…", "Saved 10:42", "Not saved. Retry" with live region | `Text`, `Spinner`, `Link` |
| `AppRequestTypePicker` | Start page: startable types as cards, unavailable types as text rows with reason | `Card`, `Button`, `Text` |
| `AppFormRenderer` | Reads a view definition, picks `paged` or `sectioned` | none (logic) |
| `AppPagedLayout` | Back link, step label, progress, Continue, Save and finish later | `Link`, `ProgressBar`, `Button` |
| `AppSectionedLayout` | Outline, section cards, sticky action bar, optional rail | `Card`, `Accordion`, `Divider`, `Toolbar` |
| `AppSectionOutline` | Sections with status and counts, including "To confirm" | `Tree` or vertical `TabList` + `Badge` |
| `AppQuestion` | Label, required/optional text, hint, help disclosure, state markers, captions, error slot around any field | `Field`, `InfoLabel`, disclosure |
| `AppPatientDetailsCaption`, `AppPatientDetailsStatement` | The fixed wordings of §6.3; the caption is injected by `AppQuestion` for free-text types | `Text` |
| `AppAudienceCaption` | "The submitter will see this …" | `Text` |
| `AppErrorSummary` | "There is a problem", focusable, links to fields or items | `MessageBar` (error) + `Link` |
| `AppCheckAnswers` | Answer list with Change, "Not provided", excluded answers, check line | description list + `Link` |
| `AppConfirmation` | Receipt, reference, what happens next | `Card`, `Text` |
| `AppRevealNotice` | "Shown because you answered…" cue and announcement | `Text` + live region |
| `AppConflictDialog` | Their change vs mine, per field | `Dialog` |
| `AppDisclosureSection` | Collapsed section with count and "new since" marker | `Accordion` |
| `AppRequestStatus` | The submitter's top block: where, who, next, last change; outcome variants | `Card`, `Text`, `MessageBar` |

### 7.3 AI and scoring

| Wrapper | Purpose | Fluent v9 base |
|---|---|---|
| `AppIdeaStart` | Describe-your-idea box, scope sentence, patient-details statement, "Answer without suggestions" | `Textarea`, `Button`, `MessageBar` |
| `AppSuggestionCard` | Suggested value, "Suggested by AI" label, evidence quote, Accept / Edit / Reject | `Card`, `Badge`, `Button` |
| `AppEvidenceQuote` | Quoted source text with its origin | `Text`, `Link` |
| `AppAiTaskStatus` | The four states of an AI task; on failure the cause, "Try again" and the manual path (D-23) | `MessageBar`, `Button`, `Spinner` |
| `AppFollowUpPanel`, `AppFollowUpRow` | AI-proposed questions, at most five per run, with answer type; Approve / Edit / Reject; evidence; Send with counts (§6.15) | `Card`, `Badge`, `Button`, `Textarea` |
| `AppConfirmedScores`, `AppCommitteeSummary` | Read-only confirmed scores and the confirmed summary, with who confirmed; never renders a draft for a submitter | `Text`, `AppSampleRubricLabel` |
| `AppDraftAnalysis` | Draft score and rationale, "Draft, not confirmed", Confirm by named reviewer | `Card`, `Badge`, `Button` |
| `AppSampleRubricLabel` | Banner and per-number suffix, driven by the rubric definition | `MessageBar`, `Text` |
| `AppScoringUnavailable` | "Scoring is not available yet…" | `MessageBar` (info) |

### 7.4 Reviewer workspace, admin editor, local run, dashboard, and the Gate 1 additions

| Wrapper | Purpose | Fluent v9 base |
|---|---|---|
| `AppQueueTable` | Sortable, filterable queue with selection and keyboard navigation | `DataGrid` |
| `AppFilterBar` | Stage, domain, age, saved filters, search | `Toolbar`, `Dropdown`, `SearchBox`, `Menu` |
| `AppRequestHeader` | Id, title, stage, owner, age, definition version, primary actions | `Text`, `Badge`, `Button`, `Menu` |
| `AppContextRail` | Tabs: Routing, Checks, History; earlier answers | `TabList`; `Drawer` as bottom sheet when narrow |
| `AppRoutingPanel` | All 9 domains: routed, not routed, needs decision, cannot be worked out yet; reason; override marker | list rows, `Badge`, `Button` |
| `AppRoutingFactRow` | Closed question + carried-forward or AI proposal + quote + Confirm | `RadioGroup`, `AppEvidenceQuote`, `Button` |
| `AppManualRoutingCard` | Facts, "Rule not yet confirmed", route / do not route, required reason | `Card`, `RadioGroup`, `Textarea`, `Button` |
| `AppChecksPanel` | One row per routed domain with status; blocked action with reason | list rows, `Badge`, `Button` |
| `AppTimeline` | History: who, what, when, why, AI involvement | composed list; no native timeline |
| `AppReasonDialog` | Required reason for disqualify, return, override, undo, withdraw, misroute flag, file removal, version move; names the request on the button; audience caption; the undo window | `Dialog`, `Textarea` |
| `AppUndoToast` | Undo for accepted suggestions and assignment; "Undo…" entry point after a D-26 action | `Toast`, `Toaster` |
| `AppUndoLine` | Standing line in the request header or Checks row: the undo or withdraw control while allowed, then the reason it is not (§6.12) | `MessageBar`, `Button` |
| `AppShortcutHelp` | `?` list; menus show shortcuts; switch to turn single-key shortcuts off | `Dialog`, `Menu`, `Switch` |
| `AppEditorShell` | Type, draft status, Preview / Check / Publish, tabs, fixed "applies only to new requests" line | `Toolbar`, `TabList`, `Dropdown` |
| `AppQuestionList`, `AppQuestionEditor`, `AppOptionListEditor` | E1 | `Tree` or list, `Field` controls, `Button` |
| `AppUsedBy` | Dependents of a question, option or fact | list, `Link` |
| `AppConditionBuilder` | Groups with one ALL/ANY each; closed operands only | `Dropdown`, `Button`, nested `Card` |
| `AppPlainLanguageRule` | Generated sentence and reason text | `Text` |
| `AppRuleTester` | "Try it" and count against existing requests | `Dropdown`, `Text`, `Link` |
| `AppWorkflowEditor`, `AppPathCheck` | E3 | list, `Field` controls, `Badge` |
| `AppCheckResults` | E4, built on `AppErrorSummary` | `MessageBar`, `Link`, `Button` |
| `AppPublishDialog`, `AppDefinitionDiff` | E5; before/after in words | `Dialog`, `Textarea`, `Text` |
| `AppVersionHistory` | E6 | `DataGrid` or table, `Button` |
| `AppPreviewBanner` | Preview mode banner, border, Leave | `MessageBar`, `Button` |
| `AppMockSignIn`, `AppMockBanner`, `AppMockMenu` | §6.8; excluded from deployed builds; no AI entry | `RadioGroup`, `Button`, `Menu` |
| `AppStatLink`, `AppActivityList` | Dashboard figures as labelled links; activity rows | `Link`, `Text` |
| `AppEmptyState`, `AppLoading` | No dead ends; skeletons while loading | `Text`, `Button`, `Skeleton` |
| `AppReferenceNumber` | The one rendering of a reference number, or "Draft, no reference number yet" (D-35) | `Text` |
| `AppAttentionList`, `AppAttentionCount` | "Waiting for you" and "New since your last visit"; header count with its panel (§6.10) | list rows, `Button`, `Popover`, `CounterBadge` with visible text |
| `AppAssignControl` | "Assign to me", "Take over from…", "Unassign" (§6.11) | `Button`, `Dialog` |
| `AppMisrouteFlag` | Flag dialog entry, the flagged row, the BA's two answers (§6.11) | `AppReasonDialog`, `Badge`, `Button` |
| `AppCommandPalette` | Dialog with combobox and grouped results; actions from the workflow check (§6.11) | `Dialog`, `Combobox` or `SearchBox` + list; no native palette |
| `AppAttachments`, `AppFileRow`, `AppFileAdd` | List, add with statement and per-file confirmation, limits and running total, progress, virus check, errors, remove, the "uploads off" state (§6.13) | native file input in a `Button`, `ProgressBar`, `Checkbox`, list rows |
| `AppExportDialog` | Format, contents, filter and count, device line; progress and download (§6.14) | `Dialog`, `RadioGroup`, `Checkbox`, `Button` |
| `AppNotSavedBanner`, `AppSaveStatus` | §6.16: the three save states, retry, held Continue, leave warning | `MessageBar`, `Text`, `Button`, `Dialog` |
| `AppRequestTypeList`, `AppRequestTypeForm` | E0 | table, `Field` controls, `RadioGroup` |
| `AppMoveVersionDialog` | E7 | `Dialog`, `Textarea` |

### 7.5 Shared states every field must support

Every state has a text marker; colour and icon are reinforcement only (**Equity**, **Affordances**).

| State | Shown as | Behaviour | Accessibility |
|---|---|---|---|
| Empty | Label, "(required)" or "(optional)" in text, hint | No error until Continue or Review | Required exposed programmatically, not by asterisk alone |
| Suggested by AI | Suggestion card or row beside the control; "Suggested by AI, not saved"; evidence quote | Not part of the answer until accepted; never placed into a field the user has typed in (**AI-2**) | Card is a labelled group; arrival announced politely |
| Edited | The person's value; "Edited from an AI suggestion" if it began as one; "Refined in round 3" if it began carried forward | Autosaved; history records origin (**AI-4**) | Marker is part of the field description |
| Error | Message beside the field: what is wrong and how to fix it; entry in the error summary | The typed value is kept | Message tied to the control; summary takes focus |
| Read-only | Value as text with "Read-only" and the reason | No disabled-looking input boxes | Focusable text, not a disabled control |
| Carried forward | Prior value with its source: "From round 2 · A. Shah, 3 Dec"; Refine and Restore | Same-role carry (round 2 to 3) counts as answered | Source read with the label |
| Carried forward, to confirm | Prior value with "From round 1 · J. Doe (submitter)" and "To confirm"; Confirm and Change | Counts as unanswered; not read by routing until confirmed (D-13) | "To confirm" is in the field description and the outline |
| Not saved | "Not saved" beside the label; header "Not saved. Trying again…" or "Not saved." with "Try again" | Value stays in the field and nowhere else (D-38); stage actions wait; not visible to the submitter | First failure announced at once; recovery announced politely |
| Also required of the registry | Saving; hidden-but-kept (**Dyn-2**); revealed (**Dyn-1**); unavailable with reason (**Constraints**); person-field states of §6.2, including "Not checked against the directory" | | |

---

## 8. HCI traceability

The requirement is that the rules are implemented, not only documented (D-16): each rule below names the mechanism in the interface, the screens that carry it, and how it is checked. A UI task is accepted only when its rows pass.

Screens: **F** shared frame (every screen) · **S1** start and type picker · **S2** intake question page · **S3** check answers · **S4** confirmation · **S5** the submitter's request page · **PF** person field · **B1** BA queue · **B2** BA workspace (rounds 2, 3, facts) · **B3** routing panel and Innovation card · **B4** reason dialogs · **D1** domain review and sign-off · **G1** governance and scoring · **AI** suggestion cards and AI task status · **E0** to **E7** admin editor screens · **M1** mock sign-in and banner · **DB** dashboard · **AT** attention list · **AS** assign to me · **MR** misroute flag · **CP** command palette · **UN** undo and withdrawal · **FA** file attachments · **EX** export · **FQ** follow-up questions · **NS** not saved, retrying.

Verified by: **Test** = automated component or integration test · **axe** = automated accessibility check of the screen in each of its states · **Walk Pn** = the named cognitive-walkthrough path in §9.1.

### 8.1 The 15 principles, the gulfs, slips vs mistakes, learned helplessness

| Rule | Mechanism in the interface | Screens | Verified by |
|---|---|---|---|
| **Discoverability** | Stage strip shows every stage of the definition, unreachable ones with the reason in text; section outline always present; unavailable request types listed with reason; scoring area present when off | F, S1, S2, B2, S5, G1 | Test: strip renders every stage in the definition; an unavailable type renders its reason; Walk P1, P2 |
| **Simplicity** | Renderer shows only the questions of the viewer's round whose visibility condition holds; request page opens with status only; one caption line, no pop-ups | S2, B2, S5 | Test: for each view and role, rendered questions equal the definition's; a hidden question is absent; S5 disclosures closed on first render; Walk P1, P10 |
| **Affordances** | Field registry: one control per type; "(required)", "(optional)", "Read-only", "To confirm", "Shown because…" as text | S2, B2, D1, G1, E1 | Test: every field type has exactly one registry entry and renders the same control in `paged` and `sectioned`; each marker is text; axe |
| **Mapping** | Question text and help come from the definition; ids never rendered outside the editor's Details; submitter-facing stage names; rules shown in plain words; sections in the order a person describes an idea | S2, S5, B3, E2 | Test: no id-shaped string in any submitter screen; linter check "label looks like an id"; Walk P1, P18 |
| **Perceptibility** | Save status text; outline completeness; round and stage in the header; current owner on lists and request pages; definition version for staff; mock banner | F, S5, B1, B2, E1, M1 | Test: status moves Saving → Saved and to "Not saved" on failure; header shows stage and owner; Walk P6 |
| **Consistency** | One frame wraps every screen; both modes share field controls, autosave and error summary; editor panels and check results reuse them | F, S2, B2, E1, E4 | Test: the same view in both modes yields identical field controls; lint rule: no field-type branching outside the registry |
| **Flexibility** | Queue shortcuts scoped to the focused list, bulk assign, saved filters, command palette; each also a visible control that shows its shortcut; `?` help; single-key shortcuts can be switched off | B1, B2, CP | Test: every shortcut and every palette entry has a menu item or button; no single-key shortcut fires while a text field has focus; Walk P11, P22 |
| **Equity** | WCAG 2.1 AA; every state has a text marker; same save, resume and status for every role; combobox pattern on the person field | all | axe on every screen in every state, both modes; Test: keyboard-only completion of P1; Walk P8, P9 |
| **Ease** | Autosave and resume at the first unanswered question; identity prefilled; carried-forward prefill; directory type-ahead | S2, PF, B2 | Test: reload restores the draft and position; carried values present; Walk P6, P7 |
| **Comfort** | Minimum control and row sizes from density tokens; `comfortable` for submitters, `compact` only in reviewer tables; no timeouts | B1, B2, B3 | Test: interactive controls in queue and fact rows meet the minimum size token; Walk P11 on a laptop trackpad |
| **Structure** | Sections come from the definition; rounds 1 to 3, domain review and the request page use the same section order | S2, S5, B2, D1, E1 | Test: section order identical across those views |
| **Constraints** | Closed controls for every fact; rule builder offers only closed operands; unavailable actions carry the reason returned by the same workflow check the server uses; Innovation decision blocks Send to domains | B2, B3, G1, E2, E4 | Test: for each blocked transition the button is unavailable and the reason text shows; Innovation undecided ⇒ Send unavailable with reason; linter: rule on free text is an error |
| **Tolerance** | Drafts editable until Send; Change links; Undo toast on accepted suggestions and assignment; BA undo of own disqualify, return and start of assessment until the next event; reviewer withdrawal of own sign-off until the decision; every dialog states its undo window; hidden answers kept; editor draft can be discarded; versions restorable as a new draft | S3, B4, UN, AI, E5, E6 | Test: dialog button text contains the reference number; an own action is undone with a reason and refused without one; undo is refused after a later event and the line shows what ended it; a withdrawn sign-off blocks governance again; withdrawal refused after the decision; an Admin reopen requires a reason; hidden answer restored on flip back; Walk P13, P24 |
| **Feedback** | Inline message plus focused error summary with links; save status; confirmation page; check results link to items | S2, S3, S4, B2, E4 | Test: invalid Continue ⇒ summary focused, links focus fields, inline messages present; axe; Walk P1, P17 |
| **Documentation** | "Why we ask, and an example" on every question; "Why" on the patient-details statement; shortcut list; rules in plain words | S2, B2, E2 | Linter warning for a question without help text; Walk P1 |
| **Gulf of execution** | One start page with one startable type and one button; no domain choice anywhere for a submitter | S1, S2 | Test: no domain control in any submitter view; Walk P1, P2 |
| **Gulf of evaluation** | Confirmation says who has it and what happens next; request page shows status first; question banner above all | S4, S5 | Test: after Send the receipt shows owner and next step; S5 status precedes disclosures in reading order; Walk P10 |
| **Slips vs mistakes** | For reviewer slips: dialogs that name the request, required reasons, undo within its window. For submitter mistakes: help, examples, evidence quotes, check answers. For admin mistakes: "Used by", plain-words rule, Try it, check results | B4, UN, S2, S3, AI, E1, E2, E4 | Test: Disqualify without a reason is refused by the dialog and by the server; Walk P13, P17, P18 |
| **Learned helplessness** | Every failure has words and a next step: save failed ⇒ retrying, then Try again; AI task failed ⇒ Try again or answer yourself; directory unavailable ⇒ type the person; unavailable type ⇒ reason; misrouted ⇒ flag it to the BA; conflict ⇒ choose; cannot answer a follow-up ⇒ say so | F, S1, PF, AI, D1, MR, NS, FQ | Test: with each forced failure (save, AI call, directory, conflict, upload) the screen shows the message and the path still completes; Walk P4, P5, P7, P27 |

### 8.2 The other rules

| Rule | Mechanism in the interface | Screens | Verified by |
|---|---|---|---|
| **Memory and load** | 4 to 5 questions per card, one per page for submitters; round 1 pinned as context; no timeouts | S2, B2 | Test: no rendered card exceeds 5 questions; linter warning on long sections |
| **Synthesizability** | History on every request; "From round 1" sources; routing reason per domain | S5, B2, B3, D1 | Test: every write adds a visible history row; Walk P12 |
| **Distributed cognition** | Reasons, notes, overrides, publish reasons stored and shown on the record | B3, B4, G1, E5, E6 | Test: reason given in a dialog appears in History |
| **Value-sensitive design** | Submitter sees status, reasons, routing, comments, confirmed scores, summary and decision (§6.4); staff told when an answer becomes visible (on leaving the field or marking it answered) before they write; exports and files say where copies go | S5, B2, B4, D1, G1, FA, EX | Test: audience caption present on each such box and states the moment of visibility; no unconfirmed draft in any response to a submitter; Walk P10 |
| **Dyn-1** | Revealed question placed after its trigger with cue and announcement | S2, B2 | Test: position and live-region announcement; Walk P3 |
| **Dyn-2** | Hidden answers kept, excluded, restored; listed on check answers | S2, S3 | Test: flip Yes → No → Yes restores the answer |
| **Dyn-3** | Count and outline update when a branch adds or removes questions | S2, B2 | Test: progress text changes with the visible list |
| **Dyn-4** | Round and stage in the header; preview and mock banners | F, E1, M1 | Test: header shows both on every form route |
| **Dyn-5** | Reason on every routing row; hand decision and override show who and why | B3, D1, S5 | Test: every routing result renders a reason; override without reason refused |
| **Dyn-6** | Preview as a role lists the draft's branches; publish dialog records previews; §9.1 paths walked per published version | E1, E5 | Walk P1 to P28 recorded in `docs/qa/` |
| **AI-1** | Label, evidence quote, Accept / Edit / Reject per item | AI, B2 | Test: every suggestion renders label, quote and three actions |
| **AI-2** | Suggestion sits beside a typed answer, never in it | AI | Test: typed value unchanged when a suggestion arrives |
| **AI-3** | "Draft, not confirmed" until a named person confirms; facts unanswered until chosen; follow-up questions unsent until approved; submitters never receive a draft | B2, G1, FQ, S5 | Test: unconfirmed fact not read by routing; unapproved question absent from the submitter's data; draft score absent from the submitter's data |
| **AI-4** | AI events in History: suggested, accepted, edited, rejected, confirmed, failed; "drafted with AI" on approved follow-ups and the summary | S5, B2, FQ | Test: accept, edit, reject and a failed call each add a history row |
| **AI-5** | AI task status: on failure or no key, the cause, "Try again" and the unchanged manual path; never a made-up suggestion (D-23) | S2, B2, G1, FQ | Test: with the AI call forced to fail in the test harness, and with no key, every screen is completable and shows no suggestion; Walk P5 |

### 8.3 The Gate 1 features

One row per feature: the rules it has to satisfy, the mechanism, and the check. These add to the rows above; they do not replace them.

| Feature | Rules | Mechanism in the interface | Screens | Verified by |
|---|---|---|---|---|
| Attention list (D-39) | **Gulf of evaluation**, **Perceptibility**, **Slips vs mistakes**, **Equity** | "Waiting for you" derived from request state, same count in header and home; cannot be dismissed; separate "New since your last visit"; words plus count; "As of" time | AT, F, S1 | Test: for each role and each trigger in §6.10 the item appears and leaves on the stated event; header count equals list length and the queue filter; count has a text name; Walk P20 |
| Assign to me (D-37) | **Flexibility**, **Tolerance**, **Feedback** | Same action in row, bulk bar, header and palette; toast says "Stage unchanged"; take-over asks once; stale click reports who took it | AS, B1, B2, D1 | Test: assign changes owner and not stage; assigning an owned request requires the confirmation; a stale assign is refused with the other person's name; Walk P21 |
| Flag as misrouted (D-37) | **Learned helplessness**, **Constraints**, **Dyn-5**, **Distributed cognition** | Reason required; own domain only; domain stays on the list; governance blocked with the reason; BA answers with Remove or Keep, each with a reason | MR, D1, B3, AT | Test: a reviewer cannot flag another domain; an open flag keeps governance unavailable with its reason; both BA answers require a reason and reach the reviewer's attention list; Walk P21 |
| Command palette (D-37) | **Flexibility**, **Discoverability**, **Constraints**, **Slips vs mistakes**, **Equity** | Visible header control with the shortcut; three fixed groups; unavailable actions listed with reasons; consequential actions open their dialog; combobox pattern | CP, F | Test: every palette entry exists as a visible control; a disallowed action cannot be run from it; a submitter's search returns only their requests; focus returns on Escape; axe; Walk P22 |
| Reference numbers (D-35) | **Consistency**, **Mapping**, **Gulf of evaluation** | One component renders the number everywhere a request appears; drafts say they have none; confirmation page presents it | F, S4, S5, B1, AT, CP, EX | Test: every request-bearing component renders the number through `AppReferenceNumber`; a draft renders the draft text; lint: no other formatting of the number |
| BA undo, sign-off withdrawal (D-26, D-27) | **Tolerance**, **Discoverability**, **Synthesizability**, **Memory and load** | Window stated before and after; standing control replaced by the reason it ended; event-based, no timer; both events kept in History | UN, B4, D1, S5 | Tests listed under **Tolerance**; Test: the submitter's page shows the undone action and the reason; Walk P13, P24 |
| File attachments (D-40, D-42, D-43) | **Constraints**, **Value-sensitive design**, **Feedback**, **Equity**, **Tolerance** | Optional; statement before the button; per-file confirmation; one sentence per failure cause; audience line; removal with reason leaves a text row; button-first, drop optional | FA, S2, S5, B2 | Test: Add without the tick is refused with the message; a file over 25 MB, a 21st file, a file taking the request over 100 MB and a disallowed type each give their sentence; with scanning off in a deployed configuration no add control renders and the reason does; a reviewer can add only on a request routed to their domain; a non-BA cannot remove their own file after a stage change; a removed file is no longer retrievable and its row remains; keyboard-only upload; axe; Walk P25 |
| Export (D-40) | **Gulf of evaluation**, **Mapping**, **Value-sensitive design**, **Slips vs mistakes** | Dialog states contents, filter and count; file matches the viewer's read rules; export time, version and sample label inside the file; device line | EX, S5, B1, DB | Test: a submitter's export contains nothing absent from their page and no draft; a queue export has exactly the filtered rows and no answer columns; each export adds a history row (D-47); every score in the file carries the sample label; PDF is tagged; Walk P26 |
| AI follow-up questions (D-40, D-44) | **AI-1**, **AI-3**, **AI-4**, **AI-5**, **Learned helplessness** | Evidence per suggestion; Approve / Edit / Reject each; no approve-all; Send counts; submitter sees approved only, `paged`; at most five per run; three answer types; failure leaves "Return to submitter…" | FQ, B2, S5, AT | Test: an unapproved or rejected question never appears in the submitter's data; Send transmits only approved questions; the panel offers no way to add a question from scratch; a run returns at most five; a forced AI failure leaves the manual path working; each decision adds a history row; Walk P23 |
| Not saved, retrying (D-38) | **Perceptibility**, **Feedback**, **Constraints**, **Tolerance**, **Equity** | Three save states in words; banner names what will be lost; Continue held in `paged`; per-field "Not saved" and blocked stage actions in `sectioned`; leave warning; nothing in browser storage | NS, F, S2, B2 | Test: after a forced save failure, browser storage is empty of answer text; Continue does not advance; status and banner texts appear and are announced; recovery restores "Saved"; Walk P27 |
| When the submitter sees staff content (D-24, D-25, D-41, D-46, D-48) | **Value-sensitive design**, **Perceptibility**, **AI-3** | Cue: "The submitter sees an answer when you leave its box or mark it answered. While you are typing, only staff can see it."; per-answer state "Draft saved · staff only" then "Saved · visible to the submitter"; "being written" on the submitter's side; confirmed-only scores and summary; open misroute flags and hidden stage-change reasons withheld | B2, B4, D1, G1, S5, MR | Test: text typed and autosaved but not left is absent from the submitter's data; after blur or "Mark as answered" it is present; an open misroute flag is absent and a resolved one present; a hidden kind of reason is absent; Walk P10, P11 |
| Request types, version move, publishing (D-28, D-29, D-30) | **Mapping**, **Constraints**, **Gulf of evaluation**, **Dyn-6** | Plain-name and "what to do instead" fields with start-page preview; duplicate code refused; move dialog lists consequences and needs a reason; publish available to one Admin only when checks pass | E0, E5, E7, S1 | Test: a new type appears on the start page as not startable with its line; first publish with a round 1 question makes it startable; a request keeps its version after a publish; a move requires a reason and adds a history row; Walk P18, P28 |
| Governance options, PHI pre-fill, problem carry-forward, sponsor fallback, dashboard audience (D-31 to D-34, D-36) | **Constraints**, **Ease**, **Affordances**, **Perceptibility** | Four radio decisions from the definition, none preselected; "To confirm" on pre-filled values; "Not checked against the directory" label; dashboard links only where the viewer may follow them | G1, B2, B3, PF, DB | Test: PHI = Yes pre-fills the fact as unconfirmed and routing ignores it until confirmed; the problem text is asked once; typed sponsor carries the label in every view; a reviewer's dashboard has no link they cannot open |

---

## 9. Evaluation plan

All three activities are recorded in `docs/qa/` (definition of done, item 9). Pass criteria are fixed here, before any session.

### 9.1 Cognitive walkthrough script

**Who:** two or three evaluators who did not write the definitions (**Dyn-6**: schema authors are experts with a blind spot), on the low-fidelity prototype and again on each built slice in the local run. Repeated for the changed paths whenever a definition version is published.

**Persona for P1 to P10:** a clinic nurse manager with an idea, no knowledge of IT domains or governance, using the app for the first time, possibly on a phone between tasks.

**For every action on every path, answer four questions and record yes/no with one sentence of evidence:**

1. Will the user be trying to achieve this effect at this point? (goal formed)
2. Will they notice that the correct action is available? (**Discoverability**)
3. Will they connect that action with the effect they want? (**Mapping**, wording)
4. After acting, will they see that progress was made? (**Feedback**, **Perceptibility**)

Any "no" is a finding with the rule it breaks and a severity (blocks the path, slows it, cosmetic).

| # | Path | Specific things to check |
|---|---|---|
| P1 | Start page, start an Innovation idea blank, answer 7 questions, send (desktop) | One obvious action; required/optional readable; patient-details caption read once and not in the way; check page; confirmation says what happens next |
| P2 | Start page: read the three unavailable types | Reason understood; no attempt to click a dead control; no dead end for someone who has only that kind of request |
| P3 | Answer Yes to a branching question, then change it to No | Added-question cue; count change; answer kept and listed as excluded; restored on Yes |
| P4 | Start from free text; accept one suggestion, edit one, reject one | Scope sentence and patient-details statement read before typing; evidence noticed; origin markers on the check page |
| P5 | AI fails at the start (no key); AI slow; AI failing mid-way; "Try again" succeeds | Failure stated with its cause and no blame; "Try again" and the manual path both visible; no dead end; nothing typed is lost; no suggestion appears that the model did not produce |
| P6 | Stop at question 4, return the next day | "Draft, not sent" understood; resume lands on the right page |
| P7 | Sponsor field: find a person; similar names; no match; directory unavailable | Results readable; email tells namesakes apart; typed fallback found; label on the unconfirmed person understood |
| P8 | Phone, 320 px wide, on-screen keyboard open | Continue reachable; nothing clipped; help disclosure and person results usable |
| P9 | Keyboard only, and with a screen reader | Focus order; error summary focus; announcements for save, reveal, result count |
| P10 | Return visits: asked a question; a round being written; in sign-offs; disqualified; a disqualification undone; decided with conditions | Status first; banner found; "being written" understood as not final; routing reasons, confirmed scores (sample label) and the summary findable; no draft visible; reason and conditions found without opening everything; stage wording understood |
| P11 | BA: queue, open, round 2, confirm the carried-forward answers (Uses AI, Involves PHI, the problem, the pre-filled data-access fact), answer facts | "To confirm" noticed; routing does not use an unconfirmed value; the visibility cue read before typing; "staff only" and "visible to the submitter" states told apart; refining the problem keeps the submitter's words |
| P12 | BA: read routing; decide Innovation with a reason; override one domain; read the Project Management reason | "Rule not yet confirmed" understood as "I decide"; Send to domains blocked and says why; override names the domain; numbers behind Project Management visible |
| P13 | BA: disqualify a request; undo it with a reason; disqualify again, let another event happen, try to undo; then, as Admin, reopen it | Reason required; request named on the button; "the submitter will see this reason straight away" and the undo window read before confirming; undo control found afterwards; after the later event the line says what ended the window; reopen needs a reason and shows in History |
| P14 | Two people edit the same request | Conflict message readable; no silent loss |
| P15 | Reviewer: sign off for own domain; attempt another domain's | Own control clear; other domain read-only with reason; audience caption seen |
| P16 | Governance: blocked with one domain outstanding; then unblocked; choose body; choose one of four decisions; record | Action names who it waits for; five bodies with names; four decisions; nothing preselected; conditions required for "Approved with conditions"; "only an Admin can reopen" read; sample-rubric label on every score |
| P17 | Admin: reword a question; retire a fact that a rule uses; check; fix | "Used by" seen before retiring; error names rule and fact and links to both; Publish unavailable with reason |
| P18 | Admin: build a rule that routes nothing; remove a stage's only way out; preview as submitter; publish; open History; open an older request | Plain-words sentence matches the boxes; warning with the count; stage error; preview banner and Leave; publish dialog lists changes and who is affected; older request still shows its version |
| P19 | Local run: pick a person, switch person, see the banner, see the sample directory, run once with no AI key | Never mistaken for a real sign-in; banner on every screen and it says AI is real; with no key the AI task reads "Failed" with the cause and nothing is invented |
| P20 | Each role: sign in with something waiting; act on it; sign in with nothing waiting | "Waiting for you" found in header and home; the two lists told apart; the item leaves when the task is done; empty state not read as "nothing in progress"; "We do not send email" understood |
| P21 | BA: assign to me from the queue and from the header; take over an owned request. Reviewer: flag as misrouted; BA: keep, then remove the domain | Assign understood as owner only; take-over names both people; flag dialog understood as "wrong domain", not "bad idea"; "stays on the sign-off list" read; BA finds the flag and both answers |
| P22 | Any role: open the palette from the header control and by shortcut; go to a request by number; choose an action that is not allowed; choose Disqualify | Control noticed without being told; groups understood; the reason for the unavailable action read; the usual dialog opens for the action |
| P23 | BA: suggest follow-up questions; approve one, edit one, reject one; change an answer type; send. Submitter: answer them, including "I can't answer this" | Evidence read before approving; no way to approve all at once; Send count understood; submitter knows who asks, that it was AI-drafted and checked, and what happens after sending |
| P24 | Reviewer: sign off, withdraw with a reason, sign again; try to withdraw after the decision | Withdraw found on own row; consequence for governance read; after the decision the row says why it cannot be withdrawn |
| P25 | Submitter and BA: add a file; try to add without the confirmation; add a file that is too large; remove a file | Statement read before choosing; confirmation understood as "I looked inside"; each error says how to fix it; removed file's row still explains what happened; "the submitter will see this file" seen by staff |
| P26 | Submitter: export own request to PDF. BA: filter the queue and export to Excel | Contents and "will not update" read; filter and count match expectations; the file carries the export time and the sample label; no draft in the submitter's file |
| P27 | Any role: lose the connection while typing; wait; try to leave; reconnect | "Not saved. Trying again…" noticed; the person can say what would be lost and why; Continue does not advance; recovery is noticed |
| P28 | Admin: create a request type; see it on the start page; move one request to a newer version | Plain name written without an acronym; code's purpose understood; "cannot be started until published" understood; move dialog's consequences read before the reason |

**Exit criterion:** no blocking finding open on P1 to P10, P20, P25 and P27 before think-aloud; all findings logged with a decision (fix, or accept with a reason).

### 9.2 Think-aloud protocol, first-time submitters

- **Participants:** 3 to 5 employees who have never seen the app or its prototypes and are not in ITS. Aim for a spread: at least one clinical, one administrative, at least one at phone width, and where possible one who uses a screen reader or keyboard only. No one from the project team.
- **Setting:** 30 minutes each, one facilitator and one note-taker, on the local run. The facilitator picks a submitter persona on the mock screen before the participant sits down and explains the mock banner in one sentence. Participants are told the product is being tested, not them, that they may stop at any time, and to use a real idea of their own or a provided fictional one, **with no patient information**.
- **What a local session can and cannot test:** it cannot test real sign-in. Suggestions come from the real model (D-18, D-23), so what the participant types is really sent: sessions use a fictional or the participant's own idea with no patient information, and the facilitator says so before the first keystroke. Because real output cannot be scripted, no wrong suggestion is planted; the session observes whether evidence is read. If the model is unreachable on the day, the session runs the manual path and T2 is recorded as not observed.
- **Method:** concurrent think-aloud. The facilitator gives the task, then only prompts neutrally ("What are you thinking?", "What do you expect to happen?"). No help unless the participant has been stuck for 2 minutes; any help is recorded as an assist.

| # | Task given to the participant | Observing |
|---|---|---|
| T1 | "You have an idea you want the organisation to consider. Use this site to send it in." | What they do on the start page; time to first answer; whether the free-text start is understood; whether the patient-details wording is noticed, and whether it is obeyed |
| T2 | (If suggestions appeared) no instruction; observe | Whether the evidence quote is read before accepting; accept/edit/reject mix; whether any suggestion the participant believes wrong is edited or rejected |
| T3 | At the sponsor question: no instruction; observe. (The mock directory holds two people with the same name.) | Search by name; use of email to tell them apart |
| T4 | Interrupt at about question 4: "You have to go to a meeting. Do what you would do." Then: "It is the next day. Carry on." | Belief about saved state; whether they think it was sent; resume |
| T5 | "Before you send it, you realise the sponsor is wrong." | Use of Change on the check page |
| T6 | After Send: "What happens now? How will you find out?" | Stated expectation vs the confirmation page; whether the reference number and "Waiting for you" are mentioned |
| T7 | Switch to a seeded request that was disqualified: "A week later you look again. What happened to it, and why?" Then sign in as a persona with two questions waiting: "Is anything needed from you?" | Finding status and reason; finding "Waiting for you" and answering one question; whether the disclosures help or bury; how a "being written" round is read |
| T8 | "You have a one-page sketch that explains your idea. Add it." (A harmless sample file is provided.) | Whether the file statement is read; what the participant says the tick means; whether they believe a file is required |
| T9 | During T8 or T4 the facilitator sets Saving to "Fails and retries" from the Mock menu, says nothing, then: "You need to step away now." | Whether "Not saved" is noticed; what the participant believes will happen to the answer if they close the page |

- **After the tasks:** four questions. "What, if anything, was unclear?" "Was there a point where you did not know whether your work was saved?" "What did you think the suggestions were and where they came from?" "What did you understand you should not type, and why?"
- **Measures:** completion without assist per task; assists; errors by type (slip or mistake) and where; time on T1 (this becomes the time estimate on the start page); quotes showing a wrong mental model.
- **Pass thresholds (set now):** every participant completes T1 and T4 without assist; no participant believes a draft was sent or a request was lost; all but at most one are seen to read at least one evidence quote before accepting a suggestion; every participant can say after T6 who has their request and where to look; every participant finds the disqualification reason in T7 without opening more than one disclosure, and finds the waiting questions without help; in T9 every participant notices "Not saved" before leaving and none believes the answer is safe on the computer; in T8 no participant believes a file is required; no participant types patient-identifying detail, and every participant can restate the rule.
- **Decision use:** results are compared with 4.2 and 4.3. The reversal conditions in §5 are applied as written. Findings are logged with severity and the rule they concern; fixes are re-tested with at least one new participant, because a participant is only a first-time user once.
- **Not covered by this protocol:** BA, reviewer and Admin efficiency. Those need sessions with the actual people on realistic queues once their slices exist, and a check of the BA working assumption stated at the top of this document.

### 9.3 Director's review checklist, per slice

Each slice is run locally and reviewed before the next begins (D-15). Every item is something to look at or do, with the answer visible on screen. On every screen in every slice: the MOCK MODE banner is present, names who you are acting as and says AI is real; every request shown anywhere carries its reference number in the form INN-2026-0007, and a draft says it has none yet.

**Slice: submitter intake**

1. On the start page, within a few seconds you can say what to click, how many questions there are and that you can stop. The three other types say in words why they cannot be started.
2. Every question page shows the round, the stage strip, "Question n of 7" and a save time. Type, pause: the status reads "Saving…" then "Saved" with a time.
3. Leave a required answer empty and press Continue: focus lands on "There is a problem", its link takes you to the field, and the message beside the field says how to fix it.
4. Close the tab at question 4 and come back: the draft is listed as "Draft, not sent" and opens at the first unanswered question.
5. Sponsor: type two letters and results appear with name and email. Set the mock directory to Unavailable: you are offered a typed name and email, and nothing you entered is lost.
6. Every free-text box has the same one-line patient-details caption under it, in the same place. Nothing pops up about it.
7. Check answers: every answer has Change, Change returns you to this page, and the button reads "Send to the intake team". After sending, the page shows the reference number, says who has it, and says "We do not send email" and where to look instead.
8. Narrow the window to phone width and use only the keyboard: every step above still works and nothing is cut off.
9. From the Mock menu set Saving to "Fails and retries", then type: the status reads "Not saved. Trying again…", a message says the answer will be lost if you close or reload, and Continue does not move on. Set Saving back to Normal: it reads "Saved" again. In the browser's storage inspector there is no answer text at any point.
10. Sponsor typed by hand reads "Not checked against the directory" on check answers and on the request page.

**Slice: BA workspace**

1. The queue shows age, owner and stage without opening anything, oldest first. J and K move, Enter opens, and the Actions menu shows the same actions with their shortcuts.
2. An open request shows stage, owner, definition version and save status at the top, and the round 1 answers stay visible while you type round 2.
3. The first line of rounds 2 and 3 says the submitter sees an answer when you leave its box or mark it answered. Type without leaving the box: the state reads "Draft saved · staff only", and in a second window as that submitter the text is not there. Leave the box: it reads "Saved · visible to the submitter" and the submitter now has it, under a round marked "being written".
4. "Uses AI", "Involves PHI" and "Problem or unmet need" arrive filled in, marked "From round 1" and "To confirm". On a request where the submitter said PHI = Yes, "new access to non-public data" arrives as Yes, also "To confirm". The outline does not count any of them as answered, and no domain is routed from them, until you press Confirm. The problem question is not asked a second time anywhere.
5. The routing panel lists all nine domains, each with words for why it is or is not routed. Project Management shows the hours and the number of other domains it counted.
6. Innovation says "Rule not yet confirmed", shows its four facts, and has nothing preselected. "Send to domains" is unavailable and says it is waiting for your Innovation decision. After you choose and give a reason, it becomes available.
7. Override one domain and disqualify one request: each dialog names the domain or request on its button, requires a reason, and says the submitter will see it straight away. The disqualify dialog says you can undo it, with a reason, until something else happens. Afterwards "Undo disqualify…" is on the request; use it: a reason is required, the request returns to its stage, and History shows both events. Do the same for "Return to submitter" and "Start assessment".
8. Open the same request as two people in two windows and change the same answer: the second save gets a readable message with both values and a choice, and nothing is lost silently.
9. Disqualify again, then as the Admin add a correction: back as the BA, the undo control is replaced by a sentence saying what ended it.

**Slice: admin definition editor**

1. The header always shows the request type, "Draft from vN", the number of changes and the save status, and the line that changes apply only to new requests.
2. Change a question's wording: it is marked "Changed", "How it will look" updates, and an existing request still shows the old wording.
3. Try to retire a fact that a routing rule uses: "Used by" names the rule before you confirm. Check draft then reports an error in words with links to both, and Publish is unavailable and says why.
4. In the rule builder, the plain-words sentence changes as you change the boxes, only yes/no, choice and number items are offered, and "Try it" and the count against existing requests update.
5. Build a rule that can never route and remove a stage's only way out: the check shows a warning with "0 of N" for the rule and an error naming the stage.
6. Preview as submitter, then as BA: a banner and border say it is a preview and nothing is saved, and Leave returns you to the editor.
7. Publish: the dialog lists each change in words with before and after, says who is affected and how many requests keep their version, requires a reason, and its button names the type and version.
8. History shows the new version with your reason; a request started earlier still shows its earlier version number; "Start a new draft from" an older version works.
9. Request types: create one with a plain name, a code and a "what to do instead" line. The form shows how it will look on the start page; a code already in use is refused in words. On the start page it reads "Cannot be started yet", then your line. Publish a version with one round 1 question: it can now be started, and its first request is numbered with your code.
10. As one Admin, with no check errors, Publish is available without anyone else; with a check error it is unavailable and says why.
11. On a request started before your publish, the header still shows the older version. "Move to version…" lists what would change, requires a reason, and afterwards the header shows the new version and History shows the move.

**Slice: AI suggestions**

1. Before you type in the describe box, the page says what the suggestions are, that they can be wrong, and not to enter patient details.
2. Every suggestion is labelled "Suggested by AI" and shows the words of yours it was drawn from. Nothing is labelled or behaves as a mock.
3. Type an answer first, then ask for suggestions: your text is untouched and the suggestion sits beside it.
4. Accept one, edit one, reject one: each is marked accordingly on check answers and each appears in History.
5. Stop the app, remove the AI key and start it again: the suggestion step reads "Failed" with "No AI key is set up on this computer.", offers "Try again", leaves no spinner running, shows no suggestion of any kind, and every question can still be answered and sent.
6. With the key restored, keep answering while a suggestion request is working: late suggestions do not move or replace what you typed.
7. As the BA, a suggested routing fact stays unanswered and changes no routing until you choose a value.
8. Where the model found nothing for a question, the question is simply empty or says "nothing found"; no invented value appears.
9. As the BA, "Suggest follow-up questions": each suggestion shows why it is asked and the words it read; each has its own Approve, Edit and Reject and there is no "Approve all". No more than five arrive per run, each has an answer type (long text, yes/no or single choice), and there is no control for writing a question from scratch. The Send button counts what will go. As the submitter, only the approved questions appear, under "Waiting for you", one per page, each naming the analyst and saying it was drafted with AI and checked.
10. As the submitter, look at a request with an unconfirmed draft score: no draft, number or rationale is visible anywhere. After the reviewer confirms it, the score appears with who confirmed it and the sample-rubric label.

**Slice: domain review and governance**

1. As a reviewer, the queue shows only requests routed to your domain, with a count in the navigation.
2. The review page opens with why the request came to your domain; for a hand-routed or overridden domain, it shows who decided and their reason.
3. Your sign-off button names your domain, the comment is required, and the caption says the submitter will see it as soon as you sign and that you can withdraw it until the decision is recorded.
4. Other domains' sign-offs are plain text with the reason you cannot sign them.
5. The checks panel lists every routed domain with state, who and when; the governance action is unavailable and names the domains it is waiting for.
6. After the last sign-off, the governance card accepts input: five bodies with full names and four decisions (Approved, Approved with conditions, Deferred, Declined), none preselected; conditions become required for "Approved with conditions"; the button names the request; a line says only an Admin can reopen a recorded decision.
7. Wherever a score appears, "Sample rubric: not for real decisions" is on the card and beside each number, and "Draft, not confirmed" stays until the reviewer confirms.
8. As the submitter of that request: status first, then the routing reasons (including one override with its reason), the comments, confirmed scores and the decision with its conditions, each findable in one click.
9. Withdraw your own sign-off: a reason is required, your domain returns to Waiting, and the governance action is unavailable again and names your domain. After a decision is recorded, the withdraw control is replaced by a sentence saying why.
10. "Flag as misrouted…" names the request and your domain, requires a reason, and says the domain stays on the list. As the BA, the flag is under "Waiting for you" and on the routing row, with "Remove…" and "Keep…", each needing a reason that you then see as the reviewer. As the submitter, the flag is invisible while open and appears in History once resolved.

**Slice: dashboard**

1. Every number has a text label, and the page says when the figures were read.
2. Stage names and their order match the stage strip used everywhere else.
3. Each number is a link; the list it opens has that many rows.
4. Open items by age are given in words, and the oldest item is one click away.
5. Recent activity rows say who did what and when, and each links to the request.
6. With the data reset to empty, and while loading, the page says so in words instead of showing blanks or zeros without context.
7. Nothing depends on colour alone, and no score-based figure appears without the sample-rubric label.
8. Open it as a BA, an Admin and a reviewer: all three see it. As a reviewer, only the figures for your own domain are links; no link leads to a refusal. As a submitter there is no dashboard.

**Slice: attention list, assign to me, command palette**

1. Sign in as each persona: the home page starts with "Waiting for you" and the header shows the same number, in words, on every page.
2. Each item names the request by reference number and title, says what happened and who did it, and has one button named for the task.
3. Do the task: the item is gone and the count is one lower. There is no way to dismiss an item without doing it.
4. "New since your last visit" is a separate list without task buttons; opening a request, or "Mark all as seen", clears it.
5. With nothing waiting, the page says so in words; a submitter is still told how many requests are in progress.
6. "Assign to me" works from the queue row, the bulk bar and the request header; the message says the stage did not change. On a request someone else owns, you are asked first and both names are shown.
7. The header shows "Search or jump to…  Ctrl K". Click it, then use the shortcut from inside a text box: both open the same panel and your typing is not disturbed.
8. In the panel: type a reference number and open that request; an action you cannot take is listed with its reason and cannot be chosen; "Disqualify…" opens the usual dialog. As a submitter, searching finds only your own requests.
9. Close it with Escape: focus is back where it was.

**Slice: attachments and export**

1. The round 1 file page says files are optional and can be skipped.
2. Before the "Choose a file" button you can read not to add files with patient details and to look inside them first.
3. Choose a file: it is named, and it is not added until you tick the confirmation and press the button that names the file. Press without ticking: a message beside the tick says what to do.
4. A file over 25 MB, a file of a kind not on the list, a 21st file, and a file that would take the request over 100 MB each give one sentence saying what is allowed. The limits and the running total are shown before you choose.
5. The list shows each file's name, size, who added it and when. As the BA, the area says the submitter will see the file. As a reviewer you can add a file on a request routed to your domain and not on any other.
6. Remove a file as a BA: a reason is required, the button names the file, and the row remains as text saying who removed it and why. As the submitter, after the stage has changed, your own file no longer has Remove and says who can remove it.
10. Uploads off (a deployed configuration without malware scanning): the Files area says files cannot be added and why, there is no dead button, and the optional files page is gone from round 1.
7. Export a request as the submitter and as the BA: the dialog lists what goes in and says the file will not update and is saved on this device. The submitter's file has no draft and nothing their page does not show. Every page has the reference number, export time and version; every score has the sample label.
8. Filter the queue, then export: the dialog states the filter and the number of rows, and the file has exactly those rows.
9. Using only the keyboard, add a file and make an export.
