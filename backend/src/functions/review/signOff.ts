import { z } from 'zod';
import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { signOff } from '../../usecases/review/index.ts';
import { domainParams, reviewVersion } from './schemas.ts';

export const route = defineRoute({
  id: 'review.signOff',
  schema: { params: domainParams, body: z.object({ comment: z.string().max(4000).optional(), expectedVersion: reviewVersion }) },
  run: async ({ actor, deps, input }) => ok(await signOff(deps, actor, input.params.id, input.params.domain, input.body)),
});
