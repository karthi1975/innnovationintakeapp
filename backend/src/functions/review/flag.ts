import { z } from 'zod';
import { created } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { raiseFlag } from '../../usecases/review/index.ts';
import { domainParams } from './schemas.ts';

export const route = defineRoute({
  id: 'review.flag',
  schema: { params: domainParams, body: z.object({ reason: z.string().max(2000) }) },
  run: async ({ actor, deps, input }) => created(await raiseFlag(deps, actor, input.params.id, input.params.domain, input.body)),
});
