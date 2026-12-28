// Submitter API (ARCH "API surface", T11): create, list mine, get, history, save answers, transitions,
// mark decision seen, find by reference. Pure types: the server and the browser both import them.
//
// Every write carries `expectedVersion`. A stale write answers 409 with `error.currentVersion`; a stale
// answer save also carries `error.currentAnswers` (see `SaveAnswersConflictBody`).
import type { AnswerValue, QuestionId, StageId, TypeId, ViewId } from '../definitions/types.ts';
import type { TransitionCode, WorkflowSubmission } from '../engine/workflow/types.ts';
import type { SubmitterView } from '../policy/project.ts';
import type { HistoryEvent, IsoTimestamp } from '../ports/models.ts';
import type { ApiErrorBody, CountedPagedResponse } from './common.ts';

// ── create ──

/** POST /api/submissions. 409 `TYPE_NOT_AVAILABLE` when the type has no published definition. */
export interface CreateSubmissionRequest {
  typeId: TypeId;
  /** Overrides the department taken from the sign-in. */
  department?: string | undefined;
}
export type CreateSubmissionResponse = SubmissionResponse;

// ── list mine ──

/** GET /api/submissions?scope=mine&cursor&limit. Newest first. `limit` is 1 to 50 (default 50). */
export interface ListMineQuery {
  scope?: 'mine' | undefined;
  cursor?: string | undefined;
  limit?: number | undefined;
}

export interface SubmissionListItem {
  id: string;
  typeId: TypeId;
  /** Absent until the request is submitted. */
  reference?: string;
  title: string;
  stage: { id: StageId; label: string };
  assigneeName?: string;
  stageEnteredAt: IsoTimestamp;
  updatedAt: IsoTimestamp;
  definitionVersion: number;
  // The fields below are what the request page already shows its owner, in short (ARCH-all-screens ADR-S8). A draft has none of them.
  /** How many IT domains are in each state, while the request is open and its reviews have started. */
  progress?: { signedOff: number; working: number; waiting: number; again: number };
  /** How many questions were asked, while more information is asked. Absent when only a message was sent. */
  questionCount?: number;
  /** Who asked, while more information is asked: the name the request page shows (`infoRequest.askedBy`). Also when only a message was sent. */
  askedBy?: string;
  /** Only once recorded, and never after a reopen. `outcome` and `body` are labels, `on` is the date (YYYY-MM-DD) in the decision form. */
  decision?: { outcome: string; body: string; on: string };
  /** The label of the governance body that has the request, only while it is in governance (D-100). */
  governanceBody?: string;
}
/** `total` is every request of the caller (drafts included), the same ones paging to the end returns. */
export type MySubmissionsResponse = CountedPagedResponse<SubmissionListItem> & {
  /**
   * First page only (no `cursor`): the caller's requests that wait on the caller (a draft, or more information asked) and are NOT in
   * `items`, newest first, at most 50. Absent when there are none.
   */
  needsYou?: SubmissionListItem[];
  /** There are, or may be, more of them than `needsYou` holds. Can come without `needsYou`, when the search stopped at its limit. */
  needsYouMore?: true;
};

// ── get ──

/** One step the signed-in person may take now, with the engine's reasons when it is blocked. */
export interface TransitionAction {
  transitionId: string;
  label: string;
  allowed: boolean;
  /** Present when `allowed` is false. */
  code?: TransitionCode;
  /** Plain-language reasons; empty when allowed. */
  reasons: string[];
  /** Whether the request must carry a reason. */
  reason: 'none' | 'optional' | 'required';
  /** Slip-guard text from the definition. */
  confirm?: string;
  /**
   * On the `submit` step only, and only when the definition has check cues: how many "check before Send" checks the saved answers
   * raise now. `allowed` stays true because the server cannot know which of them the requester will keep; the step answers
   * `CHECKS_UNANSWERED` (409) until each one is listed in `keptChecks` or its answer is changed. Absent when there are none.
   */
  pendingChecks?: number;
}

interface SubmissionResponseBase {
  /** Send this back as `expectedVersion`. */
  version: number;
  definitionVersion: number;
  /** Views this person can edit in the current stage. */
  editableViewIds: ViewId[];
  /** The steps this person may take, evaluated by the workflow engine. */
  actions: TransitionAction[];
}

/** What the owner gets: ONLY `projectForSubmitter`'s view plus bookkeeping that carries no record data. */
export interface SubmitterSubmissionResponse extends SubmissionResponseBase {
  audience: 'submitter';
  view: SubmitterView;
  /** True once the owner has marked the decision seen. */
  decisionSeen: boolean;
}

/** What staff get (a BA, an admin, a reviewer of a domain opened on the request): the full record. */
export interface StaffSubmissionResponse extends SubmissionResponseBase {
  audience: 'staff';
  submission: WorkflowSubmission;
  /** When the requester sent it (the `submit` step). Absent for a draft, and when it could not be read: then no day is said (`submission.createdAt` is when the draft was started). */
  sentAt?: IsoTimestamp;
  /**
   * The provenance line for each answer that came from an AI suggestion, in the third person: "Suggested by AI,
   * accepted by the submitter" or "Suggested by AI, edited by the submitter". Absent when there is none.
   */
  provenance?: Record<QuestionId, string>;
  /** Which confirmed scores (by IT domain) and whether the confirmed summary were made from inputs that have since changed. */
  confirmedOutdated?: { summary: boolean; domains: Record<string, boolean> };
}

/** GET /api/submissions/{id}. 403 for an existing request the person may not see; 404 only when missing. */
export type SubmissionResponse = SubmitterSubmissionResponse | StaffSubmissionResponse;

// ── history ──

/** GET /api/submissions/{id}/history?cursor&limit. Oldest first. `limit` is 1 to 50 (default 50). */
export interface HistoryQuery {
  cursor?: string | undefined;
  limit?: number | undefined;
}

export type SubmitterHistoryEntry = SubmitterView['history'][number];

/** `total` counts the entries this caller may see (a submitter's count leaves out staff-only events). */
export type HistoryResponse =
  | ({ audience: 'submitter' } & CountedPagedResponse<SubmitterHistoryEntry>)
  | ({ audience: 'staff' } & CountedPagedResponse<HistoryEvent>);

// ── save answers ──

/**
 * PATCH /api/submissions/{id}/answers. Partial: only the questions named are changed; `null` clears an
 * answer. All-or-nothing: one invalid value rejects the call with 400 and `fieldErrors`.
 * `commit` is for staff (D-41): false keeps typing private, true publishes it to the submitter.
 * Submitters' answers are always visible to them, so `commit` is ignored for them.
 */
export interface SaveAnswersRequest {
  viewId: ViewId;
  answers: Record<QuestionId, AnswerValue | null>;
  commit?: boolean | undefined;
  expectedVersion: number;
  /** Required when an admin corrects an answer outside the stage's editable views. */
  reason?: string | undefined;
  /**
   * The question these words were written for: `infoRequest.at` of the view the page shows, unchanged. When it is given and that question is
   * no longer the open one (taken back, answered, or another one asked), 409 `QUESTION_CHANGED` and nothing is written, whatever version is sent.
   */
  answersAskAt?: IsoTimestamp | undefined;
}

export interface SaveAnswersResponse {
  version: number;
  updatedAt: IsoTimestamp;
  /** The questions this call changed or, with `commit`, published (empty when nothing differed or was pending; then `version` is unchanged). */
  savedQuestionIds: QuestionId[];
  /** The request's title after the save (follows `basics.title`). */
  title: string;
  actions: TransitionAction[];
}

/** The 409 body of a stale answer save. `currentAnswers` has `null` for "no answer on the server". */
export interface SaveAnswersConflictBody extends ApiErrorBody {
  error: ApiErrorBody['error'] & {
    code: 'CONFLICT';
    currentVersion: number;
    currentAnswers: Record<QuestionId, AnswerValue | null>;
  };
}

// ── transitions ──

/**
 * POST /api/submissions/{id}/transitions. Served steps: `submit`, `withdraw`, `respondInfo` (the owner),
 * `requestInfo` (a BA or admin; `reason` is the message to the submitter), the BA workspace steps, and the domain
 * review and governance steps: `backToAssessment` and `reopen` (a reason is required; reopen is admin only),
 * `toGovernance` (needs every opened review signed off on the current answers, no open misroute flag, and
 * `governanceBodyId`) and `recordDecision` (needs the governance decision form complete: the body, one of the four outcomes and the
 * date; and the same two conditions again; it publishes the decision to the submitter and closes the reviews). Any other step the engine would allow answers 422. Wrong role 403; wrong stage or unmet
 * requirement 409 with `error.blockedBy`.
 */
export interface TransitionRequest {
  transitionId: string;
  expectedVersion: number;
  reason?: string | undefined;
  /** `requestInfo` only: the round 1 questions the analyst wants revisited. */
  askedQuestionIds?: QuestionId[] | undefined;
  /**
   * `requestInfo` only (T23, D-44): the approved AI follow-ups to send with the request (`fu.<id>`, see followUps.ts). Each must be
   * approved and not yet sent (400 otherwise). Sent follow-ups are shown to the submitter, and `respondInfo` waits until they are answered.
   */
  followUpIds?: string[] | undefined;
  /**
   * `toGovernance` only: which governance body decides, one of the options of the governance body question (D-4,
   * "DEC", "EAC", ...). Required then (400 otherwise). It is stored as that question's answer.
   */
  governanceBodyId?: string | undefined;
  /**
   * `submit` only, for a definition whose questions carry `cues` (ARCH-ai-assistance 2.2): the checks before Send the requester
   * chose to keep as they are ("No is right"). The server recomputes the checks from the saved answers; every check still present
   * must be listed here, or the step is refused with 409 `CHECKS_UNANSWERED`. A check that no longer exists is ignored.
   */
  keptChecks?: { questionId: string; phrase: string }[] | undefined;
  /**
   * `respondInfo` only (400 with any other step).
   * The question these words were written for: `infoRequest.at` of the view the page shows, unchanged. When it is given and that question is
   * no longer the open one (taken back, answered, or another one asked), 409 `QUESTION_CHANGED` and nothing is written, whatever version is sent.
   */
  answersAskAt?: IsoTimestamp | undefined;
}

export interface TransitionResponse {
  transitionId: string;
  fromStage: StageId;
  toStage: StageId;
  /** Present once assigned (at submit). */
  reference?: string;
  /** The request as the caller now sees it (version bumped). */
  submission: SubmissionResponse;
}

// ── mark decision seen ──

/** POST /api/submissions/{id}/seen. Owner only. 409 `WRONG_STAGE` until the request is closed. */
export interface SeenRequest {
  /** Optional: the write is conditional on the version loaded when this is omitted. */
  expectedVersion?: number | undefined;
}
export interface SeenResponse {
  version: number;
  decisionSeenAt: IsoTimestamp;
}

// ── by reference ──

/** GET /api/submissions/by-reference/{ref}, e.g. INN-2026-0007. 404 when no such reference. */
export interface ByReferenceResponse {
  id: string;
  reference: string;
  title: string;
  typeId: TypeId;
  stage: { id: StageId; label: string };
}
