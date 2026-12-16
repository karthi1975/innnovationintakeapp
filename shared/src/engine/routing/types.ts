// Routing engine input and output types (ARCH "Routing (Innovation seed)").
import type { AnswerValue, DomainId, QuestionId } from '../../definitions/types.ts';
import type { ExplainLeaf } from '../condition/evaluate.ts';

/** A hand decision (manual domain) or override (computed domain), always with a reason. */
export interface RoutingDecision {
  routed: boolean;
  reason: string;
  by?: string;
  at?: string;
  /** Present only on a decision the AI wrote (ARCH ai-routing-adds RA-2). Absent means a person decided it. */
  source?: 'ai';
  /** The three-part reason of an AI add: quotes, the AI sentence, the criterion. Only with `source: 'ai'`. */
  ai?: AiDecisionProvenance;
}

export interface AiDecisionProvenance {
  jobId: string;
  criterionId: string;
  /** What the model read (long). Kept for the record; people read `criterionShort`. */
  criterionText: string;
  /** What staff read as "why that routes here" (at most 90 characters). Absent on a record written before it existed. */
  criterionShort?: string;
  evidence: { quote: string; sourceQuestionId: QuestionId; sourceLabel: string }[];
  /** One sentence, written by AI. */
  inference: string;
  confidence: 'strong' | 'plain';
  /**
   * How the add's prerequisite (`DomainCriterion.requires`) was met: the routing answers, a surviving add for the required criterion in the
   * same reply, or the add's own verified words (`evidenceTerms`). Staff only; absent when the criterion requires nothing or on an older record.
   */
  prerequisiteBy?: 'answers' | 'add' | 'evidence';
}

/** What the engine reads from a definition: nothing else is needed. */
export interface RoutingDefinitionView {
  domains: readonly { id: DomainId; label: string }[];
  /** `options` (choice questions only) lets reasons print option labels instead of ids. */
  questions: readonly { id: QuestionId; label: string; options?: readonly { id: string; label: string }[] }[];
  routing: import('../../definitions/types.ts').RoutingDefinition;
  /** Only `routingConfirmation: 'none'` is read: the requester's answers route the request, so reasons are worded for the requester. */
  workflow?: { routingConfirmation?: 'required' | 'none' | undefined };
}

export interface RoutingInput {
  /** Effective answers (visibility is already applied by the caller). */
  answers: Readonly<Record<QuestionId, AnswerValue | undefined>>;
  /** BA decisions for manual domains. */
  manualDecisions?: Readonly<Record<DomainId, RoutingDecision | undefined>>;
  /** BA overrides; replace the computed result but never erase it. */
  overrides?: Readonly<Record<DomainId, RoutingDecision | undefined>>;
}

/** Why a routed domain was triggered: a firm answer, only Unsure answers, or the count of other domains. */
export type TriggerKind = 'needed' | 'toCheck' | 'alsoNeeded';

export type ComputedOutcome = 'routed' | 'notRouted' | 'undetermined' | 'awaitingDecision';

export interface DomainRoutingResult {
  domain: DomainId;
  domainLabel: string;
  mode: 'computed' | 'manual';
  pass: 1 | 2;
  /** What the rule says, before any override. Manual domains: awaitingDecision until decided. */
  computed: ComputedOutcome;
  /** Plain-language reason for `computed`; cites question labels. */
  reason: string;
  /** Leaves that decided (or failed to decide) the rule. */
  trace: ExplainLeaf[];
  /** Labels of the unanswered questions (or pending domains) the result is waiting on. */
  missingFacts: string[];
  /** Manual domains: the labels of the facts the BA should look at. */
  factLabels: string[];
  /** Manual domains: the notice shown to the BA. */
  notice?: string;
  manualDecision?: RoutingDecision;
  override?: RoutingDecision;
  /** The effective result: true routed, false not routed, null undetermined / awaiting. */
  final: boolean | null;
  /** Plain-language reason for `final` (override or decision text when one applies). */
  finalReason: string;
}

export interface RoutingResult {
  results: DomainRoutingResult[];
  /** Derived facts passed to pass 2, e.g. { 'routing.otherDomainsRouted': 2 }. Absent when unknown. */
  facts: Record<string, number>;
  routedDomains: DomainId[];
  /** Domains whose final result is still null (undetermined or awaiting a decision). */
  pendingDomains: DomainId[];
  /** True only when no domain is undetermined or awaiting a decision. */
  routingDetermined: boolean;
}

export interface ExampleOutcome {
  id: string;
  label: string;
  passed: boolean;
  /** Empty when passed; otherwise lines like "expected routed: a, b / got: a". */
  diff: string[];
}
