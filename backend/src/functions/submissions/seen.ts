import { z } from 'zod';
import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { markSeen } from '../../usecases/submissions/index.ts';
import { idParams, version } from './schemas.ts';

export const route = defineRoute({
  id: 'submissions.seen',
  schema: { params: idParams, body: z.object({ expectedVersion: version.optional() }).optional() },
  run: async ({ actor, deps, input }) => ok(await markSeen(deps, actor, input.params.id, input.body ?? {})),
});
