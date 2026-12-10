// GET /api/submissions/by-reference/{ref}: resolves INN-2026-0007 to the request, through the same read policy.
import type { ByReferenceResponse } from '@intake/shared/api/submissions';
import type { AuthContext } from '@intake/shared/ports/models';
import { notFound } from '../../http/domainError.ts';
import { authorizeRead, loadSubmission, stageLabel } from './access.ts';
import type { SubmissionDeps } from './deps.ts';

export async function findByReference(deps: SubmissionDeps, actor: AuthContext, reference: string): Promise<ByReferenceResponse> {
  const id = await deps.submissionReader.findIdByReference(reference);
  if (!id) throw notFound('No request has that reference number.');
  const loaded = await loadSubmission(deps, id);
  authorizeRead(actor, loaded);
  const { ws, def } = loaded;
  return { id: ws.id, reference, title: ws.title, typeId: ws.typeId, stage: { id: ws.stage, label: stageLabel(def, ws.stage) } };
}
