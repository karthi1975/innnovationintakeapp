// Runtime state for door requirements (ARCH-door-requirements §3.5). Plain data; every function over it is pure.
import type { AnswerValue, Definition, DomainId, OptionId, QuestionId } from '../../definitions/types.ts';
import type { DocumentKindId, RequirementId } from '../../definitions/doors.ts';
import type { AttachmentStatus } from '../../ports/attachments.ts';
import type { IsoTimestamp } from '../../ports/models.ts';
import type { AnswerMetaEntry, PersonStamp, VisibleAnswer, WorkflowEngineDef } from '../workflow/types.ts';

/** What the door engine reads from a definition. A full `Definition` satisfies it. */
export type DoorsEngineDef = WorkflowEngineDef & Pick<Definition, 'doorRequirements' | 'documentKinds'>;

export interface DoorAnswersState {
  answers: Record<QuestionId, AnswerValue>;
  /** Same shape as on the root (carriedConfirmed, ai, pendingPublish). */
  answerMeta: Record<QuestionId, AnswerMetaEntry>;
  /** D-41 layering for staff writes. */
  visibleAnswers: Record<QuestionId, VisibleAnswer>;
  /** Per-question revision (ADR-D3). */
  answerRevs: Record<QuestionId, number>;
  version: number;
}

export interface RequirementProgress {
  requirementId: RequirementId;
  domain: DomainId;
  waiver?: { reason: string; by: PersonStamp; at: IsoTimestamp };
  recordedElsewhere?: { location: string; reason: string; by: PersonStamp; at: IsoTimestamp };
  externalForm?: { statusId: OptionId; reference?: string; link?: string; notes?: string; by: PersonStamp; at: IsoTimestamp };
  version: number;
}

export type DocBlock =
  | { kind: 'text'; label?: string; text: string }
  | { kind: 'list'; label?: string; items: string[] }
  | { kind: 'table'; label?: string; columns: string[]; rows: string[][] };

export interface DocumentSection {
  id: string;
  heading: string;
  group?: string;
  /** Template guidance, carried so an empty section can say what is missing. */
  guidance?: string;
  empty: boolean;
  blocks: DocBlock[];
}

export interface DocumentModel {
  title: string;
  sections: DocumentSection[];
  missingSectionIds: string[];
}

export interface DocumentSnapshot {
  requirementId: RequirementId;
  seq: number;
  model: DocumentModel;
  sourceHash: string;
  definitionVersion: number;
  issuedBy: PersonStamp;
  issuedAt: IsoTimestamp;
}

export type RequirementState =
  | 'inactive'
  | 'notApplicable'
  | 'mayApply'
  | 'notOpenYet'
  | 'notStarted'
  | 'inProgress'
  | 'complete'
  | 'outOfDate'
  | 'waived';

export interface DoorsInput {
  doorAnswers: DoorAnswersState;
  progress: RequirementProgress[];
  /** Latest per requirement is enough; the engine takes the highest `seq`. */
  snapshots: DocumentSnapshot[];
  taggedAttachments: { id: string; documentKindId: DocumentKindId; status: AttachmentStatus }[];
}

/** Values a produced document reads besides answers (system fields, confirmed summary, recorded decision). */
export interface DocumentExtras {
  title?: string;
  reference?: string;
  typeLabel?: string;
  submittedAt?: string;
  /** Confirmed summary only (D-49). */
  committeeSummary?: string;
  governance?: { body?: string; decision?: string; date?: string };
  attachmentNames?: string[];
  routedDomains?: string[];
}

/** One requirement's standing for one request. */
export interface RequirementStatus {
  requirementId: RequirementId;
  domain: DomainId;
  state: RequirementState;
  /** Counts for gating: applies, or may apply (fail safe). False for inactive and not applicable. */
  applicable: boolean;
  /** The kind's own completion rule is met (independent of a waiver and of the stage). */
  complete: boolean;
  /** Complete or waived: nothing left to do for gating. */
  satisfied: boolean;
  /** Plain words for the state, e.g. "Opens at In domain review". Empty when none is needed. */
  reason: string;
  /** Somebody saved something for it (an answer, a file, a recorded result, an issued document). A requirement can be `complete` with nothing saved when every question is optional. */
  touched: boolean;
}

export interface StateOptions {
  /** Committed (projected) answers a produced document reads. Default: the stored merged answers. */
  committed?: Readonly<Record<QuestionId, AnswerValue | undefined>>;
  extras?: DocumentExtras;
}

export type GatingTarget = { signOff: DomainId } | { transitionId: string };
