import { z } from 'zod';
import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { clearRouting } from '../../usecases/workspace/index.ts';
import { version } from '../submissions/schemas.ts';

export const route = defineRoute({
  id: 'workspace.routingClear',
  schema: {
    params: z.object({ id: z.string().min(1).max(64), domain: z.string().min(1).max(60) }),
    body: z.object({ kind: z.enum(['override', 'manual']), reason: z.string().max(2000), expectedVersion: version }),
  },
  run: async ({ actor, deps, input }) => ok(await clearRouting(deps, actor, input.params.id, input.params.domain, input.body)),
});
