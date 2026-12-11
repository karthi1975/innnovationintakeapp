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

## Out of scope (v1)

- Question content for NPP, AI and EDW request types (not supplied; the types, and the ability for an Admin to create more, are in scope).
- Unauthenticated public submission; the vendor form stays in `../InnovationIntake`.
- Email and Teams notifications; ServiceNow hand-off.
- The per-domain questionnaires (IRQ, HECVAT, DGQ, IQ, AIQ and so on): not provided; v1 has sign-off and comments only. (PM proposal, not individually confirmed.)
- Lifecycle tracking after the governance decision, Prototyping to End of Life. (PM proposal, not individually confirmed.)
- RAG / embeddings retrieval.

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

Not individually confirmed: two items in the "Out of scope" list (per-domain questionnaires; post-decision lifecycle tracking) were proposed by the PM and are marked there.

Note: on 2026-12-10 the OpenAI key was pasted into a chat session and is in that session's local transcript file. Rotation is the Director's decision.
