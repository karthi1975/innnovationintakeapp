import { z } from 'zod';
import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { addDomains } from '../../usecases/workspace/index.ts';
import { version } from '../submissions/schemas.ts';

export const route = defineRoute({
  id: 'workspace.routingAdd',
  schema: {
    params: z.object({ id: z.string().min(1).max(64) }),
    // An empty reason passes the envelope on purpose: the policy answers it with 409 REASON_REQUIRED (ARCH "Response rules").
    body: z.object({ domains: z.array(z.string().min(1).max(60)).max(30), reason: z.string().max(2000), expectedVersion: version }),
  },
  run: async ({ actor, deps, input }) => ok(await addDomains(deps, actor, input.params.id, input.body)),
});
