// GET /api/submissions/{id}: 404 when missing, 403 when it exists but this person may not see it.
import type { SubmissionResponse } from '@intake/shared/api/submissions';
import type { AuthContext } from '@intake/shared/ports/models';
import { authorizeRead, loadSubmission } from './access.ts';
import type { SubmissionDeps } from './deps.ts';
import { buildResponse } from './response.ts';

export async function getSubmission(deps: SubmissionDeps, actor: AuthContext, id: string): Promise<SubmissionResponse> {
  const loaded = await loadSubmission(deps, id);
  authorizeRead(actor, loaded);
  return buildResponse(deps, actor, loaded);
}
