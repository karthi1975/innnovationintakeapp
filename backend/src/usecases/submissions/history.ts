// GET /api/submissions/{id}/history: the submitter sees only what the projection allows.
import type { HistoryQuery, HistoryResponse } from '@intake/shared/api/submissions';
import { projectForSubmitter } from '@intake/shared/policy/index';
import type { AuthContext } from '@intake/shared/ports/models';
import { forbidden } from '../../http/domainError.ts';
import { authorizeRead, loadSubmission } from './access.ts';
import type { SubmissionDeps } from './deps.ts';

export async function getHistory(deps: SubmissionDeps, actor: AuthContext, id: string, query: HistoryQuery): Promise<HistoryResponse> {
  const loaded = await loadSubmission(deps, id);
  const audience = authorizeRead(actor, loaded);
  const staff = audience === 'staff';
  const [page, total] = await Promise.all([
    deps.submissionReader.history(id, { staff }, {
      ...(query.cursor ? { cursor: query.cursor } : {}),
      ...(query.limit !== undefined ? { limit: query.limit } : {}),
    }),
    deps.submissionReader.countHistory(id, { staff }),
  ]);
  const paging = page.cursor ? { cursor: page.cursor } : {};
  if (audience === 'staff') return { audience, items: page.items, total, ...paging };
  // The projection decides which reasons the submitter may read; run this page of events through it.
  const projected = projectForSubmitter(loaded.def, actor, { submission: loaded.ws, history: page.items, attachments: [] });
  if (!projected.ok) throw forbidden(projected.reasons[0] ?? "You can only see requests you submitted.");
  return { audience, items: projected.view.history, total, ...paging };
}
