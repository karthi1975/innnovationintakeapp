// BA workspace API (ARCH "API surface": queues, assignment, routing, undo, misroute flags). Pure types: the
// server and the browser both import them, so a body can never drift from what the client parses.
//
// Staff only: every route here answers 403 to anyone who is not a BA or an admin. Every write carries
// `expectedVersion` (the root version from the last response); a stale write answers 409 with
// `error.currentVersion`. Workflow steps themselves (start assessment, disqualify, request information,
// back to triage, send to domain review) go through POST /api/submissions/{id}/transitions
// (`TransitionRequest` in submissions.ts); answers through PATCH .../answers.
import type { AnswerValue, DomainId, QuestionId, StageId, TypeId, ViewId } from '../definitions/types.ts';
import type { CarriedStatus } from '../engine/answers/types.ts';
import type { AiDecisionProvenance, ComputedOutcome } from '../engine/routing/types.ts';
import type { IsoTimestamp } from '../ports/models.ts';
import type { CountedPagedResponse } from './common.ts';
import type { SubmissionResponse } from './submissions.ts';

// ── work queue ──

/**
 * GET /api/queues/{typeId}/stages/{stage}?cursor&limit&assignedToMe=true
 * One request type and one stage, oldest in the stage first. Stages without a queue (`queue: false` in the
 * definition, e.g. drafts) answer 400. With `assignedToMe` only the caller's requests are returned; a page
 * can then hold fewer than `limit` items while `cursor` is still present, so keep paging until it is absent.
 * `limit` is 1 to 50 (default 50).
 */
export interface QueueQuery {
  cursor?: string | undefined;
  limit?: number | undefined;
  assignedToMe?: boolean | undefined;
}

export interface QueueItem {
  id: string;
  typeId: TypeId;
  /** Absent only for a request that was never submitted. */
  reference?: string;
  title: string;
  submitterName: string;
  stage: { id: StageId; label: string };
  /** `oid` is absent for a request assigned before assignee ids were projected. */
  assignee?: { oid?: string; name: string };
  assignedToMe: boolean;
  stageEnteredAt: IsoTimestamp;
  /** Whole days since the request entered this stage. */
  ageDays: number;
  updatedAt: IsoTimestamp;
  /** The request's version, to send as `expectedVersion` when assigning from the queue without another read. */
  version: number;
  /** Why it is in this stage's queue, in words: "Unassigned", "Waiting for you", "Assigned to Ana Shah", "Waiting for the person who submitted it". */
  attentionReason: string;
  /** Domains whose routing result is "routed" (empty before routing). */
  routedDomains: DomainId[];
}

/** `total` is the number of requests the queue holds for this caller (with `assignedToMe`, only the caller's own). */
export interface QueueResponse extends CountedPagedResponse<QueueItem> {
  typeId: TypeId;
  stage: { id: StageId; label: string };
}

// ── work list (ARCH-all-screens ADR-S1, ADR-S2) ──

/**
 * How far one IT domain has got on a request: the one shape every screen reads (`domainStates` in shared/src/engine/progress).
 * `assigneeName` and `flagged` are for the intake coordinator and an administrator only; a reviewer's rows omit them.
 */
export interface DomainState {
  domain: DomainId;
  label: string;
  state: 'signedOff' | 'working' | 'waiting' | 'again';
  /** When it was signed off, or else when it was asked. */
  since: IsoTimestamp;
  /** Who has the review. Coordinator and admin only. */
  assigneeName?: string;
  /** An open misroute flag says it is not for this domain. Coordinator and admin only. */
  flagged?: true;
}

/** Why a request is on the work list. One request has one reason: the first that applies. */
export type WorkReason =
  | { kind: 'conflict' }
  | { kind: 'flag'; domain: DomainId; label: string }
  | { kind: 'chooseReviewers'; answered: boolean }
  | { kind: 'assessment' }
  | { kind: 'chooseBody' }
  | { kind: 'waitingDomains' }
  | { kind: 'waitingRequester' }
  | { kind: 'waitingGovernance'; body: string };

export interface WorkItem extends QueueItem {
  /** `needsYou`: the coordinator is the one to act. `waiting`: somebody else is. */
  group: 'needsYou' | 'waiting';
  why: WorkReason;
  /** The oldest open wait behind `why`. */
  since: IsoTimestamp;
  /** Each routed IT domain and where it stands. Absent when none is routed. */
  domains?: DomainState[];
}

/**
 * GET /api/queues/{typeId}/work?assignedToMe=true
 * Every open request of one type, oldest wait first, grouped by the client. At most 200 are returned; `truncated` is set when
 * the type has more, and `total` is how many it has. Coordinator and admin only (the `stageQueue` action).
 */
export interface WorkListQuery {
  assignedToMe?: boolean | undefined;
}

export interface WorkListResponse {
  typeId: TypeId;
  items: WorkItem[];
  total: number;
  truncated?: true;
}

// ── assignment ──

/**
 * PUT /api/submissions/{id}/assignee. Does NOT lock the request: any BA can still act on it (D-45).
 * `oid: null` clears the assignee. To assign someone other than yourself send their `name` too.
 * Assigning the current assignee again is a no-op (the version does not change).
 */
export interface AssignRequest {
  oid: string | null;
  name?: string | undefined;
  expectedVersion: number;
}

export interface AssignResponse {
  version: number;
  updatedAt: IsoTimestamp;
  assignee: { oid: string; name: string } | null;
}

// ── carry-forward ──

/** A value proposed from an earlier answer (D-13, D-32). Nothing is stored until the BA confirms it. */
export interface CarriedItem {
  targetId: QuestionId;
  targetLabel: string;
  /** The view the target question is answered in. */
  viewId: ViewId;
  sourceId: QuestionId;
  sourceLabel: string;
  /** The source answer now; absent when it was cleared. */
  sourceValue?: AnswerValue;
  status: CarriedStatus;
  /** The value that would be stored on confirm. */
  suggested?: AnswerValue;
  note: string;
  /** Present once confirmed: what was carried from where, by whom, when. */
  confirmed?: { by: string; at: IsoTimestamp; carriedFrom?: AnswerValue };
}

/**
 * POST /api/submissions/{id}/carried/confirm. Stores each suggestion as the answer (and publishes it to the
 * submitter, D-41) and records what it was carried from. For a value whose source changed after it was
 * confirmed ("sourceChanged") the BA's answer stays and the change is acknowledged. 400 `fieldErrors` names a
 * question that has nothing to confirm; 403 for anyone but a BA or admin; 409 in a stage where the view
 * cannot be edited, or when stale.
 */
export interface ConfirmCarriedRequest {
  viewId: ViewId;
  questionIds: QuestionId[];
  expectedVersion: number;
}

export interface ConfirmCarriedResponse {
  version: number;
  updatedAt: IsoTimestamp;
  confirmedQuestionIds: QuestionId[];
  /** Carried items still open or confirmed, for the whole request. */
  carried: CarriedItem[];
}

// ── routing ──

export interface RoutingDecisionView {
  routed: boolean;
  reason: string;
  by?: string;
  at?: IsoTimestamp;
  /** `'ai'` when the AI added this domain (ARCH ai-routing-adds RA-8). Staff routes only. */
  source?: 'ai';
  /** The three-part reason of an AI add. Staff only: never in anything the requester receives (D-81). */
  ai?: AiDecisionView;
}

/** The reason of an AI add as staff read it: the criterion in its short form. The long text the model read is never sent to a screen. */
export type AiDecisionView = Omit<AiDecisionProvenance, 'criterionText' | 'criterionShort'> & { criterionShort: string };

export interface RoutingDomainRow {
  domain: DomainId;
  label: string;
  /** `manual` domains (Innovation today) are decided by the BA; `computed` ones by a rule. */
  mode: 'computed' | 'manual';
  /** 2 = decided after the others (Project Management). */
  pass: 1 | 2;
  /** What the rule says before any BA decision. */
  computed: ComputedOutcome;
  /** The rule's outcome in words, with the facts that decided it ("Estimated hours" is 90 ...). */
  computedReason: string;
  /** The effective result: true routed, false not routed, null undecided. */
  routed: boolean | null;
  /** Reason for `routed`: the rule's, or the BA's override or decision with their reason. */
  reason: string;
  /** Labels of the facts still unanswered, or of the domains still undecided. */
  missingFacts: string[];
  /** Manual domains: the facts the BA should look at. */
  factLabels: string[];
  /** Manual domains: why the BA must decide. */
  notice?: string;
  /** Manual domains: the BA's decision. */
  manualDecision?: RoutingDecisionView;
  /** Computed domains: the BA's override (the rule's own result is kept in `computed`). */
  override?: RoutingDecisionView;
}

/**
 * Whether the routing the submitter and reviewers see matches the answers and decisions now.
 * `notConfirmed`: nobody confirmed yet. `stale`: it was confirmed, then an answer the rules read, an override or
 * a decision changed; confirm again. Only `confirmed` lets the request go to domain review.
 */
export interface RoutingConfirmationView {
  state: 'notConfirmed' | 'confirmed' | 'stale';
  by?: string;
  at?: IsoTimestamp;
  /** In words, empty when `confirmed`. */
  reasons: string[];
}

/** GET /api/submissions/{id}/routing, and the body of every routing change. Computed fresh by the routing engine. */
export interface RoutingPreview {
  version: number;
  stage: StageId;
  rows: RoutingDomainRow[];
  routedDomains: DomainId[];
  /** Domains still waiting for an answer or a BA decision (blocks confirming). */
  pending: { domain: DomainId; label: string }[];
  /** True when no domain is undecided. */
  determined: boolean;
  /** Derived facts used by pass 2, e.g. `routing.otherDomainsRouted`; a missing key means "not known yet". */
  facts: Record<string, number>;
  confirmation: RoutingConfirmationView;
  /**
   * `false` when the definition needs no confirmation (`workflow.routingConfirmation: 'none'`: the requester's own answers
   * route the request, so nobody confirms it). Absent otherwise, which means a confirmation is needed.
   */
  confirmationNeeded?: false;
  /** Carried proposals for the questions routing reads (e.g. PHI = yes proposes "new access to non-public data"). */
  carriedFacts: CarriedItem[];
  /** Whether this person may change routing now, and if not why. */
  canChange: boolean;
  changeBlockedReason?: string;
  /**
   * Whether this person may ADD a domain now (D-77). True wherever `canChange` is, and also in a stage the definition lists as
   * add-only (`workflow.routingAddStages`), where `canChange` is false: there the panel offers "Add IT domains…" and no remove.
   */
  canAdd?: boolean;
}

/**
 * PUT /api/submissions/{id}/routing/{domain}. `override` replaces a computed domain's result; `manual` records
 * the BA's decision for a manual domain. A reason is required. BA: while the request is in assessment;
 * admin: any stage. Changing anything makes a confirmed routing `stale`.
 */
export interface RoutingDecideRequest {
  kind: 'override' | 'manual';
  routed: boolean;
  reason: string;
  expectedVersion: number;
}

/**
 * POST /api/submissions/{id}/routing/add (D-77). Adds one or several domains with ONE reason: each becomes routed (an override for a
 * computed domain, a decision for a manual one) and gets its own history entry carrying the same reason. In a stage the definition
 * lists as add-only (`workflow.routingAddStages`) each added domain's review is opened in the same write and Project Management is
 * recounted by the routing engine. A domain that is already routed, or that does not exist, refuses the whole request.
 * The intake coordinator where routing changes or in an add-only stage; an admin any time. Nothing is removed by this route.
 */
export interface RoutingAddRequest {
  domains: DomainId[];
  reason: string;
  expectedVersion: number;
}

/** DELETE /api/submissions/{id}/routing/{domain} (JSON body): removes the override or decision; a reason is required. */
export interface RoutingClearRequest {
  kind: 'override' | 'manual';
  reason: string;
  expectedVersion: number;
}

export interface RoutingChangeResponse {
  version: number;
  routing: RoutingPreview;
}

/**
 * POST /api/submissions/{id}/routing/confirm. Records today's routing with a fingerprint of the answers the rules
 * read, and publishes the result (with reasons) to the submitter. 409 `REQUIREMENT_UNMET` with `blockedBy` while a
 * domain is still undecided ("Innovation: decision needed").
 */
export interface ConfirmRoutingRequest {
  expectedVersion: number;
}
export type ConfirmRoutingResponse = RoutingChangeResponse;

// ── undo ──

/**
 * POST /api/submissions/{id}/undo (D-26). Reverses the BA's own last undoable step (request information,
 * start assessment, disqualify) with a reason, while nothing else has happened on the request since.
 * 409 with `blockedBy` otherwise.
 */
export interface UndoRequest {
  reason: string;
  expectedVersion: number;
}

export interface UndoResponse {
  undoneTransitionId: string;
  fromStage: StageId;
  toStage: StageId;
  version: number;
  /** The request as the caller now sees it. */
  submission: SubmissionResponse;
}

export interface UndoAvailability {
  available: boolean;
  /** The step that would be undone. */
  transitionId?: string;
  label?: string;
  /** Why not, in words, when unavailable. */
  reasons: string[];
}

// ── misroute flags (D-46) ──

export interface MisrouteFlagView {
  id: string;
  domain: DomainId;
  domainLabel: string;
  reason: string;
  by: { oid: string; name: string };
  at: IsoTimestamp;
  status: 'open' | 'resolved';
  resolution?: { kind: 'remove' | 'keep'; reason: string; by: { oid: string; name: string }; at: IsoTimestamp };
}

/**
 * PUT /api/submissions/{id}/misroute-flags/{fid}. A reviewer's flag hides nothing from the BA and blocks the move
 * to governance until the BA resolves it. `remove` takes the domain off the request (an override, in the same
 * write, and the routing the submitter sees is refreshed); `keep` leaves routing as it is. A reason is required.
 * 409 when the flag is already resolved.
 */
export interface ResolveFlagRequest {
  resolution: 'remove' | 'keep';
  reason: string;
  expectedVersion: number;
}

export interface ResolveFlagResponse {
  version: number;
  flag: MisrouteFlagView;
  routing: RoutingPreview;
}

// ── workspace view ──

/**
 * GET /api/submissions/{id}/workspace: what the BA screens need beyond the request itself (`GET
 * /api/submissions/{id}` still returns the record and the steps the person may take).
 */
/** How the newest AI routing check ended (`routing.aiChecked`). Coordinator and admin only. */
export interface AiRoutingCheckView {
  state: 'added' | 'none' | 'skipped' | 'failed' | 'conflict';
  at: IsoTimestamp;
  /** The reason code the check recorded, when it had one. */
  reason?: string;
  /** The domains the AI added in that check. */
  added: { domain: DomainId; label: string }[];
  /** Every domain that is routed now because AI added it, from this check or an earlier one. Absent on older servers. */
  routedByAi?: { domain: DomainId; label: string }[];
  /**
   * The status line in plain words, for the request as it stands (not only the newest check): what AI added that is still routed,
   * and that the newest check failed when it did. Null when there is nothing to say. Absent on older servers.
   */
  line?: string | null;
}

export interface WorkspaceView {
  submissionId: string;
  version: number;
  stage: { id: StageId; label: string };
  assignee?: { oid: string; name: string };
  assignedToMe: boolean;
  /** Every carried-forward proposal or confirmation on the request. */
  carried: CarriedItem[];
  /** Questions the BA answered that the submitter cannot see yet (D-41). */
  pendingPublish: QuestionId[];
  routing: RoutingPreview;
  /** Open and resolved flags; nothing is hidden from the BA. */
  misrouteFlags: MisrouteFlagView[];
  undo: UndoAvailability;
  /**
   * The checks the requester kept that the coordinator has not dismissed (`routing.checkKept`). Staff only: a requester-facing
   * response never carries them. Absent when there are none.
   */
  keptChecks?: KeptCheckView[];
  /** The newest AI routing check; absent when the AI never checked this request. Staff only, never sent to the requester. */
  aiRoutingCheck?: AiRoutingCheckView;
  /** Each routed IT domain and where it stands, with who has it and any open flag. Absent when none is routed. */
  domains?: DomainState[];
}

/** One check the requester kept when sending: they answered a domain-removing option although their own text holds a cue phrase. */
export interface KeptCheckView {
  questionId: QuestionId;
  questionLabel: string;
  /** The label of the answer the requester kept (e.g. "No"). */
  answerLabel: string;
  /** The cue phrase that matched. */
  phrase: string;
  /** The requester's own sentence holding the phrase, recomputed from the current answers (an AI check: the sentence it quoted); absent when it no longer recomputes. */
  quote?: string;
  /** Who found it: the word layer or the AI. Absent on older records (words). */
  raisedBy?: 'words' | 'ai';
  /**
   * The domains that the other answer would have routed and that are not routed now (the rules that read this question). The
   * coordinator may add them through the routing panel. Absent or empty: nothing to offer beyond changing the routing by hand.
   */
  domains?: { id: DomainId; label: string }[];
}

/** POST /api/submissions/{id}/kept-checks/{questionId}/dismiss: no body. Repeating it changes nothing. */
export interface DismissKeptCheckResponse {
  questionId: QuestionId;
  /** The request's version after this call (the page keeps one version for its writes). */
  version: number;
  /** When it was dismissed (the first time, if it is repeated). */
  dismissedAt: string;
  /** The checks still open after this one. */
  keptChecks: KeptCheckView[];
}
