// Items for door state (ARCH-door-requirements section 3.6): the door answers, one progress item per requirement, and
// immutable document snapshots. None of them is in a GSI (the attention index for door items is task D17).
import type { DocumentSnapshot, DoorAnswersState, RequirementProgress } from '@intake/shared/engine/doors/types';
import type { TableItem } from '../ItemTable.ts';
import { brand, type MappedItem } from './brand.ts';
import { keys } from './keys.ts';

export const emptyDoorAnswers = (): DoorAnswersState => ({ answers: {}, answerMeta: {}, visibleAnswers: {}, answerRevs: {}, version: 0 });

export function doorAnswersItem(submissionId: string, state: DoorAnswersState): MappedItem<'doorAnswers'> {
  return brand(
    'doorAnswers',
    {
      ...keys.doorAnswers(submissionId),
      answers: state.answers,
      answerMeta: state.answerMeta,
      visibleAnswers: state.visibleAnswers,
      answerRevs: state.answerRevs,
      version: state.version,
    },
    {},
  );
}

export function doorAnswersFromItem(item: TableItem): DoorAnswersState {
  const s = item as Record<string, unknown>;
  return {
    answers: (s['answers'] ?? {}) as DoorAnswersState['answers'],
    answerMeta: (s['answerMeta'] ?? {}) as DoorAnswersState['answerMeta'],
    visibleAnswers: (s['visibleAnswers'] ?? {}) as DoorAnswersState['visibleAnswers'],
    answerRevs: (s['answerRevs'] ?? {}) as DoorAnswersState['answerRevs'],
    version: Number(s['version'] ?? 0),
  };
}

export function doorRequirementItem(submissionId: string, progress: RequirementProgress): MappedItem<'doorRequirement'> {
  const { waiver, recordedElsewhere, externalForm } = progress;
  return brand(
    'doorRequirement',
    {
      ...keys.doorRequirement(submissionId, progress.requirementId),
      requirementId: progress.requirementId,
      domain: progress.domain,
      ...(waiver ? { waiver } : {}),
      ...(recordedElsewhere ? { recordedElsewhere } : {}),
      ...(externalForm ? { externalForm } : {}),
      version: progress.version,
    },
    {},
  );
}

export function doorRequirementFromItem(item: TableItem): RequirementProgress {
  const s = item as Record<string, unknown>;
  return {
    requirementId: String(s['requirementId']),
    domain: String(s['domain']),
    ...(s['waiver'] ? { waiver: s['waiver'] as NonNullable<RequirementProgress['waiver']> } : {}),
    ...(s['recordedElsewhere'] ? { recordedElsewhere: s['recordedElsewhere'] as NonNullable<RequirementProgress['recordedElsewhere']> } : {}),
    ...(s['externalForm'] ? { externalForm: s['externalForm'] as NonNullable<RequirementProgress['externalForm']> } : {}),
    version: Number(s['version'] ?? 0),
  };
}

export function snapshotItem(submissionId: string, snapshot: DocumentSnapshot): MappedItem<'documentSnapshot'> {
  return brand(
    'documentSnapshot',
    {
      ...keys.snapshot(submissionId, snapshot.requirementId, snapshot.seq),
      requirementId: snapshot.requirementId,
      seq: snapshot.seq,
      model: snapshot.model,
      sourceHash: snapshot.sourceHash,
      definitionVersion: snapshot.definitionVersion,
      issuedBy: snapshot.issuedBy,
      issuedAt: snapshot.issuedAt,
    },
    {},
  );
}

export function snapshotFromItem(item: TableItem): DocumentSnapshot {
  const s = item as Record<string, unknown>;
  return {
    requirementId: String(s['requirementId']),
    seq: Number(s['seq']),
    model: s['model'] as DocumentSnapshot['model'],
    sourceHash: String(s['sourceHash']),
    definitionVersion: Number(s['definitionVersion']),
    issuedBy: s['issuedBy'] as DocumentSnapshot['issuedBy'],
    issuedAt: String(s['issuedAt']),
  };
}
