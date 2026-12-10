import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { getDomainReview } from '../../usecases/review/index.ts';
import { domainParams } from './schemas.ts';

export const route = defineRoute({
  id: 'review.get',
  schema: { params: domainParams },
  run: async ({ actor, deps, input }) => ok(await getDomainReview(deps, actor, input.params.id, input.params.domain)),
});
