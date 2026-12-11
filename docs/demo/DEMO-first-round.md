# First-round demo: sending in an idea, two ways

Scope: the submitter's intake only, in **Form mode** (answer the questions yourself) and **AI mode**
(describe the idea, AI drafts the answers). Everything runs on this computer with made-up people and
requests. The AI calls are real and go only to the University's HIPAA endpoint.

Rehearsed in Chrome on 2026-12-10. What was checked by eye is listed at the end.

Sections 1 to 7 run the demo. Sections 8 to 10 say where the app stands: what is taken care of
against the Innovation Workflow diagram, the gaps and questions, and what comes next.

## 1. Start it (about one minute)

Docker Desktop must be running.

```
cd <project folder>
npm run local:reset     # fresh sample data (wipes anything typed during rehearsal)
npm run local           # app: http://127.0.0.1:5173   Ctrl-C stops it
```

- If it says a port is in use, an earlier copy is still running. Stop that one first (Ctrl-C in its
  terminal), then run `npm run local` again.
- If AI drafting says it is not set up, run `npm run local:secrets` once (it decrypts the key into
  `.env`; values are never printed), then start again.
- Use Chrome at normal zoom, window at least 1400 px wide. The one-screen AI intake needs the width.

## 2. Two-minute check before people arrive

1. Open http://127.0.0.1:5173. The yellow banner says MOCK MODE. Pick **Sam Ortiz**.
2. Home shows "Waiting for you (5)" and "Your requests" with pages.
3. Start an Innovation request, "Describe my idea", type one sentence, "Draft answers with AI".
   Suggestions should appear within about ten seconds. Then leave with "Save and finish later".
4. `npm run local:reset` again if you want the list clean.

## 3. Path one: Form mode (about three minutes)

Home, **Start an Innovation request**, **Start the questions**.

| Step | Do | Point out |
|---|---|---|
| Title | Type a title, Continue | Saved as you go ("Saved 4:31 PM"). The page title becomes the idea's title. |
| Problem | Press Continue with the box empty | The error says which question, in words, and links to it. Then answer. |
| Description, Who benefits | Answer | "Why we ask, and an example" opens under each question. One standing line: "Do not enter patient details." |
| Sponsor | Type `gom`, pick Maria Gomez | Directory search (mock). "Can't find them?" lets you type a name and email. |
| AI | Choose **Yes** for AI | **A new question appears**: "What would the AI do in this idea?" tagged "New question · Shown because: AI is expected." Choose No and it goes away again. Same for PHI. |
| In your words | Skip (optional) | |
| Check | Read, use "Change" on one row | Jumps to that question and back. The step bar is clickable at any time; the browser Back button works. |
| Send | Send to the intake team | Reference number, where it is, who has it, what happens next. |

Also worth showing: **Save and finish later** on any step, then "Continue" on the Home page resumes at
the question you stopped on.

## 4. Path two: AI mode (about four minutes)

Home, **Start an Innovation request**, **Describe my idea**. Paste this (made up, no patient details):

> Nurses on our surgical unit spend the first half hour of every shift reading handoff notes to work
> out what needs attention first. I would like a tool that reads the handoff notes in the chart and
> gives each nurse a short ranked list of what to check first, with the reason for each item. It
> would use AI to summarize the notes; the nurse still decides what to do. It reads patient chart
> notes, so it involves patient information, and only the nurses assigned to those patients would
> see the list. Nurses and charge nurses on the surgical unit would benefit, and so would their
> patients, because urgent items would be seen sooner. A good title is Shift handoff priority list.

| Do | Point out |
|---|---|
| **Draft answers with AI** | About three to five seconds. Each suggestion sits on its own question, labelled "Suggested by AI", with **the sentence it was drawn from**. Nothing is saved yet. |
| **Edit** on the title, change a word | The source sentence lights up in your idea on the left. The label becomes "Suggested by AI, edited by you". |
| **Accept all** | The rest are filled in one step, and a sentence at the top says how many and what is left to check. Because AI is "Yes", the follow-up "What would the AI do in this idea?" appears **with its own suggestion**. Use it. |
| Choose **Yes** for PHI by hand | The follow-up "What patient information would it use, and who would see it?" appears. |
| **Draft again with AI** | AI now fills that new follow-up from the same text. Answers already filled in stay. Use it. |
| Sponsor: type `gom`, pick Maria Gomez | AI never fills a person: you choose from the directory. |
| **Check and send** | Every AI answer still says where it came from ("Suggested by AI, accepted by you"). Send. |

To show the two modes are one request: on the AI screen click **Answer one question at a time**. The
same answers and pending suggestions are there, step by step. "Describe it and let AI draft the
answers instead" goes back.

## 5. Optional closing beat (one minute)

**Switch person** (yellow banner), pick **Bea Lin** (business analyst). The two requests just sent are
in her work queue under "With a business analyst" (the count goes up by one for each). The queue lists
the oldest first, so new requests are on the last page. Switching person always starts from fresh data.
This is where round two starts; it is built but not part of this demo.

## 6. Say these before someone finds them

- Only the Innovation type has questions. NPP, AI and EDW show "Not available yet."
- People, directory and sign-in are simulated. No email is sent; the app says so.
- The AI's answer to the PHI yes/no question was thrown away in every rehearsal run: the server keeps a
  suggestion only when its quote is word for word in your text, and for this question the model's quote
  was not. The person answers it; AI then fills the follow-up. See question 2 below.
- An answer you edited from an AI suggestion says "Suggested by AI, edited by you" on the AI screen
  but shows no mark on the check page. Accepted answers keep theirs. Known defect, not yet fixed.
- If the AI endpoint is slow or down, drafting shows a reason and "Try again", and every question can
  still be answered by hand. This was tested by automated tests, not by eye.
- Reviewer and governance screens, scoring, attachments, export and the cloud deployment are not built.

## 7. Feedback to ask for

1. After "Continue", should the cursor go straight into the next answer box? Today focus goes to the
   top of the step and you click or Tab into the box.
2. Should AI be allowed to propose "Yes" for PHI from wording like "reads patient chart notes", or
   should that question always be answered by the person?
3. On a request's page, should sections with nothing in them yet (intake team notes, domains,
   sign-offs, scores, summary, files) be hidden until they have content?
4. Is "one question per step" right for Form mode, or would people rather see a whole section per step?
5. Are the two follow-up questions (AI purpose, patient information) the right ones, and worded right?

## 8. What is taken care of, against the Innovation Workflow diagram

Source: `Innovation Workflow.pdf`. The diagram has no explanatory text, so the mapping is a reading of
its boxes. "Server" means the rules and data are built and tested; "screens" means a person can use it.

Top flow, idea to committee:

| Diagram box | In the app | State |
|---|---|---|
| Idea Engine | Sending in an idea in Form mode or AI mode, follow-up questions, save and resume, reference number, status page | **Built. This demo.** |
| CMIO: clinical and commercial augmentation | The analyst's assessment has clinical, patient-value and financial sections, with answers carried forward from the submitter | Built as one analyst's work. No CMIO role or separate track |
| CDIO: technology augmentation | The analyst's assessment has technical feasibility, architecture, security and operations sections | Built as one analyst's work. No CDIO role or separate track |
| Analysis BOTS (Architecture, Platform, Security, Compliance, Experience, ROI) | Routing to nine domains with the reason for each, review and sign-off by a person in each domain: Security, Compliance, Legal, Architecture, Data, Applications / Portfolio, Innovation, AI, Project Management | Routing built. Review: server built, screens not. No automated analysis per area |
| TISG SME presentation | A governance stage, blocked until every routed domain has signed off. The decision records the body (DEC, EAC, TISG, AAC or DG), the outcome, conditions and date | Server built, screens not. Committee summary not built |
| Sources (Epic Ventures, UHealth, Phys, External) | Anyone with a University sign-in can send an idea | The channel is not recorded. No way in for people outside the University |

Also built, not on the diagram: the admin editor for questions, show-or-hide rules and routing rules,
with versions; history of every change to a request; nothing a person typed is ever replaced by AI.

Lifecycle, bottom of the diagram:

| Diagram part | In the app |
|---|---|
| Ideation, up to the first TISG / DEC gate | Covered by the flow above. The app's workflow ends at that decision |
| Prototyping, Productization, Pre-Production, Production, End of Life | Not in the app |
| Later IT resource gates (DEC, TISG) | Not in the app |
| Resource planning; Lab, Department and IT OPS lanes; Innovation Factory Business Services | Not in the app |

## 9. Gaps and questions

Each one needs a decision. Until then the app behaves as the last column says.

| # | Question | Today |
|---|---|---|
| 1 | Is the lifecycle after the decision (the five later phases and their gates) part of this app, or tracked somewhere else? | Not in the app. It was left out on the PM's proposal and never confirmed |
| 2 | Should each idea record its source (Epic Ventures, UHealth, Phys, External)? Do people outside the University need a way to send an idea? | Not recorded. University sign-in only |
| 3 | Are CMIO and CDIO separate roles with their own parallel assessments, as drawn? | One analyst does both, in sequence |
| 4 | Does "Analysis BOTS" mean an automated analysis per area? If so, does a person confirm each one? | People review. AI only drafts intake answers |
| 5 | Which list of areas is right: the diagram's six, or the app's nine? Platform, Experience and ROI are not review domains in the app | The app's nine, taken from the question set |
| 6 | What does the TISG presentation need: a one-page summary, scores, the full answers? | A committee summary is planned, not built |
| 7 | The Innovation routing rule: is it (1 and 2 and 3) or 4, or 1 and 2 and (3 or 4)? | The analyst routes Innovation by hand |
| 8 | The real scoring rubric: criteria, weights, scale | A sample rubric, labelled as a sample |
| 9 | Questions for the NPP, AI and EDW request types | Those types show "Not available yet" |
| 10 | For the cloud: Azure AD groups for each role, which OpenAI key to use, and whether the AWS account may hold PHI | No deployed stage can be created |

## 10. What comes next

In this order unless the feedback changes it. No dates are set.

1. **Feedback from this demo**, and the two known defects: AI's answer to the PHI question is thrown
   away, and the "edited by you" mark is missing on the check page.
2. **Independent QA** on the server again (its first run failed on two findings, since fixed) and for
   the first time on the screens.
3. **Reviewer and governance screens.** The server side is done; this completes the path from idea to
   the TISG / DEC decision.
4. **AI for the analyst:** a draft score, a draft committee summary, and up to five proposed follow-up
   questions per run. A named person confirms each before anyone else sees it.
5. **Attachments** on a request.
6. **Attention list, dashboard, keyboard command palette, export** to PDF or Excel.
7. **A second request type added through the admin editor alone**, as proof that new types need no code.
8. **Evaluation with real users.**
9. **Cloud deployment.** Waits on question 10 above.
10. **Director's approval** before anything is merged or deployed.

Anything decided under section 9 is added to this list.

## 11. What was checked by eye (2026-12-10)

Form mode: start, all eight steps, required-answer errors and their links, directory search, the AI
follow-up appearing and required, check page, send (INN-2026-0046), request page.
AI mode on the real endpoint: three drafting runs (2.7 to 4.1 seconds), edit, accept all, dismiss,
both follow-ups, "Draft again", check page with provenance labels, send (INN-2026-0047), request
page. Resuming a draft from Home. Suggestions carried from AI mode into Form mode.

After the fixes, on `npm run local` (port 5173) with fresh data: the whole AI path again through send,
including "Accept all" staying at the top, "Draft again" leaving the edited title alone, and "Switch
person" to Bea Lin showing her queue. Form mode was not driven again after the fixes; its changes
(Enter continues, the hidden "question was added" line) are covered by automated tests only.
