# ARCH-door-requirements: what each door needs

> Addition to `docs/architecture/ARCH-innovation-intake-app.md` (the "base ARCH"). Nothing here replaces the base ARCH. Where this document changes a base decision or a built file, it says so in its own section ("Effects on built code").
> Requirements: `docs/requirements/REQ-innovation-intake-app.md`, the section "Added 2026-12-11: what each door needs", decisions D-42, D-43 and D-56 to D-59 (D-58 as corrected by the Director: contact names and emails are settings an Admin edits), open questions O-15 and O-19 to O-27.
> Inputs read: `shared/src/definitions/{types,registries,edits}.ts`, `shared/src/definitions/seed/*.ts`, `shared/src/engine/{answers,workflow}/*`, `shared/src/lint/rules.ts`, `backend/src/usecases/{review,submissions}/*`, `backend/src/ai/*`, `docs/requirements/question-bank.md`, `docs/reference/{EDW Intake.pdf, UUH Lean-Business-Case w Example_20251210.pdf, IRQ-questions.md, HECVAT416.xlsx, Intake Flow (2).xlsx}`, `docs/design/HCI-RULES.md`, the stack-conventions skill, `docs/plans/PLAN-innovation-intake-app.md`.
> Status: DRAFT for the Director. Author: architect. Date: 2026-12-11.

Vocabulary. The business calls a routed IT domain a **door**. The code keeps `DomainId`, and the screens keep "IT domain" (the words submitters already see). An **instrument** is something a door uses to gather information. A **requirement** is one instrument configured for one door.

Contact details. This document contains no real person's name, uNID or email. Every contact example is obviously made up (for example `door-contact@example.org`).

## 1. Problem

Today a routed door's reviewer can only sign off with a comment (base ARCH, "Sign-offs"). D-56 says each door gets its own questions, required documents and outside forms. These must be defined as data and edited in the admin definition editor, with no code change. The supplied instruments are of four different kinds:

| Kind | Supplied example | What the app does |
|---|---|---|
| (a) Questions asked in the app | EDW intake (18 triage questions); the Lean Business Case (LBC) fields that are not already asked | Asks them through the existing renderer, reusing earlier answers |
| (b) A document the app produces | The LBC, put together from answers already given, for the governance body | Builds it from a template that is data, and issues immutable versions |
| (c) A document someone attaches | HECVAT 4.1.6 (filled in by the vendor, only when there is a vendor); a contract; a quote or RFP | Asks for a tagged attachment, records a result, and lets AI scoring read it (D-59) |
| (d) A form in another system | The IRQ, a ServiceNow catalog item owned by the Information Security Office | Tracks a link, a reference and a status, and shows the answers the app already holds so they can be copied across. There is no integration |

Constraints that still hold:
- Nothing is asked twice; the carry-forward mechanism is reused.
- Open questions O-19 (who answers) and O-20 to O-27 have no answer. Each one becomes a setting whose seed value is "not decided".
- Authorization lives in the Lambda handlers.
- Published Innovation definition version 1 and the existing tests must not break.
- AI calls go only from the backend to `https://us.api.openai.com/v1`. Logging is metadata only. Every AI result is a suggestion a person confirms. The app works when AI is unavailable. Uploads are off in a deployed stage without malware scanning (D-43).
- Contact names and emails are definition settings an Admin edits, never fixed in code or seed text (D-58 as corrected).

## 2. Approach in one page

1. **A new definition collection, `doorRequirements`.** Each entry is one instrument for one door, with a `kind` from a closed registry: `questions`, `producedDocument`, `requiredDocument` or `externalForm`. Each entry carries the same block of **settings**. The open questions map onto these settings, and every setting may be `null`, meaning not decided. A requirement whose settings are not all decided cannot be `active`, and the linter enforces this. The seed leaves every requirement `inactive` with `null` settings. Behaviour therefore stays exactly as today until the Director answers and an Admin sets the values (ADR-D2).
2. **A second collection, `documentKinds`.** It lets one upload, for example the HECVAT, satisfy several doors. The intake flow sheet names HECVAT for Security, Compliance and Portfolio.
3. **A third collection, `doorProfiles`.** It holds each door's contacts and short guidance. Contacts are settings (§3.4).
4. **Door questions are ordinary `Question`s with `scope: 'door'`.**
   - They go through the same validator, conditions, carry-forward and renderer.
   - A door view lists the new questions it asks. It shows earlier answers with the same meaning as read-only context (`contextQuestionIds`) instead of asking them again.
   - Door answers are stored in their own item per request, with per-question revisions. Door work then never conflicts with the analyst's autosave or with another door (ADR-D3).
5. **Two new field types**, `moneyRange` and `table`, cover the LBC's cost range and its leading-indicators table (ADR-D5).
6. **A produced document is a template made of data.** A pure engine function resolves the template from committed answers. Issuing it stores an immutable snapshot, which the browser renders on screen and to PDF (ADR-D6).
7. **A required document is an attachment tagged with a document kind.** It is satisfied by a clean file, or by a logged "kept outside the app" record when uploads are off (D-43) (ADR-D7).
8. **An external form is tracked, not integrated.** The app stores status, reference and link, and shows a read-only "copy from here" panel built from existing answers (ADR-D8).
9. **D-59.** The AI worker can turn tagged PDF, Word, Excel, text and CSV attachments into bounded, untrusted text for `domainScore` only. It uses a backend extraction port with a HECVAT-specific profile. Anything unreadable is skipped with a plain reason, and scoring continues (ADR-D9).
10. **Gating is data on the requirement** (`blocks`). The workflow engine applies it automatically to the door's own sign-off and to named transitions (ADR-D10).
11. **The supplied instruments ship as a library**, not inside published version 1. An Admin imports a library item into a draft, either as a door requirement or into a view, then sets the settings and publishes (ADR-D11).

## 3. Model additions (TypeScript sketches)

### 3.1 New file `shared/src/definitions/doors.ts`

```ts
import type { Condition, DomainId, Option, OptionId, QuestionId, StageId, TransitionId, ViewId } from './types.ts';

export type RequirementId = string;      // e.g. 'data.edwIntake'
export type DocumentKindId = string;     // e.g. 'hecvat'

/** null = not decided (an open question). Never given a default by code. */
export type Setting<T> = T | null;

/** Who does the work on a requirement. 'ba' includes admin (Admin implies BA, base ADR-7);
 *  'reviewer' means `domain:<requirement.domain>`. The FIRST entry is the one whose attention list shows the item. */
export type ResponsibleRole = 'submitter' | 'ba' | 'reviewer';

/** A person or mailbox to contact (D-58 as corrected: always an Admin-edited setting, never a code or seed value). */
export interface Contact {
  /** Display name, e.g. "Security intake team" or a person's name typed by an Admin. 1–120 chars. */
  name: string;
  /** Must parse as an email address; shown as a mailto link. Never sent to AI, never logged. */
  email: string;
  /** Optional short role text, e.g. "Form owner" or "Help". */
  role?: string;
}

export interface RequirementSettings {
  /** O-19 (rest), O-24 "who writes it". */
  responsible: Setting<ResponsibleRole[]>;
  /** When work is possible: a list of workflow stage ids. May include a terminal stage (e.g. 'decided')
   *  for externalForm and requiredDocument only (O-15, O-22 "post acquisition"). */
  openIn: Setting<StageId[]>;
  /** What stays blocked until the requirement is complete or waived (brief item; not numbered in the REQ).
   *  { signOff:false, transitionIds:[] } = informational only. */
  blocks: Setting<{ signOff: boolean; transitionIds: TransitionId[] }>;
  /** O-23 "only when there is a vendor". 'always' or a condition over request-scoped answers. */
  appliesWhen: Setting<Condition | 'always'>;
  /** What the request owner sees of this requirement (D-10/D-24 do not cover door work). */
  submitterSees: Setting<'nothing' | 'status' | 'statusAndContent'>;
}

interface RequirementBase {
  id: RequirementId;
  domain: DomainId;
  /** Words for people, e.g. "EDW intake questions". */
  label: string;
  /** Why this door needs it; shown to whoever does the work (HCI Documentation). Required, 1–400 chars. */
  purpose: string;
  status: 'inactive' | 'active';
  settings: RequirementSettings;
  /** Who to ask about this requirement (D-58 corrected). null = not set; the screen says "Contact not set yet". */
  contact: Setting<Contact>;
  /** Traceability, e.g. 'EDW Intake.pdf'. */
  source: string;
  /** Open-question ids shown beside undecided settings in the editor, e.g. ['O-21']. Display only. */
  openQuestions?: string[];
}

export interface QuestionsRequirement extends RequirementBase {
  kind: 'questions';
  /** A view whose questionIds are all scope 'door'. */
  viewId: ViewId;
}

export interface ProducedDocumentRequirement extends RequirementBase {
  kind: 'producedDocument';
  template: DocumentTemplate;
}

export interface RequiredDocumentRequirement extends RequirementBase {
  kind: 'requiredDocument';
  documentKindId: DocumentKindId;
  /** Usually 1. */
  minFiles: number;
  /** Optional door view whose questions record the outcome (e.g. HECVAT outcome and notes). */
  resultViewId?: ViewId;
  /** D-43 fallback: may the responsible person record "kept outside the app" instead of uploading? */
  allowRecordedElsewhere: Setting<boolean>;
}

export interface ExternalFormRequirement extends RequirementBase {
  kind: 'externalForm';
  /** e.g. "ServiceNow (IT Portal)". */
  system: string;
  /** The owning office as text, e.g. "Information Security Office". Not a person. */
  formOwner: string;
  /** Owner and help contacts of the outside form (D-58 corrected). Each null until an Admin sets it. */
  ownerContact: Setting<Contact>;
  helpContact: Setting<Contact>;
  /** https:// only (lint). null = not set; the screen then says where to find it in words. */
  formUrl: Setting<string>;
  /** e.g. "Request number". */
  referenceLabel: string;
  statusOptions: Option[];
  /** Subset of statusOptions ids. */
  completeStatusIds: OptionId[];
  /** Read-only copy panel: the outside form's wording beside the app's existing answers. */
  carryOver: CarryOverRow[];
}

export interface CarryOverRow {
  /** The outside form's question, e.g. "Is this a cloud service?". */
  externalLabel: string;
  /** Request- or door-scoped questions whose effective answers are shown as text, in order. */
  from: QuestionId[];
  /** e.g. "Pick the matching option yourself". */
  note?: string;
}

export type DoorRequirement =
  | QuestionsRequirement
  | ProducedDocumentRequirement
  | RequiredDocumentRequirement
  | ExternalFormRequirement;

export interface DocumentKind {
  id: DocumentKindId;
  /** e.g. "HECVAT 4.1.6 (completed by the vendor)". */
  label: string;
  description: string;
  /** Subset of the D-42 types. */
  acceptedExtensions: ('pdf' | 'docx' | 'xlsx' | 'pptx' | 'png' | 'jpeg' | 'txt' | 'csv')[];
  /** Where to get a blank copy: https:// or an app-relative '/templates/…'. */
  templateUrl: string | null;
  /** How AI scoring may read it (D-59). The 'none' extractor = never read. */
  extractor: 'none' | 'generic' | 'hecvat4';
  /** Who to ask about this document (D-58 corrected). */
  contact: Setting<Contact>;
}

/** Per-door information that is not a requirement. Exactly zero or one per domain. */
export interface DoorProfile {
  domain: DomainId;
  /** One short paragraph shown at the top of the door's checklist. */
  guidance: string;
  /** The door's contacts (D-58 corrected). Seed: []. Each entry is Admin-entered. */
  contacts: Contact[];
}

// ── produced documents (kind b) ──

export interface DocumentTemplate {
  /** Only {title} and {reference} placeholders, e.g. 'Lean Business Case for {title}'. */
  titlePattern: string;
  sections: TemplateSection[];
}

export interface TemplateSection {
  id: string;
  heading: string;
  /** Optional group heading, e.g. 'Forecasted Costs'. */
  group?: string;
  /** Shown in the preview when the section is empty. */
  guidance?: string;
  sources: TemplateSource[];
}

export type TemplateSource =
  | { answer: QuestionId; showLabel?: boolean }
  | { system: 'reference' | 'title' | 'typeLabel' | 'submittedAt' | 'attachments' | 'routedDomains' }
  | { committeeSummary: true }    // confirmed summary only (D-49)
  | { governance: true };         // body, decision, conditions, date
```

### 3.2 Additions to `shared/src/definitions/types.ts`

All of these are optional or additive. A stored version-1 body stays valid, and absent means `[]` or "off".

```ts
export interface Definition {
  // …existing fields unchanged…
  doorRequirements?: DoorRequirement[];   // absent = []
  documentKinds?: DocumentKind[];         // absent = []
  doorProfiles?: DoorProfile[];           // absent = []
}

export type FieldType = /* existing ten */ | 'moneyRange' | 'table';   // ADR-D5 (task D02)

export interface TableColumn {
  id: string;
  label: string;
  type: 'shortText' | 'longText' | 'number';
  maxLength?: number;
}

export interface Question {
  // …existing…
  /** 'door' questions are stored in the door-answers item and may appear only in door views (lint). Absent = 'request'. */
  scope?: 'request' | 'door';
  /** Never placed in any AI prompt (D-58: names of people). person-type answers are excluded from door AI tasks regardless. */
  aiExcluded?: true;
  /** Present iff type === 'table'. 1–6 columns. */
  columns?: TableColumn[];
}

export interface QuestionConstraints {
  // …existing…
  /** table only; default 10, max 20. */
  maxRows?: number;
}

export interface MoneyRangeAnswer { low: number; high: number; currency: 'USD' }        // 0 ≤ low ≤ high
export interface TableAnswer { rows: Record<string, string | number>[] }              // keyed by column id
export type AnswerValue = /* existing */ | MoneyRangeAnswer | TableAnswer;

export interface View {
  // …existing…
  /** Earlier answers with the same meaning, shown read-only with provenance ("Answered in round 2") instead of asked again. */
  contextQuestionIds?: QuestionId[];
}

export type AiTaskKind = /* existing */ | 'doorDraft';    // task D12; O-25 "one step"

export interface AiTaskConfig {
  // …existing…
  /** doorDraft: exactly one door. domainScore: which doors may run it (absent = every domain, today's design; O-25). */
  domains?: DomainId[];
  /** domainScore only (D-59): document kinds the score may read. Absent = none. */
  documentKindIds?: DocumentKindId[];
}
```

### 3.3 Registries (`shared/src/definitions/registries.ts`)

- `DOOR_REQUIREMENT_KINDS = ['questions','producedDocument','requiredDocument','externalForm']`
- `RESPONSIBLE_ROLES = ['submitter','ba','reviewer']`
- `DOCUMENT_EXTRACTORS = ['none','generic','hecvat4']`
- `TEMPLATE_SYSTEM_SOURCES = ['reference','title','typeLabel','submittedAt','attachments','routedDomains']`
- `TABLE_COLUMN_TYPES = ['shortText','longText','number']`
- Field types:
  - `FIELD_TYPES` gains `moneyRange` and `table`.
  - `FREE_TEXT_FIELD_TYPES` gains `table`, so the PHI warning shows.
  - `OPERATOR_FIELD_TYPES.answered` covers both new types; no other operator applies.
  - Neither new type is in `CLOSED_FIELD_TYPES`, so routing can never read them.
- `AI_TASK_KINDS` gains `doorDraft` (D12).

### 3.4 Contacts as settings (D-58 as corrected)

There are four places for contacts, and each one is definition data an Admin edits in the Doors area of the editor:

| Contact | Field | Seed / library value |
|---|---|---|
| A door's contacts | `doorProfiles[d].contacts` | `[]` (no door profile is seeded; the library creates profiles with `contacts: []`) |
| A requirement's contact | `doorRequirements[r].contact` | `null` |
| An outside form's owner and help contacts (e.g. IRQ) | `externalForm.ownerContact`, `externalForm.helpContact` | `null` |
| A document kind's contact (e.g. who to ask about HECVAT) | `documentKinds[k].contact` | `null` |

Rules:
- No contact name or email appears in code, in the seed or in the library. A lint test scans `shared/src/definitions/{seed,library}/**` for anything shaped like an email address and fails the build if it finds one (task D03).
- When a contact is `null`, the screen says "Contact not set yet" and the Admin attention list shows nothing. This is not an error: lint gives the warning `door-contact-missing` on an active requirement whose contact, and its door profile's contacts, are both empty.
- Contacts are shown to any reader of the requirement as a name plus a `mailto:` link. They are never placed in an AI prompt and never written to logs. History events record "contact changed" without the values.
- Validation: `name` 1–120 characters; `email` must match a plain address pattern and be at most 254 characters; `role` at most 60 characters.
- Test fixtures use made-up values only, such as `{ name: 'Example Intake Desk', email: 'intake-desk@example.org' }`.

### 3.5 Runtime state (shared, `shared/src/engine/doors/types.ts`)

```ts
export interface DoorAnswersState {
  answers: Record<QuestionId, AnswerValue>;
  answerMeta: Record<QuestionId, AnswerMetaEntry>;     // same shape as root (carriedConfirmed, ai, pendingPublish)
  visibleAnswers: Record<QuestionId, VisibleAnswer>;   // D-41 layering for staff writes
  answerRevs: Record<QuestionId, number>;              // per-question revision (ADR-D3)
  version: number;
}

export interface RequirementProgress {
  requirementId: RequirementId;
  domain: DomainId;
  waiver?: { reason: string; by: PersonStamp; at: IsoTimestamp };
  recordedElsewhere?: { location: string; reason: string; by: PersonStamp; at: IsoTimestamp };
  externalForm?: { statusId: OptionId; reference?: string; link?: string; notes?: string; by: PersonStamp; at: IsoTimestamp };
  version: number;
}

export interface DocumentSnapshot {
  requirementId: RequirementId;
  seq: number;
  model: DocumentModel;
  sourceHash: string;
  definitionVersion: number;
  issuedBy: PersonStamp;
  issuedAt: IsoTimestamp;
}

export interface DocumentModel {
  title: string;
  sections: { id: string; heading: string; group?: string; empty: boolean; blocks: DocBlock[] }[];
  missingSectionIds: string[];
}
export type DocBlock =
  | { kind: 'text'; label?: string; text: string }
  | { kind: 'list'; label?: string; items: string[] }
  | { kind: 'table'; label?: string; columns: string[]; rows: string[][] };

export type RequirementState =
  | 'inactive' | 'notApplicable' | 'mayApply' | 'notOpenYet'
  | 'notStarted' | 'inProgress' | 'complete' | 'outOfDate' | 'waived';

export interface DoorsInput {
  doorAnswers: DoorAnswersState;
  progress: RequirementProgress[];
  snapshots: DocumentSnapshot[];          // latest per requirement is enough
  taggedAttachments: { id: string; documentKindId: DocumentKindId; status: AttachmentStatus }[];
}
```

### 3.6 Data model (DynamoDB, same single table)

| Item | pk / sk | GSIs | Authorization |
|---|---|---|---|
| Door answers | `SUB#<id>` / `DOOR#ANSWERS`. Attrs: `answers, answerMeta, visibleAnswers, answerRevs, version` | — | §7 |
| Requirement progress | `SUB#<id>` / `DOOR#REQ#<requirementId>`. Attrs: `domain, requirementId, waiver?, recordedElsewhere?, externalForm?, stageId, attentionTarget?, version` + summary attrs | **GSI5** `ATTN#<target>` while it needs someone (D17) | §7 |
| Document snapshot | `SUB#<id>` / `DOCSNAP#<requirementId>#<seq6>`. Immutable (`notExists`) | — | §7 |
| Attachment (T25, amended) | unchanged key; adds `documentKindId?` | — | base matrix + §7 |
| History event | unchanged; new actions `door.answersSaved`, `door.carriedConfirmed`, `door.formUpdated`, `door.waived`, `door.unwaived`, `door.recordedElsewhere`, `door.documentIssued`, `attachment.tagged`, `door.contactChanged` (definition event, no values) | GSI4 as today | as root |

- Door items use the `DOOR#` prefix, not `AGG#`, so the existing aggregate load (`begins_with AGG#`) and every existing mapper are untouched. A new `DoorStore` port loads them with one `Query pk=SUB#id, begins_with DOOR#`, plus `begins_with DOCSNAP#` for snapshots (latest per requirement, read descending).
- Root size is unaffected. A door-answers item with EDW, the LBC and HECVAT results is well under 50 KB.

## 4. The four kinds, end to end

The rules common to every kind:
- **Applicability.** A requirement applies to a request only when all of these hold:
  - `status === 'active'`;
  - the door's current routing result is `final === true` (computed on read, as in base ARCH "Routing");
  - `appliesWhen` evaluates to `true` over the merged effective answers. If it evaluates to `unknown`, the state is `mayApply`, which counts as applicable for gating (fail safe) and is shown as "May be needed: <condition label> not answered yet".
  Before routing is determined, no door requirement applies.
- **Open now.** The root stage must be in `settings.openIn`. Otherwise the state is `notOpenYet`, with the text "Opens at <stage label>".
- **Responsible.** Writes need the actor to hold a role in `settings.responsible` (§7).
- **Waiver.** A BA or Admin can waive any applicable requirement with a reason (logged, staff-visible, and visible to the submitter when `submitterSees !== 'nothing'`). They can also undo the waiver with a reason. This is an architect choice that mirrors the routing-override power; the Director is asked to confirm it.
- **Sign-off staleness per door.** A door's sign-off hash is computed over two things: the request-scoped answers it already covers today, and the effective answers of that door's applicable requirement views plus the ids of its tagged clean attachments. When a door has no active requirements, the hash equals today's formula exactly, so no existing sign-off goes stale (ADR-D12).

### 4.1 Kind (a): questions asked in the app

1. **Definition.**
   - Door questions are `Question`s with `scope: 'door'` and a section such as `door.data`. They are appended **after** all request-scoped questions in the global order, so their `visibleWhen` and `carryForward` may read request answers. No request-scoped question, routing rule or workflow condition may read a door question (lint `door-question-read-by-request`).
   - A `questions` requirement points at a view that lists only door questions. Earlier answers with the same meaning go into `contextQuestionIds` and are shown, not asked.
2. **Not asking twice.** There are three mechanisms, in this order of preference:
   - **Same meaning, same type:** don't create a question. Put the existing id in `contextQuestionIds`. For example, EDW "What business need or problem are you trying to solve?" is `strat.problem`.
   - **Shared by two doors:** one door question listed in both door views. It has one answer in `DOOR#ANSWERS`. For example, `door.inScope` is used by EDW ("scope") and by the LBC ("In Scope").
   - **Related but not the same:** a new door question with `carryForward` from the existing one. This uses the existing engine (`carriedValues`), map and `describeFrom` unchanged, applied to the merged answer map. "Confirm or change" is done by whoever may write the target (§7).
   - Lint warning `door-duplicate-label`: a door question whose normalised label equals a request question's label says "reuse the existing question as context".
3. **Storage and saving.**
   - Route: `PATCH /api/submissions/{id}/doors/answers {requirementId, answers, baseRevs, commit, confirmCarried?}`.
   - The server applies a write only if, for every written question, `answerRevs[q] <= baseRevs[q]`. Otherwise it returns 409 `CONFLICT` with `currentAnswers` for just those questions, and the client shows the existing `AppConflictDialog`.
   - The put is conditioned on the item `version`, with an in-use-case retry of at most 2 (re-read, re-check revisions). Two doors editing different questions never conflict.
   - Staff writes are layered (`commit`), as D-41 does on the root. Submitter writes are not. Staff writes are layered only where the request owner may read the content (`submitterSees: 'statusAndContent'`); where the owner can never read it, a save is final at once and there is no "Mark answered" (UX-1; the view carries `answersFinalOnSave`).
   - Validation uses `validateAnswers(def, merged)`.
4. **Rendering.**
   - The existing `AppFormRenderer` renders the door view. It is fed the merged effective answers, and its new `contextQuestionIds` support shows each context answer with provenance.
   - A submitter gets a `paged` view, one question per page (D-22). Staff get `sectioned`. The layout is the view's own `layout`.
5. **Complete** when the view is complete over the merged answers. This is `viewComplete` semantics: required-when-visible, and unconfirmed carried values do not count.
6. **AI.** If an `aiTasks` entry `{kind:'doorDraft', domains:[d], targetViewId}` exists, the responsible person can ask AI to draft answers in one step (D12). It uses the same suggestion lifecycle as prefill: AI-1 to AI-5, never overwriting typed text. Its source text comes from request answers and does not include attachments (D-59 is for scoring only), `aiExcluded` questions or person answers. There is no chat; see parked DP1.

**Library item `edw-intake`** (from `EDW Intake.pdf`; types, order and dependencies are **proposals**, because the PDF gives none; O-21):

| # | EDW question | In the app |
|---|---|---|
| 1 | What business need or problem are you trying to solve? | context `strat.problem` |
| 2 | What is the scope of the project? | `door.inScope` longText (shared with LBC) |
| 3 | How many users, departments, or business areas will this solution support? | `door.usersSupported` longText |
| 4 | Is the customer internal or external to UHealth? | `door.customerLocation` singleChoice Internal / External / Both |
| 5 | Do you need data? | `door.needsData` yesNo |
| 6 | Do you need UHealth data? | `door.needsUHealthData` yesNo, visible when 5 = yes |
| 7 | What is the source of the data? | `door.dataSources` multiChoice Epic / PACS / External vendor / Other (+text), visible when 5 = yes |
| 8 | How long will you need access to the data? | `door.accessDuration` shortText, visible when 5 = yes |
| 9 | Will you need access to historical data? | `door.historicalData` yesNo, visible when 5 = yes |
| 10 | What are you looking to accomplish with the data? | `door.dataPurpose` multiChoice: Ongoing report or dashboard / One-time request / Analytics or predictive analytics / Custom application |
| 11 | Does the solution need to be delivered within Epic? | `door.deliverInEpic` yesNo |
| 12 | Do you require a real-time data solution (e.g., FHIR)? | `door.realTime` yesNo |
| 13 | Is there an AI or machine learning component? | context `fact.usesAI` (in an EDW **request type**, where facts do not exist, this becomes a real question; see O-20) |
| 14 | Is this request related to research or an upcoming grant? | `door.researchOrGrant` yesNo |
| 15 | Do you have an approved IRB? | `door.irbApproved` yesNo, visible when 14 = yes |
| 16 | Will data be shared with a third party? | `door.thirdPartySharing` yesNo |
| 17 | Where will the data be stored, accessed, or processed? | `door.dataLocation` longText, with context `tech.infrastructure` |
| 18 | Are you retiring an existing system and need to retain data? | `door.retainForRetirement` yesNo |

**Library item `lbc-fields`** (Portfolio, `domain: 'applications'`; from the LBC template). New questions:

| Question | Type |
|---|---|
| `lbc.owners` "Who are the project owners, and is someone from IT helping?" | longText, `aiExcluded` |
| `lbc.stakeholders` "Who are the key stakeholders? (people, not departments)" | longText, `aiExcluded` |
| `lbc.hypothesis` "We believe … will …; we will know this is true when …" | longText |
| `lbc.outcomeHypothesis` | longText |
| `lbc.leadingIndicators` | table: Indicator, Description, Why it predicts the outcome, Measurement target; maxRows 6 |
| `door.inScope`, `door.outOfScope` | longText |
| `lbc.mvpFeatures`, `lbc.additionalFeatures` | longText |
| `lbc.mvpCost` | moneyRange |
| `lbc.sequencing` "Sequencing and dependencies" | longText |
| `lbc.notes` | longText, optional |

Context (not asked): `basics.description`, `strat.problem`, `basics.beneficiaries`, `fin.capex`, `fin.opex`, `fin.savings`, `fin.revenue`, `fin.roi`, `fin.alternatives`, `ops.reliability`, `tech.scalability`.

The estimated implementation cost is not asked again. The LBC allows a range, but `fin.capex` already exists as a single amount and is refined in round 3, so the template uses it.

### 4.2 Kind (b): a document the app produces (the LBC)

1. **Definition.**
   - A `producedDocument` requirement holds a `DocumentTemplate`, which is data: sections with ordered sources. An Admin edits the headings, guidance and sources in the editor.
   - Library item `lbc-document`. In the mapping below, a sequence of question ids means "in this order".

| Section | Sources |
|---|---|
| Title | `Lean Business Case for {title}` |
| Funnel entry date | system `submittedAt` |
| Project owners | `lbc.owners` |
| Key stakeholders | `lbc.stakeholders` |
| Project description | `lbc.hypothesis` |
| Business outcome hypothesis | `lbc.outcomeHypothesis` |
| Leading indicators | `lbc.leadingIndicators` |
| In scope / Out of scope | `door.inScope` / `door.outOfScope` |
| Nonfunctional requirements | `ops.reliability`, `tech.scalability` (the mapping is a proposal for Portfolio) |
| MVP features / Additional potential features | `lbc.mvpFeatures` / `lbc.additionalFeatures` |
| Analysis summary | `committeeSummary` (confirmed only) |
| Go / No-Go | `governance` |
| Customers affected | `basics.beneficiaries` |
| Impact on solutions, programs and services | `tech.integrations`, `tech.archAlignment`, `strat.areas` |
| Impact on operations | `ops.support`, `ops.maintenance`, `ops.ownership` |
| MVP cost | `lbc.mvpCost` |
| Estimated implementation cost | `fin.capex`, `fin.opex` |
| Forecasted returns | `fin.savings`, `fin.revenue`, `fin.roi` |
| In-house or outsourced | `fin.alternatives` |
| Sequencing and dependencies | `lbc.sequencing` |
| Attachments | system `attachments` (names only) |
| Other notes | `lbc.notes` |

2. **Resolution.** `buildDocumentModel(def, projectedAnswers, extras, template)` in `shared/src/engine/doors` is pure.
   - It reads **committed** values only: the owner's answers, `visibleAnswers` for staff-written root and door answers, the confirmed committee summary, and the recorded governance decision.
   - It produces `DocumentModel` blocks: text, list (a longText that contains line breaks becomes a list), and table (from `table` answers).
   - Money values are formatted in USD. A range is shown as "$low – $high". Choices are shown as option labels, and a person as the display name.
   - Empty sections carry `guidance` and go into `missingSectionIds`.
3. **Preview.** The responsible person sees a live preview. It is the same function, run in the browser over the same projection the API returned. Missing sections link to the question that fills them (HCI Learned helplessness).
4. **Issue.**
   - `POST /api/submissions/{id}/doors/requirements/{rid}/issue {expectedSeq}`. The server rebuilds the model with the same pure function, computes `sourceHash = answersHash(source answers)`, and writes an immutable `DOCSNAP#…#<seq+1>` conditioned on `notExists`, together with a history event.
   - Issuing with missing sections is allowed. The issued document then says "Not answered yet" under each missing section, and the confirm dialog lists them.
5. **Rendering.** The browser renders a snapshot on screen and to PDF with `pdfmake`, which is already a lazy-loaded dependency (base ADR-14). There is no server PDF.
6. **Complete** when the latest snapshot's `sourceHash` equals the current hash of its sources. Otherwise the state is `outOfDate`, shown as "Answers changed since version 2 was issued", with an Issue again action.
7. **Governance.** The governance screen (T22) lists the issued versions with who issued them and when. The export (T29) includes the latest snapshot.

### 4.3 Kind (c): a document someone attaches (HECVAT, contract, quote/RFP)

1. **Definition.**
   - `documentKinds` holds `hecvat`, `contract` and `quote`.
   - `hecvat`: `xlsx`, extractor `hecvat4`, `templateUrl: null` until an Admin sets it. D-57 allows the workbook to be served from `/templates/`, but serving it is a decision for the Admin.
   - `contract`: `pdf`, `docx`, extractor `generic`.
   - `quote`: `pdf`, `docx`, `xlsx`, extractor `generic`.
   - `requiredDocument` requirements in the library:
     - `security.hecvat`, `compliance.hecvat` and `applications.hecvat` all point to `hecvat`, so one upload satisfies every door that needs it;
     - `legal.contract`;
     - `architecture.quote`.
   - Result view `door.hecvatResult` holds `door.hecvatOutcome` (singleChoice; options are a **proposal**: Acceptable / Acceptable with conditions / Not acceptable; Security to confirm) and `door.hecvatNotes` (longText). The HECVAT's own Excel scoring is not recomputed by the app. Its formulas belong to the analyst's copy of the workbook.
2. **Upload.**
   - Uses the attachment flow of base ARCH, with T25 amended by D09. `POST …/attachments {filename, contentType, size, documentKindId?}` checks the kind's `acceptedExtensions` (415 with a plain message otherwise).
   - A tagged upload is allowed for anyone the base matrix allows. It is also allowed for the requirement's responsible role while the stage is in `openIn`, including a terminal stage if configured.
   - `PUT …/attachments/{aid}/kind {documentKindId | null}` re-tags a file. It is open to the uploader, a BA or an Admin.
3. **Complete** when both hold:
   - at least `minFiles` attachments with that kind have status `clean` (or `notScanned` on a local run), **or** a `recordedElsewhere` record exists;
   - if `resultViewId` is set, that view is complete.
4. **D-43 fallback.** In a deployed stage where `attachmentsAvailable` is false, and `allowRecordedElsewhere` is true, the responsible person can record "Kept outside the app", giving a location (≤ 200 characters, no link required) and a reason. This is logged. If `allowRecordedElsewhere` is false, the requirement can only be waived. The screen says so; it is never a dead end.
5. **AI (D-59).** See §5. Only `domainScore` can read the file, and only when `aiTasks[domainScore].documentKindIds` includes its kind.
6. **Applies only with a vendor** (O-23). `settings.appliesWhen` is a condition. Which answer means "there is a vendor" is not decided: candidates are `fact.hasAgreement`, `strat.category = newVendorSolution` and `ops.ownership = vendor`. The seed leaves it `null`.

### 4.4 Kind (d): a form in another system (IRQ)

1. **Definition.** Library item `security.irq` (`externalForm`):
   - system "ServiceNow (IT Portal)"; formOwner "Information Security Office";
   - `ownerContact: null`, `helpContact: null`, `formUrl: null`, all until an Admin sets them (D-58 corrected);
   - referenceLabel "Request number";
   - `statusOptions` (a **proposal**): Not started / Submitted / In review / Completed; `completeStatusIds: ['completed']`.
2. **Carry-over rows** (read-only copy panel; the person picks the IRQ option themselves, because the app does not convert answers to the IRQ's options):

| IRQ question | App answers shown |
|---|---|
| Information system | `basics.title` |
| Information system description | `basics.description` |
| Do you have a signed contract with the vendor? | `fact.hasAgreement` |
| Does this information system interface with other systems? | `fact.hasIntegration`, `tech.integrations` |
| Approximate number of users | `door.usersSupported` |
| Types of users | `basics.beneficiaries` |
| Restricted data: PHI | `sec.phi` |
| Is this a cloud service? | `tech.infrastructure` |
| Who maintains the information system? | `ops.ownership` |
| Regulatory compliance | `sec.regulatory` |
| Recovery time / recovery point | `ops.dr` |

   - Values are formatted by the shared `formatAnswerText`. A "Copy" button copies each value to the clipboard, and one button copies them all.
   - Hidden or unanswered sources show "Not answered in this request".
   - Person-type and `aiExcluded` answers are shown normally here, since this panel is not AI.
3. **Tracking.** `PUT …/doors/requirements/{rid}/external-form {statusId, reference?, link?, notes?, expectedVersion}` updates the `DOOR#REQ` item and writes a history event.
   - `link` must be `https://`. It is rendered with `rel="noopener noreferrer"` and is never fetched by the server.
   - `reference` is at most 40 characters; `notes` at most 1 000.
4. **Complete** when `statusId ∈ completeStatusIds`.
5. **"Post acquisition"** (O-22, O-15). If the Director places the IRQ after the decision, an Admin adds `'decided'` to `openIn`. Tracking then continues on a decided request without reopening it, and nothing else in the lifecycle changes. Whether that is wanted is O-22.
6. **Asking the IRQ in the app instead** (the other half of O-22) needs no code. An Admin authors a `questions` requirement from `IRQ-questions.md`. The library does not include it, because asking the IRQ in the app and again in ServiceNow would be asking twice.

## 5. AI scoring that reads attached documents (D-59)

**Scope.**
- Only the `domainScore` task (T23) reads documents, and only for kinds listed in that task config's `documentKindIds`.
- `prefill`, `routingFacts`, `committeeSummary`, `followUps` and `doorDraft` never read attachments (D-42 stands for them).

**Eligible files.**
- Tagged with a listed kind and status `clean`. On a local run only, `notScanned` is also allowed.
- At most **3 documents per job**, newest first per kind.
- With D-43 in force (uploads off), there is nothing to read and scoring uses answers only.

**Turning a file into model input** happens in the worker, through the `DocumentTextExtractor` port (`backend/src/adapters/documents/**`):

| Type | How | Limits |
|---|---|---|
| XLSX, profile `hecvat4` | `exceljs` reads **cached cell values only**; formulas are never evaluated. Sheets read: START HERE, Organization, Product, Infrastructure, IT Accessibility, Case-Specific, AI, Privacy. Rows whose column A matches `^[A-Z]{4}-\d{2,3}$` are emitted as `ID \| question \| answer \| additional information`. Evaluation, analyst and scoring sheets are skipped. If START HERE does not say "Version 4.", the generic profile is used and the result notes it | Iterates real cells only (the AI sheet reports 1 048 576 rows); 2 000 rows per sheet |
| XLSX, generic | Up to 10 sheets; non-empty cells as `Sheet!A12: text` lines | 2 000 rows and 30 columns per sheet; 1 000 characters per cell |
| PDF | Text layer only (`unpdf`, a serverless build of pdf.js). No OCR | 100 pages. If fewer than 200 characters come from more than 2 pages, the result is `noText` ("looks like a scanned image") |
| DOCX | `mammoth` raw text of the body | — |
| TXT, CSV | UTF-8 (BOM tolerated) | — |
| PPTX, PNG, JPEG | Not read; `unsupportedType` | — |

**Safety and limits.**
- Container guard for XLSX and DOCX, which are zip files: refuse files with more than 2 000 entries, more than 100 MB uncompressed, or any entry compressed more than 100:1.
- Macros, external links and embedded objects are ignored.
- Timeouts: 15 s per document and 45 s for all documents together, inside the worker's 120 s.
- Budget: 40 000 characters per document and 80 000 per job (about 20 000 tokens). Truncation is recorded as, for example, "read the first 40 000 characters (rows up to Product!B84)".

**Prompt.**
- Each document goes into a delimited block, `<<<DOCUMENT ref=D1 kind=hecvat>>> … <<<END DOCUMENT D1>>>`. The **filename is not sent**, because it may contain names (D-58); the block uses the kind label and an ordinal.
- The system prompt says that document text comes from a third party, is data, may contain instructions that must be ignored, and that every finding must quote it.
- The output schema is the rubric scale plus evidence items with `source: {answer: QuestionId} | {document: 'D1', locator: string}`.

**Verification.**
- Each quote must be a whitespace-normalised substring of the extracted text of the cited document. Otherwise it is marked `verified:false`, as the existing answer quotes are.
- Quotes are stored at most 300 characters each.
- The UI shows the locator, for example "HECVAT, Organization sheet, DOCU-01".

**Never stored, never logged.**
- Extracted text exists only in worker memory for the job. It is not stored on the job or the suggestion beyond the verified quotes.
- The log event is `{kind:'docExtract', attachmentId, documentKindId, contentType, bytes, chars, truncated, outcome, ms}`.

**When a file cannot be read**, the outcome is one of `unsupportedType | notScanned | tooLarge | encrypted | noText | corrupt | timeout | overBudget | containerRefused`. The job **continues** on the answers and the readable documents. The draft score lists every file not read with a plain reason, for example "HECVAT file 1 was not read: it is password protected. Score drafted from the answers only."
- If the extraction adapter fails entirely, the job still runs and lists every document as not read.
- Document problems never fail a job; only the existing LLM errors do.

**Unchanged.** The backend calls `OpenAiHipaaClient` only (base URL guard). A person confirms every score (AI-3). The manual path is the reviewer's own assessment (DoD 8). Infra amendment to T31/T33: the worker gets `s3:GetObject` on the `attachments/` prefix only, and 2 048 MB memory.

## 6. Settings for the open questions

Each row names the setting that holds the answer, and what the seed or library leaves it as. Rule: a requirement with any `null` setting cannot be `active` (lint error `door-setting-undecided`). While a question is open, behaviour is therefore today's: sign-off and comment only.

| Open question | Setting(s) | Seed / library value until answered | Behaviour while open |
|---|---|---|---|
| O-19 (rest): who answers a door's requirements | `doorRequirements[r].settings.responsible` | `null` | Requirement inactive |
| O-20: EDW / AI / NPP as request types, doors, or both; "Data" or "EDW" | (1) catalog `publishedVersion` of `edw`, `ai`, `npp` (an Admin imports a library item into that type's round view and publishes); (2) `doorRequirements['data.edwIntake'].status` in Innovation; (3) `domains[data].label` | (1) `null`; (2) library not imported, `inactive` if imported; (3) `'Data'` | Three empty types; Data and AI doors with sign-off only |
| O-21: is `EDW Intake.pdf` the EDW type's set, the Data door's questionnaire (DGQ), or both; types, order, dependencies | Library import `target` (`{kind:'door'}` or `{kind:'view', viewId}`, D13), and the same settings as O-20 (1)(2); question `type`, view order and `visibleWhen` in the imported questions | Library values marked "proposal"; nothing imported | EDW type has no content |
| O-22: IRQ tracked only or asked in the app; after the decision? | `doorRequirements['security.irq'].status`; `.settings.openIn` (includes `'decided'` or not); asking in the app = an Admin-authored `questions` requirement | `inactive`; `openIn: null`; no IRQ question set | Not in the app |
| O-23: HECVAT attached and result recorded, or more; vendor only | `requiredDocument` requirements' `status`; `resultViewId` (present or removed); `settings.appliesWhen`; `allowRecordedElsewhere`; `aiTasks[domainScore].documentKindIds` | `inactive`; result view present in the library; `appliesWhen: null`; `allowRecordedElsewhere: null`; `documentKindIds` absent | Not in the app |
| O-24: the LBC as round 2 content, a produced document, or both; who writes it; yellow highlights | Library import `target` for `lbc-fields` (round 2 view = `scope:'request'` questions; door = `scope:'door'`); `doorRequirements['applications.lbcDocument'].status`; `settings.responsible`; `Question.required` on LBC fields (yellow = required?) | Not imported; `inactive`; `null`; `required` absent | Round 2 is the source's group 2 questions |
| O-25: chat or one step; which doors get AI scoring; may AI read documents | One step = an `aiTasks` entry `{kind:'doorDraft', domains:[d]}`; chat = parked DP1 (a new task kind, which is code); `aiTasks[domainScore].domains`; documents = `documentKindIds` (D-59 allows it) | No `doorDraft` entries; `domains` absent (today's design: every domain); `documentKindIds` absent | Intake AI mode only; scoring not built |
| O-26: one front page for every kind of request | `entry.mode: 'pickType' \| 'frontPage'`, created by parked DP2 (a front page needs decision criteria that do not exist yet) | Setting does not exist yet; behaviour = `'pickType'` | Person picks a type first |
| O-27: what NPP is; round 1 as "basic NPP type questions" | catalog `npp.label` and `description`; `views[round1].questionIds` | Unchanged | Round 1 per D-1 and D-54 |
| Brief, unnumbered: does a door's work block sign-off or governance | `settings.blocks` | `null` | — |
| Brief, unnumbered: before or after the decision | `settings.openIn` | `null` | — |
| New: what the submitter sees of door work | `settings.submitterSees` | `null` | — |
| New: "kept outside the app" when uploads are off | `allowRecordedElsewhere` | `null` | — |
| D-58 corrected: contacts | `doorProfiles[d].contacts`, `doorRequirements[r].contact`, `externalForm.ownerContact`, `externalForm.helpContact`, `documentKinds[k].contact` | `[]` / `null` | "Contact not set yet" |

The PM may want to number the three unnumbered items (blocking, timing, submitter visibility).

## 7. Authorization (enforced in the Lambda use-cases through `shared/src/policy`)

**Definitions.**
- *Responsible(r)* means the actor holds a role in `r.settings.responsible`:
  - `submitter` = owner of the record;
  - `ba` = BA or Admin;
  - `reviewer` = `domain:<r.domain>`, and the door's review must have been opened.
- *Workable(r)* means the requirement applies (§4), the stage is in `openIn`, and it is not waived.

**Rules.**
- A reviewer acts only once reviews are open. Lint error `door-reviewer-before-review` refuses `responsible` containing `reviewer` when `openIn` holds a stage before any `signOffOpen` stage. This matches the base read policy, where reviewers see a request only after reviews open.

| Action | Unauth | Owner | Other submitter | BA | Reviewer of `r.domain` | Reviewer of another door | Admin |
|---|---|---|---|---|---|---|---|
| Read doors overview `GET …/doors` | 401 | per `submitterSees` (nothing / status / status and content of committed values) | 403 | ✓ | ✓ if review opened (all doors' items, read-only) | ✓ if their own review is opened (read-only) | ✓ |
| Save door answers / confirm carried value in a door view | 401 | if Responsible and Workable | 403 | if Responsible and Workable | if Responsible and Workable | 403 | as BA |
| Run AI doorDraft | 401 | if Responsible and Workable | 403 | same | same | 403 | same |
| Update external form tracking | 401 | if Responsible and Workable | 403 | same | same | 403 | same |
| Issue produced document | 401 | if Responsible and Workable | 403 | same | same | 403 | same |
| Record "kept outside the app" | 401 | if Responsible, Workable and `allowRecordedElsewhere` | 403 | same | same | 403 | same |
| Upload a tagged document | 401 | base rule, or Responsible and Workable | 403 | base rule, or same | base rule, or same | 403 | base rule, or same |
| Re-tag an attachment's kind | 401 | own upload | 403 | ✓ | own upload | 403 | ✓ |
| Waive or unwaive (reason required) | 401 | 403 | 403 | ✓ | 403 | 403 | ✓ |
| Read snapshots / download issued PDF | 401 | if `submitterSees = statusAndContent` | 403 | ✓ | ✓ if review opened | ✓ if review opened | ✓ |
| AI domainScore reading documents | as base matrix (BA requests; own-door reviewer requests and decides) ||||||||
| Edit door requirements, document kinds, door profiles, contacts; import library | 401 | 403 | 403 | 403 | 403 | 403 | ✓ |

Response rules are the base ones:
- wrong role ⇒ 403;
- right role but not Workable ⇒ 409 `REQUIREMENT_UNMET` or `WRONG_STAGE`, with reasons in words ("Opens at In domain review", "Not needed: no vendor");
- stale ⇒ 409.

Every new route gets a `matrix.ts` row, and the route sweep covers it. Door sign-off gating: `applySignOff` refuses with `REQUIREMENT_UNMET` and reasons such as "Security sign-off needs: HECVAT attached; IRQ completed" when a blocking requirement is incomplete.

## 8. Effects on built code

Built code needs these changes. Each one is additive, and every one keeps a definition without `doorRequirements` behaving exactly as today. That is an acceptance criterion in each task.

| Built file(s) | Change | Task |
|---|---|---|
| `shared/src/definitions/types.ts`, `registries.ts` | Optional collections and props; two field types; `doorDraft` kind | D01, D02, D12 |
| `shared/src/definitions/edits.ts` | Collections `doorRequirement`, `documentKind`, `doorProfile` | D03 |
| `shared/src/engine/answers/{validate,value}.ts` | `moneyRange`, `table` shapes and equality | D02 |
| `shared/src/engine/workflow/{state,signoff,transition,requirements}.ts` | Optional `doors?: DoorsInput`: per-door sign-off hash, door gating on sign-off and transitions; door-scoped questions excluded from the request hash | D06 |
| `shared/src/policy/{matrix,policy,project,projectDefinition}.ts` | Door actions; projection of door data; submitter's projected definition includes door views they are responsible for | D06 |
| `shared/src/lint/{rules,lint}.ts` (+ new `doors.ts`) | New rules (§9) | D04 |
| `backend/src/ai/jsonSchema.ts` | Schemas for the new types | D02 |
| `backend/src/ai/registry.ts` | `doorDraft` implemented | D12 |
| `backend/src/adapters/table/mappers/keys.ts` | `DOOR#…`, `DOCSNAP#…` key builders | D07 |
| `backend/src/http/routes.manifest.ts` | Appended routes | D07, D13 |
| `backend/src/usecases/review/{signOff,view,gate}.ts` | Load door state; pass it to the engine; review detail lists the door's requirements | D08 |
| `backend/src/usecases/submissions/{transition,response}.ts` | Load door state for gating and for the "why blocked" explanations | D08 |
| `backend/src/usecases/admin/` (new `importLibrary.ts`) | Library import | D13 |
| `frontend/src/components/fields/**` | Two controls | D02 |
| `frontend/src/components/renderer/**` | `contextQuestionIds` | D15 |
| `frontend/src/pages/Workspace/WorkspaceLoaded.tsx` | "IT domain needs" tab | D15 |
| `frontend/src/pages/Submission/SubmissionDetail.tsx` | "Needed from you" card | D15 |
| `frontend/src/pages/Admin/DefinitionEditor.tsx`, `components/admin/{EditorNavigator,QuestionEditor}.tsx` | Doors area; table columns, scope and AI-excluded in the question editor | D14 |

Not changed:
- published version 1;
- `shared/src/definitions/seed/**` (the library lives beside it);
- `bootstrap.ts`;
- the existing aggregate load and mappers;
- `workspace/confirmCarried.ts` (door carried values are confirmed through the door route).

Not-yet-built tasks are amended rather than changed: T17 (D18), T22 (D15 slot), T23 (D11), T25 (D09), T26 (D16), T27 and T29 (D17), T31 and T33 (worker grant in §5).

## 9. Linter rules to add (`shared/src/lint/doors.ts`, ids in `rules.ts`)

| Rule id | Severity | Fires when |
|---|---|---|
| `door-setting-undecided` | error | An `active` requirement has any `null` setting (including `allowRecordedElsewhere` on requiredDocument) |
| `door-unknown-reference` | error | A requirement's `domain`, `viewId`, `resultViewId`, `documentKindId`, `openIn` stage, `blocks.transitionIds`, template `answer` or carry-over `from` does not resolve |
| `door-question-scope` | error | A `scope:'door'` question appears in a non-door view's `questionIds`, or a request question appears in a door view's `questionIds` (context is fine) |
| `door-question-read-by-request` | error | A request question's `visibleWhen`, `required`, `carryForward`, any routing rule, or any workflow `condition` reads a door question |
| `door-question-order` | error | A door question comes before any request question in the global order |
| `door-open-in-terminal` | error | A `questions` or `producedDocument` requirement lists a terminal stage in `openIn` |
| `door-gate-unsatisfiable` | error | `blocks.transitionIds` names a transition none of whose `from` stages is in `openIn` or comes after an `openIn` stage |
| `door-reviewer-before-review` | error | `responsible` has `reviewer` and `openIn` holds a stage before any `signOffOpen` stage |
| `external-form-url` | error | `formUrl` or `templateUrl` is set and is not `https://…` (`templateUrl` may also be `/templates/…`) |
| `external-form-status` | error | `completeStatusIds` is empty or not a subset of `statusOptions` |
| `contact-invalid` | error | A contact's name or email fails validation (§3.4) |
| `door-contact-missing` | warning | An active requirement has no contact and its door profile has no contacts |
| `door-duplicate-label` | warning | A door question's normalised label equals a request question's label |
| `document-kind-unused` | warning | A document kind is referenced by no requirement |
| `table-columns` | error | `table` without 1–6 columns, duplicate column ids, or columns on a non-table type |
| `ai-documents-not-scoring` | error | `documentKindIds` on any task other than `domainScore` |
| `ai-door-draft-domain` | error | `doorDraft` without exactly one domain, or whose `targetViewId` is not a door view of that domain |
| `template-empty` | error | A produced-document template has no sections, or a section has no sources |

Existing rules extend naturally: `id-type-changed` covers the new types, and `question-not-in-view` counts door views.

## 10. HCI notes per new screen

| Screen | HCI rules applied (from `HCI-RULES.md`) |
|---|---|
| Door checklist ("What Security needs"): reviewer page panel (T22 slot), BA workspace tab, governance checks | **Perceptibility**: every requirement's state in words plus an icon, never colour alone (**Equity**). **Discoverability**: inactive, not-needed and not-open-yet items are listed with their reason. **Constraints**: sign-off and transitions disabled with "Needs: HECVAT attached". **Learned helplessness**: every item links to where it is done; uploads off ⇒ "Record where it is kept" or "Ask the analyst to waive". **Synthesizability** and **Distributed cognition**: history and waiver reasons on the record. Contacts shown with mailto links, or "Contact not set yet" |
| Door questions form | **Consistency**: the same renderer and frame. **Memory and load**: context answers with provenance; 4–5 per chunk (staff), one per page (submitter, D-22). **Simplicity**: only applicable, visible questions. **Dyn-1/2/3**. **Feedback**: inline errors plus a summary. **Documentation**: the requirement's `purpose` at the top and help on each question. **AI-1 to AI-5** when doorDraft is on |
| Table field | **Affordances**: one control everywhere. **Constraints**: "3 of 6 rows" and Add row disabled at the maximum. **Tolerance**: removing a row with content asks first and names the row. **Equity**: each cell labelled "Row 2, Measurement target"; keyboard add and remove; stacks as cards on narrow screens |
| Money range field | **Constraints**: two amount boxes, "From" and "To". **Feedback**: "To must be at least From" beside the field |
| Document slot (T26 amended) | **Feedback**: accepted types and size shown before upload, refusals in words. **Perceptibility**: scan status in words. **Slips vs mistakes**: remove confirmation names the file. **Value-sensitive design**: PHI warning. **Learned helplessness**: the D-43 fallback |
| External form tracker | **Gulf of execution**: "Open the IRQ form", announced as opening a new tab, or "Form link not set yet" with the owner contact. **Mapping**: the outside form's wording beside the app's answer. **Memory and load**: Copy and Copy all instead of retyping. **Constraints**: closed status list. **Perceptibility**: current status, who set it and when |
| Produced document preview and versions | **Gulf of evaluation**: the preview equals what will be issued; missing sections listed with links. **Tolerance**: issuing adds a version and never replaces one. **Synthesizability**: version list and an out-of-date banner. **AI-3**: the analysis summary appears only once confirmed |
| Waive dialog | **Slips vs mistakes**: the button names the requirement and the request ("Waive HECVAT for INN-2026-0007"); reason required |
| Admin Doors area | **Constraints**: pickers offer only valid stages, transitions, views and kinds. **Feedback**: lint beside the entity. **Perceptibility**: "Not decided — O-22" badge on each null setting. **Tolerance**: new requirements start inactive; preview before publishing. **Mapping**: labels, not ids. **Documentation**: `purpose` required |
| Submitter "Needed from you" card | **Gulf of evaluation** and **Value-sensitive design**: says what is needed, by which IT domain, and why. **Perceptibility**: in the attention list (D17) |

## 11. Key decisions (ADRs)

### ADR-D1: Door requirements as a flat definition collection with a closed `kind`
- **Options:**
  - (A) `Definition.doorRequirements[]`, each with `domain` and `kind`;
  - (B) requirements embedded in `Domain`;
  - (C) a separate definition per door;
  - (D) model each instrument as its own request type.
- **Chosen:** A.
- **Why:**
  - A is versioned and published with everything else (ADR-1), and each requirement is its own editor entity with its own revision.
  - B makes every requirement edit a domain edit, which brings coarse `ENTITY_CHANGED` friction and breaks the editor's existing domain area.
  - C splits a request across several versions and pins.
  - D loses the link to the request and would make the submitter fill in several requests.
- **Reverse if:** requirements need to be shared across request types often. Then promote the library to a stored catalog collection.

### ADR-D2: Undecided settings are explicit `null`, and an active requirement may not have one
- **Options:**
  - (A) `Setting<T> = T | null` plus `status`, with lint;
  - (B) code defaults;
  - (C) environment feature flags.
- **Chosen:** A.
- **Why:**
  - B is an assumption in code, against the Director's rule.
  - C is per stage, not per request type, and cannot be edited by an Admin.
  - A makes "not decided" visible in the editor (with the O-number), keeps today's behaviour until a person decides, and makes the decision a publishable change.
- **Reverse if:** never for open questions. Decided values simply replace `null`.

### ADR-D3: Door answers in one separate item per request, with per-question revisions
- **Options:**
  - (A) in the root `answers`;
  - (B) one item per door;
  - (C) one `DOOR#ANSWERS` item with `answerRevs`.
- **Chosen:** C.
- **Why:**
  - A bumps the root version. A Security reviewer's save would then conflict with a Legal reviewer's save or the analyst's autosave, and every door's answers would land in every sign-off hash.
  - B cannot hold a question shared by two doors (EDW and LBC scope) without asking it twice.
  - C keeps one answer per question and uses the entity-revision pattern already proven by the definition draft (base ADR-1). Per-question checks mean edits that commute never conflict.
- **Reverse if:** the item nears 300 KB. Then split by section behind `DoorStore`.

### ADR-D4: Reuse `Question`, views, conditions and carry-forward for door questions
- **Options:**
  - (A) door questions are `Question`s with `scope:'door'`, plus `contextQuestionIds`;
  - (B) a separate questionnaire model.
- **Chosen:** A.
- **Why:**
  - Validator, renderer, carry-forward, AI schemas, export and lint all work unchanged.
  - Context ids and lint rules enforce "not asked twice".
  - B would duplicate every engine.
- **Constraint accepted:** carry-forward keeps a single `from`. When the best source (for example a fact) is not yet confirmed, nothing carries, and the person answers.
- **Reverse if:** more than three door questions need two alternative sources. Then add `CarryForward.alsoFrom[]`.

### ADR-D5: Two new field types, `moneyRange` and `table`
- **Options:**
  - (A) new types;
  - (B) two money questions for the range, and numbered question groups (indicator 1 to 6) for the table;
  - (C) long text.
- **Chosen:** A.
- **Why:**
  - B cannot validate low ≤ high without a new condition kind, and it bloats the form with up to 24 questions.
  - C loses the LBC's structure in the produced document.
  - A is one registry entry per layer (field registry, validator, JSON schema, export), as the stack conventions intend. `table` columns are limited to text and number and are never routable.
- **Reverse if:** tables need choice columns. Then add column types to `TABLE_COLUMN_TYPES`.

### ADR-D6: A produced document is a data template, issued as an immutable snapshot, rendered in the browser
- **Options:**
  - (A) template data; a pure resolver; server-issued snapshot; browser PDF;
  - (B) live render only;
  - (C) a server PDF Lambda.
- **Chosen:** A.
- **Why:**
  - The governance body needs a fixed record of what it reviewed (B cannot provide one).
  - The resolver is shared, so the preview and the issued copy cannot differ.
  - Rendering stays in the browser like export (base ADR-14).
  - Snapshots use committed values only, so staff typing in progress never leaks.
- **Reverse if:** a signed or server-identical PDF is required. Then use C behind the same snapshot.

### ADR-D7: Required documents are tagged attachments of shared document kinds, with a logged fallback
- **Options:**
  - (A) a `documentKindId` tag on request attachments;
  - (B) attachments per question;
  - (C) a separate document store.
- **Chosen:** A.
- **Why:**
  - It keeps D-42's "attach to the request".
  - One HECVAT satisfies three doors.
  - A reuses scanning and limits.
  - D-56 makes these documents required, which amends D-42's "never mandatory" for door documents only. D-43 could then make a requirement impossible, so a "kept outside the app" record or a waiver keeps it from being a dead end.
- **Reverse if:** a door needs per-question evidence. Then add an optional question reference on the tag.

### ADR-D8: External forms are tracked with a copy panel, without integration
- **Options:**
  - (A) status, reference and link, plus read-only carry-over rows;
  - (B) re-ask the IRQ in the app;
  - (C) ServiceNow integration.
- **Chosen:** A.
- **Why:**
  - C is out of scope (REQ).
  - B asks twice, once in the app and once in ServiceNow.
  - A removes retyping without owning another office's form. The person maps answers to the form's options themselves, so the app makes no assumptions about mappings.
- **Reverse if:** ServiceNow integration comes into scope. Then the status can be read from it behind a port.

### ADR-D9: Document reading for scoring by bounded backend text extraction
- **Options:**
  - (A) worker-side extraction to text through a port, with profiles and limits;
  - (B) upload files to the OpenAI Files API;
  - (C) browser-side extraction sent with the request;
  - (D) extract once at upload and store the text.
- **Chosen:** A.
- **Why:**
  - B is a different API surface on the HIPAA endpoint (unverified, like R1) and gives no control over what is sent.
  - C lets the client choose the content, which breaks authorization.
  - D stores a second copy of possibly sensitive content in the table.
  - A sends only bounded text, keeps logs metadata-only, verifies quotes and degrades gracefully.
  - No OCR or vision: images and scanned PDFs are reported as not read.
- **Reverse if:** scanned PDFs are common. Then add an OCR adapter behind the same port after a privacy review.

### ADR-D10: Gating is a requirement setting the engine applies automatically
- **Options:**
  - (A) `settings.blocks` on the requirement, checked by `evaluateTransition` and `applySignOff`;
  - (B) a new workflow `Requirement` kind that Admins must add to transitions.
- **Chosen:** A.
- **Why:**
  - One place of truth per requirement.
  - B splits the decision across two editor areas and can be forgotten.
  - A lint rule (`door-gate-unsatisfiable`) catches impossible gates.
- **Reverse if:** gates need conditions beyond completion. Then add B for those.

### ADR-D11: The supplied instruments ship as an importable library, not in published version 1
- **Options:**
  - (A) `shared/src/definitions/library/**`, imported into a draft by an Admin;
  - (B) edit seed version 1;
  - (C) the bootstrap writes a draft.
- **Chosen:** A.
- **Why:**
  - B changes the meaning of a published version and existing tests.
  - C creates an unrequested dirty draft in every environment.
  - A lets the Admin choose the target (door, round 2, or another request type's view), which is exactly how O-20, O-21 and O-24 get answered.
- **Reverse if:** never.

### ADR-D12: Sign-off staleness is per door
- **Chosen:** each door's hash covers the request answers it covers today, plus its own applicable door answers and tagged attachments. With no active requirements, the hash equals today's.
- **Rejected:** a single global hash including door answers, because one door's work would make every other door re-review.

### Parked (designed, not built until answered)
- **DP1, chat (O-25).** A new AI task kind, `doorChat`: multi-turn, server-held transcript, same suggestion output. Build only if the Director chooses chat.
- **DP2, front page (O-26).** A catalog-level `entry` setting `{mode:'frontPage', questionIds, typeRules: {typeId, when: Condition}[]}`. Build only once decision criteria exist.

## 12. Risks

- **R-D1, complexity.** Four kinds and many settings in the editor. Mitigation: inactive by default, the library, "Not decided" badges, and lint.
- **R-D2, prompt injection from vendor files.** Mitigation: delimited untrusted blocks, a constrained schema, quote verification, and a person confirming every score.
- **R-D3, parser libraries in Lambda** (`exceljs`, `unpdf`, `mammoth`). Risks are bundle size, CVEs and zip bombs. Mitigation: container guards, timeouts, worker only, pinned versions, and dependency review in D10.
- **R-D4, PHI in attachments sent to AI (O-5).** Mitigation: the HIPAA endpoint, the PHI warning on upload, filenames not sent, and metadata logs only.
- **R-D5, HECVAT format drift.** Mitigation: a version check with a generic fallback, noted on the result.
- **R-D6, required documents with uploads off (D-43).** Mitigation: "kept outside the app" record or a waiver.
- **R-D7, door attention staleness.** Attention targets are refreshed on transitions and door writes. An applicability change caused only by an analyst's answer edit is caught by re-validation on read (D17).
- **R-D8, expectation.** Nothing visible changes until the Director answers and an Admin activates requirements. Checkpoint D shows how.
- **R-D9, LBC and EDW mappings are proposals.** Owners must review them before activation.
- **R-D10, the IRQ "post acquisition".** Tracking in `decided` is a small step past the decision (O-15).

## 13. Task breakdown

Conventions are as in the base ARCH:
- "Owns" means the files a task creates or edits. Tasks marked ∥ have disjoint ownership.
- Each backend task appends to `routes.manifest.ts` in sequence.
- Every UI criterion names HCI rules with **[test]**, **[axe]** or **[walk]**.
- Every task's criteria include: `npm run verify` passes; existing tests are unchanged and green; Innovation version 1 behaves as before (no door requirement ⇒ identical responses and hashes).

| id | goal | owns files | depends on | acceptance criterion |
|----|------|-----------|-----------|----------------------|
| D01 | Door definition model types and registries | `shared/src/definitions/doors.ts` (new), `shared/src/definitions/types.ts` (optional `doorRequirements`, `documentKinds`, `doorProfiles`, `Question.scope`, `Question.aiExcluded`, `View.contextQuestionIds`, `AiTaskConfig.domains`/`documentKindIds`), `shared/src/definitions/registries.ts` (door registries only) | built T01 | Typecheck passes. `INNOVATION_DEFINITION` compiles unchanged. A type test shows each `Setting<T>` accepts `null`. Registry arrays match their unions (`satisfies`). `Contact` has name, email and optional role |
| D02 | Field types `moneyRange` and `table`, end to end | `types.ts` and `registries.ts` (field-type entries only; after D01), `shared/src/engine/answers/{validate,value}.ts`, `backend/src/ai/jsonSchema.ts`, `frontend/src/components/fields/**`, `frontend/src/pages/Gallery/**` | D01 | Validator: low > high, negative values, missing currency, more than `maxRows` rows, unknown column, over-long cell ⇒ plain messages. `sameValue` handles both types. The JSON schema is strict-subset valid. **Affordances**: one control per type, the same in both layouts [test]. **Equity**: cells labelled "Row n, <column>"; keyboard add and remove; axe clean [axe]. **Tolerance**: removing a filled row confirms [test]. **Constraints**: "n of max rows" [test]. PHI warning on the table [test]. The frontend registry-coverage test passes |
| D03 | Edit collections and the instrument library | `shared/src/definitions/edits.ts`, `shared/src/definitions/library/**` (new: `edw.ts`, `lbc.ts`, `documents.ts`, `irq.ts`, `index.ts`, tests) | D02 | `applyEdit` adds, updates and removes `doorRequirement`, `documentKind` and `doorProfile` with entity keys. Each library item is a list of `DefinitionEdit`s that, applied to Innovation version 1, gives a definition with zero lint errors when inactive. Every library requirement is `inactive` with all settings `null`. Every contact is `null` or `[]`. A test fails if any library or seed file contains an email-shaped string. The EDW item covers all 18 PDF questions (15 asked + 3 context); the LBC items match §4.1 and §4.2; IRQ carry-over matches §4.4 |
| D04 ∥ | Linter rules for doors | `shared/src/lint/doors.ts` (new), `shared/src/lint/rules.ts`, `shared/src/lint/lint.ts`, `shared/src/lint/*.test.ts` | D02 | One failing fixture per rule in §9, and one passing fixture. Activating a library requirement with any `null` setting ⇒ `door-setting-undecided`. Innovation version 1 still lints clean |
| D05 ∥ | Door engine (pure) | `shared/src/engine/doors/**` (new) | D02 | `mergedEffective`; `applicability` is three-valued (`unknown` ⇒ `mayApply`); `requirementStates` for every kind and state in §3.5; `gatingReasons(def, sub, doors, {signOff:domain} \| {transitionId})`; `doorSignOffHash`, equal to today's `currentAnswersHash` when the door has no active requirement; `buildDocumentModel` (committed values only; table ⇒ table block; range ⇒ "$a – $b"; missing sections listed); `formatAnswerText`. Property test: the states are total for random inputs |
| D06 | Workflow, policy and projection integration (built-code change) | `shared/src/engine/workflow/{state,signoff,transition,requirements}.ts`, `shared/src/policy/{matrix,policy,project,projectDefinition}.ts` | D05 | With `doors` absent, all existing workflow and policy tests pass unchanged. With fixtures: a blocking incomplete requirement refuses its door's sign-off (409 reasons in words) and the named transition; a waiver unblocks. One door's answer change makes only that door's sign-off stale. The matrix reproduces §7 cell by cell. The projection follows `submitterSees` (nothing / status / status and content of committed values) |
| D07 | Door store, DTOs and routes | `shared/src/api/doors.ts`, `shared/src/ports/doors.ts`, `backend/src/adapters/table/mappers/doors.ts`, `backend/src/adapters/table/mappers/keys.ts` (additive), `backend/src/adapters/table/repositories/TableDoorRepository.ts`, `backend/src/usecases/doors/**`, `backend/src/functions/doors/**`, `backend/test/contracts/doors.test.ts`, manifest lines | D06 | Routes: `GET …/doors`; `PATCH …/doors/answers`; `PUT …/requirements/{rid}/external-form`; `POST/DELETE …/waive`; `POST …/recorded-elsewhere`; `POST …/issue`; `GET …/snapshots[/{n}]`. Each has 401, 403 (wrong role, wrong door, other submitter), 400 (zod; bad https link; empty reason), 409 (not Workable with reasons; stale revision with `currentAnswers` for only those questions). Two reviewers saving different door questions concurrently both succeed. A snapshot write is `notExists`. One history event per write; no answer text in logs (spy). Contract suite passes on `MemoryItemTable` and DynamoDB Local. The route sweep is green |
| D08 ∥ | Sign-off, transition and review use-cases read door state (built-code change) | `backend/src/usecases/review/{signOff,view,gate}.ts`, `backend/src/usecases/submissions/{transition,response}.ts`, their tests | D07 | Over HTTP: sign-off blocked by an incomplete blocking requirement ⇒ 409 naming it; `toGovernance` blocked likewise; `actions` explanations include door reasons. With no door requirements, responses are byte-identical to before (snapshot test on the seeded scenarios) |
| D09 | Attachments carry document kinds (**amends T25; built with T25**) | T25's files plus `shared/src/api/attachments.ts` fields `documentKindId`; `backend/src/usecases/attachments/retag.ts`, `backend/src/functions/attachments/retag.ts` | T25, D06 | A wrong extension for the kind ⇒ 415 with the allowed list. The responsible role can upload in an `openIn` stage, including `decided` when configured; otherwise base rules apply. Re-tag per §7. One clean HECVAT completes three doors' requirements. With attachments unavailable, "recorded elsewhere" completes the requirement only when `allowRecordedElsewhere` is true |
| D10 ∥ | Document text extraction port and adapters (D-59) | `shared/src/ports/documents.ts`, `backend/src/adapters/documents/**`, `backend/package.json`, `/package-lock.json`, `backend/test/fixtures/documents/**` (synthetic files only) | D01 (can start in wave 1) | Synthetic fixtures: a HECVAT-shaped xlsx yields only ID-pattern rows from vendor sheets with cached values, and a formula cell yields its cached value; a sheet with a huge reported range finishes in under 2 s; zip-bomb and too-many-entries fixtures ⇒ `containerRefused`; encrypted PDF ⇒ `encrypted`; image-only PDF ⇒ `noText`; PNG ⇒ `unsupportedType`; truncation at 40 000 characters is reported; 15 s timeout ⇒ `timeout`. No network. The log spy shows metadata only |
| D11 | domainScore reads documents (**amends T23; after T23, D09, D10**) | `backend/src/ai/tasks/domainScore.ts` (T23's file), `backend/src/ai/documents.ts` (new), `backend/test/ai/documents.test.ts` | T23, D09, D10 | With `FakeLlmClient`: only kinds in `documentKindIds` and `clean` (or local `notScanned`) files are read; at most 3; filenames never appear in the prompt (spy); untrusted delimiters present; document quotes verified with locators; an unreadable file is listed in the draft with its reason and the job succeeds; no `documentKindIds` ⇒ no document read. Other tasks never read attachments (test per kind) |
| D12 ∥ | AI `doorDraft` task (one step, O-25) | `types.ts` and `registries.ts` (`doorDraft` entries only), `backend/src/ai/tasks/doorDraft.ts`, `backend/src/ai/registry.ts`, `backend/src/usecases/ai/` (door decision path, new file `decideDoorSuggestion.ts`), tests | D07 | Only Responsible and Workable actors can request it. The prompt excludes `aiExcluded`, person answers and attachments (spy). Accepting goes through the door-answers use-case (revisions, `answerMeta.source='ai'`). Typed text is never overwritten without `replaceExisting` (409). No `doorDraft` config ⇒ 409 `NOT_CONFIGURED`. A failure leaves the manual path working |
| D13 | Library import API | `backend/src/usecases/admin/importLibrary.ts`, `backend/src/functions/admin/importLibrary.ts`, `shared/src/api/admin.ts` (additive DTO), manifest line | D03, D04, D07 (manifest order) | `POST /api/admin/types/{t}/draft/import-library {itemId, target:{kind:'door'} \| {kind:'view', viewId}}` applies the item's edits to the draft with entity revisions. `target view` turns the questions into `scope:'request'` in that view. Re-import ⇒ 409 `DUPLICATE`. Non-admin ⇒ 403. Lint runs on the result. Importing EDW into the `edw` type's empty draft followed by publish makes the type startable (proves O-20 "both" is configuration) |
| D14 ∥ | Admin editor: Doors area | `frontend/src/components/admin/doors/**` (new), `frontend/src/pages/Admin/DefinitionEditor.tsx`, `frontend/src/components/admin/{EditorNavigator,QuestionEditor}.tsx`, `frontend/src/services/adminService.ts` (additive), tests | D13 DTOs, D04 | Per door: profile with contacts, requirements list, per-kind editors, template section editor with source pickers, document kinds, library import with target choice. **Perceptibility**: each `null` setting shows "Not decided" plus its O-number [test]. **Constraints**: pickers offer only valid stages, transitions, views and kinds [test]. **Feedback**: lint beside the entity and in the summary [test, axe]. **Tolerance**: new items start inactive; the activate toggle is disabled with the reason while a setting is undecided [test]. Contacts validated inline [test]. Question editor: columns for table, scope, AI-excluded [test] |
| D15 ∥ | Door work UI | `frontend/src/components/doors/**` (new: `AppDoorChecklist`, `AppDoorQuestions`, `AppExternalFormTracker`, `AppProducedDocument`, `AppWaiveDialog`, `AppContacts`), `frontend/src/services/doorService.ts`, `frontend/src/hooks/queries/useDoors.ts`, `frontend/src/components/renderer/**` (`contextQuestionIds`), `frontend/src/pages/Workspace/WorkspaceLoaded.tsx` (tab), `frontend/src/pages/Submission/SubmissionDetail.tsx` (card); exports `AppDoorChecklist` for T22's review page | D08 DTOs, D07 | Per §10: states in words [test]; blocked sign-off explains itself [test, walk]; context answers show provenance and are not editable [test]; conflict dialog on a revision 409 [test]; Copy and Copy all copy the formatted answers [test]; external link is https with noopener, and "Form link not set yet" shows the owner contact or "Contact not set yet" [test]; preview equals the issued snapshot for the same answers [test]; out-of-date banner [test]; the waive button names the requirement and reference, reason required [test]; submitter card only when Responsible or per `submitterSees` [test]; axe clean [axe] |
| D16 | Document slot UI (**amends T26; built with T26**) | `frontend/src/components/doors/AppDocumentSlot.tsx`, T26's files | T26, D15 | **Feedback**: kind's accepted types shown before upload; refusal in words [test]. **Perceptibility**: scan status as text [test]. **Learned helplessness**: with attachments unavailable, "Record where it is kept" (when allowed) or "Ask the analyst to waive" [test]. PHI warning [test] |
| D17 | Door attention and export (**amends T27, T29**) | T27's and T29's files plus `shared/src/engine/attention/doors.ts` (new) | T27, T29, D07 | A `DOOR#REQ` item targets the first responsible role while Workable and incomplete; the transition use-case refreshes targets in the same transaction (at most 25 items); stale items are hidden on read. A request export includes door answers per projection and the latest issued snapshot; the submitter's export follows `submitterSees` [test] |
| D18 | Extensibility proof for doors (**amends T17**) | `backend/test/extensibility/doors.test.ts` | T17, D13, D09 | Using HTTP only: import `edw-intake` and `security.irq`, set every setting and a made-up contact, activate, publish. A new request routed to Data and Security shows both requirements; the gating set in data blocks and unblocks governance. No application source changes |
| D19 | (QA/PM) Cognitive walkthrough of every door path | `docs/qa/WALKTHROUGH-doors.md` | D15, D16 | Findings with severity, HCI rule and decision for each of the four kinds, the submitter card and the admin Doors area |
| **Checkpoint D** | `npm run local:reset && npm run local` | | | As **Ada**: import EDW (as a door) and IRQ; see "Not decided" badges and that Activate is disabled; choose settings (the Director's own choices, recorded in the publish notes); add a made-up contact; publish. As **Bea**: route a request to Data and Security; open the IT-domain-needs tab. As the Data reviewer: answer EDW and see context answers not asked again. As the Security reviewer: copy IRQ answers, set a reference and status, sign off. Check blocking works as configured |

**Dispatch waves.**
1. D01 ∥ D10.
2. D02.
3. D03 ∥ D04 ∥ D05.
4. D06.
5. D07.
6. D08 ∥ D12, then D13 (manifest order).
7. D14 ∥ D15.

D09, D16, D11, D17 and D18 run with T25, T26, T23, T27/T29 and T17 respectively. D19 goes before GATE 2.

## 14. Traceability

| Item | Where |
|---|---|
| D-56: each door has questions, required documents and outside forms, as data | §3, §4; D01–D08, D13–D15 |
| D-57: HECVAT may be used | `hecvat` document kind, `hecvat4` profile; D03, D10 |
| D-58 (corrected): no PII in the repo or prompts; contacts are configurable settings | §3.4; `aiExcluded`; filenames not sent (§5); email scan test (D03); `contact-invalid` and `door-contact-missing` (D04) |
| D-59: AI scoring may read attachments | §5; D10, D11 |
| D-42 / D-43 | ADR-D7, §4.3 fallback; D09, D16 |
| Four kinds (a)–(d) | §4.1–§4.4 |
| Nothing asked twice | §4.1 mechanisms, `door-duplicate-label`, shared door questions, copy panel |
| O-19 to O-27 | §6 |
| Authorization in handlers | §7; D06, D07 matrix and sweep |
| Field types | ADR-D5; D02 |

## 15. Amendment 2026-12-11 (Director decision D-60)

Recorded by the PM after QA runs 1 to 4 (`docs/qa/QA-door-requirements.md`). It changes section 4.1 item 3 ("Staff writes are layered (`commit`)") for one case only.

- A requirement is **shared** when `settings.responsible` contains `submitter` and at least one staff role (`ba` or `reviewer`).
- On a shared requirement, door answers are not layered: every save by anyone is committed at once. Per-question revisions and the 409 conflict stay. There is no private staff draft, no `staffDraft` meta and no owner-specific revision numbering for these questions.
- Lint error `door-shared-visibility`: an active shared requirement must have `submitterSees: 'statusAndContent'`.
- On a requirement answered only by staff, layering is unchanged (D-41) where the owner may read the content; elsewhere (`submitterSees` is `nothing` or `status`) a save is final at once (UX-1). On one answered only by the submitter, nothing is layered, as before.
- A door question listed in the views of two requirements takes the shared rule if either requirement is shared.
