// POST /api/submissions: start a draft of a startable request type, pinned to its published definition.
import type { CreateSubmissionRequest, SubmissionResponse } from '@intake/shared/api/submissions';
import type { AuthContext, HistoryEvent, SubmissionAggregate } from '@intake/shared/ports/models';
import { DomainError, notFound } from '../../http/domainError.ts';
import { fromAggregate } from './access.ts';
import type { SubmissionDeps } from './deps.ts';
import { buildResponse } from './response.ts';
import { UNTITLED } from './supported.ts';

/** Any signed-in person may start a request, so the pipeline's `can('createDraft')` is the only check. */
export async function createDraft(deps: SubmissionDeps, actor: AuthContext, input: CreateSubmissionRequest): Promise<SubmissionResponse> {
  const entry = await deps.definitions.getCatalogEntry(input.typeId);
  if (!entry) throw notFound('That request type does not exist.');
  const def = await deps.definitions.getPublished(input.typeId);
  if (!def) throw new DomainError('TYPE_NOT_AVAILABLE', `${entry.label} requests cannot be started yet. Its questions have not been published.`);

  const now = deps.clock.now();
  const department = input.department ?? actor.department;
  const agg: SubmissionAggregate = {
    id: deps.ids.ulid(),
    typeId: input.typeId,
    definitionVersion: def.version,
    stage: def.workflow.initial,
    stageEnteredAt: now,
    submitter: { oid: actor.oid, name: actor.name, email: actor.email, ...(department !== undefined ? { department } : {}) },
    title: UNTITLED,
    answers: {},
    extra: {},
    domainReviews: [],
    version: 1,
    createdAt: now,
    updatedAt: now,
  };
  const event: HistoryEvent = {
    id: deps.ids.ulid(),
    submissionId: agg.id,
    typeId: agg.typeId,
    at: now,
    actor: { oid: actor.oid, name: actor.name },
    action: 'created',
    toStage: agg.stage,
    visibility: 'all',
  };
  const created = await deps.submissionWriter.create(agg, [event]);
  return buildResponse(deps, actor, await fromAggregate(deps, created));
}
