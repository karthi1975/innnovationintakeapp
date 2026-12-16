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
  /** The analyst's help text under the question (T23). */
  help?: string;
  /** Why the AI proposed it: staff only. */
  rationale?: string;
  /** The AI proposal this came from and whether the analyst changed its wording (D-44: there is no other way to make one). */
  origin?: { suggestionId: string; jobId: string; model: string; promptVersion: string; editedByBa: boolean };
  approvedBy?: PersonStamp;
  approvedAt?: IsoTimestamp;
  /** Set when `requestInfo` sent it to the submitter. */
  sentAt?: IsoTimestamp;
}

/** One criterion of a score, as the AI rated it and as the reviewer confirmed it (T23). */
export interface ScoreCriterion {
  id: string;
  label: string;
  score: number;
  note: string;
  /** Copied word for word from the request text or from an attached document. */
  quote: string;
  /** Where the quote was found: an answer (its question's label) or a document (its name such as "HECVAT file 1", never the file name, and where in the file). */
  source?: { kind: 'answer'; label: string } | { kind: 'document'; ref: string; name: string; locator: string };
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
  /**
   * The score a reviewer confirmed (D-49). A draft is only an AI suggestion until then, so `confirmedBy` is present on every stored one.
   * `confirmedBy` is the reviewer's name, as `signedOffBy` is; the oid is kept beside it.
   */
  assessment?: {
    score: number;
    rationale: string;
    rubricId: string;
    confirmedBy?: string;
    confirmedByOid?: string;
    confirmedAt?: IsoTimestamp;
    /** True when the reviewer changed the AI's score or wording before confirming. */
    edited?: boolean;
    suggestionId?: string;
    criteria?: ScoreCriterion[];
    /** Hash of the answers when it was confirmed (the sign-off rule): a different hash now means it was confirmed before the answers changed. */
    answersHash?: string;
  };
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

/** A check before Send the requester kept (ARCH-ai-assistance 2.2). The quote is not stored: it is recomputed from the answers. Staff only. */
export interface CheckKept {
  questionId: QuestionId;
  /** The cue phrase that matched. */
  phrase: string;
  /** The requester's answer they kept (an option id, e.g. 'no'). */
  answer: string;
  at: IsoTimestamp;
  /** Who found it: the word layer (absent on older records) or the AI layer (C2, IR-A16). */
  raisedBy?: 'words' | 'ai';
  /** AI checks only: the requester's own sentence the AI quoted (the word layer's quote is recomputed, an AI quote cannot be). Staff only. */
  quote?: string;
  /** Set when the intake coordinator has dismissed the item; the record stays. */
  dismissedAt?: IsoTimestamp;
  /** Set when an automatic AI add closed it (ARCH ai-routing-adds 6.1); `dismissedAt` is set with it. Staff only. */
  closedByAi?: { domain: DomainId; at: IsoTimestamp };
}

export interface RoutingSnapshot {
  results: DomainRoutingResult[];
  computedAt: IsoTimestamp;
  /** The checks the requester kept when sending. Written at `submit`; never shown to the requester. */
  checkKept?: CheckKept[];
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
  /** The confirmed summary (D-49): stored only when an analyst confirms a draft, so `confirmedBy` is present on every stored one. */
  committeeSummary?: { text: string; confirmedBy?: string; confirmedAt?: IsoTimestamp; confirmedByOid?: string; edited?: boolean; suggestionId?: string; answersHash?: string };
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
