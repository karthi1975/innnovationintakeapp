import { z } from 'zod';
import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { withdrawSignOff } from '../../usecases/review/index.ts';
import { domainParams, reviewVersion } from './schemas.ts';

export const route = defineRoute({
  id: 'review.withdraw',
  // The reason may arrive blank: the use-case answers 400 after it has checked who is asking.
  schema: { params: domainParams, body: z.object({ reason: z.string().max(2000), expectedVersion: reviewVersion }) },
  run: async ({ actor, deps, input }) => ok(await withdrawSignOff(deps, actor, input.params.id, input.params.domain, input.body)),
});
