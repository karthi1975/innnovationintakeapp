// POST /api/audit/exports: a staff-visible history line saying who exported which request, in which scope and format.
// The file is made in the browser from what the person may already read, so this records the act and never the content.
import { EXPORT_HISTORY_ACTION, type RecordExportRequest, type RecordExportResponse } from '@intake/shared/api/audit';
import type { AuthContext, HistoryEvent } from '@intake/shared/ports/models';
import { authorize, loadSubmission } from '../submissions/access.ts';
import type { SubmissionDeps } from '../submissions/deps.ts';

export async function recordExport(deps: SubmissionDeps, actor: AuthContext, input: RecordExportRequest): Promise<RecordExportResponse> {
  const loaded = await loadSubmission(deps, input.submissionId);
  authorize('exportRequest', actor, { def: loaded.def, submission: loaded.ws });
  const event: HistoryEvent = {
    id: deps.ids.ulid(),
    submissionId: loaded.ws.id,
    typeId: loaded.ws.typeId,
    at: deps.clock.now(),
    actor: { oid: actor.oid, name: actor.name },
    action: EXPORT_HISTORY_ACTION,
    visibility: 'staff',
    detail: { scope: input.scope, format: input.format },
  };
  await deps.submissionWriter.appendEvent(loaded.ws.id, event);
  return { auditId: event.id, at: event.at };
}
