import { z } from 'zod';
import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { resolveMisrouteFlag } from '../../usecases/workspace/index.ts';
import { version } from '../submissions/schemas.ts';

export const route = defineRoute({
  id: 'workspace.resolveFlag',
  schema: {
    params: z.object({ id: z.string().min(1).max(64), fid: z.string().min(1).max(64) }),
    body: z.object({ resolution: z.enum(['remove', 'keep']), reason: z.string().max(2000), expectedVersion: version }),
  },
  run: async ({ actor, deps, input }) => ok(await resolveMisrouteFlag(deps, actor, input.params.id, input.params.fid, input.body)),
});
