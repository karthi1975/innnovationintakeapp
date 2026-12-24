// Domain review and governance API (ARCH "API surface": domain queues, sign-off, withdraw, misroute flags,
// governance). Pure types: the server and the browser both import them, so a body can never drift from what
// the client parses.
//
// Who may call what (the Authorization matrix):
//   domain queue          a BA, an admin, or a reviewer of THAT domain (403 for a reviewer of another domain)
//   review page, assign,  a reviewer of that domain whose review is open on the request (a BA or admin may read it;
//   sign-off, withdraw,   only the reviewer writes). A reviewer never sees a request that is not routed to their
//   flag                  domain: 403.
//
// Versions. A review is its own item with its own `version`, apart from the request's. Sign-offs, withdrawals and
// "assign to me" are conditional on THE REVIEW'S version (`expectedVersion` below), so two reviewers of different
// domains never conflict with each other, while two writes to one review yield one success and one 409 with
// `error.currentVersion`. Moving the request to governance, going back and recording the decision use the
// request's version (`POST /api/submissions/{id}/transitions`, `TransitionRequest` in submissions.ts).
import type { DoorRequirementView } from './doors.ts';
import type { DomainId, QuestionId, StageId, TypeId } from '../definitions/types.ts';
import type { TriggerKind } from '../engine/routing/types.ts';
import type { IsoTimestamp } from '../ports/models.ts';
import type { CountedPagedResponse } from './common.ts';
import type { DomainState, MisrouteFlagView } from './workspace.ts';

/** The question that holds the governance body (D-4), answered when the BA sends the request to governance. */
export const GOVERNANCE_BODY_QUESTION_ID = 'gov.body';
/** The question that holds the decision (D-34, four outcomes since D-90). */
export const GOVERNANCE_DECISION_QUESTION_ID = 'gov.decision';

/** What the review item stores. */
export type ReviewStatus = 'awaiting' | 'signedOff' | 'needsReReview';
/** `stale`: signed off, but the answers changed after that, so the domain has to review again. */
export type ReviewDisplayStatus = ReviewStatus | 'stale';

export interface PersonStampView {
  oid?: string;
  name: string;
}

// ── domain queue ──

/**
 * GET /api/queues/{typeId}/domains/{domain}?status=awaiting&cursor&limit
 * The requests routed to one domain, oldest review first, one status at a time (default `awaiting`). `limit` is 1
 * to 50 (default 50). `total` is the number of requests with that status; `counts` has all three, for tab badges.
 * 403 for a reviewer of another domain, a submitter, or anyone else not allowed.
 */
export interface DomainQueueQuery {
  status?: ReviewStatus | undefined;
  cursor?: string | undefined;
  limit?: number | undefined;
}

export interface DomainQueueItem {
  id: string;
  typeId: TypeId;
  /** Absent only for a request that was never submitted. */
  reference?: string;
  title: string;
  submitterName: string;
  stage: { id: StageId; label: string };
  domain: DomainId;
  reviewStatus: ReviewDisplayStatus;
  /** Who took this review ("Assign to me", D-45). Not a lock. */
  assignee?: PersonStampView;
  assignedToMe: boolean;
  /** The review's own version: send it as `expectedVersion` to "Assign to me" without reading the review first. */
  version: number;
  /** When this domain was asked to review. */
  openedAt: IsoTimestamp;
  /** Whole days since then. */
  ageDays: number;
  /** Why this domain was routed, in words (D-48). Empty only if the routing result is missing. */
  routedReason: string;
  /** Who signed off and when, once signed. */
  signedOff?: { by: string; at: IsoTimestamp };
  updatedAt: IsoTimestamp;
  /**
   * Every IT domain routed on this request, this one included, and where each stands: names and states only, never who has a
   * review and never a flag. Absent when none is routed.
   */
  domains?: Omit<DomainState, 'assigneeName' | 'flagged'>[];
}

export interface DomainQueueResponse extends CountedPagedResponse<DomainQueueItem> {
  typeId: TypeId;
  domain: { id: DomainId; label: string };
  status: ReviewStatus;
  counts: Record<ReviewStatus, number>;
}

// ── the review page ──

/** Whether one thing can be done now, and if not why, in words (so a disabled button explains itself). */
export interface ReviewActionState {
  allowed: boolean;
  reasons: string[];
}

/** The sign-off action. `unmetRequirementIds` is sent only when requirements that block this sign-off are the whole reason it is refused: the ids are ones in `requirements`, in the order the reason names them. */
export interface SignOffActionState extends ReviewActionState {
  unmetRequirementIds?: string[];
}

/** One domain's progress as every reviewer of the request sees it ("Waiting for Security and Legal"). */
export interface ReviewPeerView {
  domain: DomainId;
  label: string;
  status: ReviewDisplayStatus;
  /** True when the AI added this domain (read-only "Other IT domains" mark). */
  addedByAi?: true;
  /** Names the reviewer who signed, once signed. */
  reviewer?: string;
  signedOffAt?: IsoTimestamp;
  comment?: string;
}

/** What the reviewer of an AI-added domain reads under "Why <Domain> was asked". */
export interface AiAddedView {
  evidence: { quote: string; sourceQuestionId: QuestionId; sourceLabel: string }[];
  /** One sentence, written by AI. */
  inference: string;
  /** Why that routes here, in a short plain sentence (the criterion's short form; never its long text). */
  criterionShort: string;
  confidence: 'strong' | 'plain';
}

/** GET /api/submissions/{id}/domains/{domain}: the review as the reviewer needs it. The request itself is `GET /api/submissions/{id}`. */
export interface DomainReviewDetail {
  submissionId: string;
  reference?: string;
  title: string;
  domain: DomainId;
  domainLabel: string;
  stage: { id: StageId; label: string };
  /** The review's own version. Send it as `expectedVersion` to sign off, withdraw or assign. */
  version: number;
  /** The request's version, for the request-level calls. */
  requestVersion: number;
  status: ReviewDisplayStatus;
  /** True once the review is closed: the domain was removed from the request, or the decision was recorded. */
  closed: boolean;
  /** Why this domain was routed, in words (D-48): shown first on the page. */
  routedReason: string;
  /**
   * `routedReason` as one line per held reason (two or more). Sent only when the lines, joined with a space, equal `routedReason`
   * exactly; absent for a decision by hand, an AI add, another request type or a label changed since. Same words, nothing stored.
   */
  routedReasons?: string[];
  /** The label for that reason: Needed, To check, Also needed, or changed by hand. Absent when the rule did not say. */
  routedKind?: TriggerKind | 'changedByHand' | 'addedByAi';
  /** Set when the AI added this domain: the evidence, the AI's sentence (written by AI), the criterion and the confidence. Reviewers of this domain only. */
  aiAdded?: AiAddedView;
  openedAt: IsoTimestamp;
  signedOff?: { by: string; at: IsoTimestamp; comment?: string };
  /** The last withdrawal, shown until the next sign-off. */
  withdrawal?: { reason: string; by: string; at: IsoTimestamp };
  assignee?: PersonStampView;
  assignedToMe: boolean;
  /** Every routed domain's progress, this one included. */
  peers: ReviewPeerView[];
  /** The flags this domain raised on the request (hidden from the submitter until resolved). */
  flags: MisrouteFlagView[];
  actions: {
    signOff: SignOffActionState;
    withdrawSignOff: ReviewActionState;
    flagMisrouted: ReviewActionState;
    assignToMe: ReviewActionState;
  };
  /** This door's requirements with their states in words. Present only when the request type has door requirements. */
  requirements?: DoorRequirementView[];
}

// ── writes ──

/**
 * POST /api/submissions/{id}/domains/{domain}/sign-off. Records this domain's decision against the answers as
 * they stand (a later change to the answers makes it `stale`). 403 for anyone but a reviewer of this domain; 409
 * `WRONG_STAGE` when sign-off is not open, `REQUIREMENT_UNMET` when already signed off on these answers or the
 * domain was not asked; 409 `CONFLICT` (with `currentVersion`) when the review changed.
 */
export interface SignOffRequest {
  comment?: string | undefined;
  /** The review's version (`DomainReviewDetail.version`). */
  expectedVersion: number;
}

/**
 * DELETE /api/submissions/{id}/domains/{domain}/sign-off (JSON body). Withdraws your own sign-off with a reason
 * (D-27) until the governance decision is recorded. 400 without a reason; 409 `WRONG_STAGE` after the decision.
 */
export interface WithdrawSignOffRequest {
  reason: string;
  expectedVersion: number;
}

/**
 * PUT /api/submissions/{id}/domains/{domain}/assignee. A reviewer of the domain takes the review (`oid` is their
 * own id) or lets it go (`null`). Does not lock: any reviewer of the domain can still act (D-45).
 */
export interface AssignReviewRequest {
  oid: string | null;
  expectedVersion: number;
}

export interface ReviewChangeResponse {
  review: DomainReviewDetail;
}

/**
 * POST /api/submissions/{id}/domains/{domain}/misroute-flags. "Flag as misrouted": tells the BA this request does
 * not belong with this domain. The reason is required (400). Hidden from the submitter until the BA resolves it
 * (`PUT /api/submissions/{id}/misroute-flags/{fid}`); while open it blocks the move to governance. Signing off
 * stays possible. 409 when this domain already has an open flag on the request.
 */
export interface RaiseFlagRequest {
  reason: string;
}

export interface RaiseFlagResponse {
  flag: MisrouteFlagView;
}
