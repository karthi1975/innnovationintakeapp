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

export type AiTaskKind = 'prefill' | 'routingFacts' | 'domainScore' | 'committeeSummary' | 'followUps' | 'doorDraft';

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
}
