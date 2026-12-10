import { z } from 'zod';
import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { assignReview } from '../../usecases/review/index.ts';
import { domainParams, reviewVersion } from './schemas.ts';

export const route = defineRoute({
  id: 'review.assign',
  schema: { params: domainParams, body: z.object({ oid: z.string().min(1).max(100).nullable(), expectedVersion: reviewVersion }) },
  run: async ({ actor, deps, input }) => ok(await assignReview(deps, actor, input.params.id, input.params.domain, input.body)),
});
