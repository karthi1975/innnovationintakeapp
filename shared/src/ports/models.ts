// Minimal domain shapes the ports speak in. ARCH "Data model" is the source. Later tasks (T06, T11)
// own the full submission aggregate and may refine these; ports only need the fields below.
import type { AnswerValue, Definition, DomainId, QuestionId, RequestType, StageId, TypeId } from '../definitions/types.ts';

/** ISO-8601 timestamp string. */
export type IsoTimestamp = string;

/** One page of a cursor-paged result. */
export interface Page<T> {
  items: T[];
  /** Opaque; absent on the last page. */
  cursor?: string;
}

export interface PageRequest {
  cursor?: string;
  limit?: number;
}

export interface PersonRef {
  oid: string;
  name: string;
  email: string;
  department?: string;
}

export type DomainReviewStatus = 'awaiting' | 'signedOff' | 'needsReReview';

/** Domain review child item (`SUB#id / AGG#DOMAIN#d`). */
export interface DomainReview {
  domain: DomainId;
  status: DomainReviewStatus;
  openedAt: IsoTimestamp;
  signedOffBy?: string;
  signedOffAt?: IsoTimestamp;
  comment?: string;
  answersHash?: string;
  assignee?: { oid: string; name: string; at: IsoTimestamp };
  /**
   * The review item's own optimistic-lock counter, apart from the root's (sign-offs by two domains must not conflict).
   * Set by the adapter when the review is loaded; absent on a review that was never stored. A root commit that
   * rewrites a review it loaded fails if the review changed in the meantime; `putDomainReview` bumps it.
   */
  version?: number;
}

/** Submission root plus its domain reviews (ARCH "Submission root"). Minimal; T11 refines. */
export interface SubmissionAggregate {
  id: string;
  typeId: TypeId;
  definitionVersion: number;
  /** Assigned at submit, e.g. INN-2026-0007. */
  reference?: string;
  stage: StageId;
  previousStage?: StageId;
  stageEnteredAt: IsoTimestamp;
  submitter: PersonRef;
  assignee?: { oid: string; name: string };
  title: string;
  answers: Record<QuestionId, AnswerValue>;
  /** Everything else on the root (routing, overrides, follow-ups...) is owned by T06/T11. */
  extra: Record<string, unknown>;
  domainReviews: DomainReview[];
  /** Optimistic-lock counter on the root. */
  version: number;
  createdAt: IsoTimestamp;
  updatedAt: IsoTimestamp;
}

/** The attributes every GSI projects (schema.ts SUMMARY_ATTRIBUTES). */
export interface SubmissionSummary {
  id: string;
  typeId: TypeId;
  reference?: string;
  title: string;
  stage: StageId;
  submitterName: string;
  assigneeName?: string;
  /** Projected so a queue can answer "assigned to me" without loading the request. */
  assigneeOid?: string;
  updatedAt: IsoTimestamp;
  stageEnteredAt: IsoTimestamp;
  finalDomains: DomainId[];
  definitionVersion: number;
  /** The request's optimistic-lock version when this summary was written (a queue needs it to assign without a second read). */
  version: number;
}

/** Immutable history event (`SUB#id / EVT#ts#ulid`). */
export interface HistoryEvent {
  id: string;
  submissionId: string;
  typeId: TypeId;
  at: IsoTimestamp;
  actor: { oid: string; name: string };
  action: string;
  fromStage?: StageId;
  toStage?: StageId;
  reason?: string;
  domain?: DomainId;
  /** `staff` events are hidden from the submitter. */
  visibility: 'all' | 'staff';
  /** Event-specific metadata, owned by the use-case that writes it. */
  detail?: Record<string, unknown>;
}

export interface CatalogEntry extends RequestType {
  /** Set once the first request exists; the prefix is immutable after that (D-50). */
  firstRequestAt?: IsoTimestamp;
  version: number;
}

/** Who last changed one entity of a draft, and at which draft revision (entity revisions, ARCH "Definition lifecycle"). */
export interface EntityRevision {
  rev: number;
  by: string;
  at: IsoTimestamp;
}

/** What a published version records besides its body. */
export interface PublishedVersionMeta {
  version: number;
  publishedBy: string;
  publishedAt: IsoTimestamp;
  notes: string;
  /** Counts of the diff against the version before it; absent on versions published before this was kept. */
  diffSummary?: { added: number; removed: number; changed: number };
}

export interface DefinitionDraft {
  typeId: TypeId;
  body: Definition;
  basedOnVersion: number | null;
  /** Optimistic-lock counter on the draft. */
  revision: number;
  dirty: boolean;
  updatedBy: string;
  updatedAt: IsoTimestamp;
  /** Entity key (`question:q.name`) to its last change. Absent on a draft that has had no typed edit. */
  entityRevs?: Record<string, EntityRevision>;
  /** How this draft began. Absent on a draft stored before this was kept, until it is discarded. */
  start?: DraftStart;
}

/** How a draft began: opened, or put back to the published version by a discard. A new `id` each time, so an edit made on an earlier draft can be told apart. */
export interface DraftStart {
  id: string;
  reason: 'opened' | 'discarded';
  by: string;
  at: IsoTimestamp;
}

/** Who is asking. `roles` follows the `Role` type of the definitions. */
export interface AuthContext {
  oid: string;
  email: string;
  name: string;
  department?: string;
  roles: string[];
}
