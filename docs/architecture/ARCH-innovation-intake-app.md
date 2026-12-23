# ARCH-innovation-intake-app

> Source requirements: docs/requirements/REQ-innovation-intake-app.md. Director decisions D-1 to D-50 are binding (D-20 to D-50 were taken at GATE 1 review; D-41 amends D-25). Open questions O-1 to O-6 carry no value.
> Also binding: `.claude/skills/stack-conventions/SKILL.md` ("This repo's additions" override the generic stack), `docs/design/HCI-RULES.md`, `docs/requirements/question-bank.md`, `docs/design/DESIGN-intake-ux.md` (recommendation, component inventory) and `.sops.yaml`.
> Status: DRAFT for GATE 1. Author: architect. Date: 2026-12-10.

HCI rule names follow `DESIGN-intake-ux.md`:
- the principles: **Discoverability** … **Documentation**;
- the concept rules: **Gulf of evaluation**, **Memory and load**, **Learned helplessness** and the rest;
- **Dyn-1** to **Dyn-6** and **AI-1** to **AI-5**, numbered in the order `HCI-RULES.md` lists them.

## Problem & scope

**What we are building.** A sign-in-only intake that handles several request types.

- **Request types.** Innovation has full content. NPP, AI and EDW are listed but have no published definition yet, so nobody can start one. An Admin can create more types (D-30).
- **Submitter.**
  - Picks a type and describes the idea once. An optional free-text start produces AI-suggested answers.
  - Saves, resumes, reviews and submits round 1. Can attach files.
  - Afterwards sees, as it happens (D-10, D-24, D-25, D-41, D-49): status and owner, history, the BA's answers once the BA leaves the field or marks it answered (D-41), routing results with every reason, sign-off comments, confirmed scores (labelled when under the sample rubric), the committee summary once a BA confirms it, the governance decision, and any approved follow-up questions.
- **BA.**
  - Triages (round 2, including the 15 routing facts) and deepens (round 3). Confirms answers carried forward from round 1.
  - Routing runs in two steps. A deterministic engine routes to up to nine domains, each with a reason. Innovation is routed only by an explicit BA decision. The BA can override any result with a logged reason.
  - Can assign work to themselves and handle "misrouted" flags from reviewers. Reviewers can also assign within their own domain queue (D-45).
- **Domain reviewers.** Each routed domain signs off with comments. Governance is blocked until all have signed. The BA then records the governance body, decision, conditions and date.
- **AI.** Prefill; routing facts with quotes; per-domain score drafts; a committee summary; follow-up questions for a specific request. Every output is a suggestion that a person accepts.
- **Admin.** Edits every definition in the app, runs the linter, and publishes immutable versions.
- **Everyone.** Sees an in-app attention list of what is waiting for them, can use a keyboard command palette, and can export a request or a queue to PDF or Excel.
- **Dashboard.** Counts by type, stage and domain; ageing; recent activity.
- **Local mode.** The whole app runs from one command. Sign-in and directory search are mocked. The database is DynamoDB Local in Docker. AI is the real University HIPAA endpoint.

**What we are not building (v1), per the REQ:**
- question content for NPP, AI and EDW (O-6);
- public intake;
- email and Teams notifications, and the ServiceNow hand-off;
- per-domain questionnaires;
- lifecycle after the governance decision;
- RAG / embeddings retrieval.

Also not built:
- the task-list hub layout (D-22);
- sending attachments to the AI.

**Predecessor faults this design makes structurally impossible.** The predecessor is `../InnovationIntake`; it was read but never modified.

| Fault | Evidence | Mechanism here |
|---|---|---|
| Create never set the GSI key, so new items were invisible to list and dashboard | `functions/submissions/create.ts` writes `pk/sk` only | One item mapper derives every key. Index attributes are required fields of branded item types. A contract test checks "create ⇒ visible in byUser and byStage" against DynamoDB Local and the in-memory test fake (ADR-3) |
| Stage permissions enforced only in the UI | `advance.ts` checks `isReviewerOrAdmin` only | A shared workflow engine and policy are called in every use-case. The UI calls the same pure function only to explain why an action is blocked |
| Stage list in ~15 places, field lists in 3–4 copies | PROJECT-PLAN §4 | Stages, fields and options exist only in stored definitions (seeded from `shared/src/definitions/seed/`). Lint rule `no-definition-literals` blocks copies |
| No optimistic concurrency | `advance.ts` unconditional `UpdateItem` | One `version` per aggregate. Every commit is a transaction conditioned on it |
| List filtered after Limit; dashboard counted the first 100 items in the browser | `list.ts` `filterExpression` + `limit`; `dashboard/get.ts` `limit:100` | Queries use key conditions only, on dedicated indexes. Counts use `Select: COUNT`. `ItemTable` has no scan and no filter |
| Deploy ran no tests or lint and deleted lockfiles | `.github/workflows/deploy-dev.yml` `rm -f package-lock.json …` | `deploy.yml` `needs: verify`; `npm ci` only; lockfile committed |
| Auth bypass derived from the stage name; access-group check skipped when unset | `api-stack.ts` `DEV_AUTH_BYPASS: String(stage !== 'prod')`; `auth.ts` "skip this check" | Mocks live in modules no Lambda entry can import (lint, bundle sentinel scan, CDK synth refusal). Access-group membership is mandatory (ADR-5, ADR-7) |

## Approach

### Workspaces, run modes and the dependency rule

```
shared/   types + engines (condition, answers, carry-forward, routing, workflow, policy, attention, jsonSchema, lint, diff)
          + ports (interfaces) + api DTO types + seed definitions (data). Zero runtime dependencies, no I/O, no clock.
backend/  usecases/ (shared + ports only)   adapters/ (dynamodb, openai, s3, sqs, azureAd, secrets, log)
          functions/<area>/<action>.ts        → exports `route` (pure: zod envelope, auth gate, use-case call)
          functions/<area>/<action>.lambda.ts → `export const handler = toHandler(route, cloudDeps)`
          runtime/cloud/ (cloud wiring)       local/ (server, mock sign-in, disk blob store, seed scenarios, docker helpers)
          test/fakes/ (in-memory ItemTable, LLM, queue: automated tests only)
frontend/ React app; platform/azure (MSAL, Graph directory) | platform/mock (persona picker, mock directory),
          selected by a Vite alias per mode
infra/    CDK; imports shared (domain/type lists) and two backend data files only:
          backend/src/http/routes.manifest.ts and backend/src/adapters/table/schema.ts
```

**Dependency rules.** ESLint enforces these (`import/no-restricted-paths`, `no-restricted-imports`), with seeded fixtures that must fail (T00):
- `shared` imports nothing.
- `backend` and `frontend` import `shared` and never each other.
- `usecases/` may not import `adapters/`, `runtime/`, `local/` or `@aws-sdk/*`.
- `*.lambda.ts` and `runtime/cloud/**` may not import `local/**` or `test/**`.
- Production source never imports `test/**`.
- Frontend code outside `platform/mock` may not import it.

The same DynamoDB driver and OpenAI adapter serve both run modes.

```mermaid
flowchart LR
  subgraph LOCAL["npm run local"]
    V[Vite dev server, mode=local<br/>@platform → platform/mock] -->|/api proxy| LS[local/server.ts<br/>manifest → toHandler(route, localDeps)]
    LS --> DL[(DynamoDB Local container<br/>amazon/dynamodb-local, 127.0.0.1:8000)]
    LS --> DB[(disk blob store .local/blobs)]
    LS --> IQ[InlineJobQueue → worker] --> OA1[OpenAiHipaaClient<br/>https://us.api.openai.com/v1]
  end
  subgraph CLOUD["deployed stage"]
    CF[CloudFront + S3 site<br/>@platform → platform/azure] --> AG[API Gateway REST]
    AG --> L[Lambda *.lambda.ts<br/>toHandler(route, cloudDeps)]
    L --> DDB[(DynamoDB single table)]
    L --> Q[[SQS ai-jobs + DLQ]] --> W[ai-worker] --> OA2[OpenAiHipaaClient]
    CF -. presigned POST/GET .-> S3A[(S3 attachments bucket)] --> GD[GuardDuty malware scan] --> EB[EventBridge] --> SR[scanResult Lambda]
    CF -. browser-delegated .-> G[Microsoft Graph /users]
  end
```

`toHandler(route, deps)` in `backend/src/http/compose.ts` is the only request pipeline. Lambda and the local server differ only in the `deps` they pass in.

### One definition, many consumers

Definitions are stored per request type, as **drafts and immutable published versions** (ADR-1). Each submission pins `{typeId, definitionVersion}`.

| Consumer | Uses | Where |
|---|---|---|
| Frontend renderer | Sections, questions, views and layout, visibility, carry-forward markers, `evaluateTransition` explanations | `frontend/src/components/renderer` |
| Backend validator | Shape validation, effective answers, `viewComplete`, workflow requirements | `shared/src/engine/{answers,workflow}` |
| Routing engine | Computed and manual rules, derived facts, routing examples | `shared/src/engine/routing` |
| LLM prompt and output schema | Question labels, help text and options placed directly in the prompt; `toJsonSchema(targets)` with option ids as enums | `backend/src/ai/context.ts`, `shared/src/engine/jsonSchema` |
| Definition editor | Same types; the linter (client preview, server authority); `diffDefinitions` | `frontend/src/pages/Admin`, `backend/src/usecases/admin` |
| Export | The same projected answers and labels the screen shows | `frontend/src/components/export` |

### Definition type model (`shared/src/definitions/types.ts`)

```ts
type QuestionId = string; type OptionId = string; type SectionId = string; type ViewId = string;
type StageId = string; type TransitionId = string; type DomainId = string; type TypeId = string;
type FactId = string;                       // derived facts only, e.g. 'routing.otherDomainsRouted'

interface RequestType {                     // catalog entry, stored separately from definitions
  id: TypeId; label: string; description: string; referencePrefix: string;   // 2–4 letters, fixed after the first request (D-50)
  order: number; publishedVersion: number | null;                             // null ⇒ listed, cannot start
}

interface Definition {                      // one per request type per version
  typeId: TypeId; version: number;          // assigned at publish; drafts carry basedOnVersion
  sections: Section[]; questions: Question[]; views: View[];
  domains: Domain[]; routing: RoutingDefinition; workflow: WorkflowDefinition;
  rubrics: Rubric[]; aiTasks: AiTaskConfig[];
}

// Registries (closed sets; extending one needs code, see "What an Admin cannot change")
type FieldType = 'shortText' | 'longText' | 'number' | 'money' | 'date' | 'singleChoice'
               | 'multiChoice' | 'yesNo' | 'yesNoDescribe' | 'person';

interface Section { id: SectionId; title: string; intro?: string; order: number }
interface Option  { id: OptionId; label: string; allowsOtherText?: boolean }
interface Question {
  id: QuestionId; sectionId: SectionId; label: string; help?: string;   // help = "why we ask" + example
  type: FieldType; options?: Option[];                                   // iff singleChoice | multiChoice
  groups: number[];                                                      // source groups (traceability)
  required?: boolean | Condition; visibleWhen?: Condition;               // may reference earlier questions only
  constraints?: { min?: number; max?: number; maxLength?: number; unit?: string };
  pageGroup?: string;                                                    // 'paged' views: questions sharing a page
  carryForward?: CarryForward;                                           // D-13, D-32
  source?: string;
}
// Free-text answers (shortText, longText, yesNoDescribe.describe) always show the PHI warning (O-5).
interface CarryForward {                    // pre-fill from an earlier question; a person must confirm
  from: QuestionId;
  map: 'identity' | 'toYesNoDescribe' | { when: Literal; value: AnswerValue }[];   // unmapped values do not carry
}

type AnswerValue =
  | string | number | boolean                                   // text, singleChoice(optionId), date(ISO) | number | yesNo
  | { amount: number; currency: 'USD' }                         // money
  | { selected: OptionId[]; other?: string }                    // multiChoice
  | { value: boolean; describe?: string }                       // yesNoDescribe
  | { oid?: string; displayName: string; mail?: string; manual?: true };   // person; manual = "not checked against the directory" (D-33)

interface View {
  id: ViewId; title: string;
  questionIds: QuestionId[];                // ordered
  contextViewIds?: ViewId[];                // earlier answers shown read-only (Memory and load)
  layout: LayoutSpec;                       // frontend only; backend and data model ignore it (ADR-12)
}
type LayoutSpec =
  | { kind: 'paged'; chunkBy: 'question' | 'pageGroup'; outline: 'stepLabel'; aiEntry: 'none' | 'freeText' }
  | { kind: 'sectioned'; chunkSize: number; outline: 'side'; context: ('earlierAnswers' | 'routing')[];
      density: 'comfortable' | 'compact'; aiEntry: 'none' | 'inline' };

// ── condition language: visibility, required, computed routing, workflow requirements ──
type Ref = { answer: QuestionId } | { fact: FactId };
type Literal = string | number | boolean;
type Condition = { label?: string } & (
  | { all: Condition[] } | { any: Condition[] } | { not: Condition }
  | { eq: [Ref, Literal] } | { in: [Ref, Literal[]] } | { includes: [Ref, OptionId] }
  | { gt: [Ref, number] } | { gte: [Ref, number] } | { lt: [Ref, number] } | { lte: [Ref, number] }
  | { answered: Ref } | { isTrue: Ref } | { const: boolean });

// ── domains and routing ──
interface Domain { id: DomainId; label: string }               // reviewer role = `domain:${id}`
type DomainRouting =
  | { domain: DomainId; mode: 'computed'; pass: 1 | 2; when: Condition;
      reason: string; reasonNotRouted: string; source: string }
  | { domain: DomainId; mode: 'manual'; pass: 1; factIds: QuestionId[];
      notice: string; source: string };                         // BA records route / don't route + reason
interface RoutingDefinition {
  rules: DomainRouting[];                                       // exactly one per domain
  derivedFacts: { id: FactId; kind: 'countRoutedDomains'; pass: 1 }[];
  examples: RoutingExample[];                                   // executed by the linter at publish
}
interface RoutingExample {
  id: string; label: string;
  answers: Record<QuestionId, AnswerValue>;
  manualDecisions?: Record<DomainId, boolean>; overrides?: Record<DomainId, boolean>;
  expectRouted: DomainId[]; expectUndetermined?: DomainId[];
}

// ── workflow ──
type Role = 'submitter' | 'ba' | 'admin' | `domain:${DomainId}`;  // 'submitter' = owner of the record
interface Stage {
  id: StageId; label: string; kind: 'draft' | 'active' | 'terminal';
  owner: Role | 'routedDomains'; whatHappensNext: string;
  editable: { viewId: ViewId; roles: Role[] }[];
  signOffOpen?: boolean; queue: boolean;
}
type Requirement =                                              // registry
  | { viewComplete: ViewId } | { routingDetermined: true } | { minRoutedDomains: number }
  | { allRoutedSignedOff: true } | { noOpenMisrouteFlags: true } | { followUpsAnswered: true } | { condition: Condition };
interface Transition {
  id: TransitionId; label: string;
  from: StageId[]; to: StageId | { previous: true };
  roles: Role[]; requires: Requirement[];
  reason: 'none' | 'optional' | 'required';
  reasonVisibleToSubmitter: boolean;                            // projection is data, not code
  undoable: boolean;                                            // D-26: same actor, with a reason, until the next event
  confirm?: string;                                             // slip guard; names the submission
  effects?: ('computeRouting' | 'openDomainReviews' | 'closeDomainReviews' | 'assignReference')[];
}
interface WorkflowDefinition { initial: StageId; stages: Stage[]; transitions: Transition[] }

interface Rubric {
  id: string; domain: DomainId | 'overall';
  status: 'sample' | 'approved';            // D-5: 'sample' is labelled and never runs in deployed stages
  scale: { min: number; max: number; anchors: Record<number, string> };
  criteria: { id: string; label: string; guidance: string; weight: number; evidenceQuestionIds: QuestionId[] }[];
}
interface AiTaskConfig {                    // configures an existing task kind; kinds and prompts are code
  kind: 'prefill' | 'routingFacts' | 'domainScore' | 'committeeSummary' | 'followUps';
  roles: Role[]; stages: StageId[];
  targetViewId?: ViewId; sourceViewIds: ViewId[]; rubricId?: string; maxItems?: number;
}
```

### Condition semantics

- **Three-valued and total.** `evaluate(cond, ctx)` returns `true | false | unknown`.
  - A comparison on an unanswered or hidden question gives `unknown`.
  - `answered` is never `unknown`.
  - `all` is false if any part is false, otherwise unknown if any part is unknown, otherwise true. `any` is the mirror image.
  - `not unknown = unknown`.
- **Not Turing-complete.** There are no variables, loops, functions or recursion through references. Cost is O(nodes).
- **Visibility.**
  - A question is shown only when its condition is `true`.
  - A condition may reference only questions earlier in the global order. This keeps conditions acyclic, so a single pass computes the **effective answers**.
  - Hidden answers stay stored and come back if the trigger flips back (**Dyn-2**).
  - Hidden answers are excluded from validation, routing, AI source text, export and the check-answers page.
- **Static type checks (linter).**
  - `gt/gte/lt/lte` only on `number|money`.
  - `includes` only on `multiChoice`, with a real option id.
  - `eq` on a choice must use a real option id.
  - `isTrue` only on `yesNo|yesNoDescribe`.
  - Computed routing may reference only closed question types (**Constraints**).
- **`explain(cond, ctx)`** returns the leaves that decided the result. Every computed routing result carries it (**Dyn-5**).

### Routing (Innovation seed)

**Routing facts (D-2).** Fifteen closed questions in a "Routing facts" section of **round 2**. Fourteen are `yesNo`:
- `fact.existingServiceScope`
- `fact.selfHosted`
- `fact.hasAgreement`
- `fact.existingSolution`
- `fact.requiresDesign`
- `fact.newNonPublicDataAccess`
- `fact.isApplication`
- `fact.hasIntegration`
- `fact.featureWorkOnUniversityApps`
- `fact.newProductInvention`
- `fact.healthSystemValue`
- `fact.externalAndInternal`
- `fact.marketPotential`
- `fact.usesAI`

The fifteenth is `fact.estimatedHours` (`number`, in hours).

| Domain (D-3) | mode | pass | rule |
|---|---|---|---|
| security | computed | 1 | `not isTrue existingServiceScope` |
| compliance | computed | 1 | `all[not isTrue existingServiceScope, isTrue selfHosted]` |
| legal | computed | 1 | `all[not isTrue existingServiceScope, isTrue hasAgreement]` |
| architecture | computed | 1 | `all[not isTrue existingSolution, isTrue requiresDesign]` |
| data | computed | 1 | `isTrue newNonPublicDataAccess` |
| applications | computed | 1 | `any[isTrue isApplication, isTrue hasIntegration, isTrue featureWorkOnUniversityApps]` |
| innovation | **manual** (D-14) | 1 | `factIds: [newProductInvention, healthSystemValue, externalAndInternal, marketPotential]`; `notice: "The Innovation routing rule is not yet confirmed. Decide whether to route to Innovation and give a reason."` |
| ai | computed | 1 | `isTrue usesAI` |
| projectManagement | computed | 2 | `any[gt(estimatedHours, 80), gte(fact routing.otherDomainsRouted, 2)]` (D-11) |

**Evaluation** (`shared/src/engine/routing/route.ts`):
1. **Pass-1 computed rules.** Each is evaluated over the effective answers and gives `routed`, `notRouted`, or `undetermined` with the missing facts.
2. **Pass-1 manual domains** stay `awaitingDecision` until the BA records `manualDecisions[domain] = {routed, reason, by, at}`.
3. **Overrides.** BA `overrides[domain] = {routed, reason, by, at}` apply to computed domains. The computed result and its reason are kept beside the override.
4. **Derived fact.** `routing.otherDomainsRouted` counts pass-1 domains whose **final** result (after overrides and manual decisions) is routed. All eight other domains count (D-11); Project Management never counts itself. The value is known when routed ≥ 2, or when routed plus undetermined/awaiting < 2. Otherwise it is `unknown`.
5. **Pass 2.** Pass-2 rules are evaluated with the derived fact, then any Project Management override is applied.
6. **Output.** One result per domain: `{domain, mode, computed, reason, trace, missingFacts, manualDecision?, override?, final: boolean | null}`.

`routingDetermined` needs `final !== null` for **every** domain. For Innovation, that means an explicit BA decision. When the rule author answers O-1, an Admin switches Innovation to `mode: 'computed'` in the editor, adds examples and publishes. No code change is needed.

**Routing examples are part of the definition.** The seed has at least one routed and one not-routed example per computed domain. It also covers the Project Management edge cases: 81 h alone; 80 h with two other domains; 80 h with one other domain; an Innovation decision that tips the count; and an override that removes a domain. Every example runs at publish.

### Carry-forward (D-13, D-31, D-32)

`Question.carryForward` is data. `carriedValues(def, answers)` computes carried values **when read**; nothing is stored until a person confirms.

- **Before confirming.** A target with no confirmed answer shows "From round 1: Yes — confirm or change". It does not count as answered for `viewComplete`, and routing ignores it.
- **Confirming** saves the answer with `answerMeta.source = 'carriedConfirmed'`.
- **Later changes.** If the round 1 answer changes after confirmation, the target is flagged "Round 1 answer changed since you confirmed".

| Round 1 question | Carries to | Map |
|---|---|---|
| `basics.usesAI` | `fact.usesAI` | identity |
| `basics.usesAI` | `risk.aiReliance` | `toYesNoDescribe` |
| `basics.involvesPHI` | `sec.phi` | `toYesNoDescribe` |
| `basics.involvesPHI` | `fact.newNonPublicDataAccess` | `[{ when: true, value: true }]` (D-32) |

"Problem or unmet need" is the source question `strat.problem` itself (D-31). It is answered in round 1 and refined by the BA in round 2, as one answer, never asked twice. Questions tagged for both rounds 2 and 3 work the same way. Round 3 shows "From round 2" provenance taken from `answerMeta.viewId`.

### Workflow (Innovation seed)

**Round 1 (D-1):**
- `basics.title` (shortText)
- `strat.problem` (longText)
- `basics.description` (longText)
- `basics.beneficiaries` (longText)
- `strat.sponsor` (person)
- `basics.usesAI` and `basics.involvesPHI` (yesNo; they share a page)
- `basics.ideaNarrative` (longText, optional): the "describe your idea" text that prefill reads and quotes

**Other views:**
- Round 2: group-2 questions plus the 15 facts.
- Round 3: group-3 questions.
- `infoResponse`: `info.response`, round 1, and any approved follow-up questions sent with the request.
- `governanceDecision`:
  - `gov.body`: singleChoice DEC/EAC/TISG/AAC/DG (D-4);
  - `gov.decision`: singleChoice Approved / Approved with conditions / Deferred / Declined. These options are Admin-editable (D-34);
  - `gov.conditions`: longText, visible and **required** when "Approved with conditions" (D-49);
  - `gov.date`: date.
  - **Note, 2026-12-22 (D-90):** the two lines above no longer hold. `gov.decision` now has four outcomes in this order: Approved (`approved`), Declined (`declined`), Deferred (`deferred`), Needs further investigation (`furtherInvestigation`), with a help line under the choices saying what the last two mean. "Approved with conditions" and `gov.conditions` are removed, so the decision form is `gov.body`, `gov.decision`, `gov.date`. All four outcomes end at Decided; nothing else about the workflow changed. This applies to every request type.

| Stage | kind | owner | editable (view → roles) |
|---|---|---|---|
| `draft` | draft | submitter | round1 → submitter |
| `triage` | active | ba | round2 → ba, admin |
| `moreInfo` | active | submitter | round1, infoResponse → submitter |
| `assessment` | active | ba | round2, round3 → ba, admin |
| `domainReview` | active (`signOffOpen`) | routedDomains | — |
| `governance` | active (`signOffOpen`) | ba | governanceDecision → ba, admin |
| `decided`, `disqualified`, `withdrawn` | terminal | — | — |

| Transition | from → to | roles | requires | reason | undoable (D-26) | effects |
|---|---|---|---|---|---|---|
| submit | draft → triage | submitter | viewComplete round1 | none | no | assignReference |
| withdraw | draft → withdrawn | submitter | — | optional | no | — |
| requestInfo | triage, assessment → moreInfo | ba, admin | — | required | yes | — |
| respondInfo | moreInfo → {previous} | submitter | viewComplete infoResponse, followUpsAnswered | none | no | — |
| startAssessment | triage → assessment | ba, admin | viewComplete round2 | none | yes | computeRouting |
| backToTriage | assessment → triage | ba, admin | — | required | no | — |
| disqualify | triage, assessment → disqualified | ba, admin | — | required | yes | — |
| sendToDomains | assessment → domainReview | ba, admin | viewComplete round3, routingDetermined, minRoutedDomains 1 | none | no | computeRouting, openDomainReviews |
| backToAssessment | domainReview → assessment | ba, admin | — | required | no | — |
| toGovernance | domainReview → governance | ba, admin | allRoutedSignedOff, noOpenMisrouteFlags | none | no | — |
| recordDecision | governance → decided | ba, admin | viewComplete governanceDecision, allRoutedSignedOff, noOpenMisrouteFlags | none | no | closeDomainReviews |
| reopen | decided, disqualified → assessment | admin | — | required | no | — |

- **Reason visibility (D-48).** Every seed transition has `reasonVisibleToSubmitter: true`. An Admin can change this per transition.
- **Undo (D-26).** Undo is offered to the same actor, needs a reason, and is available only until any later event.
- **Sign-offs.**
  - Each sign-off stores `answersHash`. `allRoutedSignedOff` counts a sign-off only when its hash matches the current answers, so a stale one shows as needing re-review.
  - A reviewer may withdraw their own sign-off, with a reason, while `signOffOpen` (D-27).
- **One authority for transitions.** `evaluateTransition(def, submission, actor, transitionId, input)` returns `{allowed:true}`, or `{allowed:false, code:'WRONG_ROLE'|'WRONG_STAGE'|'REQUIREMENT_UNMET'|'REASON_REQUIRED', reasons:string[]}`. The server uses it as the authority; the UI and the command palette use it to explain (**Constraints**, **Learned helplessness**).

### Request-scoped follow-up questions (D-40)

- **Proposal.** The AI task `followUps` (BA, in triage or assessment) proposes up to `maxItems` (seed 5) questions for one request. Each proposal has:
  - a label and help text;
  - a type limited to `longText | yesNo | singleChoice`, with options;
  - a rationale;
  - evidence quotes from the request.
- **Review (D-44).** The BA approves, edits or rejects each one as a normal suggestion. Follow-ups are AI-proposed only: there is no way to write one from scratch. When AI is unavailable, the manual path is the request-for-information message itself (DoD 8).
- **Storage.** An approved follow-up is stored **on the submission**, not in the definition, as `followUps[] = {id: 'fu.<ulid>', label, help?, type, options?, origin: {suggestionId, model, promptVersion, editedByBa: boolean}, approvedBy, approvedAt, status: 'approved'|'sent'|'answered'|'withdrawn'}`.
  - The `fu.` id namespace can never collide with definition question ids. The linter reserves the prefix for definitions.
  - The pinned `definitionVersion` is unchanged.
  - Follow-ups use the same field registry and validators, so they need no new field types.
  - They are never routing inputs, because routing references definition questions only.
- **Delivery.** The BA sends approved follow-ups with `requestInfo` (`followUpIds`). The submitter answers them in the `infoResponse` view, and `respondInfo` requires them answered.
- **Submitter view (D-44).** Each follow-up is labelled "Drafted with AI and checked by the analyst". Every follow-up offers "I can't answer this", stored as `{cannotAnswer: true}` (this satisfies `followUpsAnswered`).
- **Answers** are stored in `answers['fu.<id>']` with `answerMeta`, kept in history, and exported.
- **Visibility.** Only `sent` and `answered` follow-ups are visible to the submitter. Proposals that are pending, rejected or not yet sent are staff-only (D-40).

### Attachments (D-40)

- **Who may attach.**
  - The owner, in `draft` and `moreInfo`.
  - The BA or Admin, in any non-terminal stage.
  - Reviewers of a routed domain, in `domainReview` and `governance` (D-42).
  - Files attach to the request, not to a question, and are never required. Staff files are visible to the submitter.
  - **Removal (D-42).** A BA or Admin can remove any file, with a reason. Anyone else can remove only their own upload, before the next stage change.
- **Limits (D-42).** These are configuration, with defaults:
  - 25 MB per file, 20 files and 100 MB per request.
  - Allowed types: PDF, DOCX, XLSX, PPTX, PNG, JPEG, TXT, CSV. The server checks both MIME type and extension.
  - The original filename is kept only as display metadata, never in the storage key.
- **Flow.**
  1. `POST …/attachments {filename, contentType, size}`. Policy and limits are checked, and an attachment item is created as `uploading`. The response is a presigned upload: an S3 presigned POST with `content-length-range`, or a local signed URL. Upload goes straight from the browser to storage.
  2. `POST …/attachments/{aid}/complete`. The server checks that the object exists and its size matches, then sets the status to `scanning`. In a stage where scanning is off, which is local only, it sets `notScanned`.
  3. **Scanning (cloud).** Amazon GuardDuty Malware Protection for S3 scans each new object. Its result arrives via EventBridge, and the `scanResult` Lambda sets `clean` or `infected`. Infected objects are deleted and the uploader sees "This file was blocked by the virus scan".
  4. **Download.** `GET …/attachments/{aid}/download` re-checks read policy, requires `clean` (or `notScanned` locally), and returns a 5-minute presigned GET with `Content-Disposition: attachment` and a sanitised filename.
- **Scanning stance (D-43).** A deployed stage without malware scanning configured has attachments **disabled**: `/api/me` reports `attachmentsAvailable:false`, and the UI says why. Locally there is no scanner, and files are labelled "Not virus-scanned (local development)".
- **PHI (O-5).** The upload control shows the same "Do not upload patient information" warning as free text.
- **AI.** Attachments are never sent to the AI. Prefill reads pasted text only.
- **Storage.**
  - Cloud: a private S3 bucket with Block Public Access, SSE-S3, TLS-only bucket policy, CORS limited to the app origin, `RETAIN` in prod, and a lifecycle rule that expires objects still tagged `state=uploading` after 1 day.
  - Local: `DiskBlobStore` writes to `.local/blobs/` (gitignored). It is served by the local server through HMAC-signed, 5-minute upload and download URLs, and needs only disk.

### Export (D-40)

- **Scope.**
  - A request, exported by anyone who can read it, contains exactly that person's projection (see Submitter projection).
  - A queue (stage queue, domain queue, dashboard drill-down, My submissions) contains the list columns only, never answers (D-47).
- **Formats.** PDF (`pdfmake`) or Excel (`exceljs`).
- **Rendering happens in the browser** (ADR-14), from the same API responses the screen uses, so an export can never contain more than the person may see. Both libraries are lazy-loaded chunks.
- **Content details.**
  - Headings use question labels, not ids.
  - Hidden answers are excluded.
  - The footer reads "Exported by <name> on <date>; handle according to University policy".
  - Attachments are listed by name but not embedded.
- **Audit.** Every export calls `POST /api/audit/exports {scope, format, submissionId? | queue}` first, which records a staff-visible history or audit event.
- **Submitter exports** (D-47): their own request, and their own My-submissions list.

### Attention list (D-39)

The home page and header show what is waiting for the signed-in person. This is in-app only.

Each item that needs someone writes the sparse index **GSI5 `attention`**: `gsi5pk = ATTN#<target>`, `gsi5sk = <since>#<id>`. The target is computed by `shared/src/engine/attention.ts` from the domain fields, inside the item mapper. So, like every other key, it cannot be forgotten.

| Item | Target while it needs someone | Shown as |
|---|---|---|
| Submission root, stage owned by the submitter (`draft`, `moreInfo`) | `USER#<ownerOid>` | "Finish your draft" / "You've been asked a question" |
| Submission root, stage owned by the BA (`triage`, `assessment`, `governance`) | `USER#<assigneeOid>` if assigned, else `ROLE#ba` | "Waiting for you" / "Unassigned" |
| Submission root, terminal and not yet seen by the owner | `USER#<ownerOid>` until `POST …/seen` | "Decision recorded" |
| Domain review, `awaiting` or `needsReReview` | `USER#<assigneeOid>` if a reviewer assigned it (D-45), else `ROLE#domain:<d>` | "Sign-off needed for Security" |
| Misroute flag, `open` | `USER#<assigneeOid>` or `ROLE#ba` | "Flagged as misrouted by Legal" |
| AI follow-up proposals pending a BA decision | the submission root already targets the BA; the item shows a sub-count | "3 follow-up questions to review" |
| Definition draft with unpublished changes | `ROLE#admin` | "Unpublished changes to Innovation" |

`GET /api/attention` runs one `Query GSI5` per target the caller has: their `USER#oid`, `ROLE#ba` if BA, `ROLE#admin` if Admin, and `ROLE#domain:<d>` per domain. That is at most about 12 small queries in parallel. Header counts use `Select: COUNT`. The browser refreshes every 60 s and on window focus. There is no Scan and nothing outside the app.

### Assign to me, flag as misrouted, command palette (D-37, D-45, D-46)

- **Assign.**
  - `PUT /api/submissions/{id}/assignee {oid | null, expectedVersion}` (BA or Admin) sets `assignee{oid,name,at}` and writes a history event. The command is `retryOnConflict` because it commutes.
  - A reviewer of domain `d` can assign a routed review to themselves with `PUT …/domains/{d}/assignee {oid | null}`, which sets `assignee` on the domain-review item (D-45).
  - Assignment does not lock (D-45). It changes the queue column and the attention target only; any BA, or any reviewer of the domain, can still act.
  - Bulk assign is the client looping over single commands.
- **Flag as misrouted.**
  - A reviewer of a routed domain `d` sends `POST …/domains/{d}/misroute-flags {reason}`. This creates a flag item `{domain, reason, by, at, status:'open'}` and a staff-only history event. Signing off stays possible, but an open flag blocks `toGovernance` and `recordDecision` (`noOpenMisrouteFlags`, D-46).
  - The BA resolves the flag by removing or keeping the domain: `PUT …/misroute-flags/{fid} {resolution: 'remove' | 'keep', reason}`. `remove` applies the routing override in the same transaction.
  - The flag stays hidden from the submitter until resolved, then shows in the routing reasons (D-46).
- **Command palette.** Opened with Ctrl/Cmd+K. It is a frontend registry (`frontend/src/components/palette/commands.ts`) holding:
  - navigation allowed by `/api/me`;
  - transitions for the current request from `evaluateTransition`, with disabled ones shown with their reason;
  - "Go to reference", via `GET /api/submissions/by-reference/{ref}`, backed by a pointer item (no Scan);
  - export, assign, and shortcuts help.

  It follows the WAI-ARIA combobox/listbox pattern. Every palette command is also reachable from a visible menu that shows its shortcut (**Flexibility**).

### Definition lifecycle: draft, lint, publish, versions (D-8, D-28, D-29, D-30)

| Step | Behaviour |
|---|---|
| Bootstrap | `bootstrapDefinitions` is idempotent and runs as actor `system:seed`. For each catalog entry in `shared/src/definitions/seed/catalog.ts` (Innovation, NPP, AI, EDW), it creates the catalog item if it is missing. If a type has seed content and no published version (Innovation only), it lints and publishes version 1. It never overwrites an existing version. It runs on `npm run local` and on reset, and after deploy via a CDK `Trigger` function |
| Open draft | The first edit creates `DRAFT` from the latest published version (`basedOnVersion`). There is one shared draft per type |
| Edit | Each edit is a typed command: upsert or remove section, question, view, domain, routing rule, routing example, stage, transition, rubric or AI task config; move question or section; `setTypeMeta`. Each command carries `baseRevision`. The server applies it unless `entityRevs[target] > baseRevision`, in which case it returns 409 `ENTITY_CHANGED {entity, by, at}`. A draft may be invalid while it is being edited |
| Lint | `POST …/draft/lint` runs on the server. The editor also runs the shared linter in the browser for instant feedback |
| Publish (D-29) | One Admin publishes when the automatic checks pass. There is no second approver. `publish {baseRevision, notes, acknowledgeWarnings}` requires `baseRevision == revision`, zero lint errors, and acknowledged warnings. It is one transaction: put `V#<n+1>` (must not exist); update the catalog `publishedVersion` on condition `= n`; bump the draft; write a definition event |
| Diff | `diffDefinitions(prev, next)` is shown before publish and in version history |
| Discard | Resets the draft to the latest published version |
| History | Versions are listed newest first with publisher, date, notes and diff. They are immutable |
| In-flight requests (D-28) | Every request, including drafts, keeps its version. New drafts take the latest. An Admin can move one request with a reason (`definition-upgrade`): answers are matched by question id; unmatched answers move to `retiredAnswers`; follow-ups are untouched. The current stage must exist in the target version, otherwise 409 |
| New request types (D-30, D-50) | An Admin creates the catalog entry (id, label, reference prefix of 2–4 letters, fixed once the first request of the type exists). It is listed but cannot be started until a version is published |

**Linter** (`shared/src/lint`). Errors block publishing; warnings need acknowledgement.

- **Structure.** Unique ids per kind. Field types and operators come from the registries. Options are present if and only if the type is a choice. The `fu.` prefix is reserved.
- **References.**
  - Every question, option, view, stage, domain, fact and rubric reference resolves.
  - `visibleWhen` refers only to earlier questions.
  - Carry-forward types are compatible.
- **Operator/type compatibility.** As listed under Condition semantics. Computed routing uses closed types only.
- **Routing.** Exactly one rule per domain. Pass-1 rules may not read derived facts. Manual domains list existing facts. Every example passes.
- **Workflow.**
  - Exactly one `draft` stage, and it is the initial stage.
  - Every stage is reachable, and every non-terminal stage can reach a terminal.
  - `openDomainReviews` leads to a stage with `signOffOpen`.
  - Requirement and effect kinds come from the registries; roles are valid.
- **Rubric.** Weights sum to 1.
- **Version compatibility** against every earlier version of the type:
  - a question id reused with a different type is an error;
  - an option id reused with a different meaning is a warning.
- **Environment (server only).**
  - Every domain has a reviewer role binding in this stage's configuration.
  - Every `aiTasks.kind` is implemented.
  - A `sample` rubric is a warning; it is disabled in deployed stages.
- **Wording (warnings).** Labels that look like schema ids, and questions that appear in no view.

**What an Admin cannot change without code.** These are registries in `shared/src/definitions/registries.ts`, and frontend tests check that its registries cover them.
- Field types.
- Condition operators.
- Requirement, effect and derived-fact kinds.
- Layout kinds and layout property values.
- AI task kinds and their prompts (prompt text is versioned code).
- The role model.
- Azure AD group bindings and environment switches, which are per-stage configuration.
- Attachment limits, which are configuration.
- Ports and adapters.

**What an Admin can change:** everything in `Definition`, including the governance decision options (D-34), plus catalog entries.

### Ports and adapters

Ports live in `shared/src/ports`. Use-cases are `(deps, ctx: AuthContext, input) → Result` functions in `backend/src/usecases/<area>/`.

| Port | Responsibility | Cloud | Local run | Automated tests |
|---|---|---|---|---|
| `SubmissionReader` / `SubmissionWriter` | Load an aggregate; list summaries (by submitter, type+stage, type+domain+status); history. `create` and `commit(agg, expectedVersion, events)` atomically; `ConflictError` on mismatch | `TableSubmissionRepository` over the DynamoDB driver | same, against the DynamoDB Local container | same over `MemoryItemTable` (unit), and over DynamoDB Local (contract) |
| `DefinitionStore` / `DefinitionProvider` | Catalog, drafts with entity revisions, publish transaction, versions; read-only cached published versions | `TableDefinitionRepository` | same | same |
| `AttentionReader` | Attention items and counts for a principal | GSI5 queries | same | same |
| `DashboardReader` | Exact counts, ageing, recent activity | `COUNT` queries | same | same |
| `AttachmentStore` (metadata) / `BlobStore` (bytes) | Attachment items. Presigned upload and download, `head`, `delete`, tagging | table repository / `S3BlobStore` | table repository / `DiskBlobStore` | `MemoryBlobStore` |
| `AiJobStore` / `SuggestionStore` | Jobs, per-(submission, task) lock with expiry, suggestions, decisions | table repositories | same | same |
| `JobQueue` | Enqueue `{submissionId, jobId}` | `SqsJobQueue` | `InlineJobQueue` (runs the worker in-process, asynchronously) | `InlineJobQueue` |
| `LlmClient` | `generate({task, promptVersion, messages, jsonSchema, mode})` → `{json, model, usage, latencyMs}` | `OpenAiHipaaClient` | `OpenAiHipaaClient`. With no key in `.env`, `NotConfiguredLlmClient` makes every job fail with `not_configured` (D-23) | `FakeLlmClient` (deterministic, quotes taken from the input), `FailingLlmClient`. **Tests only** |
| `Authenticator` | Request → `AuthContext {oid, email, name, department?, roles}` or null | `AzureAdAuthenticator` | `MockAuthenticator` (persona header) | both |
| `DirectoryClient` (browser) | `search(text) → Person[]`; `me() → {displayName, mail, department}` | `GraphDirectoryClient` (MSAL, delegated) | `MockDirectoryClient` (synthetic people) | both, via a contract suite |
| `SecretProvider` | Resolve a named secret, cached per container | `SecretsManagerProvider` | `EnvFileProvider` (gitignored `.env`) | in-memory stub |
| `MetadataLogger` | Typed metadata events; the type has no free-text payload field | `ConsoleJsonLogger` | same | `SpyLogger` |
| `Clock`, `IdGenerator` | ISO now; ULIDs | system | system (stepped clock while seeding) | fixed and sequenced fakes |

**Table seam.** `backend/src/adapters/table/ItemTable.ts` defines:
- `get`;
- `transact(ops[])`, where each op is `put`, `delete`, `conditionCheck` or `increment`, with conditions `notExists | versionEquals | attrEquals | notExistsOrExpired`;
- `query({index, pk, sk?: beginsWith | between, forward, limit, cursor, consistent})`;
- `count(sameArgs)`.

It has **no scan and no filter**.

- `schema.ts` is pure data: key attributes, the five GSIs and the projected summary attributes. The DynamoDB driver, the local table creation and CDK all read it.
- The only production driver is `DynamoItemTable`. It runs against AWS when deployed and against the DynamoDB Local container on a local run (D-20).
- `MemoryItemTable` lives in `backend/test/fakes/`. It is used **only by automated unit tests**, so they run in seconds without Docker. It is never used by the local run or a deployed stage.
- One contract suite per port (`backend/test/contracts/*`) runs against `MemoryItemTable` **and** against DynamoDB Local, through `npm run test:contracts` locally (Docker) and always in CI. This proves the fake behaves like the engine for every operation we use.

### Handler pipeline (`toHandler(route, deps)`)

1. `deps.authenticator.authenticate(event)` → null ⇒ 401.
2. Route gate from the manifest (`auth: 'any' | Role[]`) ⇒ 403.
3. A Zod envelope check ⇒ 400. Answer values go through the shared validator, which returns `fieldErrors` keyed by question id.
4. One use-case call, which applies:
   - `policy.can(...)` against the loaded aggregate ⇒ 403;
   - `evaluateTransition` ⇒ 409;
   - the version check ⇒ 409.
5. `DomainError` is mapped to the response helpers: `ok, created, accepted, badRequest, unauthorized, forbidden, notFound, conflict, payloadTooLarge, unsupportedMediaType, unprocessable, serviceUnavailable, serverError`. The error body is `{error:{code, message, fieldErrors?, blockedBy?, currentVersion?, entity?}}`.
6. `catch` → `MetadataLogger.error({route, code, errName})` ⇒ 500. No message body or item content is ever logged.

### Local run mode (D-15, D-18, D-20, D-23)

**Prerequisites:**
- Node 26 and Docker Desktop, both installed.
- `npm ci` once, with network; the first run also pulls the DynamoDB Local image.
- For AI, `npm run local:secrets` once. It runs `sops decrypt secrets.enc.env > .env`; on macOS this needs `SOPS_AGE_KEY_FILE=$HOME/.config/sops/age/keys.txt`.

| Command | Does |
|---|---|
| `npm run local` | 1. Checks `docker info`. If Docker is not running, prints "Docker Desktop is not running. Start it, wait until it says it is running, then run `npm run local` again." and exits non-zero. 2. Starts or creates the `dynamodb` service from `docker-compose.local.yml`: a pinned `amazon/dynamodb-local` tag on 127.0.0.1:8000, `-sharedDb -dbPath /home/dynamodblocal/data`, with a volume on `.local/dynamodb`. 3. Waits until `ListTables` answers. 4. Creates the table from `schema.ts` if missing. 5. Bootstraps the definitions and runs the seed scenarios if the table is empty. 6. Starts `backend/src/local/server.ts` (127.0.0.1:3001) and Vite (`--mode local`, 127.0.0.1:5173, proxying `/api`) |
| `npm run local:reset` | Deletes and recreates the table and clears `.local/blobs/`, then bootstraps and seeds |
| `npm run local:down` | Stops the container; data stays in `.local/dynamodb` |
| `npm run local:smoke` | Drives every role's main path over HTTP against the running local server. With no key, it asserts the AI failure-and-manual path |
| `npm run ai:verify` | Sends one synthetic prompt to the real endpoint in `json_schema` and `json_object` modes and prints support, model and token metadata (V0) |
| `npm run test:contracts` | Runs the contract suites against the fakes and against the DynamoDB Local container |

**What runs where:**
- **API server.** It reads `routes.manifest.ts`, turns each request into an API Gateway event, and calls `toHandler(route, localDeps)`, the same route objects Lambda uses. It also serves `GET /api/local/personas` and `/local-blobs/*`. Neither is in the manifest, and neither exists in the cloud.
- **Database (D-20).** DynamoDB Local in Docker, through the production `DynamoItemTable` driver, mapper and repositories. There is no other local store.
- **Sign-in (mock).** `platform/mock` shows a persona picker. Personas include:
  - "Sam Ortiz, Nursing — Submitter";
  - "Bea Lin — BA" and a second BA (to try assignment);
  - "Ada Park — Admin";
  - one reviewer per domain, and one reviewer with two domains.

  The choice is kept in `sessionStorage`. The client sends `X-Local-Persona`, which `MockAuthenticator` maps to a principal. "Switch person" is always in the header.
- **Directory (mock).** `MockDirectoryClient` searches about 40 synthetic people. A "Simulate directory down" toggle in the local header exercises the typed fallback (D-33).
- **AI (real, D-18, D-23).**
  - With a key in `.env`, every task calls `OpenAiHipaaClient`, the same adapter as deployed.
  - With no key, or a failed call, the job fails visibly with a reason and a **Retry** button, and the person continues by hand.
  - There is no mock AI on a local run, and the seed contains no AI suggestions.
- **No patient data during development.**
  - The seed and fixtures are synthetic.
  - The PHI warning is on for text and uploads.
  - `platform/mock` shows a once-per-session acknowledgement before the first AI request: "Development build: use made-up ideas only. Never enter or upload patient information."
  - Logs record metadata only.
- **Seed** (`backend/src/local/seed/scenarios/*.ts`). Scenarios drive the **real use-cases** as personas, with a stepped clock, to produce:
  - two drafts, one half-answered;
  - one request each in triage (one unassigned, one assigned), moreInfo (with a sent follow-up question), assessment (Innovation decision pending), domainReview (two of four signed, one stale, one open misroute flag), governance, decided-with-conditions, disqualified and withdrawn;
  - one rejected NPP start;
  - two small synthetic attachments (PDF and PNG);
  - definition drafts (Innovation unchanged).

  `seed.test.ts` runs the scenarios against `MemoryItemTable` as an end-to-end test.
- **Network boundary.**
  - `local/networkGuard.ts` lets the API server reach only `127.0.0.1:8000` (DynamoDB Local) and `us.api.openai.com:443`.
  - The test allowlist contains only the DynamoDB Local endpoint, and only for contract tests.
  - In local mode, `index.html` sets CSP `connect-src 'self'`.
  - Fonts fall back to the system stack when Sofia Pro is not bundled.

**Mock isolation.** Six layers; any one of them blocks shipping a mock.
1. **Where mocks live.** Mocks and local-only code are confined to `backend/src/local/**` (mock sign-in, disk blob store, seed, docker helpers), `backend/test/**` and `frontend/src/platform/mock/**`.
2. **Lint.** ESLint forbids importing them from `*.lambda.ts`, `runtime/cloud/**` or non-mock frontend code.
3. **Frontend alias.** `@platform` resolves to `platform/azure` in `production` and to `platform/mock` in `local`, so mock files are never in the production module graph. `vite.config.ts` throws if `vite build` runs in any mode except `production`.
4. **Sentinel scan.** Every local-only module exports the sentinel `__LOCAL_ONLY_DO_NOT_DEPLOY__`, which a lint rule requires. CI scans every Lambda bundle and `frontend/dist` and fails if the sentinel is found.
5. **CDK refusal.** CDK synth throws if a manifest entry is not a `*.lambda.ts`, or if `AUTH_MODE`, `LOCAL_*` or `VITE_AUTH_MODE` is set.
6. **No path in.** The cloud `deps` has no code path to any local or test module.

### AI job design

```
POST /api/submissions/{id}/ai-jobs {task, domain?}
  → requestAiTask: policy(aiTasks[kind].roles/stages)
    → scoring with a 'sample' rubric outside local ⇒ 409 RUBRIC_NOT_APPROVED
  → AiJobStore.acquireLock(sub, task[, domain], ttl 10 min) ⇒ 409 JOB_ALREADY_RUNNING
  → job queued ; JobQueue.enqueue ; 202 {jobId}
worker (cloud: SQS visibility 180 s, maxReceiveCount 2 → DLQ, batch 1, event-source maxConcurrency 5, timeout 120 s;
        local: InlineJobQueue)
  → load aggregate + pinned definition; effective answers of sourceViewIds (+ answered follow-ups)
  → buildPromptContext(def, submission, task): target question labels/help/options placed in the prompt directly;
    prompt from backend/src/ai/tasks/<kind>.ts (promptVersion, e.g. 'prefill@1')
  → jsonSchema = toJsonSchema(targets)  (followUps: {label, help, type ∈ registry subset, options?, rationale, evidence[]})
  → LlmClient.generate(mode = OPENAI_RESPONSE_FORMAT 'json_schema' | 'json_object')
  → validate every item with the shared validators / rubric scale; drop invalid ones (count kept)
  → verify each quote is a whitespace-normalised substring of its source answer; otherwise `verified:false`
  → suggestions written; job succeeded {model, promptVersion, tokens, dropped, latencyMs}; lock released
  → history event {action:'ai.generated', task, model, promptVersion, tokens, requestedBy}
  error → job failed {errorCode: not_configured|timeout|rate_limited|unavailable|invalid_output}; lock released
GET …/ai-jobs/{jobId}   UI polls every 2 s, backing off to 5 s, and stops at 90 s
GET …/ai-suggestions
```

**Failure (D-23, DoD 8).** A failed job, a polling timeout, or `not_configured` (no key, locally or in a deployed stage under O-4) shows the reason and a **Retry** button. The manual path stays fully usable:

| AI feature | Manual path |
|---|---|
| Prefill | The form |
| Routing facts | The fact radios |
| Score | The reviewer's own assessment |
| Summary | The summary textarea |
| Follow-ups | The request-for-information message (D-44: no hand-written follow-ups) |

**Suggestion lifecycle.** `pending` → `accepted | edited | rejected`. The system can also set `superseded` (a newer job produced the same target) or `stale` (the target answer changed). `POST …/ai-suggestions/{sid}/decision {decision, editedValue?, replaceExisting?, expectedVersion}` handles each target type as follows:

| Target | Who decides | What acceptance does |
|---|---|---|
| Answers | Per matrix | Goes through `saveAnswers`, recording `answerMeta.source = 'aiAccepted' | 'aiEdited'`. Overwriting typed text needs `replaceExisting`, otherwise 409 `WOULD_OVERWRITE` (**AI-2**) |
| Scores | Only that domain's reviewer (**AI-3**) | Stored in `assessment` |
| Summary | BA or Admin | Stored in `committeeSummary` with `confirmedBy`; only then visible to the submitter (D-49) |
| Follow-ups | BA | Stored in `followUps[]` |

Every decision writes a history event with AI metadata (**AI-4**).

**OpenAI adapter** (`backend/src/adapters/openai/OpenAiHipaaClient.ts`):
- Uses plain `fetch`, not the `openai` SDK, which honours an `OPENAI_BASE_URL` env override.
- The constructor throws `ForbiddenEndpointError` unless the normalised base URL is exactly `https://us.api.openai.com/v1`.
- `redirect: 'error'`.
- The key comes from `SecretProvider('OPEN_AI_API_KEY')`.
- Logs record only `{task, model, promptVersion, promptTokens, completionTokens, latencyMs, status, actorOid}`.
- There is no fallback provider.
- ESLint bans importing `openai` or any other LLM SDK.

### Secrets, environment switches and open questions as configuration

| Item | Local | Deployed | Open question |
|---|---|---|---|
| OpenAI key | `.env` from `npm run local:secrets`. Absent ⇒ AI jobs fail with `not_configured` + Retry | Secrets Manager; CDK passes only `OPENAI_SECRET_ARN`. Absent ⇒ no worker; jobs fail with `not_configured` | O-4 |
| Azure AD tenant, client, access group, BA, admin, per-domain groups | Not used (personas) | `infra/lib/config/environments.ts`; synth throws if any is missing | O-2 |
| PHI warning (text and uploads) | On | `PHI_WARNING=on` by default; `off` only with an explicit `PHI_APPROVED_BY` | O-5 |
| Attachments | Disk store, not scanned, labelled | Enabled only when the malware-protection plan is configured for the bucket | — |
| Sample rubric scoring | Allowed, labelled "SAMPLE RUBRIC — not for decisions" | Forbidden; only an `approved` rubric published by an Admin enables scoring | O-3 |
| Innovation routing | Manual | Manual | O-1 |
| NPP, AI, EDW content | Catalog only | Catalog only | O-6 |

CI checks that `secrets.enc.env` is SOPS-encrypted (`ENC[...]` values and `sops_` metadata) and runs gitleaks.

## Key decisions (ADRs)

### ADR-1: Definitions stored per request type with draft, lint, publish and immutable versions (D-8, D-28, D-29)
- **Options considered:**
  - (A) definitions in the application table, edited in the app, with one shared draft per type and immutable published versions;
  - (B) TypeScript definitions in git;
  - (C) as A, with one draft per Admin and a merge step.
- **Chosen:** A. The seed in `shared/` only bootstraps an empty store; after that, the store is the source of truth.
- **Why:**
  - D-8 requires editing in the app.
  - Immutable versions pinned per request (D-28) keep every past request renderable and auditable exactly as it was answered.
  - A single draft with per-entity revisions suits one to three Admins.
  - Server lint plus executable routing examples is the "automatic checks pass" gate of D-29.
- **Reverse if:** Admins regularly collide on the same entity (move to C), or a version item nears 300 KB (gzip the body, then split it into chunks behind `DefinitionStore`).

### ADR-2: Condition language — own JSON AST, three-valued, total
- **Options considered:** (A) own AST; (B) JSONLogic; (C) expression strings; (D) TypeScript predicates.
- **Chosen:** A.
- **Why:**
  - D cannot be stored or edited in the app.
  - B allows `map`, `reduce` and `var` paths and is two-valued: an unanswered fact becomes falsy and would route Security early. It is also hard to type-check.
  - C needs a parser and gives an Admin poor errors.
  - A maps one-to-one onto the editor's condition builder, can be checked statically, makes "not yet answered" explicit, and gives reasons through `explain()`.
- **Reverse if:** arithmetic across answers is needed more than twice. Then add a registered derived-fact kind.

### ADR-3: One table, whole-aggregate version, one item mapper
- **Options considered:**
  - (A) single table; aggregate root plus child items; one `version` on the root guarding every mutation; every item built by one mapper behind the `ItemTable` interface;
  - (B) one table per entity;
  - (C) field-level `UpdateItem` patches.
- **Chosen:** A.
- **Why:**
  - Every write is one transaction: put the root on `version = :expected`, put changed children, and put an event that must not already exist.
  - Whole-root puts from the mapper recompute every index key (GSI1–GSI5) on every write. Branded item types make a missing key a compile error. C is exactly how the predecessor lost `gsi1pk`.
- **Items kept off the root version.** Attachments, misroute flags, domain-review assignment, AI items and seen-markers do not bump the root version, because they must not conflict with an autosave. Each has its own item version and writes its own history event.
- **Concurrent writes.**
  - Sign-off, assignment and suggestion decisions are `retryOnConflict` (at most 2).
  - Answer saves are not retried; the client shows the per-field conflict dialog.
- **Reverse if:** root conflicts exceed about 1% of commits, or a root item passes 300 KB. Then split the answers per view.

### ADR-4: Local store — DynamoDB Local in Docker; in-memory fake for unit tests only (D-17, D-20)
- **Decision (Director, D-20):** the local run uses DynamoDB Local as a Docker container (official `amazon/dynamodb-local` image, pinned tag) through the **same** `DynamoItemTable` driver as production. There is no other local database and no retrieval layer. Node 26's built-in `node:sqlite` module was checked on 2026-12-10 and works, but it is not used, per D-20.
- **Technical choices within it:**
  - `docker-compose.local.yml` with one service, a data volume on `.local/dynamodb`, and loopback-only port 8000.
  - `npm run local` starts or verifies the container, creates the table from `schema.ts`, seeds, and fails with a plain message if Docker is not running.
  - Because local runs on the production engine and driver, key design, conditions, transactions and GSIs are exercised before deployment.
- **Unit-test speed.**
  - **Options:** (a) every test against the container; (b) an in-memory `MemoryItemTable` for unit tests, held to the same contract suite as DynamoDB Local.
  - **Chosen:** (b), for automated unit tests only. It lives in `backend/test/fakes/` and is never used by the local run or a deployed stage. The contract suite runs against both the fake and the container, so any behaviour gap fails the build.
  - **Reverse if:** a defect is found that the fake hides but the container shows, more than twice. Then run repository unit tests against the container too.

### ADR-5: Local-first run mode and mock isolation (D-15, D-18, D-23)
- **Options considered:**
  - (A) one local Node server that serves the real route manifest through the same `toHandler` pipeline, with local adapters injected as `deps`;
  - (B) SAM or serverless-offline emulation;
  - (C) a frontend-only mock API.
- **Chosen:** A, with the six-layer isolation above.
  - Only sign-in, the directory, blob storage (disk) and the job queue (in-process) differ locally.
  - The database engine, driver and AI adapter are the production ones.
  - There is no mock AI outside automated tests (D-23).
- **Why:**
  - B emulates Lambda, not our code.
  - C skips server workflow, policy and validation.
  - The predecessor's fault was a runtime flag in deployed code. Here there is no flag: the cloud wiring has no import path to local code, and three independent checks catch it if one is added.
- **Reverse if:** IAM, cold-start or API Gateway behaviour causes defects that local runs hide. Then add a deployed dev stage earlier.

### ADR-6: AI job mechanism — SQS + worker + polling (InlineJobQueue locally)
- **Options considered:**
  - (A) SQS + worker Lambda + job item + polling;
  - (B) async `Lambda.invoke`;
  - (C) Step Functions;
  - (D) a Function URL with streaming.
- **Chosen:** A.
- **Why:**
  - A gives a dead-letter queue with redrive, and an event-source `maxConcurrency` cap on OpenAI spend.
  - The API needs only `sqs:SendMessage`.
  - `InlineJobQueue` makes polling, failure and retry behave the same way locally.
  - C is heavy for one step. D bypasses API Gateway and dies when the browser disconnects.
- **Reverse if:** the summary needs streaming (add D for that task only), or jobs become multi-step pipelines (use C).

### ADR-7: Authentication and role mapping
- **Options considered:** (A) Azure AD group object ids, from per-stage config, read from the `groups` claim; (B) app roles.
- **Chosen:** A, with B accepted as an equivalent binding (`RoleBinding = {role, groupId?, appRole?}`).
- **Rules:**
  - `AzureAdAuthenticator` verifies the JWKS signature, `aud`, `iss` (v1 and v2) and `exp`/`nbf`.
  - Membership of the app-access group is **required**.
  - A groups-overage token gets no privileged roles and a `groups_overage` log entry (fail closed).
  - Every member is implicitly `submitter` for their own records (D-9).
  - Admin implies BA.
  - Group ids are O-2.
- **Reverse if:** a real token hits groups overage. Then switch the bindings to app roles.

### ADR-8: Structured output with a validated fallback
- **Options considered:** (A) `response_format: json_schema` strict; (B) `json_object` with the schema in the prompt; (C) tool calling.
- **Chosen:** A if V0 confirms it, otherwise B, chosen by configuration (`OPENAI_RESPONSE_FORMAT`).
  - Server-side validation and quote checks always run.
  - Schemas use only the strict subset.
  - V0 is `npm run ai:verify`, run locally with a synthetic prompt in slice 4.
- **Reverse if:** B's invalid-output rate on the synthetic set exceeds 5%. Then use C for that task.

### ADR-9: Directory search — browser-delegated Microsoft Graph (D-12, D-33)
- **Options considered:**
  - (A) the browser calls Graph with the user's delegated token;
  - (B) the backend calls Graph with application `User.Read.All`;
  - (C) the backend calls Graph on behalf of the user.
- **Chosen:** A. `GraphDirectoryClient` calls:
  - `GET https://graph.microsoft.com/v1.0/users?$search="displayName:<text>" OR "mail:<text>"&$select=id,displayName,mail,userPrincipalName&$top=10`, with `ConsistencyLevel: eventual`;
  - `GET /me?$select=displayName,mail,department`.
- **Permissions an Azure administrator must grant** (tenant-wide admin consent on the SPA registration): Microsoft Graph **delegated `User.ReadBasic.All`** and **delegated `User.Read`**. No application permission is needed.
- **Why:**
  - No secret, no tenant-wide application permission, no backend Graph egress.
  - The sponsor is a display value, not a security principal.
- **Fallback (D-33):** when the person is not found or the directory is down, the user types name and email. This is stored as `manual: true` and displayed as "Not checked against the directory".
- **Reverse if:** policy forbids browser calls to Graph. Then use C with the same `DirectoryClient` contract.

### ADR-10: Node.js 26 locally and on Lambda (D-21)
- **Decision (Director, D-21).**
- **Facts checked 2026-12-10** (nodejs.org; AWS Lambda runtimes page):
  - Node 20 is end-of-life.
  - Lambda supports `nodejs22.x` (deprecated 2027-05-30), `nodejs24.x` (2028-04-30) and `nodejs26.x` (2029-04-30).
- **Target:** `nodejs26.x`, so local, CI and Lambda run the same major version.
- **How the match is kept:**
  - `.nvmrc` = `26`;
  - `engines.node` `>=26 <27`, with `engine-strict=true`;
  - CI `node-version-file: .nvmrc`;
  - TypeScript `target`/`lib` ES2024 and `module: NodeNext`;
  - esbuild `target: node26`;
  - CDK `Runtime.NODEJS_26_X`, or `new Runtime('nodejs26.x', RuntimeFamily.NODEJS)` if the constant is missing;
  - an infra test asserting every function runtime equals `nodejs<.nvmrc major>.x`.
- **AWS SDK bundling (technical choice):** Lambda bundles **include** the `@aws-sdk/*` modules they use, which is AWS's recommendation, instead of the stack convention's `externalModules`. Local and Lambda therefore run the same SDK version.
- **Reverse if:** a required tool or region lacks Node 26. Then move `.nvmrc` and the runtime down together; the infra test enforces this.

### ADR-11: Dashboard counts by `COUNT` queries
- **Options considered:** (A) `Select: COUNT` per partition; (B) counter items.
- **Chosen:** A. About 30 small parallel queries per type, exact by construction.
- **Reverse if:** p95 exceeds 1 s, or any partition exceeds 10 000 items. Then add counter items written by the mapper.

### ADR-12: Presentation layout as a view property; `paged` and `sectioned` (D-22)
- **Decision (Director, D-22):** the hybrid layout. `view.layout.kind ∈ {paged, sectioned}` is rendered by a frontend `layoutRegistry`; the backend never reads it.
- **Seed:**
  - round 1 and `infoResponse` are `paged`: `chunkBy: pageGroup`, and `aiEntry: freeText` on round 1;
  - rounds 2 and 3, domain review, governance and every read-only page are `sectioned`: `chunkSize 5`, side outline, `context: [earlierAnswers, routing]`, `density: compact`.
- **Reverse if:** a submitter round exceeds about 15 questions. Then add a `hub` layout as one registry entry.

### ADR-13: Attachments — S3 presigned transfer, GuardDuty scanning, disk locally (D-40)
- **Options considered:**
  - (A) direct browser upload and download with presigned S3 URLs, a separate metadata item, and GuardDuty Malware Protection for S3 gating downloads;
  - (B) upload through API Gateway and Lambda;
  - (C) a ClamAV Lambda scanner.
- **Chosen:** A.
- **Why:**
  - B hits API Gateway's 10 MB payload limit and the 29 s timeout.
  - C is a scanner we would have to patch and keep signature-fresh ourselves; GuardDuty is managed.
  - Gating downloads on scan status means an unscanned file is never served in a deployed stage.
  - Locally, a disk store behind the same `BlobStore` port needs only the disk. Its files are labelled unscanned.
- **Reverse if:** GuardDuty Malware Protection for S3 is not approved or available in the University account. Then use C behind the same scan-status contract. Until then, attachments stay disabled in that stage.

### ADR-14: Export rendered in the browser from projected data (D-40)
- **Options considered:**
  - (A) the browser renders PDF and XLSX (`pdfmake`, `exceljs`, lazy-loaded) from the same API responses as the screen;
  - (B) a server export Lambda that renders and returns a file;
  - (C) a server job that writes to S3.
- **Chosen:** A, with an audit call before each export.
- **Why:**
  - An export can contain only what the person's projection already contains (D-24). There is no second authorization path to get wrong.
  - There are no Lambda size or time limits, and it behaves the same locally.
  - Queue exports page through the same queue endpoints.
- **Reverse if:** exports must be identical server-signed records, or a queue export exceeds about 2 000 rows in the browser. Then move to C behind the same audit event.

### ADR-15: Attention list as a sparse index computed by the mapper (D-39)
- **Options considered:**
  - (A) a sparse GSI5 `ATTN#<target>` written by the item mapper from domain state;
  - (B) separate inbox items per person, maintained by use-cases;
  - (C) computing the list on read from the stage, domain and user queues.
- **Chosen:** A.
- **Why:**
  - The target is a pure function of state (`shared/src/engine/attention.ts`) and is written by the same mapper as every other key, so it cannot drift or be forgotten.
  - B duplicates state and needs fan-out on every change.
  - C needs many more queries and cannot express "assigned to me" or "decision not yet seen".
- **Reverse if:** a single item must wait on more than one target at once, beyond the item types listed. Then add per-target pointer items (B) for that item type only.

## Data model (DynamoDB)

**Table:** `innovation-intake-<stage>-main`.
- `PAY_PER_REQUEST`, string `pk`/`sk`.
- TTL attribute `ttl`. Correctness never depends on TTL deletion: lock conditions compare `ttl` themselves, and DynamoDB Local may not expire items.
- PITR and `RETAIN` in prod; `DESTROY` in dev.
- GSIs project `SUMMARY_ATTRIBUTES` (`id, typeId, reference, title, stage, submitterName, assigneeName, updatedAt, stageEnteredAt, finalDomains, definitionVersion`) with `INCLUDE`.
- Locally, the table is created from the same `schema.ts` in DynamoDB Local.

| Table | pk / sk | GSIs (index → key, for which access pattern) | Authorization (who reads / writes — role/group) |
|-------|---------|----------------------------------------------|-------------------------------------------------|
| main — **Request type catalog** | `CATALOG` / `RTYPE#<typeId>`. Attrs: `label, description, referencePrefix` (2–4 letters; immutable once `firstRequestAt` is set, D-50), `firstRequestAt?, order, publishedVersion, createdBy, version` | — (base query `begins_with RTYPE#`) | Read: any authenticated user. Write: admin (D-30); publish updates `publishedVersion` |
| main — **Definition draft** | `DEF#<typeId>` / `DRAFT`. Attrs: `body` (gzip+base64 over 300 KB), `basedOnVersion, revision, entityRevs, dirty, updatedBy, updatedAt` | **GSI5** `ATTN#ROLE#admin` while `dirty` | Admin only |
| main — **Published definition** | `DEF#<typeId>` / `V#<000001>`. Immutable. Attrs: `body, version, hash, publishedBy, publishedAt, notes, diffSummary` | — (base query `begins_with V#`, descending) | Read: any authenticated user. Write: publish only (`notExists`) |
| main — **Definition event** | `DEF#<typeId>` / `EVT#<isoTs>#<ulid>` | — | Admin |
| main — **Submission root** | `SUB#<ulid>` / `AGG#META`. Attrs: `id, typeId, definitionVersion, reference?, stage, previousStage, stageEnteredAt, submitter{oid,name,email,department}, assignee?, title, answers, answerMeta, visibleAnswers, retiredAnswers, followUps[], routing{results,computedAt}, manualDecisions, overrides, infoRequest{message,askedQuestionIds,followUpIds,by,at}, disqualification, committeeSummary?, decisionSeenAt?, version, createdAt, updatedAt` | **GSI1 `byUser`** `USER#<oid>` / `<updatedAt>#<id>` → *my submissions*. **GSI2 `byStage`** `STAGE#<typeId>#<stageId>` / `<stageEnteredAt>#<id>` → *BA queues, stage counts, ageing*. **GSI5 `attention`** `ATTN#USER#<oid>` or `ATTN#ROLE#ba` / `<since>#<id>` (sparse, see Attention list) | Per the Authorization section; the submitter receives the projection |
| main — **Domain review** | `SUB#<id>` / `AGG#DOMAIN#<domainId>`. Attrs: `typeId, domain, status (awaiting|signedOff|needsReReview), openedAt, signedOffBy, signedOffAt, comment, answersHash, assignee?{oid,name,at}, withdrawal?{reason,by,at}, assessment?{score,rationale,rubricId,confirmedBy}` + summary attrs | **GSI3 `byDomain`** `DOMAIN#<typeId>#<domainId>#<status>` / `<openedAt>#<id>` → *domain queue, counts*. **GSI5** `ATTN#USER#<assignee>` or `ATTN#ROLE#domain:<d>` while awaiting or needsReReview | Read: `domain:<d>`, ba, admin, owner (projection). Write: sign-off, withdraw, assign and assessment by `domain:<d>` for the same d |
| main — **History event** | `SUB#<id>` / `EVT#<isoTs>#<ulid>`. Immutable. Attrs: `actor, action, fromStage?, toStage?, transitionId?, reason?, changedQuestionIds?, domain?, ai?, visibility (all|staff)` | **GSI4 `activity`** (sparse) `ACT#<typeId>#<yyyy-mm>` / `<isoTs>#<id>` → *recent activity* | As root; the submitter gets `visibility=all` |
| main — **Misroute flag** | `SUB#<id>` / `FLAG#<ulid>`. Attrs: `domain, reason, by, at, status (open|resolved), resolution?{kind,reason,by,at}, version` | **GSI5** `ATTN#USER#<assignee>` or `ATTN#ROLE#ba` while open | Create: `domain:<d>` routed. Resolve: ba, admin. Read: staff; owner after resolution |
| main — **Attachment** | `SUB#<id>` / `ATT#<ulid>`. Attrs: `blobKey (attachments/<sid>/<aid>), displayName, contentType, size, status (uploading|scanning|clean|infected|notScanned), uploadedBy, uploadedAt, ttl (while uploading), version` | — (base query `begins_with ATT#`) | Per the attachment rules and matrix |
| main — **AI job / lock / suggestion** | `SUB#<id>` / `AIJOB#<ulid>`, `AILOCK#<task>[#<domain>]` (+`ttl`), `AISUG#<jobUlid>#<n>` | — (base queries) | Per matrix |
| main — **Reference counter** | `COUNTER` / `REF#<typeId>#<yyyy>`. Attr `seq` | — | `assignReference` effect only (D-35) |
| main — **Reference pointer** | `REF#<reference>` / `REF`. Attr `submissionId` | — | Written once in the submit transaction (`notExists`); read through policy on the target |

**Access patterns → operation.** No pattern needs a Scan; `ItemTable` has none, and lint bans `ScanCommand`.

| Pattern | Operation |
|---|---|
| Catalog | `Query pk=CATALOG, begins_with RTYPE#` |
| Published definition / version history / draft | `Get DEF#t / V#n` (cached) · `Query DEF#t begins_with V#` desc · `Get DEF#t / DRAFT` |
| Load a submission (root + domain reviews) | `Query pk=SUB#id, begins_with AGG#`, consistent |
| History · AI jobs · suggestions · attachments · flags | `Query pk=SUB#id`, `begins_with EVT#` · `AIJOB#` · `AISUG#` · `ATT#` · `FLAG#` |
| My submissions | `Query GSI1 USER#oid`, desc |
| BA queue by type and stage | `Query GSI2 STAGE#t#s`, asc |
| Domain queue | `Query GSI3 DOMAIN#t#d#awaiting` (per type, merged) |
| Attention list and header counts | `Query GSI5 ATTN#<target>` per target of the caller; `Select=COUNT` for counts |
| Find by reference (palette) | `Get REF#<reference> / REF`, then the root |
| Dashboard counts · ageing | `Query GSI2 / GSI3 … Select=COUNT` · `Query GSI2` per open stage |
| Recent activity | `Query GSI4 ACT#t#yyyy-mm`, desc, Limit 20 |
| Export of a queue | The same paged queue queries |

**Item mapper guarantee.**
- `backend/src/adapters/table/mappers/*.ts` are the only modules that build or read items.
- Index attributes, including the attention target, are computed from domain fields and are non-optional on branded types.
- The contract test runs on `MemoryItemTable` and DynamoDB Local. It checks: create ⇒ `byUser`; submit ⇒ `byStage(triage)` and the BA attention list; sendToDomains ⇒ each domain queue and domain attention list; decision ⇒ out of the awaiting queues and into the owner's attention until seen.

### Authorization (`shared/src/policy`; matrix data in `shared/src/policy/matrix.ts`)

| Action | Unauth | Submitter own | Submitter other's | BA | Reviewer own domain | Reviewer other domain | Admin |
|---|---|---|---|---|---|---|---|
| `/me`, types, published definition, attention list (own) | 401 | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Create draft (needs a published version, else 409 `TYPE_NOT_AVAILABLE`) | 401 | ✓ | — | ✓ | ✓ | ✓ | ✓ |
| List mine; mark decision seen | 401 | ✓ | — | ✓ | ✓ | ✓ | ✓ |
| Read submission / history / find by reference | 401 | ✓ projection | 403 | ✓ | ✓ if routed and reviews opened | 403 | ✓ |
| Save answers | 401 | round1 in draft/moreInfo; infoResponse and sent follow-ups in moreInfo | 403 | per stage `editable` | 403 | 403 | as BA, plus correction with a reason |
| Confirm a carried-forward value | 401 | 403 | 403 | ✓ | 403 | 403 | ✓ |
| Transition | 401 | submit, withdraw, respondInfo | 403 | per workflow `roles` | 403 | 403 | as BA, plus reopen |
| Undo own transition (D-26) | 401 | 403 | 403 | ✓ same actor, reason, no later event | 403 | 403 | ✓ same rule |
| Assign request (D-37, D-45) | 401 | 403 | 403 | ✓ | 403 | 403 | ✓ |
| Assign own-domain review to self (D-45) | 401 | 403 | 403 | 403 | ✓ | 403 | 403 |
| Routing override / Innovation manual decision | 401 | 403 | 403 | ✓ in assessment, reason required | 403 | 403 | ✓ |
| Flag as misrouted (D-37) | 401 | 403 | 403 | 403 | ✓ | 403 | 403 |
| Resolve misroute flag | 401 | 403 | 403 | ✓ | 403 | 403 | ✓ |
| Stage queue | 401 | 403 | 403 | ✓ | 403 | 403 | ✓ |
| Domain queue `d` | 401 | 403 | 403 | ✓ | ✓ | 403 | ✓ |
| Sign off / withdraw with reason (D-27) | 401 | 403 | 403 | 403 | ✓ while `signOffOpen` | 403 | 403 |
| Attach file (D-42) | 401 | ✓ draft/moreInfo | 403 | ✓ non-terminal | ✓ if routed, domainReview/governance | 403 | ✓ non-terminal |
| Download attachment | 401 | ✓ | 403 | ✓ | ✓ if routed and reviews opened | 403 | ✓ |
| Remove attachment (D-42) | 401 | own upload, before the next stage change | 403 | any, with reason | own upload, before the next stage change | 403 | any, with reason |
| Export request (own projection) | 401 | ✓ | 403 | ✓ | ✓ if readable | 403 | ✓ |
| Export queue (list columns only, D-47) | 401 | own My-submissions list | — | ✓ | own domain queue | 403 | ✓ |
| AI prefill | 401 | ✓ draft/moreInfo | 403 | 403 | 403 | 403 | 403 |
| AI routingFacts / committeeSummary / followUps | 401 | 403 | 403 | ✓ | 403 | 403 | ✓ |
| Edit an AI-proposed follow-up (no from-scratch, D-44) | 401 | 403 | 403 | ✓ | 403 | 403 | ✓ |
| AI domainScore `d` | 401 | 403 | 403 | ✓ request | ✓ request + decide | 403 | ✓ request |
| Decide suggestion | 401 | own prefill | 403 | facts, summary, follow-ups | own-domain scores | 403 | facts, summary, follow-ups |
| Dashboard (D-36) | 401 | 403 | 403 | ✓ | ✓ | ✓ | ✓ |
| Definition editor and request-type creation (D-30) | 401 | 403 | 403 | 403 | 403 | 403 | ✓ |
| Move a request to another definition version (D-28) | 401 | 403 | 403 | 403 | 403 | 403 | ✓ with reason |

Response rules:
- Wrong role ⇒ 403.
- Right role but wrong stage or unmet requirement ⇒ 409 with `blockedBy`.
- Stale version ⇒ 409 with `currentVersion`.

`backend/test/authz/routeSweep.test.ts` runs every manifest route × every persona and asserts the outcomes in `matrix.ts`. A route without a matrix row fails the build.

### Submitter projection (D-10, D-24, D-41, D-46, D-49; `shared/src/policy/project.ts`)

**Per-answer visibility (D-41).** Staff answers have two layers on the root:
- `answers[q]` is the working value, written by every staff autosave. It is staff-only.
- `visibleAnswers[q] = {value, publishedAt, by}` is what the submitter sees. A staff save copies the value into it only when the request says the field was committed: `PATCH …/answers {…, commit: true}`, sent on blur, or by "Mark answered". The 2 s typing autosave sends `commit: false`.
- `answerMeta[q].pendingPublish = true` while the two differ, so the BA sees "Not yet visible to the submitter". `respondInfo`, a transition, or any later blur commits pending fields of that view.
- Submitter answers are always visible to the submitter and are not layered.

| Shown to the owner | Withheld |
|---|---|
| Reference, title, type, stage label, owner and assignee labels, `whatHappensNext`, stage strip | Every other person's submission (403) |
| Own round 1 answers and narrative, with provenance ("suggested by AI, accepted") | AI suggestions of any task other than their own prefill; AI job details |
| The BA's round 2 (including the 15 routing facts) and round 3 **effective** answers from `visibleAnswers`, i.e. once the BA leaves the field or marks it answered (D-41) | Staff typing in progress (`answers` not yet committed); hidden (excluded) answers; carried-forward values not yet confirmed; `answerMeta` internals |
| Routing result per domain with its reason, **including override reasons, Innovation manual-decision reasons** and resolved misroute flags (D-24, D-46) | Open misroute flags (D-46); rule traces beyond the reason text |
| Request for information: message, asked questions, sent follow-up questions labelled "Drafted with AI and checked by the analyst" (D-44) | Follow-up proposals that are pending, rejected or not yet sent |
| Disqualification reason; every transition reason where `reasonVisibleToSubmitter` (seed: all) | — |
| Routed domains: sign-off status, reviewer, date, comment, withdrawal reason | — |
| **Confirmed** scores with rationale; under a sample rubric labelled "Sample rubric" (D-49) | **Unconfirmed AI score drafts** (never) |
| **Committee summary** once a BA confirms it (D-49) | Summary drafts not yet confirmed |
| Governance decision: body, decision, conditions, date | — |
| Attachments on the request from any uploader, including staff (D-42), with scan status | Infected files (shown as blocked, never downloadable) |
| History events with `visibility = all`, with actor names | Staff events: AI generation for staff tasks, open flags, exports by others, definition events |

## API surface

All routes are under `/api`.
- Each route has a pure `route` in `functions/<area>/<action>.ts` and an entry in `<action>.lambda.ts`, and is registered once in `routes.manifest.ts`.
- Every function gets `TABLE_NAME`, the Azure variables, `ROLE_BINDINGS`, `STAGE`, `PHI_WARNING` and `SCORING_SAMPLE_ALLOWED=false`.
- GET handlers get read-only table access; all others get read/write.

| Route (method) | Handler file | Tables used | Extra grants (Secrets / Bedrock / events) | Authorized roles |
|----------------|--------------|-------------|-------------------------------------------|------------------|
| GET /api/me | functions/me/get.ts | main (R) | — | any (roles, domains, capabilities: scoringAvailable, attachmentsAvailable, phiWarning) |
| GET /api/attention | functions/attention/get.ts | GSI5 (R) | — | any (own targets) |
| GET /api/types; GET /api/types/{typeId}/definitions/{version\|latest} | functions/types/{list,getDefinition}.ts | main (R) | — | any |
| POST /api/submissions `{typeId, department?}` | functions/submissions/create.ts | main (W) | — | any |
| GET /api/submissions?scope=mine | functions/submissions/listMine.ts | GSI1 (R) | — | any |
| GET /api/submissions/{id}; /history | functions/submissions/{get,history}.ts | main (R) | — | policy |
| GET /api/submissions/by-reference/{ref} | functions/submissions/byReference.ts | main (R) | — | policy on the target |
| POST /api/submissions/{id}/seen | functions/submissions/seen.ts | main (W) | — | owner |
| PATCH /api/submissions/{id}/answers `{viewId, answers, commit, confirmCarried?, expectedVersion, reason?}` | functions/submissions/saveAnswers.ts | main (W) | — | per matrix |
| POST /api/submissions/{id}/transitions `{transitionId \| undo:true, expectedVersion, reason?, askedQuestionIds?, followUpIds?}` | functions/submissions/transition.ts | main (W) | — | per workflow |
| PUT /api/submissions/{id}/assignee `{oid\|null, expectedVersion}` | functions/submissions/assign.ts | main (W) | — | ba, admin |
| PUT /api/submissions/{id}/domains/{domain}/assignee `{oid\|null}` | functions/domains/assign.ts | main (W) | — | `domain:<domain>` (self only) |
| GET /api/queues/{typeId}/stages/{stage}?cursor | functions/queues/byStage.ts | GSI2 (R) | — | ba, admin |
| GET /api/queues/domains/{domain}?typeId&status&cursor | functions/queues/byDomain.ts | GSI3 (R) | — | `domain:<domain>`, ba, admin |
| PUT/DELETE /api/submissions/{id}/routing/{domain} `{kind: override\|manual, routed, reason, expectedVersion}` | functions/routing/decide.ts | main (W) | — | ba, admin |
| POST /api/submissions/{id}/routing/compute | functions/routing/compute.ts | main (W) | — | ba, admin |
| POST/DELETE /api/submissions/{id}/domains/{domain}/sign-off `{comment \| reason, expectedVersion}` | functions/domains/signOff.ts | main (W) | — | `domain:<domain>` only |
| POST /api/submissions/{id}/domains/{domain}/misroute-flags `{reason}` | functions/domains/flag.ts | main (W) | — | `domain:<domain>` (routed) |
| PUT /api/submissions/{id}/misroute-flags/{fid} `{resolution, reason}` | functions/routing/resolveFlag.ts | main (W) | — | ba, admin |
| PATCH /api/submissions/{id}/follow-ups/{fid} (edit an approved AI proposal) | functions/followUps/edit.ts | main (W) | — | ba, admin |
| POST /api/submissions/{id}/attachments `{filename, contentType, size}` | functions/attachments/start.ts | main (W) | S3 `PutObject` (presign), scoped to the `attachments/` prefix | per matrix |
| POST /api/submissions/{id}/attachments/{aid}/complete | functions/attachments/complete.ts | main (W) | S3 `GetObject` (head), `PutObjectTagging` | uploader |
| GET /api/submissions/{id}/attachments; GET …/{aid}/download | functions/attachments/{list,download}.ts | main (R) | S3 `GetObject` (presign) | read policy |
| DELETE /api/submissions/{id}/attachments/{aid} | functions/attachments/remove.ts | main (W) | S3 `DeleteObject` | per matrix |
| (EventBridge: GuardDuty malware scan result) | functions/attachments/scanResult.lambda.ts | main (W) | S3 `DeleteObject` on infected objects; EventBridge rule on GuardDuty malware-scan events for the bucket | n/a |
| POST /api/audit/exports `{scope, format, submissionId?, queue?}` | functions/audit/export.ts | main (W) | — | anyone who can read the scope |
| POST /api/submissions/{id}/ai-jobs `{task, domain?}`; GET …/ai-jobs/{jobId}; GET …/ai-suggestions; POST …/ai-suggestions/{sid}/decision | functions/ai/{requestJob,getJob,listSuggestions,decideSuggestion}.ts | main | `sqs:SendMessage` (requestJob only) | per matrix |
| GET /api/dashboard?typeId | functions/dashboard/get.ts | GSI2/3/4 (R) | — | ba, admin, reviewers (D-36) |
| GET/POST /api/admin/types; GET …/draft; POST …/draft/{edits,lint,publish,discard}; GET …/versions[/{v}] | functions/admin/*.ts | main | — | admin |
| POST /api/admin/submissions/{id}/definition-upgrade `{toVersion, reason, expectedVersion}` | functions/admin/upgradeSubmission.ts | main (W) | — | admin |
| (SQS) ai-jobs consumer | functions/ai/worker.lambda.ts | main (W) | `secretsmanager:GetSecretValue` on the OpenAI secret only; env `OPENAI_BASE_URL`, `OPENAI_MODEL=gpt-4o`, `OPENAI_RESPONSE_FORMAT`, `OPENAI_SECRET_ARN` | n/a |
| (CDK Trigger) bootstrap | functions/admin/bootstrap.lambda.ts | main (W) | — | n/a |
| GET /api/local/personas; /local-blobs/* | local/server.ts only | — | not deployed | local only |

There is no Bedrock and no Lambda-emitted EventBridge traffic. Only the worker reads the OpenAI secret. Only the browser calls Graph (ADR-9) and S3 presigned URLs.

**Frontend routes:**

| Route | Page |
|---|---|
| `/` | Home: attention list, my submissions, "Start a request" with the type picker |
| `/new/:typeId` | IdeaStart |
| `/submissions/:id/edit` | IntakeForm |
| `/submissions/:id/review` | Review answers |
| `/submissions/:id/sent` | Sent confirmation |
| `/submissions/:id` | SubmissionDetail |
| `/queue/:typeId/:stage?` | Queue |
| `/work/:id` | Workspace, with tabs: Round 2, Round 3, Routing, AI, Follow-ups, Attachments, Governance |
| `/domains/:domain` | DomainQueue |
| `/domains/:domain/:id` | DomainReview |
| `/dashboard` | Dashboard |
| `/admin/types` | Admin type catalog |
| `/admin/types/:typeId/draft/:area` | Definition editor |
| `/admin/types/:typeId/versions` | Version history |
| `/gallery` | Component gallery (local only) |

The header has the attention count and the command palette (Ctrl/Cmd+K).

`useSaveAnswers` saves on blur (`commit: true`) and 2 s after typing stops (`commit: false`; staff-only per D-41). It serialises saves and carries `expectedVersion`. Unsaved text lives **only in memory** and is never kept on the device (D-38).

### CI / CD

**`ci.yml`, job `verify`** (on pull requests and pushes; Node from `.nvmrc`):
1. `npm ci`
2. `npm run lint`
3. `npm run typecheck`
4. `npm run lint:definitions`
5. `npm run test:run`: unit tests with the in-memory fakes; the network allowlist is empty.
6. `npm run build:all`, plus the sentinel scan of the Lambda bundles and `frontend/dist`.
7. The SOPS-encrypted check and gitleaks.

**Job `contracts-dynamodb`:** a DynamoDB Local service container (same pinned tag as `docker-compose.local.yml`), then the contract suites against both the fakes and the container, then `local:smoke` against a local server started in CI with no key, which asserts the AI failure path.

**Job `synth`** (added in slice 10): `cdk synth -c stage=dev` with placeholder configuration, plus the infra tests.

CI never calls the OpenAI endpoint.

**`deploy.yml`.** Push to `main` deploys dev; a manual run with GitHub Environment approval deploys prod.
1. `needs: verify` (and the other CI jobs).
2. Assume the OIDC role.
3. `npm ci`.
4. `cdk diff`; fail on any DynamoDB table replacement or bucket removal.
5. Deploy the data stack, then the API stack. The bootstrap Trigger runs.
6. Build the frontend in `--mode production`.
7. Deploy the frontend stack, `s3 sync`, and invalidate.

No lockfile is ever deleted. The OpenAI secret is created out of band by `scripts/put-openai-secret.sh <stage>`, which pipes `sops decrypt` to `aws secretsmanager put-secret-value`, once O-4 is decided.

## Task breakdown

How the tasks are organised:
- **Local-first vertical slices.** Every slice ends runnable with `npm run local`, followed by a **Director feedback checkpoint**.
- **Ownership.** "Owns" lists the files a task creates or edits. Tasks that may run in parallel have disjoint ownership.
- **Shared touch points.** Each backend task appends one import line to `routes.manifest.ts` and adds one seed-scenario file. Each frontend task adds one route module to `router/index.tsx`. These are sequential within a workspace, as the slices are.
- **DTOs first.** Each backend task first commits its DTO file in `shared/src/api/`.
- **HCI rules.** Every UI acceptance criterion names the HCI rules it implements and how each is checked: **[test]** Vitest and Testing Library; **[axe]** automated accessibility check; **[walk]** a cognitive-walkthrough step from the UX doc, recorded in `docs/qa/`.

| id | goal | owns files | acceptance criterion |
|----|------|-----------|----------------------|
| **Slice 0 — runnable skeleton** |||
| T00 | Monorepo scaffold, Node 26 toolchain, verify CI | `/package.json`, `/package-lock.json`, `/.nvmrc`, `/.npmrc`, `/tsconfig.base.json`, `/eslint.config.js`, `/tools/eslint-rules/**`, `/.github/workflows/ci.yml`, `/README.md`, `/docker-compose.local.yml`, `{shared,backend,frontend,infra}/{package.json,tsconfig.json,vitest.config.ts}` | `npm ci && npm run verify` passes on a clean clone. Lint fails on each seeded fixture: shared → react; usecases → @aws-sdk; `*.lambda.ts` → local or test; production source → `test/`; frontend → `platform/mock`; a local-only file without the sentinel. CI checks `secrets.enc.env` is encrypted. `engines` is `>=26 <27`, engine-strict |
| T01 | Definition types, registries, condition AST, three-valued evaluator, `explain` [T00] | `shared/src/definitions/{types,registries}.ts`, `shared/src/engine/condition/**` | Truth tables include `unknown`. Every operator is tested against every compatible type. `answered` is never unknown. `explain` returns the deciding leaves. Property test: random ASTs up to depth 8 always return a value |
| T02 | Seed: catalog (4 types) and the full Innovation definition per D-1/D-2/D-3/D-4/D-14/D-31/D-32/D-34, with carry-forward, routing examples, workflow (all reasons visible to the submitter; undoable flags), SAMPLE rubric, AI task configs (including `followUps`), layouts [T01; final AC after T03] | `shared/src/definitions/seed/**` | Every question-bank id is present with its source wording and groups. Round 1 = `basics.title`, `strat.problem`, `basics.description`, `basics.beneficiaries`, `strat.sponsor`, the two flags, and the optional narrative. Innovation is `manual`. The rubric is `sample`. Layouts follow D-22. `lint:definitions` passes with every example green |
| T03 | Linter, `diffDefinitions`, version-compatibility checks, CLI [T01] | `shared/src/lint/**`, `shared/src/engine/diff/**`, `shared/scripts/lint-definitions.ts` | One failing fixture per linter rule, including the reserved `fu.` prefix and reuse of an id with a new type |
| T04 | Answer values, shape validation, effective answers, `viewComplete`, `carriedValues`, answers hash [T01] | `shared/src/engine/answers/**` | Valid and invalid shapes per type, with plain-language messages. Hidden answers are retained but excluded. Unconfirmed carried values are neither answered nor routed. A changed source is flagged. `fu.*` answers validate against the follow-up's own type |
| T05 | Routing engine: computed and manual modes, overrides, two-pass Project Management, examples runner [T01; real rules after T02] | `shared/src/engine/routing/**` | Each computed domain is tested routed, not routed and undetermined. Innovation stays `awaitingDecision` until decided. Project Management: 81 h ⇒ routed; 80 h + 2 others ⇒ routed; 80 h + 1 other ⇒ not routed; a manual decision tips the count; an override removes a domain. Reasons cite question labels |
| T06 | Workflow engine (requirements including `followUpsAnswered`, effects, undo with reason), policy, matrix, projection, attention-target function [T04, T05] | `shared/src/engine/{workflow,attention}/**`, `shared/src/policy/**` | A matrix test reproduces the Authorization table cell by cell. Each error code comes with its reasons. A stale sign-off blocks. Undo requires the same actor, a reason, and no later event. The projection matches the Submitter projection table both ways. Attention targets match the Attention list table for every item state |
| T07 | Ports (all of them in the Ports and adapters table), `ItemTable` interface, `schema.ts` (5 GSIs), API envelope types [T01] | `shared/src/ports/**`, `shared/src/api/common.ts`, `backend/src/adapters/table/{ItemTable,schema}.ts` | Typecheck passes. `MetadataLogger` events have no free-string payload (type test). `ItemTable` has no scan or filter |
| T08 | Backend local platform: `toHandler`, responses, manifest; `DynamoItemTable` driver, mappers, repositories; `MemoryItemTable` (test only) and contract suites; `MockAuthenticator` and personas; `bootstrapDefinitions`; `me` and `types` routes; local server; docker helpers (check, start, wait, create table); network guard; seed runner; `local`, `local:reset`, `local:down`, `local:smoke`, `test:contracts`; route-sweep harness [T06, T07] | `backend/src/http/**`, `backend/src/adapters/{dynamodb,table/mappers,table/repositories}/**`, `backend/src/local/{server,docker,personas,auth,networkGuard,seed/index}.ts`, `backend/src/usecases/{me,types,admin/bootstrap}.ts`, `backend/src/functions/{me,types}/**`, `backend/test/{fakes/memoryItemTable.ts,contracts,helpers,authz}/**`, `/scripts/local*.sh` | Contract suites pass on the fake and on DynamoDB Local, including create ⇒ byUser and submit ⇒ byStage + attention. Concurrent commits ⇒ exactly one `ConflictError`. A missing GSI key does not compile (`@ts-expect-error` test). Bootstrap is idempotent. With Docker stopped, `npm run local` prints the Docker message and exits non-zero. With Docker running, it creates the table, seeds, and serves `/api/me`. The network guard rejects other hosts. The sweep fails on any route without a matrix row |
| T09 | Frontend shell and design kit: Vite modes, theme, providers, `@platform` alias (`platform/mock` with persona picker and "Switch person"; stub `platform/azure`), api client, `App*` wrappers, `AppShell`, `AppStageStrip`, `AppSaveStatus`, request-type home, gallery, `DESIGN-SYSTEM.md` [T00] | `frontend/src/{main.tsx,App.tsx}`, `frontend/src/{theme,providers,config,router,stores,test,platform}/**`, `frontend/src/services/api.ts`, `frontend/src/components/{common,layout}/**`, `frontend/src/pages/{Home,Gallery}/**`, `frontend/vite.config.ts`, `docs/design/DESIGN-SYSTEM.md` | **Discoverability**: all stages are shown; unreachable ones are disabled with the reason [test]. **Perceptibility**: save status is shown as text [test]. **Equity**: the gallery passes axe with no violations [axe]; nothing relies on colour alone [walk]. **Gulf of execution**: unavailable types say "Not available yet" and why [test]. No CSS or SCSS files [test]. `vite build --mode local` throws [test] |
| T10 | Field registry (10 types; PHI warning; person field with directory port and the D-33 typed fallback), `MockDirectoryClient` with a "directory down" toggle, `paged` and `sectioned` layouts, `AppFormRenderer`, `AppQuestion`, `AppErrorSummary`, `AppCheckAnswers`, `AppRevealNotice`, `AppConflictDialog`, carried-forward state, suggestion slot [T09, T04] | `frontend/src/components/{fields,layouts,renderer}/**`, `frontend/src/platform/mock/directory.ts` | **Affordances/Consistency**: each `FIELD_TYPES` entry has exactly one control, the same in both layouts [test]. **Dyn-1/2/3**: reveal is announced; hidden answers are kept and restored; progress updates [test]. **Feedback**: inline errors plus a linked, focusable summary [test, axe]. **Constraints**: yes/no radios, where unanswered ≠ No [test]. **Learned helplessness**: Keep theirs / Keep mine conflict dialog [test]; with the directory down, typing is allowed and marked "Not checked against the directory" [test]. **Documentation**: help on every question [walk]. O-5: PHI warning on every free-text field [test]. D-38: no answer text in localStorage, sessionStorage or IndexedDB [test] |
| **Checkpoint 0** | Start Docker Desktop, `npm ci`, `npm run local` → http://127.0.0.1:5173 | | (1) Persona picker and "Switch person". (2) Home lists Innovation, and NPP/AI/EDW as "Not available yet". (3) `/gallery`: every field type and state, the PHI warning, and the directory-down fallback. (4) Round 1 previewed as `paged` and round 2 as `sectioned`, with the real question bank. (5) Stop Docker and rerun: a plain message. Restart Docker: the data is still there |
| **Slice 1 — submitter intake** |||
| T11 | Submitter API: create, listMine, get (projection), history, saveAnswers, transitions (submit, withdraw, respondInfo), reference numbers and pointer (D-35), `seen`, by-reference; seed scenarios for draft and triage [T08] | `shared/src/api/submissions.ts`, `backend/src/usecases/submissions/**`, `backend/src/functions/submissions/**`, `backend/src/local/seed/scenarios/submitter.ts` | Per route: 401; 403 (another person's record); 400 with `fieldErrors`; 409 (stale, incomplete, wrong stage, NPP unavailable). Writes include index keys and exactly one history event. `INN-<yyyy>-0001` is assigned at submit and resolvable by reference. The sweep is green |
| T12 | Submitter UI: IdeaStart (blank path; AI entry until slice 4 shows the D-23 failure state), IntakeForm (`paged`, autosave), review answers, sent confirmation, My submissions, SubmissionDetail with every D-10/D-24 section (empty states until later slices), respond to info [T10, T11 DTOs] | `frontend/src/pages/{IdeaStart,IntakeForm,IntakeReview,IntakeSent,SubmissionDetail}/**`, `frontend/src/components/{submission,workflow}/**`, `frontend/src/services/submissionService.ts`, `frontend/src/hooks/queries/{useMe,useTypes,useDefinition,useSubmissions,useSaveAnswers,useTransition}.ts` | **Ease/Comfort**: autosave states in a live region; resume at the first unanswered question [test]. **Memory and load**: one chunk per page [test]. **Tolerance**: "Send to the intake team" [test]. **Gulf of evaluation**: confirmation shows the reference, owner and next step [test, walk P1, P4]. **Value-sensitive design**: an info-request banner linking to the asked question [test, walk P8]. **Constraints**: Submit is disabled with the reason [test] |
| **Checkpoint 1** | `npm run local:reset && npm run local` | | As **Sam**: (1) start a blank request, stop at question 4, switch person and back, resume. (2) Review, Change, Submit; read the confirmation and the reference. (3) My submissions shows stage and owner. (4) Answer the seeded request for information. (5) Open another person's request URL and confirm access is denied |
| **Slice 2 — BA workspace** |||
| T13 | BA API: stage queues; BA saves with `commit` and `visibleAnswers` (D-41); carried-forward confirmation; routing compute, override and manual decision; requestInfo, startAssessment, backToTriage, disqualify, undo with reason; assign (D-37); sendToDomains requirements; seed scenarios [T11] | `shared/src/api/{queues,routing}.ts`, `backend/src/usecases/{queues,routing}/**` (excluding resolveFlag), `backend/src/usecases/submissions/assign.ts`, `backend/src/functions/{queues,routing}/**` (excluding resolveFlag), `backend/src/functions/submissions/assign.ts`, `backend/test/workflow/**`, `backend/src/local/seed/scenarios/ba.ts` | The queue returns one type and stage, oldest first, with no filter. A BA save with `commit:false` is not in the submitter projection; with `commit:true` (blur or Mark answered) it is. Override and manual decision require a reason. `sendToDomains` ⇒ 409 "Innovation: decision needed". Undo without a reason, or by another BA ⇒ 409. Assign moves the item's attention target from `ROLE#ba` to `USER#<oid>` and does not lock. A submitter gets 403 on every BA route |
| T14 | BA UI: queue (type and stage tabs, age, assignee column, "Assign to me", bulk assign, list-scoped keys), workspace (`sectioned`, outline, rail, "Mark answered" and "Not yet visible to the submitter" per field), `AppRoutingPanel` (Innovation's four facts, "rule not yet confirmed", Route / Don't route with reason), `AppRoutingFactRow`, carried confirm, `AppReasonDialog`, `AppUndoToast` (reason field), `AppShortcutHelp` [T12, T13 DTOs] | `frontend/src/pages/{Queue,Workspace}/**`, `frontend/src/components/{routing,reviewer}/**`, `frontend/src/services/{queueService,routingService}.ts`, `frontend/src/hooks/queries/{useQueues,useRouting}.ts` | **Dyn-5**: a reason on every domain row; overrides marked and reversible [test, walk P9]. **Constraints**: "Send to domains" is disabled with "Innovation: decision needed" [test]. **Slips vs mistakes**: the button names the submission ("Disqualify INN-2026-0003") [test, walk P10]. **Tolerance**: undo asks for a reason [test]. **Flexibility**: shortcuts appear in a visible menu, can be switched off, and are scoped to the list (WCAG 2.1.4) [test, axe]. **Memory and load**: earlier answers are shown in the rail [walk]. **Structure**: sections mirror the submitter's [walk] |
| **Checkpoint 2** | `npm run local:reset && npm run local` | | As **Bea**: (1) "Assign to me" on the oldest triage item. Complete round 2, confirming the carried "uses AI" and "involves PHI". Switch to Sam and see the answers appear. (2) Routing panel: reasons, the Innovation decision, Project Management changing. (3) Override one domain. Switch to Sam and read the override reason. (4) Disqualify, then Undo with a reason. (5) Request information, then answer it as Sam |
| **Slice 3 — admin definition editor** |||
| T15 | Admin API: create a catalog type (D-30); open draft; typed edits with entity revisions; lint; publish (D-29); discard; versions with diff; move one request to another version with a reason (D-28) [T13] | `shared/src/api/admin.ts`, `shared/src/definitions/edits.ts`, `backend/src/usecases/admin/**` (excluding bootstrap), `backend/src/functions/admin/**` | Admins editing different questions both succeed; editing the same one ⇒ 409 `ENTITY_CHANGED`. Lint errors ⇒ 422. A stale `baseRevision` ⇒ 409. Of concurrent publishes, exactly one wins. Existing requests keep their version. A dirty draft appears in the admin attention list. A type code that is not 2–4 letters ⇒ 400; changing it after the first request ⇒ 409 (D-50). Non-admins get 403 |
| T16 | Definition editor UI: catalog and "New request type", per-area editors, structured condition builder, live lint panel, preview, diff and publish, version history [T14, T15 DTOs] | `frontend/src/pages/Admin/**`, `frontend/src/components/admin/**`, `frontend/src/services/adminService.ts`, `frontend/src/hooks/queries/useAdmin.ts` | **Constraints**: only the operators and values valid for the question type are offered [test]. **Feedback**: lint errors appear beside the entity and in a linked summary [test, axe]. **Tolerance**: discard; publish after viewing the diff [test]. **Synthesizability**: version history [test]. **Mapping**: a warning for id-like labels [test]. **Learned helplessness**: a conflict names who changed what [test] |
| T17 | DoD-4 proof: a definition-only change, and a second request type [T15] | `backend/test/extensibility/**`, `frontend/src/test/extensibility.test.tsx` | Using HTTP routes only: add a question, an option, a computed rule with an example, and a stage with a transition; publish. A new request uses them all. NPP, given a test definition through edits, becomes startable. No application source changes |
| **Checkpoint 3** | `npm run local:reset && npm run local` | | As **Ada**: (1) Add a question and an option to round 2, watch the lint panel, preview, publish. (2) As Bea, old requests keep the old version and a new one shows the question. (3) Change Project Management's hours; an example fails lint; fix it. (4) Version history and diff. (5) Create a type "Test type", give it minimal content, publish, start it as Sam |
| **Slice 4 — AI on the real endpoint** |||
| T18 | AI platform: task registry, `buildPromptContext`, prefill and routingFacts tasks, `toJsonSchema`, request/get/list/decide use-cases, worker, quote verification, lock, `InlineJobQueue`, `NotConfiguredLlmClient`; test-only `FakeLlmClient` and `FailingLlmClient` [T15] | `backend/src/ai/**` (excluding `tasks/{domainScore,committeeSummary,followUps}.ts`), `backend/src/usecases/ai/**`, `backend/src/functions/ai/**` (excluding `worker.lambda.ts`), `backend/test/fakes/llm/**`, `shared/src/engine/jsonSchema/**`, `shared/src/api/ai.ts` | With `FakeLlmClient`: deterministic output; quotes are verified substrings; invalid items are dropped and counted in both modes. A second request while one is running ⇒ 409. No key ⇒ job `failed: not_configured`, and retry works once a key exists. A failed job leaves the manual save working. Accepting over typed text without `replaceExisting` ⇒ 409. No answer or prompt text in the logs (spy, stdout). No production or local module imports `test/fakes` |
| T19 | Real AI path: `OpenAiHipaaClient`, `EnvFileProvider`, `npm run local:secrets`, `npm run ai:verify` (V0), recorded-fixture contract test [T07; runs in parallel with T18] | `backend/src/adapters/openai/**`, `backend/src/adapters/secrets/envFile.ts`, `scripts/{local-secrets,ai-verify}.sh`, `backend/scripts/aiVerify.ts`, `backend/test/contracts/fixtures/openai/**` | Any of these is refused: `http://…`, another host, `us.api.openai.com.evil.com`, a port, `/v2`, userinfo, a redirect. The fixture contract passes with no network in tests. `ai:verify` uses a synthetic idea only and prints support, model and tokens, never the key or text. gitleaks is clean |
| V0 | (PM, not a builder) Record the `ai:verify` result | `docs/architecture/V0-openai-endpoint.md` | Result recorded per mode and model; `OPENAI_RESPONSE_FORMAT` default set |
| T20 | AI UI: `AppIdeaStart`, `AppSuggestionCard`/`AppEvidenceQuote`, inline routing-fact suggestions, polling, `AppAiFailed` (reason + Retry, D-23), local synthetic-data acknowledgement [T16, T18 DTOs] | `frontend/src/components/ai/{prefill,facts,common}/**`, `frontend/src/services/aiService.ts`, `frontend/src/hooks/queries/{useAiJob,useSuggestions}.ts`, `frontend/src/platform/mock/aiNotice.tsx`; edits `pages/IdeaStart` | **AI-1**: label, quote, and Accept / Edit / Reject; Accept is never the default focus [test]. **AI-2**: typed text is never replaced without confirmation [test]. **AI-4**: shown in the timeline [test]. **AI-5** / D-23: on failure or no key, the reason and Retry are shown and the form stays usable [test, walk P3]. HAX G10: no card without supporting text [test]. **Value-sensitive design**: the PHI note and the local acknowledgement [test] |
| **Checkpoint 4** | `npm run local:secrets` once, then `npm run local` | | (1) As Sam, paste a **made-up** narrative; accept, edit and reject suggestions; read the quotes. (2) As Bea, routing-fact suggestions with quotes. (3) Rename `.env`, restart, and see the failure + Retry message while finishing by hand; restore it, Retry, and it works. (4) Read the V0 result. (5) The timeline shows the AI events |
| **Slice 5 — domain review, governance, misroute** |||
| T21 | Domain API: open/close reviews effects, domain queues, reviewer self-assign (D-45), sign-off and withdraw with reason (D-27), misroute flag and resolve with remove/keep (D-37, D-46), toGovernance, recordDecision, reopen; seed scenarios [T18] | `shared/src/api/domains.ts`, `backend/src/usecases/domains/**`, `backend/src/usecases/routing/resolveFlag.ts`, `backend/src/functions/domains/**`, `backend/src/functions/routing/resolveFlag.ts`, `backend/src/local/seed/scenarios/domains.ts` | A Security reviewer signing for Legal ⇒ 403. A BA signing ⇒ 403. Signing when not `signOffOpen` ⇒ 409. Withdraw without a reason ⇒ 400. Governance with an outstanding or stale sign-off ⇒ 409 listing the domains. Concurrent sign-offs both succeed. A flag appears in the BA attention list and blocks governance (409) while open; the submitter cannot see it. A `remove` resolution applies the override, and the submitter then sees it. Reopen is admin only |
| T22 | Domain and governance UI: domain queue ("Assign to me"), review page (routing reason first; `AppSignOffField`; withdraw with reason; "Flag as misrouted"), `AppChecksPanel`, governance form, flag resolution in the BA routing panel, submitter detail with comments and decision [T20, T21 DTOs] | `frontend/src/pages/{DomainQueue,DomainReview,Governance}/**`, `frontend/src/components/{signoff,flags}/**`, `frontend/src/services/domainService.ts`, `frontend/src/hooks/queries/useDomains.ts` | **Constraints / Learned helplessness**: "Waiting for Security and Legal" [test, walk P13]; misrouted ⇒ a message to the BA, not a dead end [test]. **Affordances**: other domains' controls are read-only text [test, walk P12]. **Tolerance**: withdraw with a reason [test]. **Synthesizability**: stale sign-offs are flagged [test]. **Gulf of evaluation**: the submitter sees comments and the decision [test] |
| **Checkpoint 5** | `npm run local:reset && npm run local` | | (1) As the Security reviewer, "Assign to me", sign off; try Legal; flag one request as misrouted. (2) As Bea, see governance blocked by the open flag and the flag in the attention list; as Sam, see no flag; resolve it by removing the domain. (3) Governance is blocked and names who it waits for; sign the rest; record the decision with conditions. (4) As Sam, read the routing reasons, comments and decision. (5) A reviewer withdraws a sign-off with a reason, and governance is blocked again |
| **Slice 6 — scoring, summary, follow-up questions** |||
| T23 | domainScore, committeeSummary and followUps tasks; sample-rubric gate; follow-up edit (no from-scratch, D-44); follow-ups in requestInfo and respondInfo, including "I can't answer this" [T21] | `backend/src/ai/tasks/{domainScore,committeeSummary,followUps}.ts`, `backend/src/usecases/followUps/**`, `backend/src/functions/followUps/**`, `shared/src/api/followUps.ts`, `backend/test/ai/**`; edits `usecases/submissions/transition.ts` | Outside local, a sample rubric ⇒ 409. Only the domain's reviewer confirms a score. The submitter projection shows confirmed scores (sample-labelled under a sample rubric) and the summary only once a BA confirms it, never drafts. There is no route that creates a follow-up without an AI suggestion. `{cannotAnswer:true}` satisfies `followUpsAnswered`. Follow-up proposals are capped at `maxItems`, use registry types only, and are not visible to the submitter until sent. `respondInfo` is blocked until sent follow-ups are answered. Follow-up answers are stored under `fu.*` with the definition version unchanged |
| T24 | Scoring, summary and follow-up UI: `AppDraftAnalysis`, summary tab, Follow-ups tab (review proposals, select to send), submitter answering follow-ups in `paged` infoResponse with the AI-drafted label and "I can't answer this" [T22, T23 DTOs] | `frontend/src/components/ai/{scoring,summary,followUps}/**`; edits the Workspace tab registry, DomainReview and SubmissionDetail | **AI-3**: "Draft, not confirmed" until a named reviewer confirms [test]. D-5/D-49: SAMPLE banner, and the submitter sees "Sample rubric" on confirmed scores [test]. **AI-1/AI-2**: each follow-up proposal shows its rationale and quote, and is approved, edited or rejected per item [test]. **Memory and load**: follow-ups asked one per page [test]. **Equity**: scores shown as number and text [axe] |
| **Checkpoint 6** | `npm run local` | | (1) As a reviewer, request a score, read it, confirm it. (2) As Bea, generate and accept the summary. (3) As Bea, generate follow-ups, edit one, reject one, send two. (4) As Sam, see "Drafted with AI and checked by the analyst", answer one and choose "I can't answer this" for the other, and read the confirmed scores and summary (drafts never appear) |
| **Slice 7 — attachments** |||
| T25 | Attachments backend (D-42, D-43): `BlobStore` port use, `DiskBlobStore` and local `/local-blobs/*` routes, start/complete/list/download/remove use-cases and routes, limits, scan-status gate, `MemoryBlobStore` (test) [T23] | `shared/src/api/attachments.ts`, `backend/src/usecases/attachments/**`, `backend/src/functions/attachments/**` (excluding `scanResult.lambda.ts`), `backend/src/local/blob/**`, `backend/test/fakes/memoryBlobStore.ts`, `backend/src/local/seed/scenarios/attachments.ts` | Size, count, total and type limits are rejected with 413/415 and plain messages. Upload by another submitter ⇒ 403. A routed reviewer can upload in domainReview; a reviewer of a non-routed domain can neither upload nor download. A BA removes another person's file only with a reason; a reviewer removes only their own, before the next stage change. Download requires `clean`, or `notScanned` locally. Download URLs expire after 5 minutes. Stored keys never contain the filename. Deletion follows the matrix |
| T26 | Attachments UI: `AppAttachments` (list, upload with progress, PHI warning, scan status in words, delete with confirmation naming the file) on IntakeForm, review answers, SubmissionDetail and Workspace [T24, T25 DTOs] | `frontend/src/components/attachments/**`, `frontend/src/services/attachmentService.ts`, `frontend/src/hooks/queries/useAttachments.ts` | **Feedback**: a too-large or wrong-type file is refused before upload with a message saying what is allowed [test]. **Perceptibility**: upload progress and scan status as text [test]. **Slips vs mistakes**: the delete confirmation names the file [test]. **Equity**: keyboard-operable upload; axe clean [axe]. O-5: PHI warning [test] |
| **Checkpoint 7** | `npm run local` | | (1) As Sam, attach a PDF to a draft and see "Not virus-scanned (local development)". (2) Try a 30 MB file and an `.exe` and read the messages. (3) As Bea and as a routed reviewer, attach a file. As Sam, see and download both. (4) As a non-routed reviewer, download is refused. (5) As Bea, remove Sam's file with a reason |
| **Slice 8 — attention list, palette, export, dashboard** |||
| T27 | Backend: attention use-case and route, dashboard (COUNT, ageing, activity), export audit route [T25] | `shared/src/api/{attention,dashboard,audit}.ts`, `backend/src/usecases/{attention,dashboard,audit}/**`, `backend/src/functions/{attention,dashboard,audit}/**` | Attention returns the right items per persona for every seeded state (submitter draft, info request, unseen decision; BA unassigned or assigned; reviewer awaiting or re-review; flags; admin draft), using only GSI5 queries (spy). Dashboard counts are exact with 250 items. Submitters get 403 on the dashboard. The export audit records scope and format |
| T28 | Attention list on Home and in the header; dashboard UI [T26, T27 DTOs] | `frontend/src/components/{attention,dashboard}/**`, `frontend/src/pages/Dashboard/**`, `frontend/src/services/{attentionService,dashboardService}.ts`, `frontend/src/hooks/queries/{useAttention,useDashboard}.ts` | **Perceptibility / Gulf of evaluation**: each item says what is waiting and links to the exact place [test]. The count is announced politely, never by colour alone [test, axe]. **Equity**: every chart has a table alternative [axe]. **Learned helplessness**: an empty state says nothing is waiting [test] |
| T29 | Command palette (registry, Ctrl/Cmd+K, combobox) and export (pdfmake, exceljs lazy-loaded; request and queue; audit first) [T26, T27 DTOs; runs in parallel with T28] | `frontend/src/components/{palette,export}/**` | **Flexibility**: every palette command also exists in a visible menu showing its shortcut, and blocked commands show their reason [test]. Combobox ARIA and focus return [axe, test]. An export contains exactly the on-screen projection: a submitter's PDF has confirmed scores and no drafts [test]; queue Excel rows match the list columns and contain no answers (D-47) [test]. The audit call precedes the file [test] |
| **Checkpoint 8** | `npm run local:reset && npm run local` | | (1) Each persona's home shows what is waiting for them, and the header count. (2) Ctrl+K → "INN-2026-0003" → open; run a transition from the palette. (3) Export one request to PDF as Sam and as Bea and compare. (4) Export the triage queue to Excel. (5) Check the dashboard counts and ageing |
| **Slice 9 — evaluation** |||
| T30 | (QA/PM, not a builder) Cognitive walkthrough of every configured path; think-aloud with 3–5 first-time submitters on the local build, with synthetic ideas [T29] | `docs/qa/WALKTHROUGH-innovation-intake.md`, `docs/qa/THINK-ALOUD-innovation-intake.md` | Both files record findings, severity, HCI rule and decision. The UX doc's exit criteria are met |
| **Slice 10 — cloud adapters and deployment** |||
| T31 | Cloud wiring: `SecretsManagerProvider`, `SqsJobQueue`, `S3BlobStore`, `scanResult.lambda.ts`, `runtime/cloud/deps.ts`, every `*.lambda.ts` entry including the worker [T29] | `backend/src/adapters/{secrets/secretsManager.ts,sqs,s3}/**`, `backend/src/runtime/cloud/**`, `backend/src/functions/**/*.lambda.ts` | The sentinel scan of every bundle is clean. No entry imports local or test code (lint plus metafile test). The S3 presigned POST enforces `content-length-range`. A scan-result event updates the status, and an infected file is deleted |
| T32 | `AzureAdAuthenticator` and role bindings; `platform/azure` (MSAL, `GraphDirectoryClient`, department from `/me`) [T31] | `backend/src/adapters/azureAd/**`, `frontend/src/platform/azure/**` | Rejects a bad signature, aud, iss or expiry, and non-members. Groups overage ⇒ no roles. Graph requests use `ConsistencyLevel: eventual` and basic `$select` only; a 403 from Graph ⇒ typed fallback (stubbed fetch). The directory contract suite passes for both the mock and Graph |
| T33 | CDK: environments (fail-closed; O-2, O-4, O-5), DataStack (table from `schema.ts` with 5 GSIs; attachments bucket; malware-protection plan), ApiStack (manifest-driven, `nodejs26.x`), jobs (SQS, DLQ, worker), EventBridge rule, bootstrap Trigger, FrontendStack; CI `synth` job [T31; runs in parallel with T32] | `infra/**`, `.github/workflows/ci.yml` (synth job) | Template tests: keys, 5 GSIs with INCLUDE projection, TTL; prod RETAIN + PITR. The bucket is private, encrypted, TLS-only, with lifecycle and CORS. Every function runtime equals `.nvmrc`. Only the worker reads the secret. No secret ⇒ no worker. No malware plan ⇒ `attachmentsAvailable=false`. Synth throws on mock or `LOCAL_*` env, a missing Azure value or domain binding, or `ALLOW_SAMPLE_RUBRIC`. `cdk synth` succeeds with placeholders |
| T34 | Deploy workflow and secret script [T33] | `.github/workflows/deploy.yml`, `scripts/put-openai-secret.sh`, `scripts/check-cdk-diff.sh` | `needs: verify`. No lockfile deletion. Diff check fails on table replacement or bucket removal. Prod needs approval. The secret script reads from stdin and never writes the key to disk or argv |
| **Checkpoint 9** | `npm run verify`, `npm run test:contracts`, and CI on the PR | | (1) `cdk synth` and the template report. (2) A deliberate local import in a `*.lambda.ts` fails CI. (3) Synth with a missing group id fails with a readable message. (4) The contract results on DynamoDB Local. Deployment waits for O-2, O-4 (AI) and the malware plan (attachments) |

**Parallelism.**
- After T01: T02, T03, T04, T05 and T07 in parallel.
- T08 ∥ T09; T10 follows T09.
- T18 ∥ T19; T28 ∥ T29; T32 ∥ T33.
- In each slice, the backend and frontend tasks run in parallel once the DTO file lands.

About 17 tasks can run alongside at least one other.

## Traceability (REQ → ARCH)

| REQ item | Where |
|---|---|
| Sign in; identity pre-filled | ADR-7, ADR-9; T09 (mock), T32 |
| Choose a request type; NPP, AI, EDW listed without content; Admin creates types | Catalog, `TYPE_NOT_AVAILABLE`, D-30; T02, T09, T11, T15 |
| Round 1 = sponsor + six additions; free-text start | Workflow (D-1, D-31); T02, T12, T18, T20 |
| Autosave, resume, review; nothing kept on the device | `useSaveAnswers`, ADR-3, D-38; T10, T12 |
| My submissions: status, owner, history, info request, disqualification reason, BA answers once committed (D-41), sign-off comments, decision; plus routing reasons, confirmed scores, confirmed summary (D-49) | Submitter projection (D-10, D-24, D-41, D-49); T06, T11, T12, T13, T22, T24 |
| BA triage queue; rounds 2 and 3 with carry-forward | GSI2; T13, T14 |
| Disqualify with reason; return for information; BA undo (D-26) | Transitions; T13, T14 |
| 15 routing facts; uses-AI/PHI carried for the BA to confirm (D-13, D-32) | Routing, Carry-forward; T02, T04, T13, T14 |
| Innovation routed by hand with reason | `mode: 'manual'`; T05, T13, T14 |
| Project Management >80 h or ≥2 other domains | Two-pass rule; T05 |
| Routing result with reason; logged override | `explain`, overrides; T05, T13, T14 |
| Domain queue, sign-off own domain only; withdraw (D-27) | GSI3, matrix; T21, T22 |
| Governance blocked until all signed and no misroute flag is open; decision with body, conditions (required with "Approved with conditions"), date (D-4, D-34, D-46, D-49) | `allRoutedSignedOff`, `noOpenMisrouteFlags`; T21, T22 |
| AI: prefill, facts with quotes, scores vs rubric (sample, off when deployed), summary; suggestions only; works without AI (D-23) | AI job design, ADR-6, ADR-8; T18, T19, T20, T23, T24 |
| Admin definition editor; draft, lint, publish (D-29); requests keep their version (D-28) | ADR-1, Definition lifecycle; T15, T16, T17 |
| Local run mode: one command; no AWS or Azure AD; only network call to OpenAI; mocked sign-in and directory; local database (DynamoDB in Docker, D-20); real AI and real questions (D-18); samples at every stage; reset; mocks never deployed | ADR-4, ADR-5, Local run mode; T08, T09, T10, T19, every checkpoint |
| Attention list (D-39) | ADR-15, GSI5; T06, T27, T28 |
| File attachments (D-40) | ADR-13, Attachments; T25, T26, T31, T33 |
| Export to PDF or Excel (D-40) | ADR-14, Export; T27, T29 |
| AI follow-up questions approved by the BA (D-40) | Request-scoped follow-up questions; T23, T24 |
| Assign to me (BA and own-domain reviewers); flag as misrouted; command palette (D-37, D-45, D-46) | Assign/flag/palette section; T13, T14, T21, T22, T29 |
| Reference numbers at submit (D-35) | Reference counter and pointer; T11 |
| Dashboard for BA, Admin, reviewers (D-36) | ADR-11; T27, T28 |
| Versioned stored definitions; engines in `shared/` | ADR-1; T01–T05, T15 |
| Server-enforced workflow and permissions; concurrent-edit protection | Handler pipeline, ADR-3, Authorization; T06, T08 |
| Full history including AI | History events; T11, T18 |
| SOPS secrets; Secrets Manager when deployed | Secrets; T00, T19, T34 |
| HCI implemented per UI task (D-16) | HCI-tagged ACs in T09, T10, T12, T14, T16, T20, T22, T24, T26, T28, T29; T30 |
| Node 26 local and Lambda (D-21) | ADR-10; T00, T33 |
| DoD 1 | T11, T12 |
| DoD 2 | T13, T14 |
| DoD 3 | T21, T22 |
| DoD 4 | T17 (+ T01, T06, T10, T15, T16) |
| DoD 5 | T05 + routing examples at publish (T03) |
| DoD 6 | Route sweep (T08 harness, every backend task); T11, T13, T15, T21, T25 ACs; conflict contract (T08) |
| DoD 7 | T19; T18 log spy; gitleaks |
| DoD 8 | T18, T20, T23, T24 failure paths |
| DoD 9 | T30 |
| DoD 10 | T00 `verify`, T33 `cdk synth` |
| DoD 11 | T08 (`local`, `local:reset`, `local:smoke`, Docker check), seed scenarios in T11, T13, T21, T25; Checkpoints 0–8 |

## Risks & open questions

**Open questions, each handled as configuration or a disabled capability.** None is given a value.

| # | Effect while open | Where it switches |
|---|---|---|
| O-1 | Innovation `mode: 'manual'` | Editor: change to computed, add examples, publish |
| O-2 | No deployable stage synthesizes; local personas only | `environments.ts` role bindings |
| O-3 | Scoring uses the labelled SAMPLE rubric locally; disabled when deployed | Editor: publish a rubric with `status: 'approved'` |
| O-4 | Deployed AI jobs fail with `not_configured` and the manual path continues | `OPENAI_SECRET_ARN` + `scripts/put-openai-secret.sh` |
| O-5 | PHI warning on free text and uploads; logs carry metadata only | `PHI_WARNING` (off needs `PHI_APPROVED_BY`) |
| O-6 | NPP, AI and EDW are listed but cannot be started | Editor: enter content, publish |

**Risks.**
- **R1 (verify first, V0 in slice 4).** `json_schema` and `gpt-4o` support on `us.api.openai.com` is unverified. ADR-8 is the fallback.
- **R2 (verify first, slice 0).** DynamoDB Local must behave like DynamoDB for `TransactWriteItems` with condition expressions, `ConditionCheck`, cancellation reasons, `Select: COUNT` and sparse GSIs. Cancellation-reason mapping to `ConflictError` is especially important. CI also runs the contract suite on the same image. Any divergence found later on AWS is added to the suite.
- **R3 (real AI during development).** Prompts go to the University endpoint, so keeping patient data out depends on people. The mitigations are synthetic seed data, the PHI warning, the local acknowledgement and metadata-only logs. Local token cost is capped only by one job per task at a time.
- **R4 (key exposure).** The key was pasted into a chat transcript (REQ note); rotation is the Director's decision. `.env` is gitignored, gitleaks runs, and the key is never logged.
- **R5 (malware scanning availability).** GuardDuty Malware Protection for S3 may not be available or approved in the University account. Without it, attachments stay disabled in deployed stages (ADR-13 tripwire).
- **R6 (PHI in stored data).** Under O-5, attachments and answers may contain PHI despite the warnings. Exports leave the system's control once downloaded.
- **R7 (groups overage).** Overage drops roles. The design fails closed and logs it; the fix is to switch bindings to app roles.
- **R8 (routing semantics).** The seed's routing semantics (for example "not an existing service scope") are my reading of the rule document. They are editable data; domain SMEs should check them before the first deployment.
- **R9 (shared draft).** A single shared draft may produce `ENTITY_CHANGED` friction (ADR-1 tripwire).
- **R10 (DynamoDB Local in Docker).** On Docker Desktop for macOS the container's data-volume permissions can fail. The pinned tag and volume setup are verified in T08, and `local:reset` recovers.
- **R11 (browser export size).** Very large queue exports are bounded by ADR-14's tripwire. pdfmake and exceljs add bundle weight, mitigated by lazy loading.
- **R12 (CDK runtime constant).** `Runtime.NODEJS_26_X` may be missing from the installed aws-cdk-lib (ADR-10 fallback).

**Technical choices for GATE 1 approval of this document:**
- Bundling the AWS SDK into Lambda bundles (ADR-10).
- Sponsor search in the browser via Graph with delegated `User.ReadBasic.All` + `User.Read` (ADR-9).
- Routing examples inside the definition, blocking publish when they fail (ADR-1).
- Attachments via presigned S3 with GuardDuty scanning (ADR-13).
- Export rendered in the browser (ADR-14).
- Attention list as a sparse index (ADR-15).

**Director decisions on the GATE 1 follow-up items (D-41 to D-50).** These were proposed here and are now decided:
- D-41: BA answers reach the submitter on blur or "Mark answered" (`visibleAnswers`), not on autosave.
- D-42: attachment limits and types as above; owner, BA, Admin and routed reviewers attach; staff files visible to the submitter; BA/Admin remove any with a reason, others their own before the next stage change; never sent to the AI.
- D-43: uploads are off in a deployed stage without malware scanning.
- D-44: follow-ups are AI-proposed only (max 5, three types), sent through request for information, labelled for the submitter, with "I can't answer this".
- D-45: assignment does not lock; reviewers self-assign in their own domain queue.
- D-46: an open misroute flag blocks governance and is hidden from the submitter until resolved.
- D-47: submitters export their own request and list; queue exports have list columns only; every export is logged.
- D-48: stage-change reasons visible to the submitter by default; Admin can hide them per transition.
- D-49: confirmed sample-rubric scores shown with a label; summary only once a BA confirms it; conditions required with "Approved with conditions".
- D-50: request type codes are 2–4 letters, fixed after the type's first request.

**Remaining architect choice (not a Director item):** "Decision recorded" stays in the submitter's attention list until they open the request.
