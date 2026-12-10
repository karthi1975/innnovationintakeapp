// GET /api/submissions/{id}/domains/{domain}: the review page's data.
import type { DomainReviewDetail } from '@intake/shared/api/review';
import type { DomainId } from '@intake/shared/definitions/types';
import type { AuthContext } from '@intake/shared/ports/models';
import type { ReviewDeps } from './deps.ts';
import { loadReviewForRead } from './gate.ts';
import { buildReviewDetail } from './view.ts';

export async function getDomainReview(deps: ReviewDeps, actor: AuthContext, id: string, domain: DomainId): Promise<DomainReviewDetail> {
  const { ws, def, review } = await loadReviewForRead(deps, actor, id, domain);
  return buildReviewDetail(def, ws, actor, domain, review);
}
