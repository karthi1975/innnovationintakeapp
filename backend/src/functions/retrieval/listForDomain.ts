import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { similarRequests } from '../../usecases/retrieval/index.ts';
import { similarDomainParams } from './schemas.ts';

export const route = defineRoute({
  id: 'similar.listForDomain',
  schema: { params: similarDomainParams },
  run: async ({ actor, deps, input }) => ok(await similarRequests(deps, actor, input.params.id, { kind: 'domain', domain: input.params.domain })),
});
