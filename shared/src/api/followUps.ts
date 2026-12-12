// Follow-up questions API (ARCH "Request-scoped follow-up questions", T23; D-40, D-44).
//
// The AI proposes up to `maxItems` follow-up questions for one request. The analyst approves, edits or rejects each proposal, then
// sends the approved ones with "Request more information". There is NO route that creates a follow-up from scratch: every follow-up
// comes from an AI proposal (D-44). The submitter sees a follow-up only once it is sent, labelled "Drafted with AI and checked by
// the analyst" (see `FOLLOW_UP_LABEL` in policy/project.ts), and may answer it or choose "I can't answer this".
//
// Routes:
//   POST   /api/submissions/{id}/ai-jobs                                  {task:'followUps'} -> 202 RequestAiJobResponse (poll the generic job route)
//   GET    /api/submissions/{id}/follow-ups                               -> 200 FollowUpsResponse                (a BA or an admin)
//   POST   /api/submissions/{id}/follow-ups/proposals/{sid}/decision      DecideFollowUpRequest -> 200 FollowUpsResponse  (a BA or an admin)
//   POST   /api/submissions/{id}/follow-ups/{fid}/withdraw                 {expectedVersion} -> 200 FollowUpsResponse      (a BA or an admin; an approved one that was not sent; it is never sent or shown to the submitter)
//   PATCH  /api/submissions/{id}/follow-ups/{fid}                         EditFollowUpRequest -> 200 FollowUpsResponse    (a BA or an admin; an approved one, before it is sent)
//   POST   /api/submissions/{id}/transitions    {transitionId:'requestInfo', reason, followUpIds, expectedVersion}  (send: `TransitionRequest.followUpIds`)
//   PATCH  /api/submissions/{id}/answers        {viewId:'infoResponse', answers:{'fu.<id>': value | {cannotAnswer:true}}, expectedVersion}  (the submitter answers)
//   POST   /api/submissions/{id}/transitions    {transitionId:'respondInfo', expectedVersion}  (409 REQUIREMENT_UNMET until every sent follow-up is answered)
//
// Errors: 403 FORBIDDEN, 409 WRONG_STAGE (follow-ups are proposed and approved in triage and assessment), 409 JOB_ALREADY_RUNNING,
// 409 CONFLICT (stale `expectedVersion` with `error.currentVersion`, or the proposal was already dealt with or replaced), 409
// REQUIREMENT_UNMET (editing a follow-up that is already sent), 400 VALIDATION (`fieldErrors` names the field).
import type { FollowUpType } from '../engine/answers/types.ts';
import type { IsoTimestamp } from '../ports/models.ts';
import type { ReviewActionState } from './review.ts';

export type { FollowUpType };

/** The field types a follow-up may have: a subset of the field registry, so no new type is needed (D-40). */
export const FOLLOW_UP_TYPES = ['longText', 'yesNo', 'singleChoice'] as const satisfies readonly FollowUpType[];

/** Bounds on what a follow-up holds (the same for the AI's proposal and the analyst's edit). */
export const FOLLOW_UP_LIMITS = {
  label: { min: 5, max: 300 },
  help: { max: 500 },
  rationale: { max: 500 },
  /** Options of a single-choice follow-up. */
  options: { min: 2, max: 8 },
  optionLabel: { max: 120 },
  evidence: { min: 1, max: 3 },
} as const;

export interface FollowUpOptionView {
  id: string;
  label: string;
}

/** The text of a question, as proposed or as edited. */
export interface FollowUpFields {
  label: string;
  help?: string;
  type: FollowUpType;
  /** Present exactly when `type` is `singleChoice`. */
  options?: FollowUpOptionView[];
}

/** What the analyst may change on a proposal or an approved follow-up. Option labels get fresh ids on the server. */
export interface FollowUpEdit {
  label: string;
  /** Absent clears the help text. */
  help?: string | undefined;
  type: FollowUpType;
  /** Required (2 to 8, each 1 to 120 characters, no repeats) for `singleChoice`; refused for the other types. */
  options?: string[] | undefined;
}

/** A passage of the request that prompted the question, copied word for word (the server drops a proposal whose quote is not found). */
export interface FollowUpEvidenceView {
  quote: string;
  /** The label of the question the passage came from. */
  source?: string;
}

/** An AI proposal that nobody has dealt with yet. Staff only. */
export interface FollowUpProposalView extends FollowUpFields {
  suggestionId: string;
  jobId: string;
  rationale: string;
  evidence: FollowUpEvidenceView[];
  /** Always `pending` here: a decided proposal is not offered again (an approved one is a follow-up below). */
  status: 'pending';
}

export type FollowUpStatus = 'approved' | 'sent' | 'answered' | 'withdrawn';

/** A follow-up stored on the request. `approved` is staff only; the submitter sees `sent` and `answered`. */
export interface FollowUpView extends FollowUpFields {
  /** `fu.<ulid>`: also the key of its answer in `answers`. */
  id: string;
  status: FollowUpStatus;
  rationale?: string;
  /** True when the analyst changed the AI's wording. */
  editedByAnalyst: boolean;
  approvedBy: string;
  approvedAt: IsoTimestamp;
  /** Once sent: the answer the submitter gave, or `{cannotAnswer: true}`. */
  answer?: unknown;
}

export interface FollowUpsResponse {
  submissionId: string;
  /** The request's version: send it as `expectedVersion`. */
  version: number;
  /** The most proposals one AI run keeps (the definition's `maxItems`; the seed says 5). */
  maxItems: number;
  /** Whether proposals can be asked for now, and why not in words. */
  request: ReviewActionState;
  /** The newest run's proposals nobody has dealt with, in the AI's order. */
  proposals: FollowUpProposalView[];
  /** Approved, sent and answered follow-ups, oldest first. */
  followUps: FollowUpView[];
}

/** `edit` carries the analyst's own wording; `accept` approves the proposal as it is; `reject` drops it. */
export interface DecideFollowUpRequest {
  decision: 'accept' | 'edit' | 'reject';
  /** Required for `edit`. */
  edited?: FollowUpEdit | undefined;
  expectedVersion: number;
}

/** PATCH …/follow-ups/{fid}: the new wording of an approved follow-up that is not sent yet. */
export interface WithdrawFollowUpRequest {
  /** The request's version (`FollowUpsResponse.version`). */
  expectedVersion: number;
}

export interface EditFollowUpRequest extends FollowUpEdit {
  expectedVersion: number;
}
