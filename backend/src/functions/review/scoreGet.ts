import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { getDomainScore } from '../../usecases/review/index.ts';
import { domainParams } from './schemas.ts';

export const route = defineRoute({
  id: 'scores.get',
  schema: { params: domainParams },
  run: async ({ actor, deps, input }) => ok(await getDomainScore(deps, actor, input.params.id, input.params.domain)),
});
