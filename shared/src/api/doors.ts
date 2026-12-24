// Door work on a request (ARCH-door-requirements section 4 and 7). Pure types: the server and the browser both import
// them, so a body can never drift from what the client parses.
//
//   GET    /api/submissions/{id}/doors                                  overview of the requirements and door answers
//   PATCH  /api/submissions/{id}/doors/answers                          save door answers (per-question revisions)
//   PUT    /api/submissions/{id}/doors/requirements/{rid}/external-form track a form kept in another system
//   POST   /api/submissions/{id}/doors/requirements/{rid}/waive        waive (BA or admin, with a reason)
//   DELETE /api/submissions/{id}/doors/requirements/{rid}/waive        undo the waiver (BA or admin, with a reason)
//   POST   /api/submissions/{id}/doors/requirements/{rid}/recorded-elsewhere   "kept outside the app"
//   POST   /api/submissions/{id}/doors/requirements/{rid}/issue         issue the produced document as a snapshot
//   GET    /api/submissions/{id}/doors/requirements/{rid}/snapshots     issued versions, newest first
//   GET    /api/submissions/{id}/doors/requirements/{rid}/snapshots/{n} one issued version with its content
//
// Versions. Door answers are one item with a version, and each question has its own revision (`answerRevs`). A save
// sends the revision it saw for every question it writes (`baseRevs`); two people saving different questions never
// conflict. A requirement's progress (waiver, outside form, record of where a file is kept) is its own item with its own
// `version`; those writes send it as `expectedVersion` (0 when nothing is stored yet). A stale write is 409 `CONFLICT`:
// for answers `error.currentAnswers` holds the server's value (null = none) for just the questions that conflict.
import type { AnswerValue, DomainId, OptionId, QuestionId } from '../definitions/types.ts';
import type { DoorRequirement, RequirementId } from '../definitions/doors.ts';
import type { DocumentModel, RequirementState } from '../engine/doors/types.ts';
import type { SubmitterDoorItem } from '../policy/project.ts';
import type { ContextMode, ContextReason } from '../ports/ai.ts';
import type { SimilarRequestSummary } from './retrieval.ts';
import type { IsoTimestamp } from '../ports/models.ts';

/**
 * What a person may do with one requirement now, and if not, why in plain words. `aiDraft` (present on a requirement that
 * asks door questions): whether this person may ask for an AI draft of its answers now; the reasons say not responsible, not
 * open yet, or AI drafting not set up for this door. It is decided by the same check as the ai-draft route.
 */
export interface DoorActionState {
  allowed: boolean;
  reasons: string[];
}

export type DoorActionName = 'saveAnswers' | 'updateExternalForm' | 'issue' | 'recordElsewhere' | 'waive' | 'unwaive' | 'aiDraft';

export interface SnapshotSummary {
  requirementId: RequirementId;
  seq: number;
  issuedBy: string;
  issuedAt: IsoTimestamp;
  definitionVersion: number;
  sourceHash: string;
  missingSectionIds: string[];
}

/**
 * The context the latest AI draft of a door was made from (ADR-A4). `refs` are the past requests the draft used that THIS reader may
 * open right now (checked again on every read; the others are left out without a count, so `refs` can be shorter than what was used,
 * or empty while `mode` is `retrieval`). Staff only: the owner never receives it. Ids, references, titles and stage words; never
 * any text of a past request.
 */
export interface DraftContextView {
  mode: ContextMode;
  reason: ContextReason;
  refs: SimilarRequestSummary[];
  /**
   * How many AI points were left out of this draft because the words they quoted could not be found. Only for the people who may read the
   * draft's brief (the coordinator, an admin, a reviewer of that domain). Absent when 0, on a draft made before it existed, and for everyone else.
   */
  leftOut?: number;
}

export interface DoorRequirementView {
  requirementId: RequirementId;
  domain: DomainId;
  kind: DoorRequirement['kind'];
  label: string;
  purpose: string;
  /** Local sample set-up only: the requirement holds made-up values, not a decision. Absent otherwise. */
  sampleSetup?: true;
  /** With `sampleSetup`: the open questions this item stands in for, e.g. ['O-22'], so a screen can name them. Absent when none. */
  openQuestions?: string[];
  state: RequirementState;
  /** Plain words for the state, e.g. "Opens at In domain review". Empty when none is needed. */
  reason: string;
  applicable: boolean;
  complete: boolean;
  satisfied: boolean;
  /** The requirement's progress item version (0 = nothing stored). Send it as `expectedVersion`. */
  version: number;
  /** The questions of this requirement that the owner and staff both answer (D-60): saved for both at once, never a private draft. Absent when none. */
  sharedQuestionIds?: string[];
  /** Staff saves on this requirement are final at once, because the owner can never read its content (`submitterSees` is not `statusAndContent`): there is no "Mark answered" step. Staff views only; absent otherwise. */
  answersFinalOnSave?: true;
  /** The view of door questions this requirement asks (`questions`), and the result view of a required document. */
  viewId?: string;
  resultViewId?: string;
  waiver?: { reason: string; by: string; at: IsoTimestamp };
  /** `by` is left out when the owner reads a record staff wrote (no staff identity reaches the owner). */
  recordedElsewhere?: { location: string; reason: string; by?: string; at: IsoTimestamp };
  externalForm?: { statusId: OptionId; reference?: string; link?: string; notes?: string; by?: string; at: IsoTimestamp };
  latestSnapshot?: SnapshotSummary;
  /** `GET /doors` only, staff only, on a requirement with an AI draft: what that draft was made from. Absent when there is no draft. */
  draftContext?: DraftContextView;
  /** Only the actions that exist for this kind of requirement. */
  actions: Partial<Record<DoorActionName, DoorActionState>>;
}

/**
 * `audience: 'staff'` (a BA, an admin, a reviewer): every requirement that is in use, and the door answers as that
 * person works with them. `audience: 'submitter'` (the owner): `requirements` holds only the ones the owner is
 * responsible for (their working copy and `answers` for those questions), and `submitterItems` is what the setting
 * `submitterSees` lets the owner read (committed values only).
 */
export interface DoorsOverview {
  submissionId: string;
  audience: 'staff' | 'submitter';
  requirements: DoorRequirementView[];
  answers: Record<QuestionId, AnswerValue>;
  /** Revision of each question that has one; a question never saved has none (treat as 0). */
  answerRevs: Record<QuestionId, number>;
  /** The door-answers item version. */
  answersVersion: number;
  submitterItems?: SubmitterDoorItem[];
}

/** PATCH /doors/answers. `answers` values are unchecked JSON (null clears); the server validates them. */
export interface SaveDoorAnswersRequest {
  requirementId: RequirementId;
  answers: Record<QuestionId, unknown>;
  /** The revision the client saw for each question it writes (absent = 0). */
  baseRevs: Record<QuestionId, number>;
  /** Staff only: publish what was typed (D-41). Ignored for the owner, whose answers are never layered. */
  commit?: boolean | undefined;
  /** Questions whose carried-forward value the person confirms in this save. */
  confirmCarried?: QuestionId[] | undefined;
}

export interface SaveDoorAnswersResponse {
  savedQuestionIds: QuestionId[];
  answerRevs: Record<QuestionId, number>;
  answersVersion: number;
  requirement: DoorRequirementView;
}

/** PUT .../external-form. `link` must be https. `reference` is at most 40 characters, `notes` at most 1000. */
export interface UpdateExternalFormRequest {
  statusId: OptionId;
  reference?: string | undefined;
  link?: string | undefined;
  notes?: string | undefined;
  expectedVersion: number;
}

/** POST and DELETE .../waive. The reason is required and is shown to staff (and the owner when `submitterSees` allows). */
export interface WaiveRequirementRequest {
  reason: string;
  expectedVersion: number;
}

/** POST .../recorded-elsewhere. `location` is at most 200 characters. */
export interface RecordElsewhereRequest {
  location: string;
  reason: string;
  expectedVersion: number;
}

/** POST .../issue. `expectedSeq` is the latest issued version the caller saw (0 = none yet). */
export interface IssueDocumentRequest {
  expectedSeq: number;
}

export interface DoorChangeResponse {
  requirement: DoorRequirementView;
}

export interface DocumentSnapshotView extends SnapshotSummary {
  model: DocumentModel;
}

/** What an owner who may not read the issued content is told: which version, and when. */
export interface IssuedStamp {
  seq: number;
  issuedAt: IsoTimestamp;
}

export interface IssueDocumentResponse extends DoorChangeResponse {
  /** The whole snapshot for staff, and for an owner who may read the content (`statusAndContent`); otherwise the stamp. */
  snapshot: DocumentSnapshotView | IssuedStamp;
}

export interface SnapshotListResponse {
  items: SnapshotSummary[];
}

export interface SnapshotResponse {
  snapshot: DocumentSnapshotView;
}
