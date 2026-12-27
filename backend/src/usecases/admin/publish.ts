// Publish (D-29): one admin publishes a new immutable version when lint reports no errors. Requests already started keep
// the version they were pinned to (D-28): nothing here touches a submission.
import type { PublishRequest, PublishResponse } from '@intake/shared/api/admin';
import { diffDefinitions } from '@intake/shared/engine/diff/diff';
import { ConflictError } from '@intake/shared/ports/errors';
import type { AuthContext } from '@intake/shared/ports/models';
import { DomainError } from '../../http/domainError.ts';
import type { AdminDeps } from './deps.ts';
import { baseDefinition, groupByEntity, issueSentence, lintOnServer, madeOnAnotherDraft, requireAdmin, requireType, toDraftView } from './shared.ts';

export async function publishDraft(deps: AdminDeps, actor: AuthContext, typeId: string, input: PublishRequest): Promise<PublishResponse> {
  requireAdmin(actor);
  const entry = await requireType(deps, typeId);
  const draft = await deps.definitionStore.getDraft(typeId);
  if (!draft) throw new DomainError('REQUIREMENT_UNMET', 'There is no draft to publish.', { blockedBy: ['There is no draft to publish.'] });
  if (input.baseRevision !== draft.revision || madeOnAnotherDraft(draft, actor, input)) {
    throw new DomainError('CONFLICT', 'The draft changed since you looked at it. Review the changes, then publish again.', { entity: 'definition', currentVersion: draft.revision });
  }

  const lint = await lintOnServer(deps, typeId, draft.body, draft.revision);
  if (lint.errors.length > 0) {
    const n = lint.errors.length;
    throw new DomainError('UNPROCESSABLE', `This cannot be published yet: ${n} ${n === 1 ? 'problem needs' : 'problems need'} fixing.`, {
      blockedBy: lint.errors.map(issueSentence),
      fieldErrors: groupByEntity(lint.errors),
    });
  }
  if (lint.warnings.length > 0 && input.acknowledgeWarnings !== true) {
    throw new DomainError('REQUIREMENT_UNMET', 'Read the warnings and confirm you want to publish anyway.', { blockedBy: lint.warnings.map(issueSentence) });
  }

  const { definition: latest } = await baseDefinition(deps, entry);
  const diff = diffDefinitions(latest, draft.body);
  if (entry.publishedVersion !== null && diff.isEmpty) {
    throw new DomainError('REQUIREMENT_UNMET', 'There are no changes to publish.', { blockedBy: ['The draft is the same as the published version.'] });
  }

  let version: number;
  try {
    version = await deps.definitionStore.publish(typeId, { ...draft.body, typeId }, entry.publishedVersion, (input.notes ?? '').trim(), actor.name, {
      expectedDraftRevision: draft.revision,
      diffSummary: diff.counts,
    });
  } catch (error) {
    if (error instanceof ConflictError) {
      // The number the draft has now, so the page knows that what it shows is not the newest.
      const now = await deps.definitionStore.getDraft(typeId);
      throw new DomainError('CONFLICT', 'Someone published or edited this at the same moment. Reload to see their version.', { entity: 'definition', currentVersion: now?.revision ?? draft.revision });
    }
    throw error;
  }
  const after = await deps.definitionStore.getDraft(typeId);
  if (!after) throw new Error('the draft vanished while publishing');
  return {
    typeId,
    version,
    publishedAt: deps.clock.now(),
    warnings: lint.warnings,
    diffCounts: diff.counts,
    draft: toDraftView(after),
  };
}
