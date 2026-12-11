// Door store port (ARCH-door-requirements section 3.6, ADR-D3). Door state lives in items of its own beside the
// request: the door answers (one item, per-question revisions), one progress item per requirement, and immutable
// document snapshots. None of these writes touches the request's own version, so a reviewer saving door answers never
// conflicts with an analyst's autosave; each write only checks that the request has not moved (`root.version`).
import type { DocumentSnapshot, DoorAnswersState, RequirementProgress } from '../engine/doors/types.ts';
import type { HistoryEvent, SubmissionAggregate } from './models.ts';

/** Everything stored about the doors of one request. Absent items read as empty state with version 0. */
export interface DoorState {
  answers: DoorAnswersState;
  progress: RequirementProgress[];
  /** The latest issued snapshot of each requirement (highest `seq`). */
  snapshots: DocumentSnapshot[];
}

export interface DoorAnswersWrite {
  /** The new state; its `version` is ignored (the adapter stores `expectedVersion + 1`). */
  state: DoorAnswersState;
  /** The door-answers version the caller read (0 = nothing stored yet). */
  expectedVersion: number;
}

export interface DoorProgressWrite {
  /** The new progress; its `version` is ignored (the adapter stores `expectedVersion + 1`). */
  progress: RequirementProgress;
  /** The progress version the caller read (0 = nothing stored yet). */
  expectedVersion: number;
}

/**
 * Contract: every write is ONE transaction that (1) requires the request root to still be at `root.version` without
 * bumping it, (2) puts the door item conditioned on its own version (`notExists` when `expectedVersion` is 0),
 * (3) writes exactly the given history events. Either failed condition throws `ConflictError`; its `currentVersion` is
 * the door item's current version when it is known. `putSnapshot` is conditioned on the snapshot NOT existing, so two
 * issues of the same sequence number give one success. `load` is a consistent read (two key-condition queries).
 */
export interface DoorStore {
  load(submissionId: string): Promise<DoorState>;
  putAnswers(root: SubmissionAggregate, write: DoorAnswersWrite, events: HistoryEvent[]): Promise<DoorAnswersState>;
  putProgress(root: SubmissionAggregate, write: DoorProgressWrite, events: HistoryEvent[]): Promise<RequirementProgress>;
  putSnapshot(root: SubmissionAggregate, snapshot: DocumentSnapshot, events: HistoryEvent[]): Promise<DocumentSnapshot>;
  /** Issued versions of one requirement, newest first. */
  listSnapshots(submissionId: string, requirementId: string): Promise<DocumentSnapshot[]>;
  getSnapshot(submissionId: string, requirementId: string, seq: number): Promise<DocumentSnapshot | null>;
}
