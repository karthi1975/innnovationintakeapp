// Types for the workflow engine (ARCH "Workflow (Innovation seed)" and "Data model: Submission root").
// The submission aggregate is the ports' minimal `SubmissionAggregate` plus the fields this engine and the
// submitter projection need. The ports builder's type has only `extra` for those; the orchestrator reconciles.
import type {
  AnswerValue,
  Definition,
  DomainId,
  QuestionId,
  StageId,
  Transition,
} from '../../definitions/types.ts';
import type { DomainReview, IsoTimestamp, SubmissionAggregate } from '../../ports/models.ts';
import type { FollowUpQuestion } from '../answers/types.ts';
import type { DomainRoutingResult, RoutingDecision } from '../routing/types.ts';

/** What the engine reads from a definition. A full `Definition` satisfies it. */
export type WorkflowEngineDef = Pick<Definition, 'questions' | 'views' | 'domains' | 'routing' | 'workflow'>;

export interface PersonStamp {
  oid: string;
  name: string;
}

/** Request-scoped follow-up as stored on the submission (D-40). */
export interface StoredFollowUp extends FollowUpQuestion {
  status: 'approved' | 'sent' | 'answered' | 'withdrawn';
}

export interface MisrouteFlag {
  id: string;
  domain: DomainId;
  reason: string;
  by: PersonStamp;
  at: IsoTimestamp;
  status: 'open' | 'resolved';
  resolution?: { kind: 'remove' | 'keep'; reason: string; by: PersonStamp; at: IsoTimestamp };
}

/** Domain review with the fields beyond the ports' minimal shape. */
export interface DomainReviewState extends DomainReview {
  signedOffByOid?: string;
  withdrawal?: { reason: string; by: PersonStamp; at: IsoTimestamp };
  /** Score draft until `confirmedBy` is set (D-49). */
  assessment?: { score: number; rationale: string; rubricId: string; confirmedBy?: string };
  /** Set by the `closeDomainReviews` effect. */
  closedAt?: IsoTimestamp;
}

export interface VisibleAnswer {
  value: AnswerValue;
  publishedAt: IsoTimestamp;
  by?: string;
}

export interface AnswerMetaEntry {
  /** e.g. 'ai' for an accepted AI suggestion, 'carriedConfirmed' for a confirmed carried-forward value (D-13). */
  source?: string;
  /** `source: 'ai'` only: whether the person kept the suggestion as it was or saved their own wording instead. */
  aiDecision?: 'accepted' | 'edited';
  pendingPublish?: boolean;
  /** `carriedConfirmed` only: the source question's value when the BA confirmed (the carry-forward engine compares it later). */
  carriedFrom?: AnswerValue;
  /** `carriedConfirmed` with a `describeFrom` mapping only: the description text carried when the BA confirmed (D-54). */
  carriedDescribeFrom?: string;
  /** `carriedConfirmed` only: which question it was carried from, who confirmed it and when (D-13). */
  carriedFromQuestionId?: QuestionId;
  confirmedBy?: string;
  confirmedAt?: IsoTimestamp;
}

export interface InfoRequest {
  message: string;
  askedQuestionIds: QuestionId[];
  followUpIds: string[];
  by: PersonStamp;
  at: IsoTimestamp;
}

export interface RoutingSnapshot {
  results: DomainRoutingResult[];
  computedAt: IsoTimestamp;
}

/** Fields of the submission root beyond the ports' minimal aggregate. */
export interface WorkflowExtras {
  followUps: StoredFollowUp[];
  visibleAnswers: Record<QuestionId, VisibleAnswer>;
  answerMeta?: Record<QuestionId, AnswerMetaEntry>;
  routing?: RoutingSnapshot;
  manualDecisions?: Record<DomainId, RoutingDecision>;
  overrides?: Record<DomainId, RoutingDecision>;
  /** Loaded with the aggregate by the caller (flags are separate items). */
  misrouteFlags: MisrouteFlag[];
  infoRequest?: InfoRequest;
  disqualification?: { reason: string; by: PersonStamp; at: IsoTimestamp };
  committeeSummary?: { text: string; confirmedBy?: string; confirmedAt?: IsoTimestamp };
  decisionSeenAt?: IsoTimestamp;
  domainReviews: DomainReviewState[];
}

export type WorkflowSubmission = Omit<SubmissionAggregate, 'domainReviews'> & WorkflowExtras;

export interface TransitionInput {
  reason?: string | undefined;
}

export type TransitionCode = 'WRONG_ROLE' | 'WRONG_STAGE' | 'REQUIREMENT_UNMET' | 'REASON_REQUIRED';

/** Machine-readable `code` plus plain-language `reasons` (the UI shows them next to a disabled button). */
export interface Refusal<C extends string = TransitionCode> {
  allowed: false;
  code: C;
  reasons: string[];
}

export interface Allowed {
  allowed: true;
  transition: Transition;
  toStage: StageId;
}

export type TransitionDecision = Allowed | Refusal;

/** Values the pure functions cannot invent. */
export interface ApplyContext {
  now: IsoTimestamp;
  /** Id for the history event this application produces. */
  eventId: string;
  /** Required only when the transition has the `assignReference` effect. */
  reference?: string;
}
