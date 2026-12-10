import { z } from 'zod';
import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { decideRouting } from '../../usecases/workspace/index.ts';
import { version } from '../submissions/schemas.ts';

export const route = defineRoute({
  id: 'workspace.routingDecide',
  schema: {
    params: z.object({ id: z.string().min(1).max(64), domain: z.string().min(1).max(60) }),
    // An empty reason passes the envelope on purpose: the policy answers it with 409 REASON_REQUIRED (ARCH "Response rules").
    body: z.object({ kind: z.enum(['override', 'manual']), routed: z.boolean(), reason: z.string().max(2000), expectedVersion: version }),
  },
  run: async ({ actor, deps, input }) => ok(await decideRouting(deps, actor, input.params.id, input.params.domain, input.body)),
});
