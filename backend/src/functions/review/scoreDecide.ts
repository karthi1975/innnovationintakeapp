import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { decideDomainScore } from '../../usecases/review/index.ts';
import { decideScoreBody, domainParams } from './schemas.ts';

export const route = defineRoute({
  id: 'scores.decide',
  schema: { params: domainParams, body: decideScoreBody },
  run: async ({ actor, deps, input }) => ok(await decideDomainScore(deps, actor, input.params.id, input.params.domain, input.body)),
});
