// POST /api/submissions/{id}/similar/{otherId}/not-similar and .../undo (ARCH-ai-assistance 2.3, 4.5, 5).
// "Not similar" hides one past request from one list (the coordinator list, or one domain's list) and can be undone. Nothing merges or copies.
import type { DomainId } from '@intake/shared/definitions/types';
import type { NotSimilarResponse } from '@intake/shared/api/retrieval';
import type { AuthContext } from '@intake/shared/ports/models';
import { DomainError, notFound } from '../../http/domainError.ts';
import { loadSubmission } from '../submissions/access.ts';
import { marksOf } from './marks.ts';
import { audienceOf, authorizeSubject, loadCandidate, type SimilarDeps, type SimilarScope } from './similarRequests.ts';

export async function dismissSimilar(deps: SimilarDeps, actor: AuthContext, id: string, otherId: string, domain: DomainId | undefined, undo = false): Promise<NotSimilarResponse> {
  const scope: SimilarScope = domain === undefined ? { kind: 'staff' } : { kind: 'domain', domain };
  const loaded = await loadSubmission(deps, id);
  authorizeSubject(actor, loaded, scope, 'dismissSimilar');
  const marks = deps.retrieval ? marksOf(deps.retrieval.index) : undefined;
  if (!marks) throw new DomainError('UNPROCESSABLE', 'Similar-request search is not set up here.');
  // The other request must be one this reader may open in this list; anything else answers like a missing request (no probing).
  if (otherId === id || !(await loadCandidate(deps, actor, otherId, scope))) throw notFound('That request was not found.');
  const audience = audienceOf(scope);
  if (undo) await marks.deleteMark(id, otherId, audience);
  else await marks.putMark(id, { otherId, byOid: actor.oid, at: deps.clock.now(), audience });
  return { otherId, hidden: !undo };
}
