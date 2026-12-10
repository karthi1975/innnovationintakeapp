import { z } from 'zod';
import { ok } from '../../http/responses.ts';
import { defineRoute } from '../../http/types.ts';
import { confirmCarried } from '../../usecases/workspace/index.ts';
import { idParams, version } from '../submissions/schemas.ts';

export const route = defineRoute({
  id: 'workspace.confirmCarried',
  schema: {
    params: idParams,
    body: z.object({ viewId: z.string().min(1).max(100), questionIds: z.array(z.string().min(1).max(100)).min(1).max(50), expectedVersion: version }),
  },
  run: async ({ actor, deps, input }) => ok(await confirmCarried(deps, actor, input.params.id, input.body)),
});
