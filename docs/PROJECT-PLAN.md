# innovationIntakeApp: Project Plan

Approved by the Director on 2026-12-09. This is the overall plan; per-feature requirements, architecture, task plans and QA reports live in the sibling `docs/` folders.

## 1. What this is

A new, separate codebase for a universal innovation intake at University of Utah Health: one front door, questions asked in rounds, automatic routing to IT domains, AI-assisted analysis, then governance. The earlier app (`../InnovationIntake`, an external-vendor go-to-market pipeline) is a read-only reference and is not modified.

## 2. Decisions

| Item | Decision |
|---|---|
| Name and location | `Projects/Intake/innovationIntakeApp/`, own git repository |
| UI approach | Schema-driven: forms, rounds, routing and stages are data rendered at runtime |
| Code structure | SOLID, as ports and adapters |
| HCI basis | Georgia Tech CS6750 principles and design life cycle |
| UI patterns | Borrowed from best-in-class products; visual layer stays Fluent UI v9 with the Utah Health theme |
| AI provider | University of Utah HIPAA OpenAI endpoint only, backend only |
| MCP | None; in-repo guidance replaces it |
| Crimson Health file | Reference copy only; one brand |
| v1 request type (default) | Innovation only; NPP, AI, EDW and C-suite later as new definitions |
| Definitions (default) | Config in git for v1; no admin form-builder yet |
| Access (default) | Sign-in only; the public vendor form stays in the old app |

## 3. Source material

| Document | What it gives |
|---|---|
| Innovation Intake Questions | 59 questions in 8 sections, tagged by group: 1 submitter basics, 2 BA disqualifying, 3 BA deeper, 4 NPP (undefined), 5 department approver sign-off |
| IT Domain Routing Rules, Intake Flow | Nine domains, the rule that routes to each, each domain's data-gathering needs, governance bodies |
| Innovation Approach, Innovation Workflow | Gather, Define, Score, Evaluate, Decide, Manage, Report; six lifecycle stages with gates |
| Intake Processes working draft | The unified roadmap: one intake tool for several request types, handing off to ServiceNow |

Copies are in `docs/reference/`.

## 4. Lessons from the existing app

- The stage list is hard-coded in about 15 places; each field list exists in 3 to 4 copies that have drifted.
- Seven stage forms copy-paste the same save, discard and dirty-tracking logic.
- Stage permissions exist only in the UI; the server accepts any reviewer action at any stage.
- New public submissions never set the index key the reviewer list reads from.
- Deploy workflows run no tests and delete the lockfiles.

Carried over as patterns: the Azure AD auth middleware, the single-table item with appended history, the S3 and CloudFront frontend stack, the theme and tokens, the test helpers.

## 5. Architecture

**One definition, four consumers.** A form definition is plain JSON-serializable data. The frontend renders from it, the Lambda validates from it, routing tests run against it, and the AI output schema is generated from it.

| Piece | What it is |
|---|---|
| `shared/` workspace | Pure TypeScript: definition types, rule evaluator, derived validation, definition linter, ports |
| Question bank | Sections, questions, type, options, group tags, help text, visible-when and required-when rules |
| Views | Which groups and roles see which questions |
| Routing rules | Data; every result carries its reason |
| Workflow definition | Stages, transitions and allowed roles as data, enforced on the server with conditional writes |
| Field registry | One fixed React control per field type, built on the `App*` wrappers |

### SOLID

| Principle | How the codebase meets it |
|---|---|
| Single responsibility | Definition data, evaluator, validator, renderer, workflow engine, repositories and handlers are separate modules |
| Open/closed | New field types, rule operators, routing rules, stages and AI tasks are registered, not edited in |
| Liskov substitution | Every field component honours one contract; real and fake adapters pass the same contract tests |
| Interface segregation | Small ports: SubmissionReader, SubmissionWriter, DefinitionProvider, LlmClient, Clock, AuthContext |
| Dependency inversion | `shared/` depends on nothing; use-cases depend on ports; DynamoDB, OpenAI and Azure AD are adapters |

## 6. AI on the HIPAA OpenAI endpoint

- Backend only. The key never reaches the browser, git, CDK code or logs.
- Endpoint pinned to `https://us.api.openai.com/v1`; the adapter fails closed on any other host; no fallback provider.
- Key: gitignored env file locally; AWS Secrets Manager when deployed.
- Logs and history record metadata only: task, model, prompt version, token counts, actor.
- The app works fully with AI unavailable.

| Feature | What the model produces | Who confirms |
|---|---|---|
| Describe-your-idea prefill | Suggested answers from free text or a pasted document | Submitter, field by field |
| Routing-fact suggestions | Proposed yes/no facts, each with its supporting quote | BA; deterministic rules do the routing |
| Domain analysis and scoring drafts | Draft score and rationale against a rubric stored as data | Named reviewer |
| Committee summary | One-page brief for DEC or TISG | BA |
| Follow-up questions (later) | A definition fragment the linter must accept | BA |

To verify before building: schema-constrained output support on the regional endpoint, and a background-job design for calls longer than API Gateway's 29 seconds. Recommended: a dedicated key for this app before any deployed environment.

## 7. HCI rules

| Course principle (lesson) | Rule in this app |
|---|---|
| Consistency (2.5) | A field type always renders as the same control |
| Discoverability vs simplicity (2.5) | Hide irrelevant questions; keep the section outline and progress visible |
| Constraints (2.5) | Closed questions wherever routing depends on the answer; blocked actions say why |
| Tolerance (2.5) | Nothing irreversible before Submit; stage moves can be undone |
| Feedback (2.2, 2.5) | Inline plain-language errors; after Submit, say what happens next |
| Novice vs expert (2.2, 2.3) | Intake as if every visit is the first; reviewer workspace built for speed |
| Memory and load (2.4) | 4 to 5 questions per chunk; earlier answers shown as context |
| Distributed cognition (2.8) | Decisions and reasons live on the submission record |

Inferred rules (the course does not cover branching forms directly): new questions appear next to their trigger; hidden answers are kept and restored; drafts autosave; routing shows its reason and allows a logged override; AI suggestions are labelled, evidenced, and never overwrite typed answers.

## 8. UI patterns to benchmark

| Product | Pattern | Where |
|---|---|---|
| GOV.UK Design System | Task list, check-your-answers, error summary | Submitter intake |
| TurboTax | Interview-style disclosure with "why we ask" | Branching questions |
| Typeform | Keyboard-first focused question groups | One intake alternative to test |
| GitHub pull request page | Required checks gate the merge and explain what blocks | Domain sign-offs |
| Linear | Triage inbox, command palette, shortcuts | BA and reviewer workspace |
| Stripe Dashboard | Event timeline, validation on blur | Detail page and forms |
| Microsoft HAX guidelines | Say what AI can do and why; cheap correction | AI features |

Each pattern is confirmed with captured evidence in the benchmark review before adoption.

## 9. Steps and gates

1. **Setup.** Repository, team template, conventions. Node 20 must be installed before build and test.
2. **Needfinding and requirements.** Question bank, routing-facts gap list, task analysis, benchmark review, rubric draft. **Gate 0.**
3. **Design alternatives and architecture.** Three intake alternatives at low fidelity, heuristic evaluation and cognitive walkthrough with a pre-committed decision rule, architecture with decision records. **Gate 1.**
4. **Build in slices, test-first.**
   1. `shared/` engine and ports
   2. Design kit, component gallery, design-system guide
   3. Submitter intake with drafts
   4. BA workspace with routing, reasons and override
   5. AI prefill and routing-fact suggestions
   6. Domain review and sign-off
   7. AI analysis, scoring drafts, committee summary
   8. Dashboard
5. **Evaluate.** QA with server-side authorization and contract tests, AI evaluation on synthetic ideas, think-aloud with 3 to 5 first-time submitters. **Gate 2.**

Out of v1: ServiceNow hand-off, admin form-builder, AI-generated follow-up questions, lifecycle tracking past the governance decision.

## 10. Open items

- The Innovation routing rule can be grouped two ways.
- Group 4 (NPP) questions and governance routing rules are not yet defined.
- Routing needs closed questions the current question set does not ask.
- Only one question is tagged for the submitter round, so round 1's questions still need defining.
- Whether this app gets its own OpenAI key.
