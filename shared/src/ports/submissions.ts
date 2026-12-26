// Submission ports (ARCH "Ports and adapters": SubmissionReader / SubmissionWriter).
import type { DomainId, StageId, TypeId } from '../definitions/types.ts';
import type { AiSuggestion } from './ai.ts';
import type { MisrouteFlagRecord, MisrouteFlagWrite } from './flags.ts';
import type { DomainReview, DomainReviewStatus, HistoryEvent, Page, PageRequest, SubmissionAggregate, SubmissionSummary } from './models.ts';

/**
 * Read side of submissions.
 *
 * Contract: every list is ordered as its index defines (byUser newest first, byStage oldest first unless `newestFirst`,
 * byDomain oldest first), returns summaries only, and pages with an opaque cursor. `load` is a
 * consistent read and returns the root together with its domain reviews, or null when absent.
 * Nothing here scans: each method maps to one keyed query.
 */
export interface SubmissionReader {
  load(id: string): Promise<SubmissionAggregate | null>;
  listByUser(oid: string, page?: PageRequest): Promise<Page<SubmissionSummary>>;
  /** By the date the request entered the stage. A cursor belongs to the direction it was read in. */
  listByStage(typeId: TypeId, stage: StageId, page?: PageRequest & { newestFirst?: boolean }): Promise<Page<SubmissionSummary>>;
  listByDomain(typeId: TypeId, domain: DomainId, status: DomainReviewStatus, page?: PageRequest): Promise<Page<SubmissionSummary>>;
  /** Oldest first. With `staff: false`, events with visibility `staff` are left out. */
  history(id: string, opts: { staff: boolean }, page?: PageRequest): Promise<Page<HistoryEvent>>;
  /**
   * Totals for "Showing 1-10 of 37" (D-52). Each equals the number of items its list returns when paged to the end.
   * `countByUser` and `countByStage` are COUNT queries on the same key condition as the list.
   * `countByStage` with `assigneeOid` and `countHistory` with `staff: false` cannot be a key condition (the
   * assignee and the visibility are attributes, and no filter expression exists), so they read the same key range
   * in pages and count the matches. Still no scan.
   */
  countByUser(oid: string): Promise<number>;
  countByStage(typeId: TypeId, stage: StageId, opts?: { assigneeOid?: string }): Promise<number>;
  countHistory(id: string, opts: { staff: boolean }): Promise<number>;
  /** The number of reviews `listByDomain` returns for the same arguments when paged to the end (one COUNT query). */
  countByDomain(typeId: TypeId, domain: DomainId, status: DomainReviewStatus): Promise<number>;
  /** Resolves INN-2026-0007 to a submission id through the reference pointer, or null. */
  findIdByReference(reference: string): Promise<string | null>;
  /** The request's misroute flags, oldest first (one key-condition query). Flags are not part of `load`. */
  listMisrouteFlags(id: string): Promise<MisrouteFlagRecord[]>;
}

/**
 * A domain review written on its own. `expectedVersion` is the review's own version (the one `load` returned; 0 for a
 * review stored before it was ever changed). The adapter stores `expectedVersion + 1`.
 */
export interface DomainReviewWrite {
  review: DomainReview;
  expectedVersion: number;
}

/**
 * Extra conditions of a `commit`, in the same transaction. `flagCount` is the number of misroute flags the writer saw
 * when it loaded the request (`listMisrouteFlags().length`): if a flag was raised since, the commit fails with
 * `ConflictError`. This is how "a flag raised while the BA was moving the request to governance" blocks the move.
 */
export interface CommitGuards {
  flagCount?: number;
  /**
   * The commit hands out reference number `sequence` of this type and year (the number the caller read with
   * `currentReferenceSequence` plus one and put on the aggregate). The counter moves to `sequence` in the SAME transaction,
   * and only if it still stands at `sequence - 1`: if another request took a number first, the commit fails with
   * `ConflictError` (no `currentVersion` when the root is unchanged) and nothing is written, so no number is ever burned.
   */
  reference?: { typeId: TypeId; year: number; sequence: number };
}

/**
 * Write side of submissions.
 *
 * Contract: `create` and `commit` are each ONE atomic transaction that writes the root with every
 * index key recomputed, the changed children, and exactly the given history events. `create`
 * throws `ConflictError` if the id exists. `commit` throws `ConflictError` unless the stored root
 * version equals `expectedVersion`, and on success returns the aggregate with `version` bumped by
 * one. When the aggregate gains a `reference`, the same transaction writes the reference pointer
 * with a not-exists guard. `nextReferenceSequence` is an atomic counter: concurrent callers never
 * receive the same number (gaps are allowed if a later transaction fails).
 */
export interface SubmissionWriter {
  create(aggregate: SubmissionAggregate, events: HistoryEvent[]): Promise<SubmissionAggregate>;
  /**
   * `flags` (optional) are misroute flags created or changed in the SAME transaction as the root, each
   * guarded by its own `expectedVersion` (a stale flag fails the whole commit with `ConflictError`).
   * `suggestions` (optional) are AI suggestions that now carry a `decision`, written in the SAME transaction, each
   * only while it is still pending: if any was decided or replaced in the meantime the whole commit fails with
   * `ConflictError` and nothing is written. That ConflictError has no `currentVersion` when the root itself is unchanged.
   */
  commit(
    aggregate: SubmissionAggregate,
    expectedVersion: number,
    events: HistoryEvent[],
    flags?: MisrouteFlagWrite[],
    suggestions?: AiSuggestion[],
    guards?: CommitGuards,
  ): Promise<SubmissionAggregate>;
  /**
   * Writes one misroute flag and its events WITHOUT touching the root or its version. Guarded by the flag's own
   * version (`ConflictError` on mismatch, or when creating over an existing id). The request must exist.
   */
  putFlag(submissionId: string, write: MisrouteFlagWrite, events: HistoryEvent[]): Promise<MisrouteFlagRecord>;
  /**
   * Writes ONE domain review and its events WITHOUT bumping the root's version, so two reviewers of different domains
   * never conflict. The write is ONE transaction: the root must still be at `root.version` (a stage change or any other
   * root write in the meantime fails it), and the review must still be at `write.expectedVersion` (two writes to one
   * review yield one success). Either failure throws `ConflictError` whose `currentVersion` is the review's current
   * version. The review's queue keys are recomputed from the root as given. Returns the review as stored.
   *
   * `suggestions` are decided AI suggestions written in the SAME transaction, each only while it is still pending (as `commit` does);
   * one that was decided or replaced in the meantime fails the write with `ConflictError`. An adapter must honour it.
   */
  putDomainReview(root: SubmissionAggregate, write: DomainReviewWrite, events: HistoryEvent[], suggestions?: AiSuggestion[]): Promise<DomainReview>;
  /**
   * Appends ONE history event WITHOUT touching the root or its version (for facts that are not edits, such as an AI job
   * having produced suggestions), so a person editing is never made to conflict. The event id must be new.
   */
  appendEvent(submissionId: string, event: HistoryEvent): Promise<void>;
  nextReferenceSequence(typeId: TypeId, year: number): Promise<number>;
  /** The last number handed out for this type and year (0 if none). Read-only; see `CommitGuards.reference`. */
  currentReferenceSequence(typeId: TypeId, year: number): Promise<number>;
}
