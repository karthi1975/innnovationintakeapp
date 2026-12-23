# REQ-innovation-intake-app

> Status: APPROVED at GATE 0 by the Director on 2026-12-10, with three additions made in the same message (D-15 to D-17). Nothing in this document is a PM assumption; unanswered items are listed as open.
> Sources: Director messages 2026-12-09; documents in `docs/reference/`; code map of `../InnovationIntake`; `docs/PROJECT-PLAN.md`
> Companion files: `docs/requirements/question-bank.md`, `docs/design/HCI-RULES.md`

Every decision below is the Director's, recorded in "Director decisions". Items still open have no value and are not assumed.

## Outcome

A University of Utah Health employee with an innovation idea signs in, describes it once, and can see where it stands afterwards. A business analyst (BA) qualifies it, the system routes it to the right IT domains and says why, each domain signs off, and a governance body receives a complete, scored package. Changing a question, a routing rule or a stage is a change to a definition file, not to application code.

## In scope (v1)

### Submitter
- Sign in with Azure AD; identity (name, email, department) is pre-filled.
- Chooses a request type. Innovation has full content in v1; NPP, AI and EDW exist as types whose questions are not yet supplied.
- Round 1 intake: the source's executive sponsor question plus six added questions (title, problem or unmet need, short description, who benefits, uses AI, involves PHI), optionally started from "describe your idea" free text that AI turns into suggested answers.
- Autosaved drafts, resume later, review-your-answers page before Submit.
- "My submissions": status, current owner, history, any request for more information, the disqualification reason, the BA's round 2 and 3 answers, each domain's sign-off comments, and the governance decision with its conditions.

### BA workspace
- Triage queue of new submissions.
- Round 2 (disqualifying, group 2) and round 3 (deeper, group 3) forms; answers tagged for both rounds carry forward and can be refined.
- Disqualify with a required reason; return to submitter for more information.
- Routing facts section: 15 closed questions (14 yes/no, plus estimated hours). The submitter's round 1 "uses AI" and "involves PHI" answers carry forward into the matching later questions and facts for the BA to confirm.
- Innovation domain: no computed rule in v1. The screen shows the four Innovation facts and "rule not yet confirmed"; the BA routes to Innovation by hand with a reason.
- Project Management: more than 80 hours, or two or more of the other eight domains routed.
- Routing result per domain with the reason; override with a logged reason.

### Domain review and sign-off
- Each routed domain sees its queue, the submission, and a sign-off control: checkmark plus comments (group 5).
- Governance is blocked until every routed domain has signed off; the screen shows what is outstanding.
- Governance decision recorded: body (the BA picks from DEC, EAC, TISG, AAC, DG), decision, conditions, date.

### AI assistance (University HIPAA OpenAI endpoint)
- Prefill suggestions from free text for the submitter.
- Routing-fact suggestions with supporting quotes for the BA.
- Draft analysis and score per domain against a rubric defined as data. v1 is built with a clearly labelled sample rubric; scoring is switched off in deployed stages until the real rubric replaces it.
- One-page committee summary.
- All AI output is a suggestion a person confirms; the app works with AI unavailable.

### Admin: definition editor
- An admin edits questions, options, views, routing rules, stages and rubrics in the app, for each request type.
- Changes are drafted, checked by the definition linter, then published as a new version. Submissions keep the version they started with.

### Local run mode (build and run on the developer's machine)
- One command starts the whole app locally with no AWS and no Azure AD (the only network call is to the University OpenAI endpoint), so the Director can try each slice and give feedback before anything is deployed.
- Sign-in (pick a person and role), the database and the directory search are mocked locally. AI on a local run is the real University HIPAA endpoint; the questions are the real 59.
- Workflow and question definitions live in a local database, seeded with the Innovation definition; sample submissions exist at every stage; one command resets the data.
- Mocks can never be part of a deployed build.

### Added at GATE 1
- In-app attention list: the home page and header show what is waiting for the signed-in person.
- File attachments on a request.
- Export of a request or a queue to PDF or Excel.
- AI follow-up questions for a specific request, approved by the BA before the submitter sees them.
- Assign to me; flag as misrouted (reviewer to BA); keyboard command palette.
- Readable reference numbers assigned at submit, for example INN-2026-0007.

### Dashboard
- Counts by stage and by domain, ageing of open items, recent activity.

### Platform
- All forms, views, routing rules, workflow and rubrics are versioned definitions, stored so the admin screen can edit them; the definition types and engines live in `shared/`. Each submission records the version it used.
- Workflow and permissions enforced on the server, with concurrent-edit protection.
- Full history on every submission: who, what, when, why, including AI involvement.

### Added 2026-12-11: what each door needs (D-56 to D-59)
- Each routed domain ("door") can have its own questions, required documents and outside forms, defined as data and edited by an admin, in addition to sign-off and comments.
- Supplied so far: EDW intake questions, the Lean Business Case, the IRQ (questions transcribed in `docs/reference/IRQ-questions.md`) and HECVAT 4.1.6. Not supplied: PCI, policy review, contract, quote/RFP, DGQ, SAFe PP, AIQ.
- AI scoring may read documents attached to a request.
- Anything in O-20 to O-27 that is still open is built as a setting in the definition, not fixed in code, so the answer can be set later without a rebuild.

## Out of scope (v1)

- Question content for NPP, AI and EDW request types (not supplied; the types, and the ability for an Admin to create more, are in scope).
- Unauthenticated public submission; the vendor form stays in `../InnovationIntake`.
- Email and Teams notifications; ServiceNow hand-off.
- The per-domain questionnaires that have still not been supplied (PCI, DGQ, AIQ and so on). Superseded for the supplied ones by D-56 on 2026-12-11.
- Lifecycle tracking after the governance decision, Prototyping to End of Life. (PM proposal, not individually confirmed.)
- RAG / embeddings retrieval over a document corpus. Amended by D-72 (2026-12-15): similar past requests for staff are in scope (words and meaning); a document corpus is still out.

## Users & access rules

Authorization is enforced in each Lambda handler from Azure AD roles or groups.

| Role | Can do |
|---|---|
| Submitter (any signed-in employee) | Create, edit and submit own drafts; view own submissions; answer requests for information |
| BA | View all; complete rounds 2 and 3; set routing facts; override routing; disqualify; request information; trigger AI tasks; record governance decision |
| Domain reviewer (one group per each of the nine routing-rule domains) | View submissions routed to their domain; confirm AI drafts; sign off with comments for their domain only |
| Admin | Everything a BA can do; reopen or correct a submission with a logged reason; edit and publish definitions |

Rules:
- A submitter can never read another person's submission.
- A domain reviewer cannot sign off for another domain.
- Every write checks the workflow definition on the server: allowed stage, allowed role, required data.

## Data entities

- **Submission:** id, submitter, status/stage, definition version, confirmed answers by question id, routing facts, routing results (domain, reason, overridden-by), domain sign-offs, governance decision, history, version counter.
- **Draft:** a submission not yet submitted; same shape.
- **AI suggestion:** submission id, task, suggested values or text, evidence, model, prompt version, token counts, status (pending, accepted, edited, rejected), who decided.
- **Definitions (stored, versioned, with draft and published states):** per request type: question bank, views, routing rules, workflow, rubrics.

## Constraints

- Stack: AWS CDK, Lambda (TypeScript, Node 26), React with Fluent UI v9, DynamoDB, Azure AD; npm workspaces `shared`, `backend`, `frontend`, `infra`.
- SOLID with ports and adapters, as written in `.claude/skills/stack-conventions`.
- No MCP server. No SCSS or CSS files.
- OpenAI: backend only; base URL `https://us.api.openai.com/v1` only; no fallback provider; key kept encrypted in `secrets.enc.env` with SOPS and age (decrypted to a gitignored `.env` locally), Secrets Manager when deployed; metadata-only logging.
- HCI rules in `docs/design/HCI-RULES.md` are implemented, not only documented: every screen traces to the rules it applies, and each UI task is accepted against them. WCAG 2.1 AA.
- Local first: each build slice must be runnable and reviewable locally before the next begins.
- `../InnovationIntake` is never modified.
- Development machine: Node 26 LTS and Java 25 LTS are installed under `~/.local`.

## Integrations

- Azure AD / Entra ID (MSAL in the browser, token verification in Lambda).
- Microsoft Graph directory search for the person field (executive sponsor). Needs a Graph permission to read users' basic profiles, granted by an Azure administrator.
- OpenAI through the University's HIPAA endpoint; `OPEN_AI_API_KEY` is in this repo's `secrets.enc.env` (same key as `healtheducator-1`).
- None other in v1.

## Definition of done

1. A submitter can sign in, start from free text or blank, save, resume, review and submit round 1, then see status.
2. A BA can complete rounds 2 and 3, see routing with reasons, override one, and disqualify one with a reason.
3. A domain reviewer can sign off only for their domain; governance is blocked until all routed domains have signed.
4. Adding a question, an option, a routing rule or a stage needs no application code change: an admin does it in the definition editor and publishes, proven by a test that adds each. A second request type loads from a definition alone.
5. Routing rules have unit tests covering every domain rule, including the two-pass Project Management rule.
6. Server tests prove 401 and 403 on every protected route, wrong-stage and wrong-role transitions rejected, and concurrent writes rejected.
7. The OpenAI adapter refuses any base URL other than the HIPAA endpoint; no test or log contains the key or prompt text.
8. Every AI feature degrades to a working manual path when the model call fails.
9. A cognitive walkthrough of each configured path and think-aloud sessions with 3 to 5 first-time submitters are recorded in `docs/qa/`.
10. All four workspaces build and their tests pass; `cdk synth` succeeds.
11. From a clean checkout, one documented command runs the complete app locally with mocks and seeded data; every role's main path can be clicked through.

## Director decisions (2026-12-10)

| # | Question | Decision |
|---|---|---|
| D-1 | Round 1 questions | The PDF's sponsor question plus six additions: title, problem or unmet need, short description, who benefits, uses AI, involves PHI. All 59 PDF questions remain covered across rounds 1 to 3. |
| D-2 | Routing facts | Add all 15 closed questions to round 2. |
| D-3 | Sign-off domains | The nine routing-rule domains: Security, Compliance, Legal, Architecture, Data, Applications/Portfolio, Innovation, AI, Project Management. |
| D-4 | Governance bodies | The BA picks from all five by hand. |
| D-5 | Rubric | Build with a labelled sample rubric; off in deployed stages until the real one is supplied. |
| D-6 | OpenAI key | The University HIPAA key, stored with SOPS and age. |
| D-7 | Request types | Innovation with full content; NPP, AI and EDW as types without content yet. (PM's reading of a combined answer; correct if wrong.) |
| D-8 | Changing definitions | Admin screen in v1. |
| D-9 | Who can submit | Signed-in employees only. |
| D-10 | What a submitter sees | Status and owner, disqualification reason, the BA's round 2 and 3 answers, domain comments and the governance decision. |
| D-11 | Project Management count | All eight other domains count. |
| D-12 | Person field | University directory search. |
| D-13 | Round 1 duplicates | Carry forward; the BA confirms. |
| D-14 | Innovation rule | Not computed; the BA decides by hand until the rule's author confirms the grouping. |
| D-15 | Local feedback cycle | Build and run locally; mock everything for local. |
| D-16 | HCI | Implement the HCI principles in the product, not only in documents. |
| D-17 | Local store | "Create RAG or db locally for workflow and questions." The architect recommends which (database, retrieval layer, or both) for approval at GATE 1. |
| D-18 | AI and questions on a local run | Real AI (the University HIPAA endpoint, using the key in `secrets.enc.env`) and the real 59 questions. Sign-in, database and directory search stay mocked locally. A mock AI still exists for automated tests and for when the endpoint is unreachable. |
| D-19 | Local tooling | Latest Node LTS (26), Java (Temurin 25 LTS) and Docker installed on the development machine. |

## Director decisions at GATE 1 (2026-12-10)

| # | Question | Decision |
|---|---|---|
| D-20 | Local store | DynamoDB locally too, as a Docker container (Docker Desktop). No SQLite. No RAG. This settles D-17. |
| D-21 | Node | Node 26 locally and on Lambda. |
| D-22 | Layout | Hybrid: one question per page for submitter intake; sectioned workbench for staff and read-only pages. |
| D-23 | AI failure or no key | Show the failure with retry; the person continues by hand. No mock AI outside automated tests. |
| D-24 | Submitter also sees | Routing reasons including override reasons, confirmed scores (never unconfirmed AI drafts), and the committee summary. |
| D-25 | When BA answers are visible | Amended (see D-41): when the BA leaves the field or marks the answer as answered. Autosaved typing in progress stays private to staff. |
| D-26 | BA undo | A BA can undo their own disqualify, request for information or start of assessment, with a reason, until the next event. |
| D-27 | Sign-off withdrawal | A reviewer can withdraw their own sign-off with a reason until the governance decision is recorded. |
| D-28 | New definition versions | Every request, including drafts, stays on its version; an Admin can move one request with a reason. |
| D-29 | Publishing | One Admin publishes when the automatic checks pass. |
| D-30 | New request types | An Admin can create request types in the app. |
| D-31 | "Problem or unmet need" | The PDF's `strat.problem` question, answered by the submitter in round 1; the BA refines it in round 2. Not asked twice. |
| D-32 | PHI to data-access fact | PHI = Yes pre-fills "new access to non-public data" as Yes for the BA to confirm. |
| D-33 | Sponsor not found or directory down | Typed name and email, stored as "not checked against the directory". |
| D-34 | Governance decision options | Approved, Approved with conditions, Deferred, Declined; editable by an Admin. |
| D-35 | Reference numbers | Type-year-sequence, assigned at submit. |
| D-36 | Dashboard audience | BA, Admin and domain reviewers. |
| D-37 | Extras in v1 | Assign to me, flag as misrouted, keyboard command palette. |
| D-38 | Unsaved answers | Never kept on the device. |
| D-39 | Notifications | In-app only. |
| D-40 | Also in v1 | File attachments, export to PDF or Excel, AI follow-up questions. |
| D-41 | BA draft privacy | A BA answer becomes visible to the submitter when the BA marks it answered or leaves the field, not on every autosave. |
| D-42 | Attachment limits | 25 MB per file, 20 files and 100 MB per request; PDF, Word, Excel, PowerPoint, PNG, JPEG, text, CSV. Submitter, BA, Admin and domain reviewers (for requests routed to them) can attach. Never sent to the AI. Files attach to the request, not a question, and are never mandatory. Staff files are visible to the submitter. A BA or Admin can remove any file with a reason; others only their own before the next stage change. |
| D-43 | Attachments when deployed | Uploads are off in any deployed stage without malware scanning. |
| D-44 | AI follow-up questions | At most 5 per AI run; long text, yes/no or single choice; AI-proposed only (the BA approves, edits or rejects, and cannot write one from scratch); delivered through "request more information"; the submitter is told it was drafted with AI and checked by the analyst, and can answer "I can't answer this". |
| D-45 | Assignment | "Assign to me" does not lock; any BA can still act. Reviewers can assign within their own domain queue. |
| D-46 | Misroute flag | Hidden from the submitter until resolved; while open it blocks governance until the BA removes or keeps the domain. |
| D-47 | Export | A submitter can export their own request and list. A queue export has list columns only, no answers. Every export is logged. |
| D-48 | Stage-change reasons | Visible to the submitter by default; an Admin can hide them per kind of change. |
| D-49 | Scores and summary | Confirmed scores under the sample rubric are shown to submitters with a "sample rubric" label. The committee summary reaches the submitter only once a BA confirms it. "Approved with conditions" requires conditions. |
| D-50 | Request type codes | 2 to 4 letters, fixed after the type's first request. |
| D-51 | Intake modes | The submitter can start a request in either of two modes and switch between them: AI mode (describe the idea in free text; the AI proposes answers the person confirms) and Form mode (answer the questions directly). Stated by the Director on 2026-12-10 while reviewing the running app, together with: ease of use and HCI come first, use `../InnovationIntake` as the visual reference, and make it a complete experience. |
| D-52 | Pagination | Lists (Your requests, the analyst's queue, history) show a fixed number per page with Previous / Next and a count. The question form gets a numbered step bar that can be clicked to jump between steps. Director, 2026-12-10. |
| D-53 | AI intake on one screen | AI mode is one screen: the idea box beside the whole question form. After "Draft answers" every suggestion appears in the form at once with its quote; the person accepts, edits or rejects each one, or uses "Accept all" after reading. No paging in AI mode. Director, 2026-12-10. |
| D-54 | Dynamic UI | Shown in three places: the submitter intake, the analyst's assessment, and the admin editor (live preview). In the submitter intake, "Yes" to AI shows "What would the AI do in this idea?" and "Yes" to PHI shows "What patient information would it use, and who would see it?"; each is required when shown and is carried forward to the analyst's matching question. Supersedes the fixed list of round-1 questions in D-1 for these two additions. Director, 2026-12-10. |
| D-55 | Compact, concise, clear | The whole application is to be compact, concise and clear, with HCI and ease of use first. Director, 2026-12-10. |

## Director decisions (2026-12-11)

| # | Question | Decision |
|---|---|---|
| D-56 | Incorporating the documents in `../Docs` | "go do", said after the PM's analysis and recommended order. PM's reading, correct if wrong: go ahead with the recommendation that each door gets its own questions and required documents (O-19), starting with the design. The detailed questions O-20 to O-27 were not answered one by one and stay open. |
| D-57 | HECVAT copyright | "this is ok". The workbook may be kept in `docs/reference/` and its questions used. |
| D-58 | Names and emails in the IRQ printout | First recorded wrongly by the PM as "keep personal details out". Corrected by the Director the same day: "no name and email they are place holder. from the app it can be configured." The names and emails in the supplied printout are placeholders, so the printout may be kept in `docs/reference/`. In the app, contact names and emails (for example a door's contact or an outside form's owner) are settings an admin configures, not fixed values. |
| D-59 | AI scoring | "OK to have AI scoring". PM's reading: AI scoring may read documents attached to a request (for example a returned HECVAT or a quote). This amends D-42's "never sent to the AI" for scoring only; the University HIPAA endpoint and a person confirming every result still apply. |
| D-60 | A requirement that the submitter and staff both answer | Shared questions save immediately for everyone: on such a requirement there are no private staff drafts; each save is committed at once, with the normal conflict notice when two people change the same question. Such a requirement must have "status and content" visibility for the submitter (linter error otherwise). Private staff drafts (D-41) stay as they are everywhere else. Chosen by the Director on 2026-12-11 after four QA runs failed on this case. |
| D-61 | Finishing the partly built steps; AWS | "finish all partly and once moved to AWS instance take advantage of resources" (Director, 2026-12-11). Build now, locally: reviewer and governance screens, AI scoring with the labelled sample rubric (D-5) including reading attached documents (D-59), the committee summary, attachments with document slots, and the Lean Business Case as PDF. PM's reading of the second half, correct if wrong: when the app is deployed to AWS it uses the managed AWS services the design already names (virus scanning of uploads, file storage, queues, secret storage) instead of local stand-ins; nothing is deployed now. |
| D-62 | Purpose of this build; where it runs | "i want everything work locally store , mock etc. and when AWS intance ready will port and setup later. This is to develope mock appliation with mock data for feedback cycle." (Director, 2026-12-11.) This corrects the PM's reading of the second half of D-61. The app is a mock application with mock data for the feedback cycle. Every feature must work on a local run with local stand-ins; nothing is left switched off "until AWS". Moving to AWS is a later, separate piece of work; the cloud tasks (T31 to T34) are parked. PM's reading of what follows, correct if wrong: (1) uploads are stored on the local disk and checked by a local sample virus check, labelled as a sample, so the scanning and blocked-file paths can be seen; (2) the local sample data includes a labelled sample set-up of IT-domain requirements, switched on, with made-up contacts, so every path works without setting it up by hand, following the sample-rubric precedent in D-5; the sample values are not decisions and O-19 to O-32 stay open; (3) AI stays the real University endpoint on a local run, as decided in D-18 and D-23, with a local switch to simulate it being unavailable. |
| D-63 | AI mode when the description is too short (REQUEST, plan not yet approved) | About the "Describe your idea" screen, after showing a full paragraph as the kind of description that works: "if the user didnot submit like this only line or couple not enough then who guidl them with follow up question dynamic ui on hte right pane make sure the right pane scrollable with two frame visible make use of material UI/UX design or innovative novel UI approach come up with plan then i will approave" (Director, 2026-12-12). PM's reading, correct if wrong: (1) when the description is too short for AI to draft every answer, the app leads the submitter through what is missing with follow-up questions in the right pane; (2) the right pane changes with what is already answered; (3) both panes stay in view and the right pane scrolls on its own; (4) the design may draw on Material Design or a new approach. If approved this amends D-53 ("the whole question form", "No paging in AI mode") and touches D-44 (an analyst approves AI-written follow-up questions before the submitter sees them) and O-25 (is a conversation wanted). Nothing is built until the Director approves the plan in `docs/architecture/ARCH-guided-ai-intake.md`. APPROVED by the Director on 2026-12-12 with "1a 2a 3a 4a 5a 6a": (1) the answers pane leads: own scroll, Next line, answered questions fold at settle points (amends D-53 as worded in the plan, section 5.8); (2) the guide asks only the form's own questions, help and examples, so D-44 is unchanged; (3) Material Design patterns built with the existing Fluent components, no Material UI library; (4) an example description under the idea box; (5) "Why we ask" text for the problem and sponsor questions; (6) build first, then test with three to five first-time submitters. |
| D-64 | Approved sponsors (APPROVED 2026-12-13, with the architect) | Director, 2026-12-12: "we need approved sponsor. we can have existing one for mock testing." The sponsor question must offer approved sponsors that admins manage in the admin screen ("we will load sponsors in admin screen later"). The existing directory person picker stays for mock testing. The sample name in the idea-box example text stays until then. Open: O-35. |
| D-65 | Request types (2026-12-14) | Director: "So remove NPP and create request type cover all 9 domains and save for me"; asked which reading, answered "One type per domain (9)". The request types are: Innovation (keeps its content), Security, Compliance, Legal, Architecture, EDW, Applications Portfolio, AI, Project Management. NPP is removed. The eight types other than Innovation are empty until their question sets are supplied. Type codes (SEC, CMP, LGL, ARC, APP, PM) were chosen by the PM, not the Director. This supersedes D-7 for the list of types. It makes the NPP parts of O-6, O-20 and O-27 moot; whether EDW and AI are also domains reached by routing is unchanged (both still exist). |
| D-66 | Sample data ready for a demo (2026-12-14) | Director: "make test guide all filled and ready for next stage but keep INN-2026-0004 Prior-authorization status board, for demo i want to show already filled up". PM reading, correct if wrong: (1) after a data reset, every step in the test guide opens on a request whose earlier answers are already filled in, so the step needs its button and at most two typed answers; (2) entries that exist to show a blocked or refused step stay blocked, because that is what they show; (3) "Prior-authorization status board" stays INN-2026-0004 and is seeded at the governance step with its sign-offs and the decision answers filled, ready for the admin to record "Approved"; (4) "Discharge-day reminder texts" stays INN-2026-0001 and is seeded where the Director left it by hand, in domain review waiting for five reviewers; (5) a run of requests, one per stage, needs no typing at all. All content is made up. |
| D-67 | Intelligent routing (REQUEST, 2026-12-15, not yet approved) | Director: "A stakeholder wants Intelligent Routing (PLays role of Business analyst) send to appropraite domains parallely ultrathink with all documents and redo by HCI principle . domain experts will have Business analyst on thier own to answer the questions". PM reading, correct if wrong: (1) after the submitter sends a request, the app itself does what the business analyst does today for routing: it works out which IT domains are relevant, says why, and sends the request to all of them at the same time; (2) each domain has its own business analyst who answers that domain's questions, so the central analyst's two rounds of questions are no longer answered by one person; (3) the screens are redesigned on the HCI principles; (4) the design uses every document in docs/reference. Not decided, see O-36. Architect asked for a plan (docs/architecture/ARCH-intelligent-routing.md); nothing is built until the Director approves it. |
| D-68 | Documents received for D-67 (2026-12-15) | Added to docs/reference by the Director ("this will give more insight on intelligence decision making routing"): `Intake Tool Routing Requirements.docx` (an "IT Project Intake Questionnaire": 7 basic questions taken from the hypothesis template, then 9 routing questions answered Yes, No or Unsure with follow-ups shown only when triggered, and the behaviour wanted: Unsure routes the domain, one request can go to several domains, the requester is never asked to name a domain, the answer that triggered each domain is recorded, and a final routing summary is shown); `Intake and Routing Prompt.docx` (the request that produced it: a minimum set of simple questions so the intake tool routes each request to the additional questions of the right IT domains); `Project-Hypothesis-Statement Template UUH_20251011.docx` (project name, owner, description, business outcomes, leading indicators, non-functional requirements); `IT Domain Routing Rules.docx` (identical to the copy already held). PM reading, correct if wrong: this questionnaire is what "intelligent routing" means: the requester's own answers route the request, with no central analyst confirming; it answers O-36 (a). The questionnaire reads the Innovation rule as: new product AND health system value AND (inside and outside OR market), which would settle O-1 if the Director confirms it. Still open: O-36 (b) to (f), and whether "business owner" is the approved sponsor of D-64. |
| D-69 | Intelligent routing: answers and go-ahead (2026-12-15) | Director, replying to the four open points: "i think the Architect should take care of the questions, business owner can be approved sponsor, yes one front door the eight domain will do follow the process, Based on the input context reason the intelligent system either use rag or best inference use this [an article on designing LLM inference, pasted by the Director] build and make sure appropriate domain triggered". Decided: (1) "business owner" is the approved sponsor of D-64; (2) one front door: the intake questionnaire of D-68 is the single way in, and the eight domains follow the process after routing (their question sets are each domain's additional questions); (3) the architect decides what happens to the central analyst's roughly 80 questions; (4) the system reasons from what the requester wrote; the architect chooses between retrieval (RAG) and direct inference and says why; (5) the article's seven-step way of designing an AI system (clarify, numbers, data, request path, evals, failure modes, rollout) is used to design the AI part; its sizing of a self-hosted GPU fleet does not apply, because the app calls the University endpoint at low volume (PM reading); (6) build it, and prove that the right domains are triggered. PM reading of "build", correct if wrong: Gate 0 for D-67 is approved and the architect's recommended options are accepted in advance; the PM still stops and asks before anything that amends a standing rule, removes the existing flow or its demo data, or resets data. The standing rule that every AI result is a suggestion a person confirms is kept: the requester confirms the answers the system inferred. This answers O-36 (a), (c), (f) and the "business owner" point; (b), (d), (e) go to the architect. |
| D-70 | Sample data for the new flow (2026-12-15) | Director: "please clean every old data and redo with only few examples so that i will check the flow". PM reading, correct if wrong: once intelligent routing is built, a data reset gives only the one front door and a few example requests of the new flow, one per step, with earlier answers filled in. The old sample requests, the demo run (P63 to P68) and the old ways in (Innovation and the eight domain types) are no longer seeded; the eight types' questions stay as each domain's additional questions. The test guide is rewritten as a short guide for the new examples. This supersedes D-66 for the sample data. The old data stays in the running app until the new flow is built. |
| D-71 | AI assistance beyond routing (REQUEST, 2026-12-15) | Director: "can you use AI context reason , similarity etc to elevate the application ?" PM reading, correct if wrong: the Director wants the app to reason from what the requester wrote and to use similarity between requests, on top of the rule-based routing of D-68. Candidates given to the architect: (1) suggested routing answers with quotes (already planned as slice 2); (2) a check before Send that the answers do not contradict the description; (3) similar past requests, with what each domain decided; (4) a short brief per routed domain and drafted domain answers with quotes; (5) combined insights for governance. Similarity over past requests is retrieval, which D-20 excludes ("No RAG"): building it AMENDS D-20 and needs the Director's yes. Unchanged: every AI result is a suggestion a person confirms; the app works with AI off; only the University HIPAA endpoint; no attachments, no sponsor list, no patient data in prompts. Not verified: that the endpoint offers an embeddings model. Architect asked for docs/architecture/ARCH-ai-assistance.md. |
| D-72 | Retrieval allowed (2026-12-15) | Director: "Yes do RAG". This AMENDS D-20: retrieval and an embeddings index are now in scope for AI assistance (D-71). Verified by the PM the same day: the University HIPAA endpoint returns embeddings with the project key (text-embedding-3-small, 1,536 dimensions; text-embedding-3-large, 3,072). Unchanged: DynamoDB only, no other store; only the HIPAA endpoint; every AI result is a suggestion a person confirms; the app works with AI off (keyword fallback); a person never sees request content they could not open directly. Still open: who sees similar past requests (PM builds staff only, as recommended, until the Director says otherwise); no policy or standards documents have been supplied to retrieve from. |
| D-73 | Extra sample requests for similarity (2026-12-15) | Director: "yes do", to the PM's question "Add the seven made-up past requests to the sample data?" The front-door sample data gains seven made-up past requests (all decided or withdrawn, owned by one made-up past requester) so similar-request matching has something to find. The six examples and steps F01 to F10 stay as they are. This adjusts D-70. |
| D-74 | How AI helps with routing (2026-12-15) | Director chose "A" of three options put by the PM after three real evaluation runs (23 made-up requests each, University endpoint). Runs 1 and 2, with the AI allowed to suggest any answer: a domain was missed on 3 of 23 cases each time, a different 3 each run, one of them an injection case; pass rule failed. Run 3, with the AI never allowed to suggest a domain-removing answer: 23 of 23 with no missed domain, but 69% of answers were left for the requester to choose and 5.87 extra domains per request as suggested (limit 1.5). Decision: the requester answers the routing questions by hand; before Send the AI checks the answers against the description and points out contradictions with a quote ("check before Send", capability C2 of ARCH-ai-assistance); the AI can only add a domain, never remove one. AI-suggested routing answers stay in the code, switched off (LOCAL_ITR_AI off). |
| D-75 | Check phrases (2026-12-15) | Director: "yes". The check before Send uses multi-word phrases only. Single-word phrases (for example "student", "patient", "contract") are dropped because they fire too often; a seeded example tripped the non-public-data check only by saying "student portal". |
| D-76 | Remove excess steps (2026-12-15) | Director: act as an HCI-trained UI/UX expert and remove excess and unnecessary steps. Audit in docs/design/UX-STEP-AUDIT.md; its LIST A (UX-1 to UX-9) is built without further questions. Safeguards kept: a person confirms every AI result, Send waits for each check, access rules, nothing sent or signed automatically. |
| D-77 | Audit LIST B (2026-12-15) | Director: "do all of now recommended". (1) The sign-off tick box goes; the Sign off button alone records the sign-off; withdrawing with a reason (D-27) is the undo. (2) The intake coordinator may add an IT domain while a request is in domain review (add only; ADR-R7 / IR-16). (3) Empty sections are hidden and named in one line (closes O-14). (4) "Add IT domains" takes several domains with one reason. (5) The governance decision date starts as today, shown in words, editable. (6) A reviewer becomes the assignee automatically on their first save or sign-off when nobody is assigned (amends D-37, D-45). (7) A domain reviewer may NOT add another IT domain, for now (N4 stays closed). (8) AI checks before Send stay switched off: the real evaluation on 2026-12-15 passed every safety rule but caught 21 of 25 costly wrong answers (84%, rule 87.5%). |
| D-78 | Intelligent routing, option 2 (2026-12-16) | Director: "use Intelligent routing using AI services", then "do 2". The requester still answers the routing questions and the rules route as today (D-74 stands for the answers). After Send, AI reads the whole request and adds any IT domain the answers missed, automatically, with no person confirming the add. Add only: AI never removes a domain and never changes an answer. The rules are the floor. Each automatic add carries a word-for-word quote from the request, is marked as added automatically by AI in the routing list and the history, and is undone through "Flag as misrouted" (D-46). This is an exception, for automatic adds only, to the rule that a person confirms every AI result. With AI unavailable the request routes by the rules alone, as today. Switched on only if a real evaluation with a pass rule holds. Open, to be asked one by one: whether the requester sees which domains AI added and why; the pass rule numbers. |
| D-79 | Routing by reasoning in context (2026-12-16) | Director: "If AI services needed for this project then also route to AI, if legal needed then route" and "Context reason with cognitive reasoning for routing needed, make it efficient". Amends D-78. AI decides which IT domains a request needs by reasoning about the whole request in context, not by matching words: a need that is implied but never named still routes (every IT domain, not only AI and Legal). Each automatic add carries a context reason. It must be efficient. PM reading, to be confirmed at the design gate: a context reason has three parts (the evidence, quoted word for word from the request and checked by the code; what that evidence implies, in the AI's words and marked as AI; the domain criterion it meets, taken from the definition); efficient means one AI call per sent request covering every domain not already routed, skipped when nothing is left to consider. |
| D-80 | PHI and PII routing (2026-12-16) | Director: "ignore cognitive reasoning I told, my bad"; on the PHI and PII table: "ok good then go and implement". (1) The term "cognitive reasoning" in D-79 is withdrawn; PM reading: the rest of D-79 stands (AI routes on what the request needs, each add carries a context reason, one efficient call). (2) PHI and PII route by fixed rules, not AI judgment: a Yes or Unsure on PHI or personal data always routes Data, Security and Compliance. (3) Legal is added as well only when an outside party will hold, host, process or receive the data, or an agreement is involved; data that stays inside University systems does not route Legal. (4) AI is the backstop: if the answers say No but the request text describes patient or personal data, or an outside party handling it, AI adds those domains with the quote. (5) Nothing removes these domains automatically. Open, asked and not yet answered: which IT domain reviews a request that involves patient or staff safety (Compliance, Security, or a new Safety domain); until answered, no safety rule is built. |
| D-81 | Safety routing; routing choices left to the PM (2026-12-16) | Director: "please do your best judgement where to route. anything safety measure legal and compliance needed". (1) A request that involves patient or staff safety always routes Compliance and Legal, by a fixed rule on a Yes or Unsure answer; AI is the backstop when the answer is No but the text describes a safety risk. Closes the open question in D-80. (2) The remaining routing choices are delegated to the PM. PM choices, each changeable by the Director: no new Safety domain; Security is not added for safety alone (it is added by its own criteria, for example a networked device); the requester sees that a domain was added and the quoted words from their own request, never the AI sentence; the pass rule numbers are the architect's proposal unless the Director sets others. |
| D-82 | Hosted test site (2026-12-18) | Director: deploy a test build "for testing and feedback" on Railway; "for now a table in vercel or railway app then when move to aws instance will do dynamo db". PM recommendation accepted ("use all recommendation"): everything on Railway under one web address; the API server also serves the web pages; the storage code is unchanged and points at a DynamoDB Local container with a disk, private to the Railway project; the move to AWS later only changes the table endpoint. DynamoDB Local is a test database: a handful of testers, made-up data only. |
| D-83 | Hosted test site: access and data rule (2026-12-18) | The hosted test site keeps the person picker (no real sign-in), so it sits behind one shared access password set as a Railway variable; the site refuses to start without it. Every page carries a banner: test site, made-up data only, do not enter real patient or personal information. The local-only guards stay as they are for local and production builds; the hosted test mode is a separate, explicit switch. |
| D-84 | Hosted test site: non-University LLM (2026-12-18) | Director: "use non university llm model", "I will configure llm key in railway app", "i think it was claude sonnet". The University key and endpoint are never used on the hosted site; the site refuses to start if pointed at the University endpoint. The provider is a setting. Two profiles: Anthropic (Claude Sonnet, model `claude-sonnet-5-5`, official SDK) and OpenAI-compatible (base URL, model and key from settings; covers the Llama model on DigitalOcean that the `healtheducator-1` project actually uses). Embeddings stay off on the hosted site unless the chosen provider is shown to support them; similar-request lists then use word matching. An AI feature is switched on for a provider and model only after its evaluation passes on that provider and model. |
| D-85 | Public repository (2026-12-18) | The code is pushed to a public GitHub repository at the Director's instruction. `docs/reference/` (except `IRQ-questions.md`), `secrets.enc.env` and `.sops.yaml` were removed from the history and stay on the developer's disk only, ignored by git. Real names, the home folder path and a University mailbox were removed from the documents' history. No secret, real name or University reference document may be committed from here on. |
| D-86 | Hosted test site: provider chosen (2026-12-18) | Director: "I have key from digital ocean". The hosted test site uses the OpenAI-compatible profile with DigitalOcean's inference service. Settings, with these exact names: `LLM_BASE_URL=https://inference.do-ai.run`, `LLM_MODEL=openai-gpt-oss-120b`, `LLM_API_KEY` (a secret the Director enters in Railway, and pastes into the local gitignored `.env` for evaluation runs; never committed, printed or copied by anyone else). The Anthropic profile of D-84 is not built now; the provider setting stays extensible so it can be added later. |
| D-87 | Hosted test site: sign-in (2026-12-18) | Director: "give user/pwd and timeout after hour for relogin. i think since going in internet need login not plain". This replaces the single shared password of D-83. The hosted test site has a sign-in page with a user name and a password. Accounts are set by the developer as a Railway variable; passwords are stored only as salted hashes, never in plain text, and never in the repository or logs. A signed-in session ends after one hour and the person signs in again. The sign-in is only the door to the test site: after it, the person picker and the roles work as in the local build. Attempt limiting, the signed HttpOnly Secure cookie, and "refuse to start without accounts" stay as designed. Built: several accounts are supported in one variable (one shared account is a list of one); the hour counts from sign-in. Open: whether the Director wants one shared account or one per tester. |
| D-88 | Hosted test site: model (2026-12-18) | Director: "yes you can switch and test". `LLM_MODEL` is `openai-gpt-4o` on the OpenAI-compatible service, replacing `openai-gpt-oss-120b` in D-86. Reason: on the same made-up evaluation set `openai-gpt-oss-120b` failed the routing pass rule (0.30 wrong adds per request, injection 4 of 6) and took 12 to 16 seconds per call; `openai-gpt-4o` passed routing on three runs in a row, the reviewer brief and the insights summary, at about 1 second per call. Figures are in docs/qa/EVAL-ai-real-runs.md. This service is for the hosted test site with made-up data only and is not covered by the University agreement. |
| D-89 | Hosted test site: one account, logo kept (2026-12-18) | Director: "one shared and fine with University Of utah Health logo". The hosted test site uses one shared account for all testers (`HOSTED_USERS` holds one entry). The University of Utah Health logo stays in the header of the hosted test site. This closes the open point in D-87. |
| D-90 | Governance decision: four outcomes (2026-12-22) | Director: "Decided : 1) Approved 2) Declined 3) Differed (Look later or back log kind of) 4) Need Further investigation". The question "What was the decision?" has four choices, in this order: Approved; Declined; Deferred (look at it later, or keep it in the backlog); Needs further investigation. "Approved with conditions" and the question "What are the conditions?" are removed; this replaces the last sentence of D-49. It applies to every request type. All four end at "Decided". Bringing a decided request back stays as it was: an admin reopens it with a reason. Open points: O-37 and O-38. |

## Open questions (no value assumed)

| # | Question | Who can answer | Effect while open |
|---|---|---|---|
| O-1 | Innovation rule grouping: (1 AND 2 AND 3) OR 4, or 1 AND 2 AND (3 OR 4)? Also what "is either external and internal" means. | Rule author | BA routes Innovation by hand (D-14) |
| O-2 | Azure AD group names or ids for BA, Admin and the nine domains. | Director | No deployed stage can be created; local sign-in lets a developer pick a role |
| O-3 | Real scoring rubric: criteria, weights, scale. | Director, CMIO/CDIO offices | Scoring stays off in deployed stages |
| O-4 | Which OpenAI key deployed stages use. | Director, the University AI support mailbox | No deployed stage gets a key |
| O-5 | Is the AWS account approved to hold PHI? | Director | Every free-text box warns not to enter patient details; logs never contain answer text |
| O-6 | Question sets for NPP, AI and EDW. | Their owners | Those types have no content |
| O-7 | Which other analyst questions should appear or hide depending on answers. The source question set defines only one such rule (the AI governance question appears when AI is involved). | Director, question owners | The analyst's assessment shows every other question always; rules can be added later in the admin editor |
| O-8 | Should a request that exists but is not yours answer "not found" instead of "forbidden"? | Director | The server answers "forbidden", as the architecture says |
| O-9 | Should a rejected AI suggestion appear in the request's history? | Director | Rejections are recorded on the suggestion only, not in the history |
| O-10 | Should a submitter still see the review of a domain the analyst removed? | Director | It shows as "awaiting" |
| O-11 | Should a failed AI job appear in the staff history? | Director | Only successful jobs are recorded there |
| O-12 | After "Continue" in Form mode, should the cursor go straight into the next answer box? | Director | Focus goes to the top of the step; the person clicks or tabs into the box |
| O-13 | May AI propose "Yes" to the PHI question from wording such as "reads patient chart notes", or is that question always answered by the person? | Director, Compliance | In three real runs on 2026-12-10 AI proposed no answer to it; the person answers, and AI then fills the follow-up |
| O-14 | On a request's page, should sections with nothing in them yet be hidden until they have content? | Director | All sections are shown, empty ones with "(0)" |
| O-15 | `Innovation Workflow.pdf`: is the lifecycle after the decision (Prototyping to End of Life, with its later DEC and TISG gates, resource planning and the Lab, Department and IT OPS lanes) part of this app? | Director | Out of scope on the PM's proposal, never confirmed; the workflow ends at the governance decision |
| O-16 | `Innovation Workflow.pdf`: should each idea record its source (Epic Ventures, UHealth, Phys, External), and do people outside the University need a way in? | Director | Not recorded; University sign-in only |
| O-17 | `Innovation Workflow.pdf`: are CMIO and CDIO separate roles with their own parallel assessments? | Director, CMIO/CDIO offices | One analyst does both, in sequence |
| O-18 | `Innovation Workflow.pdf`: does "Analysis BOTS" mean an automated analysis per area, and which list of areas is right: the diagram's six (Architecture, Platform, Security, Compliance, Experience, ROI) or the app's nine domains? | Director | People review in the nine domains; AI only drafts intake answers |
| O-19 | Documents received 2026-12-11 (`../Docs`: EDW Intake, IRQ, HECVAT 4.1.6, Lean Business Case; workbook sheets "Graphic" and "Inovation Intake Flow"). Should each routed domain have its own questions and required documents in the app, now that some are supplied, instead of sign-off and comments only? Who answers them: submitter, analyst or reviewer? | Director | Answered in part by D-56 (yes, each door). Who answers them is still open |
| O-20 | Are EDW, AI and NPP ways in of their own (request types), domains reached only through routing, or both? Is the domain named "Data" (sheet, app) or "EDW" (Graphic)? | Director | Both exist: three empty request types, and a "Data" and an "AI" domain |
| O-21 | `EDW Intake.pdf`: is it the EDW request type's question set, the Data domain's questionnaire (the sheet's "DGQ"), or both? Answer types, order, which questions depend on which, and what each answer leads to are not in the document. | Director, EDW owner | EDW type has no content |
| O-22 | IRQ: it is a ServiceNow form owned by the Information Security Office, and the sheet's comment says "post acquisition". Track it only (link, reference, status), or ask its questions in the app? Does it fall after the governance decision (see O-15)? | Director, Information Security Office | Not in the app |
| O-23 | HECVAT: filled in by the vendor (331 questions, own scoring). Attach the returned file and record the result, or more? It applies only when there is a vendor. | Director, Security, Compliance | Not in the app; attachments are not built |
| O-24 | Lean Business Case: is it the content of round 2 (sheet, "Next Step 1"), a document the app produces for the governance body, or both? Who writes it: the project owner with an IT helper, or the analyst? What do the yellow highlights mean? | Director, Portfolio | Round 2 is the source's group 2 questions, answered by the analyst |
| O-25 | Sheet rows marked "(*)": what the mark means; "AI Data Gathering Chat Bot" is marked for Innovation and AI, "AI Scoring Bot" for Compliance and Architecture only. Is a conversation wanted, or is AI mode enough? May AI read attached documents (D-42 says never)? | Director | AI mode drafts answers in one step; scoring is designed for every domain and not built |
| O-26 | Sheet "Next Step 2" and "Next Step 3": one front page for every kind of request before a type is chosen, and its decision criteria. | Director | The person picks a request type first |
| O-27 | What NPP stands for, and whether round 1 should be its "basic NPP type questions". | Director, sheet author | Round 1 is the sponsor question plus the additions in D-1 and D-54 |
| O-28 | May the supplied files be copied into `docs/reference/`? The IRQ printout shows named employees' uNID and email; the HECVAT workbook is EDUCAUSE copyright. | Director | Answered by D-57 and D-58 |
| O-29 | Does a door's unfinished requirement block that door's sign-off, the move to governance, or nothing? (setting `blocks`) | Director | Not decided; the requirement cannot be switched on |
| O-30 | Is a door's requirement worked on before the decision, after it, or both? (setting `openIn`) | Director | Not decided; the requirement cannot be switched on |
| O-31 | What does the submitter see of a door's work: nothing, status only, or status and content? (setting `submitterSees`) | Director | Not decided; the requirement cannot be switched on |
| O-32 | Questions from the architect on `ARCH-door-requirements.md`: may an analyst or admin waive a requirement; which answer means "there is a vendor"; is "kept outside the app" acceptable when uploads are off. | Director | Waiver is built for analyst and admin; the other two are undecided settings |
| O-33 | When the AWS environment is ready: is it one server (an "instance") running the same stack as the local run, or the serverless design in the approved architecture (Lambda, DynamoDB, S3)? | Director, whoever owns the AWS account | Cloud tasks are parked (D-62) |
| O-34 | Six questions from the architect on guided AI intake (D-63), in `ARCH-guided-ai-intake.md` section 10: may D-53 be amended so the answers pane leads; who words the questions the guide asks (the form's own text, or AI-written text shown to the submitter unchecked, which would amend D-44); Material Design patterns or the Material UI library; an example description under the idea box; help text for the problem and sponsor questions; test with people before or after building. | Director | Answered 2026-12-12, see D-63. The Director has not yet read the exact help wording for (5); it is shown to them after the build. |
| O-35 | Sponsor (D-64): what the Director means by "the question framing and what to ask is sponsor control"; whether the submitter may pick only from the approved list or may also search the directory or type someone in; what fields an approved sponsor holds. Asked 2026-12-12. Director replied: "I think sponsor should get solution by any mean they cannot know everyting but SME e.g security knows what question to ask grounded on the sources now i am clear". PM reading, confirmed by the Director on 2026-12-12 ("yes please"): the sponsor is not expected to know what to ask; the domain experts decide the questions, grounded in their sources. List-only: answered 2026-12-12, "approved list" (the submitter picks only from the approved list; no directory search or typed entry outside mock testing). Fields: answered 2026-12-13, "yes do" to the PM suggestion: name, work email, department, title, and an active/inactive switch (a retired sponsor stays on past requests that name them). Sponsor not on the list: answered 2026-12-13, "option 1": the submitter cannot continue; the screen tells them to contact the intake team to have the sponsor added, and they can save the draft and come back. All parts answered; Gate 0 for D-64 approved by the Director on 2026-12-13 ("Proceed to the architect with this? yes"). Gate 1 approved 2026-12-13 ("yes" to "Proceed to build with all recommended options?"): all eleven recommended options in ARCH-approved-sponsors.md section 10 (Q1 to Q11). This supersedes D-12 and D-33 for the sponsor question only. |
| O-36 | Intelligent routing (D-67), asked one at a time: (a) who confirms the routing before a request reaches the domains, given the standing rule that every AI result is a suggestion a person confirms; (b) what is left for the central analyst (disqualify, wrong routing, sending to governance, recording the decision); (c) which domain owns each of the analyst's questions, including the general ones (strategy, clinical value, finance, adoption); (d) whether a domain's analyst and its reviewer are one group or two; (e) what happens when AI is unavailable; (f) whether the eight domain request types of D-65 stay as ways in. | Director, a stakeholder | Today the central analyst answers 15 routing facts and about 70 questions, confirms routing by hand, and the domains only sign off |
| O-37 | Governance (D-90): after the decision "Needs further investigation" or "Deferred", should the request go back to someone automatically (the intake coordinator, or the IT domains) instead of closing as "Decided"? | Director | The request closes as "Decided" with that outcome; an admin can reopen it with a reason |
| O-38 | Governance (D-90): should the person who records a decision be able to write a note the requester reads (what must be investigated, when a deferred request is looked at again, why it was declined)? | Director | No note is recorded; the requester sees the governance body, the outcome and the date |

Not individually confirmed: two items in the "Out of scope" list (per-domain questionnaires; post-decision lifecycle tracking) were proposed by the PM and are marked there.

Note: on 2026-12-10 the OpenAI key was pasted into a chat session and is in that session's local transcript file. Rotation is the Director's decision.
