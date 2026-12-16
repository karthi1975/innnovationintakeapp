import type { DocumentKind, DocumentKindId, DoorProfile, DoorRequirement } from './doors.ts';

// Definition type model (ARCH "Definition type model"). Everything here is plain JSON data:
// no functions, no classes, no Dates. Definitions are stored in a database and edited by admins.

export type QuestionId = string;
export type OptionId = string;
export type SectionId = string;
export type ViewId = string;
export type StageId = string;
export type TransitionId = string;
export type DomainId = string;
export type TypeId = string;
/** Derived facts only, e.g. 'routing.otherDomainsRouted'. */
export type FactId = string;

/** Catalog entry, stored separately from definitions. */
export interface RequestType {
  id: TypeId;
  label: string;
  description: string;
  /** 2-4 letters, fixed after the first request (D-50). */
  referencePrefix: string;
  order: number;
  /** null: listed, cannot start. */
  publishedVersion: number | null;
}

/** One per request type per version. */
export interface Definition {
  typeId: TypeId;
  /** Assigned at publish; drafts carry basedOnVersion. */
  version: number;
  basedOnVersion?: number;
  sections: Section[];
  questions: Question[];
  views: View[];
  domains: Domain[];
  routing: RoutingDefinition;
  workflow: WorkflowDefinition;
  rubrics: Rubric[];
  aiTasks: AiTaskConfig[];
  /** Door instruments (ARCH-door-requirements §3.2); absent = []. */
  doorRequirements?: DoorRequirement[];
  documentKinds?: DocumentKind[];
  doorProfiles?: DoorProfile[];
  /** Retrieval corpora (ADR-A11): what may be indexed for similar requests, and who may retrieve it. Absent = no retrieval. */
  retrieval?: { corpora: RetrievalCorpusConfig[] };
}

/** One corpus the retrieval layer may index (ADR-A11). Documents are a later step; the requests corpus comes first. */
export interface RetrievalCorpusConfig {
  /** 'requests', or e.g. 'docs.security-standards' later. */
  id: string;
  kind: 'requests' | 'documents';
  /** requests: the indexed text questions. Lint: text type and passes `mayReachModel` (rule `retrieval-question-allowed`). */
  questionIds?: QuestionId[];
  /** documents: the published set (later). */
  documentSetId?: string;
  /** Who may retrieve from it. */
  audience: 'staff' | { domains: DomainId[] };
}

// Closed registries: the string unions are derived from the arrays in registries.ts.
export type FieldType =
  | 'shortText'
  | 'longText'
  | 'number'
  | 'money'
  | 'date'
  | 'singleChoice'
  | 'multiChoice'
  | 'yesNo'
  | 'yesNoDescribe'
  | 'person'
  | 'approvedSponsor'
  | 'moneyRange'
  | 'table';

export interface Section {
  id: SectionId;
  title: string;
  intro?: string;
  order: number;
}

export interface Option {
  id: OptionId;
  label: string;
  allowsOtherText?: boolean;
}

export interface QuestionConstraints {
  min?: number;
  max?: number;
  maxLength?: number;
  unit?: string;
  /** table only; default 10, max 20. */
  maxRows?: number;
}

export interface TableColumn {
  id: string;
  label: string;
  type: 'shortText' | 'longText' | 'number';
  maxLength?: number;
}

export interface Question {
  id: QuestionId;
  sectionId: SectionId;
  label: string;
  /** A name of at most 24 characters for the form's step bar, where the full `label` would not fit. */
  shortLabel?: string;
  /** "Why we ask" plus an example. */
  help?: string;
  /** One short line shown directly under the question, always visible (not folded away like `help`). */
  caption?: string;
  type: FieldType;
  /** Present iff singleChoice | multiChoice. */
  options?: Option[];
  /** Source groups (traceability). */
  groups: number[];
  /** May reference earlier questions only. */
  required?: boolean | Condition;
  visibleWhen?: Condition;
  constraints?: QuestionConstraints;
  /** 'paged' views: questions sharing a page. */
  pageGroup?: string;
  /** D-13, D-32. */
  carryForward?: CarryForward;
  source?: string;
  /** 'door' questions are stored in the door-answers item and may appear only in door views (lint). Absent = 'request'. */
  scope?: 'request' | 'door';
  /** Never placed in any AI prompt (D-58: names of people). */
  aiExcluded?: true;
  /**
   * Marks the question whose answer states the decision of a decided request (for example "Approved with conditions"). Staff see it as the
   * outcome of a past request in "Similar requests". At most one per definition, and a single-choice question (lint `outcome-question-valid`).
   * Absent everywhere = no outcome is shown.
   */
  decisionOutcome?: true;
  /**
   * How the `prefill` task treats this question (ADR-R10). Absent = today's behaviour.
   * `whenNotStated`: the option id stored as the suggestion (with no quote, marked not stated) when the model returns null or its
   * answer is dropped (not a listed option, no quote, quote not in the text). Must be one of this question's option ids.
   * `hint`: examples added to this question's line in the prompt.
   * `negativeOptions`: the options that do not route (answering one removes a domain). A suggestion of only these is kept only when its
   * quote holds an explicit negation; otherwise it becomes the `whenNotStated` suggestion. Absent = for a yes / no / unsure single choice, `no`.
   */
  ai?: { whenNotStated?: OptionId; hint?: string; negativeOptions?: OptionId[] };
  /**
   * Cue phrases (ADR-A8, C2 Check before Send): words in the requester's own text that suggest the answer `suggests`
   * (an option id of this question; for a yesNo question 'yes' or 'no'). Data only; a deterministic engine reads it.
   * Lint: `suggests` must route a domain and some other answer must not (rule `cue-suggests-routing`). Absent = no cues.
   */
  cues?: { phrases: string[]; suggests: OptionId };
  /** Present iff type === 'table'. 1-6 columns. */
  columns?: TableColumn[];
}

export type CarryForwardMap = 'identity' | 'toYesNoDescribe' | { when: Literal; value: AnswerValue }[];

/** Pre-fill from an earlier question; a person must confirm. Unmapped values do not carry. */
export interface CarryForward {
  from: QuestionId;
  map: CarryForwardMap;
  /**
   * `toYesNoDescribe` only (D-54): a text question whose answer becomes the description, so the target
   * is proposed with yes/no from `from` and the description from here. A hidden or blank answer adds none.
   */
  describeFrom?: QuestionId;
}

export interface MoneyAnswer {
  amount: number;
  currency: 'USD';
}
/** 0 <= low <= high. */
export interface MoneyRangeAnswer {
  low: number;
  high: number;
  currency: 'USD';
}
/** Rows keyed by column id. */
export interface TableAnswer {
  rows: Record<string, string | number>[];
}
export interface MultiChoiceAnswer {
  selected: OptionId[];
  other?: string;
}
export interface YesNoDescribeAnswer {
  value: boolean;
  describe?: string;
}
/** manual = "not checked against the directory" (D-33). */
export interface PersonAnswer {
  oid?: string;
  displayName: string;
  mail?: string;
  manual?: true;
  /** approvedSponsor answers: the chosen record's id and the snapshot taken when it was chosen. */
  sponsorId?: string;
  title?: string;
  department?: string;
}

export type AnswerValue =
  | string // shortText, longText, singleChoice (option id), date (ISO)
  | number // number
  | boolean // yesNo
  | MoneyAnswer
  | MoneyRangeAnswer
  | TableAnswer
  | MultiChoiceAnswer
  | YesNoDescribeAnswer
  | PersonAnswer;

// ── views and layout (ADR-12) ──

export interface PagedLayout {
  kind: 'paged';
  chunkBy: 'question' | 'pageGroup';
  outline: 'stepLabel';
  aiEntry: 'none' | 'freeText';
  /** Optional: what the step bar calls a page, by pageGroup (`chunkBy: 'pageGroup'`). Absent = the first question's short label. */
  pageLabels?: Record<string, string>;
  /** Optional: one line shown at the top of a page, by pageGroup, so a note that applies to every question there is said once. */
  pageNotes?: Record<string, string>;
}
export interface SectionedLayout {
  kind: 'sectioned';
  chunkSize: number;
  outline: 'side';
  context: ('earlierAnswers' | 'routing')[];
  density: 'comfortable' | 'compact';
  aiEntry: 'none' | 'inline';
}
/** Frontend only; backend and data model ignore it (ADR-12). */
export type LayoutSpec = PagedLayout | SectionedLayout;

export interface View {
  id: ViewId;
  title: string;
  /** Ordered. */
  questionIds: QuestionId[];
  /** Earlier answers shown read-only (memory and load). */
  contextViewIds?: ViewId[];
  /** Earlier answers with the same meaning, shown read-only with provenance instead of asked again. */
  contextQuestionIds?: QuestionId[];
  layout: LayoutSpec;
}

// ── condition language: visibility, required, computed routing, workflow requirements (ADR-2) ──

export type Ref = { answer: QuestionId } | { fact: FactId };
export type Literal = string | number | boolean;

export type ConditionBody =
  | { all: Condition[] }
  | { any: Condition[] }
  | { not: Condition }
  | { eq: [Ref, Literal] }
  | { in: [Ref, Literal[]] }
  | { includes: [Ref, OptionId] }
  | { gt: [Ref, number] }
  | { gte: [Ref, number] }
  | { lt: [Ref, number] }
  | { lte: [Ref, number] }
  | { answered: Ref }
  | { isTrue: Ref }
  | { const: boolean };

/** `label` is the human-readable reason text surfaced by `explain`. */
export type Condition = { label?: string } & ConditionBody;

// ── domains and routing ──

export interface Domain {
  /** Reviewer role is `domain:${id}`. */
  id: DomainId;
  label: string;
}

export interface ComputedDomainRouting {
  domain: DomainId;
  mode: 'computed';
  pass: 1 | 2;
  when: Condition;
  reason: string;
  reasonNotRouted: string;
  source: string;
}
/** BA records route / don't route plus a reason. */
export interface ManualDomainRouting {
  domain: DomainId;
  mode: 'manual';
  pass: 1;
  factIds: QuestionId[];
  notice: string;
  source: string;
}
export type DomainRouting = ComputedDomainRouting | ManualDomainRouting;

export interface DerivedFact {
  id: FactId;
  kind: 'countRoutedDomains';
  pass: 1;
}

export interface RoutingExample {
  id: string;
  label: string;
  answers: Record<QuestionId, AnswerValue>;
  manualDecisions?: Record<DomainId, boolean>;
  overrides?: Record<DomainId, boolean>;
  expectRouted: DomainId[];
  expectUndetermined?: DomainId[];
}

export interface RoutingDefinition {
  /** Exactly one per domain. */
  rules: DomainRouting[];
  derivedFacts: DerivedFact[];
  /** Executed by the linter at publish. */
  examples: RoutingExample[];
  /** Why a domain may be needed, chosen by id by the `routingAdds` AI task (ARCH-ai-routing-adds 3.1). Absent = that task cannot run (lint). */
  criteria?: DomainCriterion[];
}

/** A stated reason a domain is needed. The model names the id; the code maps it to `domains`. */
export interface DomainCriterion {
  /** Unique in the definition. */
  id: string;
  /** One or more pass-1 computed domains; several = a fixed rule that routes them together. Lint: never a pass-2 or manual domain. */
  domains: DomainId[];
  /** 1 to 240 characters; what the model reads. Staff never read it (they read `short`). */
  text: string;
  /** 1 to 90 characters, plain words; what the coordinator and the reviewer read as "why that routes here". Required when the definition has a `routingAdds` task. */
  short?: string;
  /** The routing questions this criterion stands for. Lint: each is read by the rule of at least one of its domains. */
  questionIds: QuestionId[];
  /** Default: a quote in a negated sentence is dropped. true where "not" is the evidence. */
  negationIsEvidence?: true;
  /**
   * Criterion ids this one presupposes. An add naming this criterion is valid only if, for each required criterion, the request's own
   * routing answers already establish it (any of its `questionIds` answered yes or unsure) or the same reply carries a surviving add for it.
   * Lint: each id exists, none is this criterion, no cycle.
   */
  requires?: string[];
  /**
   * Only meaningful on a criterion that another criterion `requires`. Plain lower-case words or phrases that show this criterion's subject in
   * a request's own words (for "personal information": patient, medical record...). An add that requires this criterion is also valid when one
   * of its surviving quotes, or the sentence that quote sits in, holds a term outside a negated clause (whole words, plural -s ignored).
   * Never a bare general word ("data", "records", "information", "staff", "users"). Lint: non-empty strings, at most 40, no repeats; a warning
   * when no other criterion requires this one.
   *
   * Not to be confused with `ownEvidenceTerms`: `evidenceTerms` establishes THIS criterion for the criteria that require it;
   * `ownEvidenceTerms` is what an add FOR this criterion must itself show.
   */
  evidenceTerms?: string[];
  /**
   * The criterion's OWN required evidence (not the same as `evidenceTerms`). Plain lower-case words or phrases. When present, an AI add for
   * this criterion is kept only if at least one surviving quote, or the sentence it sits in, holds one of these terms outside a negated clause
   * (whole words, plural -s ignored) and that sentence holds none of `ownCounterTerms`; otherwise it is dropped (`noOwnEvidence`).
   * For a criterion whose subject must be named in the words (an outside party), so that a prerequisite met by the answers cannot carry it alone.
   * Lint: same shape as `evidenceTerms` (non-empty, lower case, no repeats, at most 40).
   */
  ownEvidenceTerms?: string[];
  /**
   * Only with `ownEvidenceTerms`. Plain lower-case phrases that say the opposite ("only our own", "stays inside the university"). A quote whose
   * sentence holds one of them (whole words, as written) is not evidence for `ownEvidenceTerms`. Lint: same shape as `evidenceTerms`.
   */
  ownCounterTerms?: string[];
}

// ── workflow ──

/** 'submitter' = owner of the record. */
export type Role = 'submitter' | 'ba' | 'admin' | `domain:${DomainId}`;

export interface Stage {
  id: StageId;
  label: string;
  kind: 'draft' | 'active' | 'terminal';
  owner: Role | 'routedDomains';
  whatHappensNext: string;
  editable: { viewId: ViewId; roles: Role[] }[];
  signOffOpen?: boolean;
  queue: boolean;
}

export type Requirement =
  | { viewComplete: ViewId }
  | { routingDetermined: true }
  | { minRoutedDomains: number }
  | { allRoutedSignedOff: true }
  | { noOpenMisrouteFlags: true }
  | { followUpsAnswered: true }
  | { condition: Condition };

export type TransitionEffect = 'computeRouting' | 'openDomainReviews' | 'closeDomainReviews' | 'assignReference';

export interface Transition {
  id: TransitionId;
  label: string;
  from: StageId[];
  to: StageId | { previous: true };
  roles: Role[];
  requires: Requirement[];
  reason: 'none' | 'optional' | 'required';
  /** Projection is data, not code. */
  reasonVisibleToSubmitter: boolean;
  /** D-26: same actor, with a reason, until the next event. */
  undoable: boolean;
  /** Slip guard; names the submission. */
  confirm?: string;
  effects?: TransitionEffect[];
  /**
   * Optional alternative targets. After the effects (so routing is computed), the first branch whose requirements all
   * hold wins; when none does, the transition lands on `to`. Absent = `to` always.
   */
  branches?: TransitionBranch[];
}

export interface TransitionBranch {
  requires: Requirement[];
  to: StageId;
}

export interface WorkflowDefinition {
  initial: StageId;
  stages: Stage[];
  transitions: Transition[];
  /**
   * Whether an analyst must confirm routing before domain reviews open. Absent = 'required' (today's behaviour);
   * 'none' = no confirmation block, the rules route on their own.
   */
  routingConfirmation?: 'required' | 'none';
  /**
   * Stages in which the intake coordinator (and an admin) may ADD a domain to the routing, with a reason, and may do nothing else
   * to the routing (D-77, ADR-R7). Adding opens that domain's review at once; removing and every other change stay with the
   * stage the routing is normally changed in. Absent = no such stage.
   */
  routingAddStages?: StageId[];
}

// ── rubrics and AI tasks ──

export interface RubricCriterion {
  id: string;
  label: string;
  guidance: string;
  weight: number;
  evidenceQuestionIds: QuestionId[];
}
export interface Rubric {
  id: string;
  domain: DomainId | 'overall';
  /** D-5: 'sample' is labelled and never runs in deployed stages. */
  status: 'sample' | 'approved';
  scale: { min: number; max: number; anchors: Record<number, string> };
  criteria: RubricCriterion[];
}

export type AiTaskKind = 'prefill' | 'routingFacts' | 'domainScore' | 'committeeSummary' | 'followUps' | 'doorDraft' | 'routingAdds';

/** Configures an existing task kind; kinds and prompts are code. */
export interface AiTaskConfig {
  kind: AiTaskKind;
  roles: Role[];
  stages: StageId[];
  targetViewId?: ViewId;
  sourceViewIds: ViewId[];
  rubricId?: string;
  maxItems?: number;
  /** doorDraft: exactly one door. domainScore: which doors may run it (absent = every domain). */
  domains?: DomainId[];
  /** domainScore only (D-59): document kinds the score may read. Absent = none. */
  documentKindIds?: DocumentKindId[];
  /** prefill only (ADR-R10): replaces the first line of the system prompt. Absent = the default line, so the prompt is unchanged. */
  intro?: string;
  /**
   * prefill only (ADR-R10): the model call gets `attemptMs` per attempt and `retries` more attempts after a time-out, 429 or 5xx.
   * The job ends by attemptMs * (retries + 1) + back-off + 1250 ms at the latest (62 s for 30 s and 1). Absent = the client default.
   */
  deadline?: { attemptMs: number; retries: number };
  /**
   * prefill only (C2, IR-A16): what the run produces. Absent or 'suggestions' = proposed answers for the person to confirm (C1).
   * 'checks' = no suggestion at all: the run reads the requester's description and keeps only answers that would ADD a domain where
   * the requester answered one that removes a domain, as checks before Send. Lets the checks be on while suggested answers stay off.
   */
  output?: 'suggestions' | 'checks';
  /**
   * Retrieval for this task (ADR-A4): the corpus to draw past items from and how many (at most 3).
   * Lint: never on a task whose roles include the submitter (rule `retrieval-task-not-submitter`).
   */
  retrieval?: { corpusId: string; maxItems: number };
  /**
   * doorDraft only: 2 = the domain brief (ARCH-ai-assistance 2.4): drafted answers plus a short brief and, with past requests, comparisons.
   * Absent = version 1 (drafted answers only), exactly as before.
   */
  version?: 2;
  /**
   * committeeSummary only (ARCH-ai-assistance 2.5): true = the combined insights for governance (`committeeSummary@2`): points grouped by
   * domain and where the domains differ, instead of one prose summary. Absent = the prose summary, exactly as before.
   */
  insights?: boolean;
  /** routingAdds only (ARCH-ai-routing-adds 3.1): ids of the transitions after which the task runs. Lint: non-empty, each exists. */
  runAfter?: TransitionId[];
  /** routingAdds only: which configured model setting the task uses. Absent = the default setting. */
  modelSetting?: 'default' | 'alternate';
}
