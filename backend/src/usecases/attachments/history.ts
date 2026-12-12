// The history line for a file change. Staff only; ids and counts, never the file name.
import type { AuthContext, HistoryEvent } from '@intake/shared/ports/models';
import type { LoadedSubmission } from '../submissions/access.ts';
import type { AttachmentDeps } from './deps.ts';

export async function recordFileEvent(
  deps: AttachmentDeps,
  actor: AuthContext,
  loaded: LoadedSubmission,
  action: 'attachment.added' | 'attachment.removed' | 'attachment.retagged',
  detail: Record<string, unknown>,
  reason?: string,
): Promise<void> {
  const event: HistoryEvent = {
    id: deps.ids.ulid(),
    submissionId: loaded.ws.id,
    typeId: loaded.ws.typeId,
    at: deps.clock.now(),
    actor: { oid: actor.oid, name: actor.name },
    action,
    visibility: 'staff',
    detail,
    ...(reason !== undefined ? { reason } : {}),
  };
  await deps.submissionWriter.appendEvent(loaded.ws.id, event);
}
