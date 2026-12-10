import { z } from 'zod';
import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { listDomainQueue } from '../../usecases/review/index.ts';
import { pageQuery } from '../submissions/schemas.ts';

export const route = defineRoute({
  id: 'review.queue',
  schema: {
    params: z.object({ typeId: z.string().min(1).max(40), domain: z.string().min(1).max(60) }),
    query: z.object({ ...pageQuery, status: z.enum(['awaiting', 'needsReReview', 'signedOff']).optional() }),
  },
  run: async ({ actor, deps, input }) => ok(await listDomainQueue(deps, actor, input.params.typeId, input.params.domain, input.query)),
});
